// What the log says about a failed 1min call: enough to find the cause on the
// server, and never a key, a signed address or a word of the question.
import { describe, expect, it } from "vitest"
import {
  download,
  drawn,
  KID,
  newDrawing,
  newMessage,
  setup,
  sse,
  textFrame,
} from "./fakes.ts"

const question = "Нацртај ми пса"

/** The one log line of a failed call. */
async function logOf(
  reply: NonNullable<Parameters<typeof setup>[0]>,
  body: unknown,
  key?: string
) {
  const test = setup(reply)
  if (key !== undefined) test.store.keys.set(KID.id, key)
  const events = await test.chat(body)
  expect(events.at(-1)?.event).toBe("error")
  expect(test.logs).toHaveLength(1)
  expect(test.logs[0]).not.toContain(question)
  expect(JSON.stringify(events)).not.toContain("content-type")
  return test.logs[0]
}

const cloudflare = () =>
  new Response("<title>Just a moment...</title>", {
    status: 403,
    headers: {
      "Content-Type": "text/html; charset=UTF-8",
      "cf-mitigated": "challenge",
      "cf-ray": "a61f19b6ea9796e0-BEG",
    },
  })

describe.each([
  ["write", "gpt-5.4-mini", newMessage(question)],
  ["draw", "gpt-image-2.5-flare", newDrawing(question)],
])("the log of a failed %s", (mode, model, body) => {
  it("names the profile, the mode, the model, the status and the code", async () => {
    // 1min can quote the prompt in its message.
    const refused = () =>
      Response.json(
        {
          error: {
            message: `Rejected: ${question}`,
            type: "authentication_error",
            code: "invalid_api_key",
          },
        },
        { status: 401 }
      )

    const line = await logOf([refused], body)

    expect(line).toContain(`profile ${KID.id}: ${mode} ${model} failed after`)
    expect(line).toContain("HTTP 401")
    expect(line).toContain("(invalid_api_key)")
    expect(line).toContain("type=authentication_error")
  })

  it("shows a call blocked in front of 1min", async () => {
    const line = await logOf([cloudflare], body)

    expect(line).toContain("HTTP 403")
    expect(line).toContain("content-type=text/html cf-mitigated=challenge")
    expect(line).toContain("cf-ray=a61f19b6ea9796e0-BEG")
    expect(line).not.toContain("Just a moment")
  })

  it("says why 1min could not be reached, without addresses", async () => {
    const down = () => {
      throw new TypeError(
        "error sending request for url (https://api.1min.ai/x?k=key-kid): dns error"
      )
    }

    const line = await logOf([down], body)

    expect(line).toContain("1min could not be reached [TypeError: ")
    expect(line).toContain("(<url>): dns error")
    expect(line).not.toContain("key-kid")
  })

  it("points at a key that cannot be sent, without quoting it", async () => {
    const rejected = () => {
      throw new TypeError('Invalid header value: "Bearer sk-\u2026secret"')
    }

    const line = await logOf([rejected], body, "sk-\u2026secret")

    expect(line).toContain("the stored key has characters that cannot be sent")
    expect(line).not.toContain("secret")
  })
})

describe("the log of a reply in an unexpected shape", () => {
  it("lists the fields of a picture record, not their values", async () => {
    const renamed = () =>
      Response.json({
        aiRecord: { status: "SUCCESS", resultUrl: "https://x.test/a b" },
      })

    const line = await logOf([renamed], newDrawing(question))

    expect(line).toContain("record=SUCCESS")
    expect(line).toContain("fields=aiRecord record-fields=status/resultUrl")
    expect(line).not.toContain("x.test")
  })

  it("gives the type of a reply that is not a stream", async () => {
    const page = () =>
      new Response(`<p>${question}</p>`, {
        headers: { "Content-Type": "text/html" },
      })

    const line = await logOf([page], newMessage(question))

    expect(line).toContain("ended without [DONE] [content-type=text/html]")
  })

  it("counts the tokens of an empty answer", async () => {
    const empty = () =>
      sse([
        textFrame(""),
        'data: {"choices":[],"usage":{"prompt_tokens":400,"completion_tokens":800}}\n\n',
        "data: [DONE]\n\n",
      ])

    const line = await logOf([empty], newMessage(question))

    expect(line).toContain("empty answer, 800 output tokens")
  })

  it("names a failed download without its signed address", async () => {
    const broken = () => {
      throw new TypeError("error sending request for url (https://x?sig=s)")
    }

    const line = await logOf([drawn(), broken], newDrawing(question))

    expect(line).toContain("The picture could not be downloaded [TypeError]")
    expect(line).not.toContain("sig=")
  })

  it("gives the type of a download that is no picture", async () => {
    const line = await logOf(
      [drawn(), download(new TextEncoder().encode("<html>"))],
      newDrawing(question)
    )

    expect(line).toContain("The picture is not a WebP file")
  })
})
