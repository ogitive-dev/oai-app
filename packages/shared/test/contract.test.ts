import { describe, expect, it } from "vitest"
import { formatSseEvent } from "../src/index.ts"

describe("formatSseEvent", () => {
  it("writes the event name, one data line and a blank line", () => {
    expect(
      formatSseEvent({
        event: "meta",
        data: { thread_id: "t", user_message_id: "u", message_id: "a" },
      })
    ).toBe(
      'event: meta\ndata: {"thread_id":"t","user_message_id":"u","message_id":"a"}\n\n'
    )
  })

  it("keeps text with line breaks on a single data line", () => {
    const text = "Први ред\r\n\nTürkçe"
    const wire = formatSseEvent({ event: "delta", data: { text } })

    const lines = wire.split(/\r\n|\r|\n/)
    expect(lines).toHaveLength(4)
    expect(JSON.parse(lines[1].slice("data: ".length))).toEqual({ text })
  })
})
