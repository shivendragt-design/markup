<p align="center">
  <img src="src-tauri/icons/app-icon.png" width="128" alt="Markup app icon">
</p>

<h1 align="center">Markup</h1>

<p align="center">
  Mark up screenshots, write a note on each mark, and hand the result to Claude Code, Cursor, or any AI coding agent.<br>
  A free Mac app. Everything stays on your Mac.
</p>

<p align="center">
  <a href="https://github.com/shivendragt-design/markup/releases/latest"><b>Download for Mac</b></a>
</p>

---

## What it does

When you want an AI agent to change a UI, words alone are vague ("the button near the top is too big"). Markup lets you point at exactly what you mean:

1. **Capture** a screenshot with **⌥S** (Option+S) from any app, or paste / drop / upload an image.
2. **Mark** areas with rectangles, circles, arrows, a highlighter, or text.
3. **Write a note** for each mark (what should change).
4. **Copy Instructions**: one click puts the **annotated image and a Markdown instructions file** on your clipboard. Paste once into Claude, ChatGPT, Cursor, or Claude Code in Terminal, and the agent gets both.

You can also **Download Feedback** as a ZIP (annotated screenshots, instructions, and exact coordinates for every mark).

### Features

- Native screenshot capture through the macOS screenshot toolbar (the same one as ⌘⇧5), from anywhere with **⌥S** or the menu bar icon
- Several screenshots per session, shown as tabs
- Numbered markers that match the numbered notes in the instructions
- Light and dark mode (toggle at the bottom of the left toolbar)
- Lives in the menu bar: closing the window keeps it running so ⌥S always works
- Saves your work automatically on your Mac. No account, no cloud, no tracking

---

## Requirements

- macOS 12 Monterey or later
- Apple Silicon (M1 and later) or Intel Mac. The download runs natively on both.

---

## Install (step by step)

Markup is free and not sold through the App Store, so it isn't notarized by Apple (that needs a paid Apple developer account). macOS will warn you the first time you open it. These steps walk you through every popup.

### 1. Download

