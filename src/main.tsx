import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import App from "./App.tsx"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { isDesktopApp } from "@/lib/desktop"

async function start() {
  // DEV ONLY (Mac app mode): break-ui data toggle, ?data=demo|worst|empty|one|huge
  if (import.meta.env.DEV && isDesktopApp) {
    const { setupDataToggle } = await import("./dev/dataToggle")
    await setupDataToggle()
  }

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ThemeProvider defaultTheme="dark">
        <App />
      </ThemeProvider>
    </StrictMode>
  )
}

void start()
