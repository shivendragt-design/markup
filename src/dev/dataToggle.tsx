/**
 * DEV ONLY — break-ui data toggle for the Mac app.
 * Loaded from main.tsx only when import.meta.env.DEV && isDesktopApp, so it never
 * ships in a build and never touches drafts on the website origin.
 * ?data=demo | worst | empty | one | huge  seeds the IndexedDB draft before the app loads.
 */
import { createRoot } from "react-dom/client"

import { saveDraft } from "@/lib/storage"
import type {
  Annotation,
  AnnotationType,
  StoredScreenRecord,
} from "@/types/annotation"

const STATES = ["demo", "worst", "empty", "one", "huge"] as const
type DataState = (typeof STATES)[number]
const LABELS: Record<DataState, string> = {
  demo: "Demo",
  worst: "Worst case",
  empty: "Empty",
  one: "One",
  huge: "120 items",
}

async function image(w: number, h: number, tint: string): Promise<Blob> {
  const c = new OffscreenCanvas(w, h)
  const x = c.getContext("2d")!
  x.fillStyle = tint
  x.fillRect(0, 0, w, h)
  x.fillStyle = "rgba(0,0,0,0.25)"
  x.fillRect(w * 0.08, h * 0.1, w * 0.3, h * 0.08)
  return c.convertToBlob({ type: "image/png" })
}

let seq = 0
function ann(
  type: AnnotationType,
  number: number,
  label: string,
  description: string,
  box: { x: number; y: number; w: number; h: number },
  color = "#EF4444"
): Annotation {
  const base = {
    id: `dev-${++seq}`,
    number,
    type,
    label,
    description,
    color,
    strokeWidth: 3,
    fillOpacity: 0.12,
    createdAt: Date.now(),
  }
  if (type === "arrow")
    return { ...base, type, x1: box.x, y1: box.y, x2: box.x + box.w, y2: box.y + box.h }
  if (type === "text")
    return { ...base, type, x: box.x, y: box.y, text: label, fontSize: 18 }
  if (type === "highlighter")
    return {
      ...base,
      type,
      points: [
        { x: box.x, y: box.y },
        { x: box.x + box.w, y: box.y + box.h },
      ],
    }
  return { ...base, type, x: box.x, y: box.y, width: box.w, height: box.h }
}

async function screen(
  id: string,
  name: string,
  w: number,
  h: number,
  annotations: Annotation[],
  tint = "#e9ecf2"
): Promise<StoredScreenRecord> {
  return {
    id,
    name,
    annotations,
    imageBlob: await image(w, h, tint),
    imageWidth: w,
    imageHeight: h,
    imageName: `${name}.png`,
    captureMethod: "upload",
  }
}