1. Go to the [latest release](https://github.com/shivendragt-design/markup/releases/latest).
2. Under **Assets**, click **`Markup-macOS.zip`**.
3. Open your **Downloads** folder. Safari unzips it for you automatically; in other browsers, double-click the ZIP to unzip it. You now have **Markup.app**.

### 2. Move it to Applications

Drag **Markup.app** into your **Applications** folder (in Finder's sidebar).

> Don't run it from Downloads. Apps run from Downloads get moved to a random hidden location by macOS, and permissions won't stick.

### 3. Open it the first time (the "Apple could not verify" popup)

Double-click **Markup** in Applications. macOS shows:

> **"Markup" Not Opened**
> Apple could not verify "Markup" is free of malware that may harm your Mac or compromise your privacy.

Click **Done** (not *Move to Trash*). Then:

**On macOS 15 Sequoia and later:**

1. Open **System Settings** (Apple menu  → System Settings).
2. Click **Privacy & Security** in the sidebar.
3. Scroll down to the **Security** section. You'll see: *"Markup" was blocked to protect your Mac.*
4. Click **Open Anyway**.
5. Enter your Mac password or use Touch ID.
6. A last popup asks again. Click **Open Anyway**.

> The **Open Anyway** button only appears for about an hour after you tried to open the app. If you don't see it, double-click Markup again and go back to Privacy & Security.

**On macOS 14 Sonoma and earlier:**

1. In Applications, **right-click** (or Control-click) **Markup**.
2. Choose **Open**.
3. In the popup, click **Open**.

You only do this once. After that, Markup opens normally.

<details>
<summary><b>Alternative: one Terminal command</b></summary>

If you're comfortable with Terminal, this removes the "downloaded from the internet" flag so macOS stops blocking the app:

```bash
xattr -dr com.apple.quarantine /Applications/Markup.app
```

Then open Markup normally. Only do this for apps you trust.
</details>

### 4. Allow screenshots (first time you press ⌥S)

The first time you capture, macOS asks for permission:

1. **Screen Recording**: you'll see *"Markup" would like to record this computer's screen and audio.*
   - Click **Open System Settings**.
   - In **Privacy & Security → Screen & System Audio Recording**, turn on **Markup**.
   - macOS asks to quit and reopen Markup. Click **Quit & Reopen**.
   - If Markup isn't in the list, click **+**, pick **Markup** from Applications, and turn it on.
2. **Folder access**: you may see *"Markup" would like to access files in your Desktop folder* (or Documents / Downloads). Click **Allow**. Markup only reads the screenshot you just took, from the folder your screenshots save to.

Now press **⌥S**, drag over what you want, and the screenshot appears in Markup.

> Capture not landing in Markup? Open the screenshot toolbar with ⌘⇧5, click **Options**, and make sure **Save to** is a folder (like Desktop), not *Clipboard*.

---

## How to use it

| Step | How |
|---|---|
| Capture | **⌥S** from any app, the menu bar icon, or **Capture Screen** in the app |
| Add an image | **Add Images**, paste with **⌘V**, or drop PNG / JPG / WebP onto the window |
| Mark | Pick a tool on the left, then drag on the screenshot |
| Note | Type what should change in the card on the right |
| Hand off | **Copy Instructions**, then paste into your AI tool. Or **Download Feedback** for a ZIP |

**Where Copy Instructions works:**

- **Claude.ai, ChatGPT, Cursor chat**: paste, and both files attach to your message.
- **Claude Code in Terminal**: paste, and you get the two file paths. Claude Code opens them, so it sees the image and the full instructions.

### Keyboard shortcuts

| Shortcut | Action |
|---|---|
| ⌥S | Capture a screenshot (works from any app) |
| V | Select & move |
| R | Rectangle |
| C | Circle |
| A | Arrow |
| H | Highlighter |
| T | Text |
| ⌘Z / ⌘⇧Z | Undo / Redo |
| ⌘D | Duplicate the selected mark |
| Delete | Delete the selected mark |
| Esc | Deselect |
| ⌘V | Paste a screenshot |

### The menu bar icon

Markup keeps an icon in the menu bar with **Capture Screenshot**, **Open Markup**, and **Quit Markup**. Closing the window doesn't quit the app, so ⌥S keeps working. To quit fully, use **Quit Markup** from that icon.

---

## Update

Download the newest `Markup-macOS.zip` from [Releases](https://github.com/shivendragt-design/markup/releases), quit Markup (menu bar icon → Quit Markup), and replace the app in Applications. Your saved work stays. You may need to do the **Open Anyway** step and turn Screen Recording back on again after an update.

## Uninstall

1. Quit Markup from the menu bar icon.
2. Drag **Markup** from Applications to the Trash.
3. Optional, to remove saved work and settings, run:

```bash
rm -rf ~/Library/WebKit/app.pinpoint.desktop ~/Library/Caches/app.pinpoint.desktop
```

4. Optional, to clear the Screen Recording permission:

```bash
tccutil reset ScreenCapture app.pinpoint.desktop
```

---

## Privacy

Markup has no account, no server, and no analytics. Screenshots and notes are saved only on your Mac (in the app's local storage). Nothing leaves your Mac unless you paste or share it yourself.

---

## Build it yourself

You need:

- [Node.js](https://nodejs.org) 20 or later
- [Rust](https://rustup.rs): `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`
- Xcode Command Line Tools: `xcode-select --install`

Then:

```bash
git clone https://github.com/shivendragt-design/markup.git
cd markup
npm install
npm run desktop:build
```

The app is created at `src-tauri/target/release/bundle/macos/Markup.app`. Drag it to Applications. An app you built yourself doesn't show the "Apple could not verify" popup.

For a build that runs on both Apple Silicon and Intel:

```bash
rustup target add x86_64-apple-darwin aarch64-apple-darwin
npx tauri build --target universal-apple-darwin
```

### Develop

```bash
npm run desktop:dev   # the Mac app with live reload
npm run dev           # the same interface in a browser, at http://localhost:5173
```

### Tech

React 19, TypeScript, Vite, Tailwind CSS v4 and shadcn/ui for the interface; [Tauri 2](https://tauri.app) (Rust) for the Mac app, menu bar icon, global shortcut and native capture.

```
src/            the interface (shared by the Mac app and the browser version)
src/lib/        export, rendering, storage, and the Mac app bridge (desktop.ts)
src-tauri/      the Mac app: window, menu bar, ⌥S shortcut, capture, clipboard
```

The same interface also runs in a browser. In the browser version, capture uses the browser's screen-sharing picker, and Copy Instructions copies text only.

---

## License

[MIT](LICENSE). Free to use, change, and share.
