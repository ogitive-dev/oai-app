import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import {
  CHAT_FUNCTION_PATH,
  formatSseEvent,
  MAX_MESSAGE_LENGTH,
  type ChatRequest,
} from "@oai/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import App from "../App.tsx"
import { createOaiClient } from "../lib/supabase.ts"
import { formatDay } from "../i18n/date.ts"
import { createMockChatFetch, MOCK_QUOTA } from "../mocks/oai-chat.ts"
import {
  createMockSupabaseFetch,
  MOCK_PASSWORD,
  MOCK_SUPABASE_CONFIG,
  mockAccounts,
  mockThreads,
} from "../mocks/supabase.ts"
import { nextRenewal } from "../quota/renewal.ts"
import { CUT_SHORT_DELAY_MS } from "../quota/useQuota.ts"
import { listMessages } from "./api.ts"
import { suggestionsFor } from "./suggestions.ts"

const RENEWS = formatDay("sr-Latn", MOCK_QUOTA.renews_on)

// What jsdom does not have.
beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
  Element.prototype.scrollIntoView = () => {}
  URL.createObjectURL = () => "blob:picture"
  URL.revokeObjectURL = () => {}
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  document.documentElement.className = ""
  vi.unstubAllGlobals()
})

type Respond = (
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  server: typeof fetch
) => Promise<Response> | null

/** The app over the mock; `respond` answers the calls to oai-chat instead. */
async function start(
  email = "luka@example.test",
  respond?: Respond,
  /** Called for every read of the quota; an answer replaces the mock's. */
  onRead?: () => Response | void,
  accounts = mockAccounts()
) {
  const threads = mockThreads()
  const server = createMockSupabaseFetch({ accounts, threads })
  const requests: ChatRequest[] = []
  const send: typeof fetch = (input, init) => {
    if (String(input).endsWith(CHAT_FUNCTION_PATH) && init?.method !== "POST") {
      const answered = onRead?.()
      if (answered) return Promise.resolve(answered)
    }
    // The quota is read with a GET; the questions are the POSTs.
    if (String(input).endsWith(CHAT_FUNCTION_PATH) && init?.method === "POST") {
      requests.push(JSON.parse(String(init.body)))
      const answered = respond?.(input, init, server)
      if (answered) return answered
    }
    return server(input, init)
  }
  const client = createOaiClient(MOCK_SUPABASE_CONFIG, send)!
  render(
    <App
      client={client}
      chat={{
        supabaseUrl: MOCK_SUPABASE_CONFIG.url,
        anonKey: MOCK_SUPABASE_CONFIG.anonKey,
        fetch: send,
      }}
    />
  )
  fireEvent.change(await screen.findByLabelText("Email"), {
    target: { value: email },
  })
  fireEvent.change(screen.getByLabelText("Lozinka"), {
    target: { value: MOCK_PASSWORD },
  })
  fireEvent.click(screen.getByRole("button", { name: "Uđi" }))
  await screen.findByRole("textbox", { name: /…$/ })
  return { accounts, threads, requests, client }
}

const input = () =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: /…$/ })
const button = (name: string) => screen.findByRole("button", { name })
const noButton = (name: string) => screen.queryByRole("button", { name })

function ask(text: string) {
  fireEvent.change(input(), { target: { value: text } })
  fireEvent.keyDown(input(), { key: "Enter" })
}

const END = /zašto neki vulkani eksplodiraju/

/** Answers with `meta` and one piece of text, and then nothing. */
const hang: Respond = (input, init) =>
  createMockChatFetch({ scenario: "hang" })(input, init)

