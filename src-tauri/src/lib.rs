//! Markup desktop shell (the Mac app of Pinpoint).
//!
//! Wraps the Pinpoint web app and adds what a browser can't:
//! - a menu bar icon (Capture Screenshot / Open Markup / Quit)
//! - a global shortcut, ⌥S, that works from any app
//! - native capture through macOS's own ⌘⇧5 toolbar (`screencapture -iU`),
//!   so there is no browser screen-sharing picker.
//!
//! The captured PNG is sent to the web app as a data URL on the
//! `pinpoint://captured` event; failures go to `pinpoint://capture-error`.

use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::atomic::{AtomicBool, Ordering},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use base64::{engine::general_purpose::STANDARD, Engine};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, RunEvent, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut, ShortcutState};

/// Only one screenshot session at a time.
static CAPTURING: AtomicBool = AtomicBool::new(false);

const PNG_MAGIC: &[u8; 8] = b"\x89PNG\r\n\x1a\n";

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Reads one of the user's macOS screenshot settings, if it has been set.
fn screenshot_setting(key: &str) -> Option<String> {
    let out = Command::new("/usr/bin/defaults")
        .args(["read", "com.apple.screencapture", key])
        .output()
        .ok()?;
    let value = String::from_utf8(out.stdout).ok()?.trim().to_string();
    (out.status.success() && !value.is_empty()).then_some(value)
}

/// The folder the toolbar saves to: the user's "Save to" choice, or the Desktop.
fn screenshot_folder(app: &AppHandle) -> Result<PathBuf, String> {
    let home = app
        .path()
        .home_dir()
        .map_err(|e| format!("Couldn't find your home folder ({e})."))?;
    Ok(match screenshot_setting("location") {
        Some(location) => match location.strip_prefix("~/") {
            Some(rest) => home.join(rest),
            None => PathBuf::from(location),
        },
        None => home.join("Desktop"),
    })
}

/// macOS tags every file made by its screenshot tool.
fn is_screen_capture(path: &Path) -> bool {
    Command::new("/usr/bin/xattr")
        .arg(path)
        .output()
        .map(|out| String::from_utf8_lossy(&out.stdout).contains("kMDItemIsScreenCapture"))
        .unwrap_or(false)
}

/// The newest screen capture saved in `folder` since `since`.
fn newest_capture(folder: &Path, since: SystemTime) -> Option<PathBuf> {
    let mut recent: Vec<(SystemTime, PathBuf)> = fs::read_dir(folder)
        .ok()?
        .flatten()
        .filter(|entry| !entry.file_name().to_string_lossy().starts_with('.'))
        .filter_map(|entry| {
            let meta = entry.metadata().ok()?;
            let created = meta.created().ok()?;
            (meta.is_file() && created >= since).then(|| (created, entry.path()))
        })
        .collect();
    recent.sort();
    recent
        .into_iter()
        .rev()
        .map(|(_, path)| path)
        .find(|path| is_screen_capture(path))
}

fn to_data_url(bytes: &[u8]) -> Option<String> {
    let mime = if bytes.starts_with(PNG_MAGIC) {
        "image/png"
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "image/jpeg"
    } else {
        return None;
    };
    Some(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
}

/// Opens the macOS ⌘⇧5 toolbar and returns the screenshot as a data URL,
/// or `None` if the user cancelled.
///
/// With the toolbar, macOS ignores the path it is given and saves to the
/// user's "Save to" folder, so the new file is picked up from there. It is
/// left in place: it is the user's normal screenshot.
fn run_screencapture(app: &AppHandle) -> Result<Option<String>, String> {
    // Checked before the toolbar opens, so macOS asks for folder access first.
    let folder = screenshot_folder(app)?;
    fs::read_dir(&folder).map_err(|_| {
        format!(
            "Markup can't read {}. Allow it in System Settings → Privacy & Security → Files & Folders.",
            folder.display()
        )
    })?;

    let started = SystemTime::now();
    let stamp = started
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let path = std::env::temp_dir().join(format!("pinpoint-capture-{stamp}.png"));

    Command::new("/usr/sbin/screencapture")
        .args(["-i", "-U"])
        .arg(&path)
        .status()
        .map_err(|e| format!("Couldn't open the macOS screenshot tool ({e})."))?;

    // In case this macOS version does honour the path.
    if let Ok(bytes) = fs::read(&path) {
        let _ = fs::remove_file(&path);
        return Ok(to_data_url(&bytes));
    }

    if screenshot_setting("target-screenshot").is_some_and(|target| target != "file") {
        return Err(
            "Markup couldn't pick that up. In the screenshot toolbar, set Options → Save to to Desktop or another folder."
                .into(),
        );
    }

    // "Save to" can be changed in the toolbar itself, so read it again. With the
    // floating thumbnail on, macOS only saves once the thumbnail goes away.
    let folder = screenshot_folder(app)?;
    let thumbnail = screenshot_setting("show-thumbnail").as_deref() != Some("0");
    let deadline = Instant::now() + Duration::from_millis(if thumbnail { 8000 } else { 1500 });
    loop {
        if let Some(file) = newest_capture(&folder, started) {
            let bytes = fs::read(&file).map_err(|e| format!("Couldn't read the screenshot ({e})."))?;
            return to_data_url(&bytes).map(Some).ok_or_else(|| {
                "Only PNG and JPEG screenshots can be added. Your capture is still saved on your Mac."
                    .into()
            });
        }
        if Instant::now() >= deadline {
            return Ok(None); // cancelled
        }
        thread::sleep(Duration::from_millis(150));
    }
}

/// Starts a capture from anywhere: the in-app button, the menu bar or the shortcut.
fn start_capture(app: AppHandle) {
    if CAPTURING.swap(true, Ordering::SeqCst) {
        return;
    }

    // If Pinpoint is in front it would be in the way — step aside while capturing.
    let hid_window = app
        .get_webview_window("main")
        .map(|w| {
            let in_front = w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false);
            if in_front {
                let _ = w.hide();
            }
            in_front
        })
        .unwrap_or(false);

    thread::spawn(move || {
        if hid_window {
            thread::sleep(Duration::from_millis(250));
        }
        let result = run_screencapture(&app);
        CAPTURING.store(false, Ordering::SeqCst);

        match result {
            Ok(Some(data_url)) => {
                show_main(&app);
                let _ = app.emit("pinpoint://captured", data_url);
            }
            Ok(None) => {
                if hid_window {
                    show_main(&app);
                }
            }
            Err(message) => {
                show_main(&app);
                let _ = app.emit("pinpoint://capture-error", message);
            }
        }
    });
}

