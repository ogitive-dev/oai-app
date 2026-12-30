import type { ChatMode, RequestStrength } from "@oai/shared"
import { useState } from "react"

/**
 * The unsent message and the choices beside it. Held by the shell, so they are
 * still there after another screen; gone with it, at sign-out too.
 */
export function useCompose() {
  const [draft, setDraft] = useState("")
  const [mode, setMode] = useState<ChatMode>("write")
  // Kept until the app is closed. A child cannot change it, so it never sends
  // "power", the one strength the server refuses a child. A fixed strength
  // (V06) is the server's to apply, whatever is sent.
  const [strength, setStrength] = useState<RequestStrength>("normal")
  return { draft, setDraft, mode, setMode, strength, setStrength }
}

export type Compose = ReturnType<typeof useCompose>