describe("chat", () => {
  it("streams the answer of a new conversation and lists it", async () => {
    const { threads, requests } = await start()
    ask("  Zašto pada kiša?  ")

    await screen.findByText(END)
    expect(screen.getByText("Zašto pada kiša?")).toBeTruthy()
    // Markdown, not its source.
    expect(screen.getByText("magma").tagName).toBe("STRONG")
    expect(requests).toEqual([
      {
        thread_id: null,
        mode: "write",
        strength: "normal",
        message: "Zašto pada kiša?",
      },
    ])
    // Named after the first answer, under "today" and in the header of a child.
    await button("Zašto pada kiša?")
    expect(screen.getByRole("banner").textContent).toBe("Zašto pada kiša?")
    expect(threads.at(-1)!.messages!.map((m) => m.status)).toEqual([
      "complete",
      "complete",
    ])
    expect(await button("Kopiraj")).toBeTruthy()
    expect(
      screen.getByRole("button", { name: "Pročitaj mi, uskoro" })
    ).toHaveProperty("disabled", true)
    expect(input().value).toBe("")

    ask("Još nešto")
    await vi.waitFor(() => expect(requests).toHaveLength(2))
    expect(requests[1].thread_id).toBe(threads.at(-1)!.id)
  })

  it("sends with Enter only, not with Shift+Enter or when empty", async () => {
    const { requests } = await start()
    expect(await button("Pošalji")).toHaveProperty("disabled", true)
    expect(input().maxLength).toBe(MAX_MESSAGE_LENGTH)
    ask("   ")
    fireEvent.change(input(), { target: { value: "Dva reda" } })
    fireEvent.keyDown(input(), { key: "Enter", shiftKey: true })

    expect(requests).toEqual([])
    fireEvent.click(await button("Pošalji"))
    await screen.findByText(END)
    expect(requests).toHaveLength(1)
  })

  it("shows the wait, then stops a running answer", async () => {
    await start("luka@example.test", (_input, init) => {
      const encoder = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              formatSseEvent({
                event: "meta",
                data: {
                  thread_id: "t1",
                  user_message_id: "q1",
                  message_id: "a1",
                },
              })
            )
          )
          init!.signal!.addEventListener("abort", () =>
            controller.error(new DOMException("Aborted", "AbortError"))
          )
          setTimeout(() => {
            controller.enqueue(
              encoder.encode(
                formatSseEvent({ event: "delta", data: { text: "Pola " } })
              )
            )
          }, 50)
        },
      })
      return Promise.resolve(new Response(body))
    })
    ask("Pitanje")

    expect(await screen.findByText("Razmišljam…")).toBeTruthy()
    await screen.findByText("Pola")
    fireEvent.click(await button("Stani"))

    await screen.findByText("Zaustavljeno")
    expect(screen.getByText("Pola")).toBeTruthy()
    expect(screen.queryByRole("alert")).toBeNull()
    expect(noButton("Stani")).toBeNull()
    expect(await button("Pošalji")).toBeTruthy()
  })

  it("gives the text back when stopped before the server has it", async () => {
    await start("luka@example.test", (_input, init) => {
      return new Promise((_resolve, reject) => {
        init!.signal!.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError"))
        )
      })
    })
    ask("Pitanje")
    fireEvent.click(await button("Stani"))

    await vi.waitFor(() => expect(input().value).toBe("Pitanje"))
    await screen.findByRole("heading", { name: "Ćao, Luka!" })
  })

  it("keeps an answer coming while another conversation is open", async () => {
    await start("luka@example.test", hang)
    ask("Pitanje")
    await screen.findByText("Nebo je plavo jer se")

    fireEvent.click(await button("Kviz o fudbalu"))
    await screen.findByText("Evo šta znam o tome.")
    expect(noButton("Stani")).toBeNull()

    fireEvent.click(screen.getAllByText("Novi razgovor")[0])
    await screen.findByRole("heading", { name: "Ćao, Luka!" })
  })

  it("does not blame the connection for a failure of the server", async () => {
    await start()
    ask("#greska")

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).not.toContain("Veza je pukla")
    expect(alert.textContent).toContain("Odgovor nije stigao do kraja.")
    expect(within(alert).getByRole("button")).toHaveProperty(
      "textContent",
      "Pokušaj ponovo"
    )
  })

  it.each([
    [
      "luka@example.test",
      "Na ovo ne mogu da odgovorim. Ako te nešto muči, reci mami ili tati.",
    ],
    [
      "admin@example.test",
      "Na ovo ne mogu da odgovorim. Probaj da pitaš drugačije.",
    ],
  ])("tells %s a refused question, without a retry", async (email, text) => {
    await start(email)
    ask("#odbijeno")

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe(text)
    expect(within(alert).queryByRole("button")).toBeNull()
  })

  it("answers a saved question again after a failure", async () => {
    const { threads, requests } = await start()
    ask("#prekid")

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("Veza je pukla")
    expect(alert.textContent).toContain("Odgovor nije stigao do kraja.")
    // What did arrive stays.
    expect(screen.getByText("Duboko ispod")).toBeTruthy()

    fireEvent.click(
      within(alert).getByRole("button", { name: "Pokušaj ponovo" })
    )
    await screen.findByText(END)
    const saved = threads.at(-1)!
    expect(requests[1]).toMatchObject({
      thread_id: saved.id,
      retry_message_id: saved.messages![0].id,
    })
    expect(requests[1].message).toBeUndefined()
    // The earlier try is gone, here and on the server.
    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.queryByText("Duboko ispod")).toBeNull()
    expect(saved.messages!.map((m) => m.status)).toEqual([
      "complete",
      "complete",
    ])
  })

  it("shows a cut-short answer of an earlier visit and retries it", async () => {
    const { requests } = await start()
    fireEvent.click(await button("Razlomci na primeru pice"))

    const alert = await screen.findByRole("alert")
    expect(screen.getByText(/Zamisli picu/)).toBeTruthy()
    fireEvent.click(
      within(alert).getByRole("button", { name: "Pokušaj ponovo" })
    )

    await screen.findByText(END)
    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.queryByText(/Zamisli picu/)).toBeNull()
    expect(requests[0].retry_message_id).toMatch(/-q$/)
  })

  it("sends a question that never arrived once, as a new one", async () => {
    let down = true
    const { threads, requests } = await start("luka@example.test", () =>
      down ? Promise.reject(new TypeError("Failed to fetch")) : null
    )
    const before = threads.length
    ask("Pitanje")
    const alert = await screen.findByRole("alert")
    down = false
    fireEvent.click(
      within(alert).getByRole("button", { name: "Pokušaj ponovo" })
    )

    await screen.findByText(END)
    expect(requests[1]).toMatchObject({ thread_id: null, message: "Pitanje" })
    expect(screen.getAllByText("Pitanje", { selector: "div" })).toHaveLength(1)
    expect(threads).toHaveLength(before + 1)
  })

  it("does not pay twice for a question that did arrive", async () => {
    let lost = true
    const { threads, requests } = await start(
      "luka@example.test",
      (input, init, server) => {
        if (!lost) return null
        lost = false
        // The server saves it all, but nothing gets back to the app.
        return server(input, init)
          .then((response) => response.text())
          .then(() => Promise.reject(new TypeError("Failed to fetch")))
      }
    )
    const before = threads.length
    ask("Pitanje")
    const alert = await screen.findByRole("alert")
    fireEvent.click(
      within(alert).getByRole("button", { name: "Pokušaj ponovo" })
    )

    await screen.findByText(END)
    expect(screen.queryByRole("alert")).toBeNull()
    expect(requests).toHaveLength(1)
    expect(threads).toHaveLength(before + 1)
  })

  it("puts a refused message back into the composer", async () => {
    await start("luka@example.test", () =>
      Promise.resolve(
        Response.json({ code: "BAD_REQUEST", message: "no" }, { status: 400 })
      )
    )
    ask("Pitanje")

    const alert = await screen.findByRole("alert")
    expect(within(alert).queryByRole("button")).toBeNull()
    await vi.waitFor(() => expect(input().value).toBe("Pitanje"))
  })

  it("keeps the earlier messages when a refused one is sent again", async () => {
    let refuse = false
    await start("luka@example.test", () =>
      refuse
        ? Promise.resolve(
            Response.json(
              { code: "BAD_REQUEST", message: "no" },
              { status: 400 }
            )
          )
        : null
    )
    ask("Prvo")
    await screen.findByText(END)
    refuse = true
    ask("Drugo")
    await screen.findByRole("alert")
    refuse = false
    ask("Drugo")

    await vi.waitFor(() => expect(screen.getAllByText(END)).toHaveLength(2))
    expect(screen.getByText("Prvo", { selector: "div" })).toBeTruthy()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("drops a question that never arrived when another one is sent", async () => {
    let down = true
    await start("luka@example.test", () =>
      down ? Promise.reject(new TypeError("Failed to fetch")) : null
    )
    ask("Prvo")
    await screen.findByRole("alert")
    down = false
    ask("Drugo")

    await screen.findByText(END)
    expect(screen.queryByText("Prvo", { selector: "div" })).toBeNull()
  })

  it("shows the no access screen to a profile that was turned off", async () => {
    const { accounts } = await start()
    accounts.find((a) => a.email === "luka@example.test")!.active = false
    ask("Pitanje")

    await screen.findByRole("heading", { name: "Nemaš pristup" })
  })

  it("says that the limit is used up, without an empty answer", async () => {
    await start()
    ask("#limit")

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe(
      `Ovog meseca smo potrošili svePonovo radi ${RENEWS}. Obrati se osobi koja vodi aplikaciju.`
    )
    expect(screen.queryByRole("button", { name: "Kopiraj" })).toBeNull()
    expect(noButton("Pokušaj ponovo")).toBeNull()
  })

  it("shows the history and offers to read it again", async () => {
    let down = true
    const accounts = mockAccounts()
    const server = createMockSupabaseFetch({ accounts })
    const client = createOaiClient(MOCK_SUPABASE_CONFIG, (input, init) =>
      down && String(input).includes("/rest/v1/messages")
        ? Promise.resolve(Response.json({ message: "boom" }, { status: 400 }))
        : server(input, init)
    )!
    render(<App client={client} chat={null} />)
    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "luka@example.test" },
    })
    fireEvent.change(screen.getByLabelText("Lozinka"), {
      target: { value: MOCK_PASSWORD },
    })
    fireEvent.click(screen.getByRole("button", { name: "Uđi" }))
    fireEvent.click(await button("Kako rade vulkani"))

    const retry = await button("Pokušaj ponovo")
    expect(await button("Pošalji")).toHaveProperty("disabled", true)
    down = false
    fireEvent.click(retry)
    await screen.findByText(END)
  })

  it("shows a saved picture", async () => {
    await start()
    fireEvent.click(await button("Robot košarkaš"))

    const picture = await screen.findByRole("img", { name: "Robot košarkaš" })
    expect(picture.getAttribute("src")).toBe("blob:picture")
  })

  it("never loads a picture that an answer points to", async () => {
    await start("luka@example.test", (input, init) =>
      createMockChatFetch({
        answer: [
          "![spy](https://example.test/pixel.png) [link](https://a.test)",
        ],
      })(input, init)
    )
    ask("Pitanje")

    const link = await screen.findByRole("link", { name: "link" })
    expect(link.getAttribute("rel")).toBe("noopener noreferrer")
    expect(screen.queryByRole("img", { name: "spy" })).toBeNull()
    expect(document.querySelector('img[src*="pixel"]')).toBeNull()
  })
})