/// Puts the current screen's annotated PNG and its Markdown instructions on
/// the clipboard as two files, so a paste attaches both: chat apps attach the
/// files, and a terminal gets their paths. The files live in the app's cache;
/// the previous copy's folder is removed, since the clipboard no longer
/// points at it.
#[tauri::command]
fn copy_feedback_files(app: AppHandle, png_base64: String, markdown: String) -> Result<(), String> {
    let png = STANDARD.decode(png_base64.as_bytes()).map_err(|e| e.to_string())?;
    let root = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("clipboard");
    let _ = fs::remove_dir_all(&root);
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let dir = root.join(stamp.to_string());
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let png_path = dir.join("annotated.png");
    let md_path = dir.join("instructions.md");
    fs::write(&png_path, png).map_err(|e| e.to_string())?;
    fs::write(&md_path, markdown).map_err(|e| e.to_string())?;

    let script = "function run(argv) { ObjC.import('AppKit'); \
        var pb = $.NSPasteboard.generalPasteboard; pb.clearContents; \
        var items = $.NSMutableArray.array; \
        argv.forEach(function (p) { var it = $.NSPasteboardItem.alloc.init; \
          it.setStringForType($.NSURL.fileURLWithPath(p).absoluteString, 'public.file-url'); \
          items.addObject(it) }); \
        var ok = pb.writeObjects(items); delay(0.2); \
        return ok && pb.pasteboardItems.count == argv.length ? 'ok' : 'fail' }";
    let out = Command::new("/usr/bin/osascript")
        .args(["-l", "JavaScript", "-e", script])
        .arg(&png_path)
        .arg(&md_path)
        .output()
        .map_err(|e| e.to_string())?;
    if String::from_utf8_lossy(&out.stdout).trim() == "ok" {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

#[tauri::command]
fn capture(app: AppHandle) {
    start_capture(app);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let capture_shortcut = Shortcut::new(Some(Modifiers::ALT), Code::KeyS);

    let app = tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_shortcut(capture_shortcut)
                .expect("register ⌥S")
                .with_handler(move |app, shortcut, event| {
                    if event.state() == ShortcutState::Pressed && shortcut == &capture_shortcut {
                        start_capture(app.clone());
                    }
                })
                .build(),
        )
        .setup(|app| {
            let capture_item = MenuItem::with_id(
                app,
                "capture",
                "Capture Screenshot",
                true,
                Some("Alt+S"),
            )?;
            let open_item = MenuItem::with_id(app, "open", "Open Markup", true, None::<&str>)?;
            let separator = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Markup", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&capture_item, &open_item, &separator, &quit_item])?;

            TrayIconBuilder::with_id("pinpoint")
                .icon_templated(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
                .tooltip("Markup")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "capture" => start_capture(app.clone()),
                    "open" => show_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;

            Ok(())
        })
        // Closing the window keeps Pinpoint running in the menu bar.
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![capture, copy_feedback_files])
        .build(tauri::generate_context!())
        .expect("error while building Pinpoint");

    app.run(|app, event| {
        // Clicking the Dock icon brings the window back.
        #[cfg(target_os = "macos")]
        if let RunEvent::Reopen { .. } = event {
            show_main(app);
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (app, event);
    });
}
