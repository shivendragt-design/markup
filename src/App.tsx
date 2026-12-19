import * as React from "react"
import { toast } from "sonner"

import { AnnotationCanvas } from "@/components/AnnotationCanvas"
import { EmptyWorkspace } from "@/components/EmptyWorkspace"
import { FeedbackSidebar } from "@/components/FeedbackSidebar"
import { LeftToolbar } from "@/components/LeftToolbar"
import { CaptureToolbar } from "@/components/capture/CaptureToolbar"
import { DownloadPicker } from "@/components/DownloadPicker"
import {
  copyFeedbackFiles,
  isDesktopApp,
  onNativeCapture,
  startNativeCapture,
} from "@/lib/desktop"
import { ScreenStrip } from "@/components/ScreenStrip"
import { TopToolbar } from "@/components/TopToolbar"
import { AppTitleBar } from "@/components/AppTitleBar"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import {
  buildFeedbackMarkdown,
  downloadFeedbackZip,
} from "@/lib/exportPackage"
import {
  duplicateAnnotation as duplicateAnnotationHelper,
  renumberAnnotations,
} from "@/lib/geometry"
import { createScreenshotAssetFromBlob } from "@/lib/imageLoader"
import { clearDraft, loadDraft, saveDraft } from "@/lib/storage"
import {
  DEFAULT_ANNOTATION_STYLE,
  type Annotation,
  type AnnotationStyle,
  type CaptureMethod,
  type ScreenEntry,
  type ScreenshotAsset,
  type ScreenSnapshot,
  type ToolType,
  type WorkspaceSnapshot,
} from "@/types/annotation"

const INITIAL_SNAPSHOT: WorkspaceSnapshot = {
  title: "UI Feedback",
  objective: "",
  activeScreenId: null,
  screens: [],
}

const MAX_HISTORY = 60

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(
    target.closest("input, textarea, select, [contenteditable='true']")
  )
}

function snapshotsEqual(a: WorkspaceSnapshot, b: WorkspaceSnapshot): boolean {
  if (a === b) return true
  if (
    a.title !== b.title ||
    a.objective !== b.objective ||
    a.activeScreenId !== b.activeScreenId
  ) {
    return false
  }
  if (a.screens === b.screens) return true
  return JSON.stringify(a.screens) === JSON.stringify(b.screens)
}

function stripFileExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, "").trim() || "Screenshot"
}