async function build(state: DataState) {
  const b = { x: 120, y: 90, w: 320, h: 60 }
  switch (state) {
    case "empty":
      return { title: "", objective: "", screens: [] }
    case "one":
      return {
        title: "UI Feedback",
        objective: "",
        screens: [
          await screen("s1", "Checkout page", 1200, 800, [
            ann("rect", 1, "Area 01", "Make this button larger", b),
          ]),
        ],
      }
    case "demo":
      return {
        title: "Checkout polish",
        objective: "Tighten the checkout header",
        screens: [
          await screen("s1", "Checkout page", 1200, 800, [
            ann("rect", 1, "Pay button", "Make this button larger", b),
            ann("circle", 2, "Logo", "Swap for the new logo", { x: 700, y: 300, w: 120, h: 120 }, "#2563EB"),
          ]),
          await screen("s2", "Settings", 1200, 800, []),
        ],
      }
    case "huge": {
      const list = Array.from({ length: 120 }, (_, i) =>
        ann(
          (["rect", "circle", "arrow", "highlighter", "text"] as const)[i % 5],
          i + 1,
          `Item ${i + 1}`,
          i % 3 ? "" : "Align with the grid",
          { x: 20 + ((i * 37) % 1000), y: 20 + ((i * 53) % 700), w: 80, h: 40 }
        )
      )
      const screens = await Promise.all(
        Array.from({ length: 24 }, (_, i) =>
          screen(`s${i}`, `Screen ${i + 1}`, 1200, 800, i === 0 ? list : [])
        )
      )
      return { title: "Full app audit", objective: "", screens }
    }
    case "worst":
      return {
        title:
          "Q4 Checkout & Onboarding Redesign — Accessibility, Localization (de-DE, vi-VN) and Mobile Parity Review",
        objective:
          "Pass every numbered change to the agent; keep existing analytics events (checkout_started, payment_method_selected) intact.",
        screens: [
          await screen(
            "s1",
            "Screenshot 2026-12-17 at 11.42.07 PM — Zahlungsübersicht (Bestätigung)",
            5120,
            2880,
            [
              ann(
                "rect",
                1,
                "Primary CTA „Jetzt kostenpflichtig bestellen“ (Checkout Step 3 of 4)",
                "The button should read exactly as legal requires. Also see https://northwind-industries-holdings.example.com/design-system/components/buttons/primary-call-to-action?variant=destructive&state=disabled#accessibility-guidelines for the contrast rules.\n\n- bigger\n- bolder\n- more padding",
                { x: 400, y: 300, w: 1200, h: 220 }
              ),
              ann("arrow", 2, "", "", { x: 2000, y: 900, w: 400, h: 300 }, "#2563EB"),
              ann("circle", 3, "Jo", "Đặt lại mật khẩu — chữ bị cắt ở trên? Ừ.", { x: 3000, y: 1200, w: 300, h: 300 }, "#D97706"),
              ann("text", 4, "bartholomew.fitzgerald@northwind-industries-holdings.example.com", "Contact for copy sign-off", { x: 3400, y: 200, w: 0, h: 0 }, "#7C3AED"),
              ann("highlighter", 5, "🧾 Receipt totals", "Use tabular figures: 1.284,00 € vs 999,99 €", { x: 300, y: 2400, w: 2000, h: 0 }, "#059669"),
              ann("rect", 104, "Item 104 (after many deletions)", "Number badge over 99", { x: 4200, y: 2200, w: 500, h: 300 }, "#18181B"),
            ]
          ),
          await screen("s2", "A", 64, 48, [], "#f4e3d3"),
          await screen(
            "s3",
            "onboarding_step_2_v12_FINAL_final-reviewed-by-legal-and-brand_2026-12-17",
            390,
            2532,
            [ann("rect", 1, "Mobile header", "", { x: 20, y: 40, w: 350, h: 80 })],
            "#dfe7f5"
          ),
          ...(await Promise.all(
            Array.from({ length: 9 }, (_, i) =>
              screen(`x${i}`, `Settings › Notifications › Variant ${i + 1}`, 1440, 900, [])
            )
          )),
        ],
      }
  }
}

function Toggle({ current }: { current: DataState | null }) {
  return (
    <div
      style={{
        position: "fixed",
        bottom: 12,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 2147483647,
        display: "flex",
        gap: 2,
        padding: 3,
        borderRadius: 999,
        background: "#d4d4d4",
        font: "12px -apple-system, system-ui, sans-serif",
        boxShadow: "0 1px 4px rgba(0,0,0,.25)",
      }}
    >
      {STATES.map((s) => (
        <a
          key={s}
          href={`?data=${s}`}
          style={{
            padding: "4px 10px",
            borderRadius: 999,
            color: "#111",
            textDecoration: "none",
            background: s === current ? "#fff" : "transparent",
          }}
        >
          {LABELS[s]}
        </a>
      ))}
    </div>
  )
}

/** Seeds the draft for ?data=… (once per selection), then mounts the toggle. */
export async function setupDataToggle() {
  const param = new URLSearchParams(location.search).get("data")
  const current = STATES.includes(param as DataState) ? (param as DataState) : null
  if (current && sessionStorage.getItem("dev.data.seeded") !== current) {
    const d = await build(current)
    await saveDraft({ ...d, activeScreenId: d.screens[0]?.id ?? null })
    sessionStorage.setItem("dev.data.seeded", current)
  }
  const host = document.createElement("div")
  document.body.appendChild(host)
  createRoot(host).render(<Toggle current={current} />)
}
