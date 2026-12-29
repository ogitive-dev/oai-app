import {
  CHAT_FUNCTION_PATH,
  formatSseEvent,
  type ChatRequest,
} from "@oai/shared"
import { describe, expect, it } from "vitest"

describe("the shared API contract", () => {
  it("resolves from the web app", () => {
    const request: ChatRequest = {
      thread_id: null,
      mode: "write",
      strength: "normal",
      message: "Ćao",
    }

    expect(CHAT_FUNCTION_PATH).toBe("/functions/v1/oai-chat")
    expect(
      formatSseEvent({ event: "delta", data: { text: request.message } })
    ).toBe('event: delta\ndata: {"text":"Ćao"}\n\n')
  })
})
