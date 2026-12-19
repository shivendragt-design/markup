import type { StoredDraft } from "@/types/annotation"

const DB_NAME = "pinpoint_feedback_db"
const DB_VERSION = 1
const STORE_NAME = "drafts"
const DRAFT_KEY = "current"

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this browser."))
      return
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () =>
      reject(request.error ?? new Error("Failed to open local storage."))
  })
}

export async function saveDraft(
  draft: Omit<StoredDraft, "id" | "updatedAt">
): Promise<void> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite")
    const store = tx.objectStore(STORE_NAME)
    const record: StoredDraft = {
      ...draft,
      id: DRAFT_KEY,
      updatedAt: Date.now(),
    }
    store.put(record)
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error ?? new Error("Failed to save local draft."))
    }
  })
}

export async function loadDraft(): Promise<StoredDraft | null> {
  try {
    const db = await openDatabase()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly")
      const store = tx.objectStore(STORE_NAME)
      const request = store.get(DRAFT_KEY)
      request.onsuccess = () => {
        db.close()
        resolve((request.result as StoredDraft | undefined) ?? null)
      }
      request.onerror = () => {
        db.close()
        reject(request.error ?? new Error("Failed to load local draft."))
      }
    })
  } catch {
    return null
  }
}

export async function clearDraft(): Promise<void> {
  try {
    const db = await openDatabase()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite")
      const store = tx.objectStore(STORE_NAME)
      store.delete(DRAFT_KEY)
      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onerror = () => {
        db.close()
        reject(tx.error ?? new Error("Failed to clear local draft."))
      }
    })
  } catch {
    // Ignore cleanup failures
  }
}