describe("suggestions", () => {
  it.each([
    ["6-8", "suggest.young.sky"],
    ["9-12", "suggest.kid.fractions"],
    ["13-17", "suggest.teen.explain"],
    [null, "suggest.kid.fractions"],
  ] as const)("offers the set of age group %s", (age_group, key) => {
    const kid = { ...mockAccounts()[0], role: "kid" as const, age_group }
    expect(suggestionsFor(kid)[0].key).toBe(key)
  })
})

describe("composer", () => {
  it("fills in a suggestion and opens the draw mode for a drawing", async () => {
    const { requests } = await start()
    fireEvent.click(await button("Nacrtaj robota koji igra košarku"))

    expect(input().value).toBe("Nacrtaj robota koji igra košarku")
    expect(input().placeholder).toBe("Opiši šta da nacrtam…")
    expect(
      screen.getByRole("heading", { name: "Šta da nacrtam?" })
    ).toBeTruthy()
    expect(requests).toEqual([])

    fireEvent.click(await button("Pošalji"))
    await screen.findByRole("img", { name: "Nacrtaj robota koji igra košarku" })
    expect(requests[0].mode).toBe("draw")
  })

  it("keeps one mode chosen and locks voice and the camera", async () => {
    await start()
    const write = screen.getByRole("radio", { name: "Piši" })
    expect(write.getAttribute("aria-checked")).toBe("true")
    fireEvent.click(write)
    expect(write.getAttribute("aria-checked")).toBe("true")

    for (const locked of [
      screen.getByRole("radio", { name: "Glas, uskoro" }),
      screen.getByRole("button", { name: "Slikaj ili priloži, uskoro" }),
    ]) {
      expect(locked).toHaveProperty("disabled", true)
    }
  })

  it("gives a child no choice of strength", async () => {
    const { requests } = await start()

    expect(screen.queryByRole("combobox")).toBeNull()
    ask("Pitanje")
    await screen.findByText(END)
    expect(requests[0].strength).toBe("normal")
  })

  it("gives a fixed strength no choice, in either mode", async () => {
    const { requests } = await start("adult@example.test")

    expect(screen.queryByRole("combobox")).toBeNull()
    ask("Pitanje")
    await screen.findByText(END)
    fireEvent.click(screen.getByRole("radio", { name: "Çiz" }))
    expect(screen.queryByRole("combobox")).toBeNull()
    ask("Mačka astronaut")
    await screen.findByRole("img", { name: "Mačka astronaut" })

    // The function puts the fixed strength in place of the one sent.
    expect(requests).toMatchObject([
      { mode: "write", strength: "normal" },
      { mode: "draw", strength: "normal" },
    ])
  })

  it("sends the strength an adult chose", async () => {
    const { requests } = await start("admin@example.test")
    // In the composer, not in the header.
    const picker = screen.getByRole("combobox", { name: "Jačina: Normalno" })
    expect(picker.closest("form")).toBeTruthy()
    expect(
      within(screen.getByRole("banner")).queryByRole("combobox")
    ).toBeNull()
    fireEvent.keyDown(picker, { key: "Enter" })
    const options = await screen.findAllByRole("option")
    expect(options.map((option) => option.textContent)).toEqual([
      "BrzoZa kratka i laka pitanja",
      "NormalnoZa većinu stvari",
      "NajpametnijeZa teška pitanja · brže troši plan",
      "PowerNajjači model, za teške zadatke",
    ])
    fireEvent.keyDown(options[0], { key: "Enter" })

    await screen.findByRole("combobox", { name: "Jačina: Brzo" })
    // A drawing has no strength; the choice is still there afterwards.
    fireEvent.click(screen.getByRole("radio", { name: "Nacrtaj" }))
    expect(screen.queryByRole("combobox")).toBeNull()
    fireEvent.click(screen.getByRole("radio", { name: "Piši" }))
    expect(screen.getByRole("combobox", { name: "Jačina: Brzo" })).toBeTruthy()
    ask("Pitanje")
    await screen.findByText(END)
    expect(requests[0].strength).toBe("fast")
  })

  it.each([
    [
      "admin@example.test",
      "sr-Latn",
      "Jačina: Normalno",
      "Najjači model, za teške zadatke",
    ],
    [
      "admin@example.test",
      "tr",
      "Güç: Dengeli",
      "En güçlü model, zor işler için",
    ],
    [
      "admin@example.test",
      "sr-Cyrl",
      "Јачина: Нормално",
      "Најјачи модел, за тешке задатке",
    ],
  ] as const)(
    "offers Power to %s in %s and sends it",
    async (email, locale, name, description) => {
      const accounts = mockAccounts()
      accounts.find((a) => a.email === email)!.ui_locale = locale
      const { requests } = await start(email, undefined, undefined, accounts)

      fireEvent.keyDown(await screen.findByRole("combobox", { name }), {
        key: "Enter",
      })
      const power = (await screen.findAllByRole("option")).at(-1)!
      expect(power.textContent).toBe(`Power${description}`)
      fireEvent.keyDown(power, { key: "Enter" })
      await screen.findByRole("combobox", { name: /: Power$/ })

      ask("Pitanje")
      await screen.findByText(END)
      expect(requests[0]).toMatchObject({ mode: "write", strength: "power" })
    }
  )

  it.each([
    ["kid@example.test", "write", '"code":"MODEL_NOT_ALLOWED"'],
    ["kid@example.test", "draw", "event: done"],
    ["adult@example.test", "write", "event: done"],
    ["admin@example.test", "write", "event: done"],
  ] as const)(
    "has a mock that answers Power of %s in %s mode as the function does",
    async (email, mode, expected) => {
      const server = createMockSupabaseFetch()
      const { id } = mockAccounts().find((a) => a.email === email)!
      const response = await server(
        `${MOCK_SUPABASE_CONFIG.url}${CHAT_FUNCTION_PATH}`,
        {
          method: "POST",
          // The mock reads the member from the end of the token.
          headers: { Authorization: `Bearer mock.${id}` },
          body: JSON.stringify({
            thread_id: null,
            mode,
            strength: "power",
            message: "Pitanje",
          } satisfies ChatRequest),
        }
      )
      expect(await response.text()).toContain(expected)
    }
  )

  it("shows the usual error when Power is refused", async () => {
    const { requests } = await start("admin@example.test", (_input, init) =>
      createMockChatFetch({
        scenario: { streamError: "MODEL_NOT_ALLOWED" },
      })(_input, init)
    )
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" })
    fireEvent.keyDown((await screen.findAllByRole("option")).at(-1)!, {
      key: "Enter",
    })
    ask("Pitanje")

    await screen.findByText("Odgovor nije stigao do kraja.")
    expect(await button("Pokušaj ponovo")).toBeTruthy()
    expect(screen.queryByText("Veza je pukla")).toBeNull()
    expect(input().disabled).toBe(false)
    expect(requests[0].strength).toBe("power")
  })
})

