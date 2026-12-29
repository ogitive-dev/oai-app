import { useState } from "react"

/** Runs the action of a modal: it closes on success and stays on a failure. */
export function useModalAction(onClose: () => void) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle")

  return {
    busy: state === "busy",
    failed: state === "failed",
    run(action: () => Promise<void>) {
      setState("busy")
      action().then(onClose, () => setState("failed"))
    },
    /** Nothing closes the modal while the action runs. */
    onOpenChange(open: boolean) {
      if (!open && state !== "busy") onClose()
    },
  }
}
