import type { CaptureMethod, ScreenshotAsset } from "@/types/annotation"

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result)
      } else {
        reject(new Error("Could not read image data."))
      }
    }
    reader.onerror = () => reject(new Error("Failed to read image file."))
    reader.readAsDataURL(blob)
  })
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error("Failed to decode screenshot image."))
    img.src = src
  })
}

export async function createScreenshotAssetFromBlob(
  blob: Blob,
  name: string,
  captureMethod: CaptureMethod
): Promise<ScreenshotAsset> {
  const dataUrl = await blobToDataUrl(blob)
  const img = await loadImageElement(dataUrl)

  return {
    blob,
    dataUrl,
    width: img.naturalWidth,
    height: img.naturalHeight,
    name,
    captureMethod,
  }
}

export async function convertAssetToPngBlob(
  asset: ScreenshotAsset
): Promise<Blob> {
  if (asset.blob.type === "image/png") {
    return asset.blob
  }

  const img = await loadImageElement(asset.dataUrl)
  const canvas = document.createElement("canvas")
  canvas.width = asset.width
  canvas.height = asset.height
  const ctx = canvas.getContext("2d")
  if (!ctx) {
    throw new Error("Canvas rendering context is unavailable.")
  }
  ctx.drawImage(img, 0, 0, asset.width, asset.height)

  return new Promise((resolve, reject) => {
    canvas.toBlob((pngBlob) => {
      if (pngBlob) {
        resolve(pngBlob)
      } else {
        reject(new Error("Failed to encode PNG screenshot."))
      }
    }, "image/png")
  })
}