describe("draw", () => {
  const WAIT = "Crtam sliku… traje desetak sekundi"
  const FAILED = "Slika nije uspela. Probaj ponovo ili opiši malo drugačije."

  function draw(text: string) {
    fireEvent.click(screen.getByRole("radio", { name: "Nacrtaj" }))
    ask(text)
  }
  const picture = (name: string) => screen.findByRole("img", { name })

  it("shows the wait of a drawing, which can be stopped", async () => {
    await start("luka@example.test", (input, init) =>
      createMockChatFetch({ scenario: "hang" })(input, init)
    )
    draw("Mačka astronaut")

    await screen.findByText(WAIT)
    expect(screen.queryByText("Razmišljam…")).toBeNull()
    fireEvent.click(await button("Stani"))
    await screen.findByText("Zaustavljeno")
    expect(screen.queryByText(WAIT)).toBeNull()
  })

  it("offers to download the picture, and to share it where possible", async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>(async () => {})
    vi.stubGlobal("navigator", { userAgent: "", canShare: () => true, share })
    await start()
    draw("Mačka astronaut")

    await picture("Mačka astronaut")
    const download = screen.getByRole("link", { name: "Preuzmi" })
    expect(download.getAttribute("href")).toBe("blob:picture")
    expect(download.getAttribute("download")).toBe("oai-mock.webp")
    expect(screen.queryByText(WAIT)).toBeNull()
    fireEvent.click(await button("Podeli"))
    expect(share.mock.calls[0][0].files![0].name).toBe("oai-mock.webp")
  })

  it("has no share button where files cannot be shared", async () => {
    await start()
    draw("Mačka astronaut")

    await picture("Mačka astronaut")
    expect(screen.getByRole("link", { name: "Preuzmi" })).toBeTruthy()
    expect(noButton("Podeli")).toBeNull()
  })

  it("downloads instead if sharing fails", async () => {
    const share = vi.fn(() => Promise.reject(new DOMException("no")))
    vi.stubGlobal("navigator", { userAgent: "", canShare: () => true, share })
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {})
    await start()
    draw("Mačka astronaut")

    fireEvent.click(await button("Podeli"))
    await vi.waitFor(() => expect(click).toHaveBeenCalled())
    click.mockRestore()
  })

  it("keeps a picture that arrived before the connection broke", async () => {
    await start("luka@example.test", async (input, init, server) => {
      const whole = await (await server(input, init)).text()
      // Everything but `done`.
      return new Response(whole.slice(0, whole.indexOf("event: done")), {
        headers: { "Content-Type": "text/event-stream" },
      })
    })
    draw("Mačka astronaut")

    await picture("Mačka astronaut")
    await button("Pošalji")
    expect(screen.queryByText(FAILED)).toBeNull()
    expect(noButton("Pokušaj ponovo")).toBeNull()
  })

  it("looks for the picture before drawing it again", async () => {
    // The server draws and saves it, but the client hears only `meta`.
    const { requests } = await start(
      "luka@example.test",
      async (input, init, server) => {
        const whole = await (await server(input, init)).text()
        return new Response(whole.slice(0, whole.indexOf("event: image")), {
          headers: { "Content-Type": "text/event-stream" },
        })
      }
    )
    draw("Mačka astronaut")

    await screen.findByText(FAILED)
    fireEvent.click(await button("Pokušaj ponovo"))
    await picture("Mačka astronaut")
    expect(screen.queryByText(FAILED)).toBeNull()
    expect(requests).toHaveLength(1)
  })

  it("draws again after a drawing that failed", async () => {
    const { requests } = await start()
    draw("#greska")

    await screen.findByText(FAILED)
    fireEvent.click(await button("Pokušaj ponovo"))
    await picture("#greska")
    expect(requests).toHaveLength(2)
    expect(requests[1].mode).toBe("draw")
    expect(requests[1].retry_message_id).toBeTruthy()
  })
})