export function App() {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const restoredRef = React.useRef(false)
  const isHydratedRef = React.useRef(false)
  const txBaselineRef = React.useRef<WorkspaceSnapshot | null>(null)
  const styleTimerRef = React.useRef<number | null>(null)
  const dragCounterRef = React.useRef(0)

  const [assetsById, setAssetsById] = React.useState<
    Record<string, ScreenshotAsset>
  >({})
  const [pendingDeleteScreenId, setPendingDeleteScreenId] = React.useState<
    string | null
  >(null)

  const [past, setPast] = React.useState<WorkspaceSnapshot[]>([])
  const [present, setPresent] =
    React.useState<WorkspaceSnapshot>(INITIAL_SNAPSHOT)
  const [future, setFuture] = React.useState<WorkspaceSnapshot[]>([])

  const [activeTool, setActiveTool] = React.useState<ToolType>("rect")
  const [style, setStyle] = React.useState<AnnotationStyle>(() => {
    try {
      const saved = localStorage.getItem("pinpoint_style")
      if (saved) {
        return { ...DEFAULT_ANNOTATION_STYLE, ...JSON.parse(saved) }
      }
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_ANNOTATION_STYLE
  })
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [focusRequest, setFocusRequest] = React.useState<{
    id: string
    nonce: number
  } | null>(null)
  const [focusDescriptionRequest, setFocusDescriptionRequest] = React.useState<{
    id: string
    nonce: number
  } | null>(null)

  const [captureDialogOpen, setCaptureDialogOpen] = React.useState(false)
  const [isDragFileOver, setIsDragFileOver] = React.useState(false)
  const [isExporting, setIsExporting] = React.useState(false)
  const [downloadPickerOpen, setDownloadPickerOpen] = React.useState(false)
  const [justCopied, setJustCopied] = React.useState(false)
  const [lastSavedAt, setLastSavedAt] = React.useState<number | null>(null)

  const presentRef = React.useRef(present)
  const assetsByIdRef = React.useRef(assetsById)

  React.useEffect(() => {
    presentRef.current = present
  }, [present])

  React.useEffect(() => {
    assetsByIdRef.current = assetsById
  }, [assetsById])

  const screens: ScreenEntry[] = React.useMemo(() => {
    const entries: ScreenEntry[] = []
    for (const s of present.screens) {
      const asset = assetsById[s.id]
      if (asset) {
        entries.push({ ...s, asset })
      }
    }
    return entries
  }, [present.screens, assetsById])

  const activeScreenIndex = React.useMemo(() => {
    if (screens.length === 0) return -1
    const idx = screens.findIndex((s) => s.id === present.activeScreenId)
    return idx >= 0 ? idx : 0
  }, [screens, present.activeScreenId])

  const activeScreen =
    activeScreenIndex >= 0 ? screens[activeScreenIndex] : null

  const activeAsset = activeScreen?.asset ?? null
  const activeAnnotations = React.useMemo(
    () => activeScreen?.annotations ?? [],
    [activeScreen]
  )

  // Restore saved draft from IndexedDB (supports both multi-screen v2 and legacy v1)
  React.useEffect(() => {
    let cancelled = false
    loadDraft()
      .then(async (draft) => {
        if (cancelled || !draft) return

        if (draft.screens && draft.screens.length > 0) {
          const loadedEntries = await Promise.all(
            draft.screens.map(async (rec) => {
              const asset = await createScreenshotAssetFromBlob(
                rec.imageBlob,
                rec.imageName,
                rec.captureMethod
              )
              return {
                id: rec.id,
                name: rec.name,
                annotations: rec.annotations || [],
                asset,
              }
            })
          )
          if (cancelled) return

          const nextAssets: Record<string, ScreenshotAsset> = {}
          const nextScreenSnaps: ScreenSnapshot[] = []
          for (const entry of loadedEntries) {
            nextAssets[entry.id] = entry.asset
            nextScreenSnaps.push({
              id: entry.id,
              name: entry.name,
              annotations: entry.annotations,
            })
          }

          setAssetsById(nextAssets)
          setPresent({
            title: draft.title || "UI Feedback",
            objective: draft.objective || "",
            activeScreenId:
              draft.activeScreenId ?? nextScreenSnaps[0]?.id ?? null,
            screens: nextScreenSnaps,
          })
          setLastSavedAt(draft.updatedAt)
          if (!restoredRef.current) {
            restoredRef.current = true
            toast.info("Restored your previous workspace draft")
          }
        } else if (draft.imageBlob) {
          const restoredAsset = await createScreenshotAssetFromBlob(
            draft.imageBlob,
            draft.imageName || "screenshot.png",
            draft.captureMethod || "upload"
          )
          if (cancelled) return
          const id = crypto.randomUUID()
          setAssetsById({ [id]: restoredAsset })
          setPresent({
            title: draft.title || "UI Feedback",
            objective: draft.objective || "",
            activeScreenId: id,
            screens: [
              {
                id,
                name: stripFileExtension(restoredAsset.name),
                annotations: draft.annotations || [],
              },
            ],
          })
          setLastSavedAt(draft.updatedAt)
          if (!restoredRef.current) {
            restoredRef.current = true
            toast.info("Restored your previous workspace draft")
          }
        }
      })
      .catch(() => {
        // Ignore storage read errors
      })
      .finally(() => {
        if (!cancelled) {
          isHydratedRef.current = true
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  // Autosave active multi-screen workspace to IndexedDB
  React.useEffect(() => {
    if (!isHydratedRef.current) return

    if (screens.length === 0) {
      clearDraft().then(() => setLastSavedAt(null))
      return
    }

    const timer = window.setTimeout(() => {
      saveDraft({
        title: present.title,
        objective: present.objective,
        activeScreenId: present.activeScreenId,
        screens: screens.map((s) => ({
          id: s.id,
          name: s.name,
          annotations: s.annotations,
          imageBlob: s.asset.blob,
          imageWidth: s.asset.width,
          imageHeight: s.asset.height,
          imageName: s.asset.name,
          captureMethod: s.asset.captureMethod,
        })),
      })
        .then(() => {
          setLastSavedAt(Date.now())
        })
        .catch(() => {
          // Ignore quota warnings silently
        })
    }, 250)

    return () => window.clearTimeout(timer)
  }, [present, screens])

  const commitSnapshot = React.useCallback((next: WorkspaceSnapshot) => {
    const current = presentRef.current
    if (snapshotsEqual(current, next)) return
    setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), current])
    setPresent(next)
    setFuture([])
  }, [])

  const beginTransaction = React.useCallback(() => {
    if (!txBaselineRef.current) {
      txBaselineRef.current = presentRef.current
    }
  }, [])

  const commitTransaction = React.useCallback(() => {
    const baseline = txBaselineRef.current
    txBaselineRef.current = null
    if (!baseline) return
    const current = presentRef.current
    if (!snapshotsEqual(baseline, current)) {
      setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), baseline])
      setFuture([])
    }
  }, [])

  const handleUndo = React.useCallback(() => {
    commitTransaction()
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast
      const previous = prevPast[prevPast.length - 1]
      const current = presentRef.current
      setFuture((prevFuture) => [current, ...prevFuture])
      setPresent(previous)
      const activeSnap = previous.screens.find(
        (s) => s.id === previous.activeScreenId
      )
      setSelectedId((currSel) =>
        currSel && activeSnap?.annotations.some((a) => a.id === currSel)
          ? currSel
          : null
      )
      return prevPast.slice(0, -1)
    })
  }, [commitTransaction])

  const handleRedo = React.useCallback(() => {
    commitTransaction()
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture
      const next = prevFuture[0]
      const current = presentRef.current
      setPast((prevPast) => [...prevPast.slice(-(MAX_HISTORY - 1)), current])
      setPresent(next)
      const activeSnap = next.screens.find((s) => s.id === next.activeScreenId)
      setSelectedId((currSel) =>
        currSel && activeSnap?.annotations.some((a) => a.id === currSel)
          ? currSel
          : null
      )
      return prevFuture.slice(1)
    })
  }, [commitTransaction])

  const addAssets = React.useCallback(
    (incomingAssets: ScreenshotAsset[]) => {
      if (incomingAssets.length === 0) return
      const current = presentRef.current
      const wasEmpty = current.screens.length === 0

      const addedEntries: Array<{
        id: string
        name: string
        asset: ScreenshotAsset
      }> = incomingAssets.map((item, idx) => ({
        id: crypto.randomUUID(),
        name:
          stripFileExtension(item.name) ||
          `Screen ${current.screens.length + idx + 1}`,
        asset: item,
      }))

      setAssetsById((prev) => {
        const next = { ...prev }
        for (const entry of addedEntries) {
          next[entry.id] = entry.asset
        }
        return next
      })

      const newSnaps: ScreenSnapshot[] = addedEntries.map((entry) => ({
        id: entry.id,
        name: entry.name,
        annotations: [],
      }))

      const nextActiveId = addedEntries[addedEntries.length - 1].id

      commitSnapshot({
        ...current,
        activeScreenId: nextActiveId,
        screens: [...current.screens, ...newSnaps],
      })

      setSelectedId(null)
      if (wasEmpty) {
        setActiveTool("rect")
      }

      if (addedEntries.length === 1) {
        const only = addedEntries[0].asset
        toast.success(`Added screenshot (${only.width} × ${only.height})`)
      } else {
        toast.success(`Added ${addedEntries.length} screenshots`)
      }
    },
    [commitSnapshot]
  )

  const handleFilesInput = React.useCallback(
    async (files: File[], method: CaptureMethod) => {
      const imageFiles = files.filter((f) => f.type.startsWith("image/"))
      if (imageFiles.length === 0) {
        toast.error("Please choose image files (PNG, JPG, WebP, or GIF).")
        return
      }

      try {
        const loaded = await Promise.all(
          imageFiles.map((file) =>
            createScreenshotAssetFromBlob(
              file,
              file.name || "screenshot.png",
              method
            )
          )
        )
        addAssets(loaded)
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Could not load that image."
        )
      }
    },
    [addAssets]
  )

  const handleTriggerUpload = React.useCallback(() => {
    fileInputRef.current?.click()
  }, [])

  // Desktop app: screenshots from the macOS toolbar, menu bar icon or ⌥S
  React.useEffect(
    () =>
      onNativeCapture({
        onCaptured: async (blob) => {
          try {
            const timestamp = new Date()
              .toTimeString()
              .slice(0, 8)
              .replace(/:/g, "-")
            const asset = await createScreenshotAssetFromBlob(
              blob,
              `capture-${timestamp}.png`,
              "screen"
            )
            addAssets([asset])
          } catch {
            toast.error("Could not load that screenshot.")
          }
        },
        onError: (message) => toast.error(message),
      }),
    [addAssets]
  )

  // In the desktop app, capture uses the native macOS screenshot toolbar.
  const openCapture = React.useCallback(() => {
    if (isDesktopApp) {
      startNativeCapture().catch(() =>
        toast.error("Couldn't open the macOS screenshot tool.")
      )
    } else {
      setCaptureDialogOpen(true)
    }
  }, [])

  // Clipboard paste (Cmd/Ctrl + V) adds pasted screenshots
  React.useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return

      const pastedFiles: File[] = []
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile()
          if (file) pastedFiles.push(file)
        }
      }

      if (pastedFiles.length > 0) {
        e.preventDefault()
        await handleFilesInput(pastedFiles, "paste")
      }
    }

    window.addEventListener("paste", handlePaste)
    return () => window.removeEventListener("paste", handlePaste)
  }, [handleFilesInput])

  const handleSelectScreen = React.useCallback(
    (id: string) => {
      commitTransaction()
      const current = presentRef.current
      if (current.activeScreenId === id) return
      setPresent((prev) => ({ ...prev, activeScreenId: id }))
      setSelectedId(null)
    },
    [commitTransaction]
  )

  const performDeleteScreen = React.useCallback(
    (id: string) => {
      const current = presentRef.current
      const idx = current.screens.findIndex((s) => s.id === id)
      if (idx === -1) return

      const nextScreens = current.screens.filter((s) => s.id !== id)
      let nextActiveId = current.activeScreenId
      if (current.activeScreenId === id) {
        if (nextScreens.length === 0) {
          nextActiveId = null
        } else {
          const fallbackIdx = Math.min(idx, nextScreens.length - 1)
          nextActiveId = nextScreens[fallbackIdx].id
        }
      }

      commitSnapshot({
        ...current,
        activeScreenId: nextActiveId,
        screens: nextScreens,
      })
      setSelectedId(null)
      toast.success(
        nextScreens.length === 0
          ? "Image deleted — canvas reset"
          : "Removed screenshot"
      )
    },
    [commitSnapshot]
  )

  const handleRequestDeleteScreen = React.useCallback(
    (id: string) => {
      const target = presentRef.current.screens.find((s) => s.id === id)
      if (!target) return
      if (target.annotations.length > 0) {
        setPendingDeleteScreenId(id)
      } else {
        performDeleteScreen(id)
      }
    },
    [performDeleteScreen]
  )

  const handleResetCanvas = React.useCallback(() => {
    txBaselineRef.current = null
    commitSnapshot({ ...INITIAL_SNAPSHOT })
    setSelectedId(null)
    setActiveTool("rect")
    toast.success("Canvas reset")
  }, [commitSnapshot])

  const updateActiveScreenAnnotations = React.useCallback(
    (updater: (prev: Annotation[]) => Annotation[]) => {
      setPresent((prev) => {
        const targetId = prev.activeScreenId ?? prev.screens[0]?.id
        if (!targetId) return prev
        return {
          ...prev,
          screens: prev.screens.map((s) =>
            s.id === targetId ? { ...s, annotations: updater(s.annotations) } : s
          ),
        }
      })
    },
    []
  )

  const handleCreateAnnotation = React.useCallback(
    (newAnn: Annotation) => {
      const current = presentRef.current
      const targetId = current.activeScreenId ?? current.screens[0]?.id
      if (!targetId) return

      commitSnapshot({
        ...current,
        screens: current.screens.map((s) =>
          s.id === targetId
            ? {
                ...s,
                annotations: renumberAnnotations([...s.annotations, newAnn]),
              }
            : s
        ),
      })
      setSelectedId(newAnn.id)
      if (newAnn.type !== "text") {
        setFocusDescriptionRequest({ id: newAnn.id, nonce: Date.now() })
      }
    },
    [commitSnapshot]
  )

  const handleLiveUpdateAnnotation = React.useCallback(
    (updated: Annotation) => {
      updateActiveScreenAnnotations((anns) =>
        anns.map((a) => (a.id === updated.id ? updated : a))
      )
    },
    [updateActiveScreenAnnotations]
  )

  const handleCommitAnnotations = React.useCallback(
    (nextAnnotations: Annotation[], selectId?: string | null) => {
      const current = presentRef.current
      const targetId = current.activeScreenId ?? current.screens[0]?.id
      if (!targetId) return

      commitSnapshot({
        ...current,
        screens: current.screens.map((s) =>
          s.id === targetId
            ? { ...s, annotations: renumberAnnotations(nextAnnotations) }
            : s
        ),
      })
      if (selectId !== undefined) {
        setSelectedId(selectId)
      }
    },
    [commitSnapshot]
  )

  const handleDeleteAnnotation = React.useCallback(
    (id: string) => {
      const current = presentRef.current
      const targetId = current.activeScreenId ?? current.screens[0]?.id
      if (!targetId) return

      commitSnapshot({
        ...current,
        screens: current.screens.map((s) =>
          s.id === targetId
            ? {
                ...s,
                annotations: renumberAnnotations(
                  s.annotations.filter((a) => a.id !== id)
                ),
              }
            : s
        ),
      })
      setSelectedId((curr) => (curr === id ? null : curr))
    },
    [commitSnapshot]
  )

  const handleDuplicateAnnotation = React.useCallback(
    (id: string) => {
      const current = presentRef.current
      const targetId = current.activeScreenId ?? current.screens[0]?.id
      if (!targetId) return
      const activeSnap = current.screens.find((s) => s.id === targetId)
      const asset = assetsByIdRef.current[targetId]
      if (!activeSnap || !asset) return

      const target = activeSnap.annotations.find((a) => a.id === id)
      if (!target) return

      const dup = duplicateAnnotationHelper(
        target,
        activeSnap.annotations.length + 1,
        asset.width,
        asset.height
      )
      const nextAnnotations = renumberAnnotations([
        ...activeSnap.annotations,
        dup,
      ])
      commitSnapshot({
        ...current,
        screens: current.screens.map((s) =>
          s.id === targetId ? { ...s, annotations: nextAnnotations } : s
        ),
      })
      setSelectedId(dup.id)
      setFocusRequest({ id: dup.id, nonce: Date.now() })
    },
    [commitSnapshot]
  )

  const handleClearAllAnnotations = React.useCallback(() => {
    const current = presentRef.current
    const targetId = current.activeScreenId ?? current.screens[0]?.id
    if (!targetId) return
    const activeSnap = current.screens.find((s) => s.id === targetId)
    if (!activeSnap || activeSnap.annotations.length === 0) return

    commitSnapshot({
      ...current,
      screens: current.screens.map((s) =>
        s.id === targetId ? { ...s, annotations: [] } : s
      ),
    })
    setSelectedId(null)
    toast.success("Cleared annotations on this image")
  }, [commitSnapshot])

  const handleChangeStyle = React.useCallback(
    (patch: Partial<AnnotationStyle>) => {
      setStyle((prev) => {
        const next = { ...prev, ...patch }
        try {
          localStorage.setItem("pinpoint_style", JSON.stringify(next))
        } catch {
          // Ignore storage errors
        }
        return next
      })

      if (!selectedId) return
      const current = presentRef.current
      const targetId = current.activeScreenId ?? current.screens[0]?.id
      const activeSnap = current.screens.find((s) => s.id === targetId)
      const target = activeSnap?.annotations.find((a) => a.id === selectedId)
      if (!target) return

      beginTransaction()
      updateActiveScreenAnnotations((anns) =>
        anns.map((ann) => {
          if (ann.id !== selectedId) return ann
          return {
            ...ann,
            color: patch.color ?? ann.color,
            fillOpacity: patch.fillOpacity ?? ann.fillOpacity,
            strokeWidth:
              ann.type === "highlighter"
                ? (patch.highlighterWidth ?? ann.strokeWidth)
                : (patch.strokeWidth ?? ann.strokeWidth),
          }
        })
      )

      if (styleTimerRef.current) {
        window.clearTimeout(styleTimerRef.current)
      }
      styleTimerRef.current = window.setTimeout(() => {
        commitTransaction()
      }, 300)
    },
    [
      selectedId,
      beginTransaction,
      commitTransaction,
      updateActiveScreenAnnotations,
    ]
  )

  // Global keyboard shortcuts
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // The capture toolbar and download picker own the keyboard while open
      if (captureDialogOpen || downloadPickerOpen) return

      const mod = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()

      if (mod && key === "d") {
        if (activeAsset && selectedId) {
          e.preventDefault()
          handleDuplicateAnnotation(selectedId)
        }
        return
      }

      if (isEditableElement(e.target)) {
        if (e.key === "Escape" && e.target instanceof HTMLElement) {
          e.target.blur()
        }
        return
      }

      if (mod && key === "z") {
        e.preventDefault()
        if (e.shiftKey) {
          handleRedo()
        } else {
          handleUndo()
        }
        return
      }

      if ((e.ctrlKey && key === "y") || (mod && e.shiftKey && key === "y")) {
        e.preventDefault()
        handleRedo()
        return
      }

      // ⇧C opens the screen capture toolbar (macOS keeps ⌘⇧5 for itself)
      if (e.shiftKey && !mod && !e.altKey && key === "c") {
        e.preventDefault()
        openCapture()
        return
      }

      if (!activeAsset) return

      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedId) {
          e.preventDefault()
          handleDeleteAnnotation(selectedId)
        }
        return
      }

      if (e.key === "Escape") {
        e.preventDefault()
        if (activeTool !== "select") {
          setActiveTool("select")
        } else if (selectedId) {
          setSelectedId(null)
        }
        return
      }

      if (mod || e.altKey) return

      switch (key) {
        case "v":
          setActiveTool("select")
          break
        case "r":
          setActiveTool("rect")
          break
        case "c":
          setActiveTool("circle")
          break
        case "a":
          setActiveTool("arrow")
          break
        case "h":
          setActiveTool("highlighter")
          break
        case "t":
          setActiveTool("text")
          break
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [
    captureDialogOpen,
    downloadPickerOpen,
    openCapture,
    activeAsset,
    selectedId,
    activeTool,
    handleUndo,
    handleRedo,
    handleDuplicateAnnotation,
    handleDeleteAnnotation,
  ])

  const handleCopyInstructions = async () => {
    if (screens.length === 0) return
    // Mac app: copy the current screen as files (annotated.png +
    // instructions.md), so one paste brings both into any chat or agent.
    if (isDesktopApp && activeScreen) {
      try {
        const { renderAnnotatedPngBlob } = await import(
          "@/lib/renderAnnotatedImage"
        )
        const png = await renderAnnotatedPngBlob(
          activeScreen.asset,
          activeScreen.annotations
        )
        const markdown = buildFeedbackMarkdown(
          present.title,
          present.objective,
          [activeScreen],
          "files"
        )
        await copyFeedbackFiles(png, markdown)
        setJustCopied(true)
        toast.success("Copied annotated image and instructions")
        window.setTimeout(() => setJustCopied(false), 2000)
      } catch {
        toast.error("Could not copy. Try downloading the feedback instead.")
      }
      return
    }
    const markdown = buildFeedbackMarkdown(
      present.title,
      present.objective,
      screens,
      "clipboard"
    )
    try {
      await navigator.clipboard.writeText(markdown)
      setJustCopied(true)
      toast.success("Instructions copied — attach screenshots when sharing")
      window.setTimeout(() => setJustCopied(false), 2000)
    } catch {
      toast.error("Could not access clipboard. Try downloading the ZIP package.")
    }
  }

  const handleDownloadPackage = async (selectedScreens = screens) => {
    if (selectedScreens.length === 0) return
    setIsExporting(true)
    try {
      const filename = await downloadFeedbackZip(
        present.title,
        present.objective,
        selectedScreens
      )
      setDownloadPickerOpen(false)
      toast.success(`Downloaded ${filename}`)
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to build ZIP package."
      )
    } finally {
      setIsExporting(false)
    }
  }

  const handleDragEnter = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return
    e.preventDefault()
    dragCounterRef.current += 1
    setIsDragFileOver(true)
  }

  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return
    e.preventDefault()
  }

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return
    e.preventDefault()
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1)
    if (dragCounterRef.current === 0) {
      setIsDragFileOver(false)
    }
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    dragCounterRef.current = 0
    setIsDragFileOver(false)
    const droppedFiles = Array.from(e.dataTransfer.files ?? [])
    if (droppedFiles.length > 0) {
      await handleFilesInput(droppedFiles, "drop")
    }
  }

  const pendingDeleteScreen = pendingDeleteScreenId
    ? present.screens.find((s) => s.id === pendingDeleteScreenId) ?? null
    : null

  return (
    <TooltipProvider delayDuration={250}>
      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className="flex h-svh w-full flex-col overflow-hidden bg-background text-foreground"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={async (e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ""
            if (files.length > 0) {
              await handleFilesInput(files, "upload")
            }
          }}
        />

        {isDesktopApp && <AppTitleBar />}

        <TopToolbar
          asset={activeAsset}
          screenCount={screens.length}
          canUndo={past.length > 0}
          canRedo={future.length > 0}
          isExporting={isExporting}
          justCopied={justCopied}
          lastSavedAt={lastSavedAt}
          onOpenCapture={openCapture}
          onTriggerUpload={handleTriggerUpload}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onCopyInstructions={handleCopyInstructions}
          onDownloadPackage={() => {
            // Desktop app: choose which screenshots to include
            if (isDesktopApp && screens.length > 1) setDownloadPickerOpen(true)
            else void handleDownloadPackage()
          }}
        />

        {!activeScreen ? (
          <EmptyWorkspace
            onOpenCapture={openCapture}
            onTriggerUpload={handleTriggerUpload}
            isDragActive={isDragFileOver}
          />
        ) : (
          <main className="flex min-h-0 flex-1 overflow-hidden">
            <LeftToolbar
              activeTool={activeTool}
              style={style}
              disabled={!activeScreen}
              onSelectTool={setActiveTool}
              onChangeStyle={handleChangeStyle}
            />

            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              <ScreenStrip
                screens={screens}
                activeScreenId={activeScreen.id}
                onSelectScreen={handleSelectScreen}
                onAddImages={handleTriggerUpload}
                onDeleteScreen={handleRequestDeleteScreen}
                onResetCanvas={handleResetCanvas}
              />

              <AnnotationCanvas
                key={activeScreen.id}
                asset={activeScreen.asset}
                annotations={activeAnnotations}
                selectedId={selectedId}
                activeTool={activeTool}
                style={style}
                isDragFileOver={isDragFileOver}
                focusRequest={focusRequest}
                onSelectAnnotation={setSelectedId}
                onCreateAnnotation={handleCreateAnnotation}
                onBeginTransaction={beginTransaction}
                onLiveUpdateAnnotation={handleLiveUpdateAnnotation}
                onCommitTransaction={commitTransaction}
                onCommitAnnotations={handleCommitAnnotations}
                onDeleteAnnotation={handleDeleteAnnotation}
              />
            </div>

            <FeedbackSidebar
              title={present.title}
              objective={present.objective}
              screenName={activeScreen.name}
              screenNumber={activeScreenIndex + 1}
              screenCount={screens.length}
              annotations={activeAnnotations}
              selectedId={selectedId}
              focusDescriptionRequest={focusDescriptionRequest}
              onBeginTransaction={beginTransaction}
              onCommitTransaction={commitTransaction}
              onLiveChangeTitle={(title) =>
                setPresent((prev) => ({ ...prev, title }))
              }
              onLiveChangeObjective={(objective) =>
                setPresent((prev) => ({ ...prev, objective }))
              }
              onLiveChangeScreenName={(name) =>
                setPresent((prev) => ({
                  ...prev,
                  screens: prev.screens.map((s) =>
                    s.id === activeScreen.id ? { ...s, name } : s
                  ),
                }))
              }
              onLiveUpdateAnnotationField={(id, patch) =>
                updateActiveScreenAnnotations((anns) =>
                  anns.map((ann) => (ann.id === id ? { ...ann, ...patch } : ann))
                )
              }
              onSelectAnnotation={(id) => {
                setSelectedId(id)
                setFocusRequest({ id, nonce: Date.now() })
              }}
              onDuplicateAnnotation={handleDuplicateAnnotation}
              onDeleteAnnotation={handleDeleteAnnotation}
              onClearAll={handleClearAllAnnotations}
            />
          </main>
        )}

        {isDesktopApp && (
          <DownloadPicker
            open={downloadPickerOpen}
            onOpenChange={setDownloadPickerOpen}
            screens={screens}
            activeScreenId={present.activeScreenId}
            isExporting={isExporting}
            onDownload={(selected) => void handleDownloadPackage(selected)}
          />
        )}

        <CaptureToolbar
          open={captureDialogOpen}
          onClose={() => setCaptureDialogOpen(false)}
          onCaptured={(capturedAsset) => addAssets([capturedAsset])}
        />

        {/* Confirmation when deleting a screenshot that already has annotations */}
        <AlertDialog
          open={pendingDeleteScreen !== null}
          onOpenChange={(open) => {
            if (!open) setPendingDeleteScreenId(null)
          }}
        >
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this screenshot?</AlertDialogTitle>
              <AlertDialogDescription>
                {pendingDeleteScreen
                  ? `"${pendingDeleteScreen.name}" has ${pendingDeleteScreen.annotations.length} ${pendingDeleteScreen.annotations.length === 1 ? "annotation" : "annotations"}. Deleting it removes those annotations from the workspace (you can still undo with ⌘Z).`
                  : ""}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel
                onClick={() => setPendingDeleteScreenId(null)}
              >
                Keep Image
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => {
                  if (pendingDeleteScreenId) {
                    performDeleteScreen(pendingDeleteScreenId)
                    setPendingDeleteScreenId(null)
                  }
                }}
              >
                Delete Image
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Toaster position="bottom-right" />
      </div>
    </TooltipProvider>
  )
}

export default App