describe("quota", () => {
  const bar = (name: string) => screen.findByRole("progressbar", { name })
  const shown = (name: string) =>
    screen.getByRole("progressbar", { name }).getAttribute("aria-valuetext")
  const DAILY = "Za danas je potrošeno planirano. Možeš još, sutra ima više."
  const NEAR = "Ovog meseca je potrošeno skoro sve što je planirano."
  const OVER = "Ovog meseca trošiš više nego što je planirano"

  it("shows both bars when the app opens, in words only", async () => {
    await start()

    expect((await bar("Danas")).getAttribute("aria-valuenow")).toBe("36")
    expect(shown("Danas")).toBe("dosta je ostalo")
    expect(shown("Ovaj mesec")).toBe(`puni se ${RENEWS}`)
    expect(screen.queryByText(/%/)).toBeNull()
    expect(screen.queryByText(NEAR)).toBeNull()
  })

  it("follows the quota of `done` and warns at the thresholds", async () => {
    await start()
    await bar("Danas")
    ask("#skoro")

    await screen.findByText(NEAR)
    expect(shown("Danas")).toBe("još malo za danas")
    expect(shown("Ovaj mesec")).toBe("skoro potrošeno")
    // The day is not used up yet.
    expect(screen.queryByText(DAILY)).toBeNull()

    ask("#preko")
    await screen.findByText(OVER)
    await screen.findByText(DAILY)
    expect(shown("Danas")).toBe("za danas potrošeno")
    expect(shown("Ovaj mesec")).toBe("pri kraju")
    expect(
      screen.getByRole("progressbar", { name: "Ovaj mesec" }).ariaValueNow
    ).not.toBe("104")
    expect(screen.queryByText(NEAR)).toBeNull()
    expect(screen.queryByText(/AI može da pogreši/)).toBeNull()
    expect(input().disabled).toBe(false)
  })

  it("keeps quiet about a day that was already used up", async () => {
    const quota = { ...MOCK_QUOTA, day_percent: 120, day_over: true }
    const mock = createMockChatFetch({ quota })
    await start("luka@example.test", mock, () => Response.json({ quota }))
    await vi.waitFor(() => expect(shown("Danas")).toBe("za danas potrošeno"))
    ask("Pitanje")

    await screen.findByText(/Nebo je plavo/)
    await button("Pošalji")
    expect(screen.queryByText(DAILY)).toBeNull()
  })

  it("reads the quota again after an answer that was stopped", async () => {
    let reads = 0
    await start(
      "luka@example.test",
      (input, init) => createMockChatFetch({ scenario: "hang" })(input, init),
      () => {
        reads++
      }
    )
    await vi.waitFor(() => expect(reads).toBe(1))
    ask("Pitanje")
    fireEvent.click(await button("Stani"))

    await vi.waitFor(() => expect(reads).toBe(2), {
      timeout: CUT_SHORT_DELAY_MS + 1000,
    })
  })

  it("blocks sending after the limit and says when it works again", async () => {
    await start("admin@example.test")
    await bar("Danas")
    ask("#limit")

    await screen.findByText(
      `Ponovo radi ${RENEWS}. Obrati se osobi koja vodi aplikaciju.`
    )
    expect(input().disabled).toBe(true)
    expect(await button("Pošalji")).toHaveProperty("disabled", true)
    expect(screen.getByRole("radio", { name: "Nacrtaj" })).toHaveProperty(
      "disabled",
      true
    )
    expect(screen.queryByRole("progressbar", { name: "Danas" })).toBeNull()
    expect(shown("Ovaj mesec")).toBe(`puni se ${RENEWS}`)

    // In every conversation, a new one too.
    const header = within(screen.getByRole("banner"))
    fireEvent.click(header.getByRole("button", { name: "Novi razgovor" }))
    expect(screen.getByText("Ovog meseca smo potrošili sve")).toBeTruthy()
    expect(input().disabled).toBe(true)
  })

  it("speaks the language of the profile", async () => {
    await start("adult@example.test")

    expect((await bar("Bu ay")).getAttribute("aria-valuetext")).toBe(
      `${formatDay("tr", MOCK_QUOTA.renews_on)} tarihinde dolar`
    )
  })
})

describe("the unsent message", () => {
  const chooseFast = async () => {
    fireEvent.keyDown(
      screen.getByRole("combobox", { name: "Jačina: Normalno" }),
      { key: "Enter" }
    )
    fireEvent.keyDown((await screen.findAllByRole("option"))[0], {
      key: "Enter",
    })
    await screen.findByRole("combobox", { name: "Jačina: Brzo" })
  }
  const write = () =>
    fireEvent.change(input(), { target: { value: "Pola pitanja" } })

  it.each(["Porodica", "Pregled dece"])(
    "is still there after %s, with the strength and the mode",
    async (screenName) => {
      await start("admin@example.test")
      write()
      await chooseFast()
      fireEvent.click(screen.getByRole("radio", { name: "Nacrtaj" }))

      fireEvent.click(await button(screenName))
      await vi.waitFor(() =>
        expect(screen.queryByRole("textbox", { name: /…$/ })).toBeNull()
      )
      fireEvent.click(screen.getAllByText("Novi razgovor")[0])

      expect(input().value).toBe("Pola pitanja")
      expect(screen.getByRole("radio", { name: "Nacrtaj" }).ariaChecked).toBe(
        "true"
      )
      fireEvent.click(screen.getByRole("radio", { name: "Piši" }))
      expect(
        screen.getByRole("combobox", { name: "Jačina: Brzo" })
      ).toBeTruthy()
    }
  )

  it("is not there for the next member after a sign-out", async () => {
    const { client } = await start("admin@example.test")
    write()
    await chooseFast()

    await client.auth.signOut({ scope: "local" })
    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "luka@example.test" },
    })
    fireEvent.change(screen.getByLabelText("Lozinka"), {
      target: { value: MOCK_PASSWORD },
    })
    fireEvent.click(screen.getByRole("button", { name: "Uđi" }))

    await screen.findByRole("heading", { name: "Ćao, Luka!" })
    expect(input().value).toBe("")
  })
})

describe("screen reader", () => {
  it("is told once that the answer has arrived, not the answer", async () => {
    await start()
    const status = () =>
      document.querySelector("[data-slot=answer-status]")?.textContent ?? ""
    fireEvent.click(await button("Kviz o fudbalu"))
    await screen.findByText("Evo šta znam o tome.")
    // Nothing for an answer that was there already.
    expect(status()).toBe("")

    ask("Pitanje")
    await screen.findByText(END)
    await vi.waitFor(() => expect(status()).toBe("Odgovor je stigao."))
  })
})

describe("a very long conversation", () => {
  it("is read with its newest 1000 messages, oldest first", async () => {
    const threads = mockThreads()
    const accounts = mockAccounts()
    const own = threads.find((t) => t.title === "Kviz o fudbalu")!
    own.messages = Array.from({ length: 1002 }, (_, i) => ({
      id: `m${i}`,
      role: i % 2 ? "assistant" : "user",
      content: `Poruka ${i}`,
      image_path: null,
      status: "complete",
    }))
    const client = createOaiClient(
      MOCK_SUPABASE_CONFIG,
      createMockSupabaseFetch({ accounts, threads })
    )!
    await client.auth.signInWithPassword({
      email: "luka@example.test",
      password: MOCK_PASSWORD,
    })

    const messages = await listMessages(client, own.id)
    expect(messages).toHaveLength(1000)
    expect(messages[0].text).toBe("Poruka 2")
    expect(messages.at(-1)!.text).toBe("Poruka 1001")
  })
})

describe("renewal", () => {
  it.each([
    ["2026-11-29T12:00:00Z", "2026-12-01"],
    // Already December in Belgrade.
    ["2026-11-30T23:30:00Z", "2027-01-01"],
    ["2026-12-15T12:00:00Z", "2027-01-01"],
  ])("%s renews on %s", (now, day) => {
    expect(nextRenewal(new Date(now))).toBe(day)
  })

  it("writes the day in each language", () => {
    expect(formatDay("sr-Latn", "2027-01-01")).toBe("1. januara")
    expect(formatDay("sr-Cyrl", "2026-12-01")).toBe("1. децембра")
    expect(formatDay("tr", "2026-08-01")).toBe("1 Ağustos")
  })
})
