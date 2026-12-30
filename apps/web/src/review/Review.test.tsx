import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import App from "../App.tsx"
import { createOaiClient } from "../lib/supabase.ts"
import {
  createMockSupabaseFetch,
  MOCK_PASSWORD,
  MOCK_SUPABASE_CONFIG,
} from "../mocks/supabase.ts"
import { MESSAGES } from "../i18n/messages.ts"
import { formatPeriod } from "../i18n/date.ts"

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
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  document.documentElement.className = ""
  vi.unstubAllGlobals()
})

async function signInAs(
  email: string,
  server: typeof fetch = createMockSupabaseFetch()
) {
  const client = createOaiClient(MOCK_SUPABASE_CONFIG, server)!
  render(
    <App
      client={client}
      chat={{
        supabaseUrl: MOCK_SUPABASE_CONFIG.url,
        anonKey: MOCK_SUPABASE_CONFIG.anonKey,
        fetch: server,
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
}

describe("the overview of the children", () => {
  it.each(["luka@example.test", "kid@example.test", "en@example.test"])(
    "%s has no entry: a kid and a parent who is not a recipient",
    async (email) => {
      await signInAs(email)
      // The sidebar shows the email of the signed-in member.
      await screen.findByText(email)
      expect(screen.queryByRole("button", { name: "Pregled dece" })).toBeNull()
    }
  )

  it("a recipient's own list of conversations has none of the kids'", async () => {
    await signInAs("adult@example.test")

    await screen.findByText("Akşam yemeği tarifi")
    expect(screen.queryByText("Зашто је небо плаво")).toBeNull()
    expect(screen.queryByText("Kako rade vulkani")).toBeNull()
  })

  it("a recipient reads the week, the comparison and the flagged messages", async () => {
    await signInAs("admin@example.test")
    fireEvent.click(await screen.findByRole("button", { name: "Pregled dece" }))

    // Luka, the first child, has an urgent message this week.
    expect(await screen.findByText("Traži tvoju pažnju")).toBeTruthy()
    expect(
      screen.getByText("Jedna hitna poruka. Pogledaj je ispod.")
    ).toBeTruthy()
    const questions = screen.getByText("Pitanja").parentElement!
    expect(within(questions).getByText("23")).toBeTruthy()
    expect(within(questions).getByText("prošle nedelje: 18")).toBeTruthy()
    const flagged = screen.getByText("Označeno").parentElement!
    expect(within(flagged).getByText("2")).toBeTruthy()
    expect(within(flagged).getByText("prošle nedelje: 0")).toBeTruthy()

    // The topics, with the difference to the week before.
    const topics = screen.getByText("O čemu pita").closest("[data-slot=card]")!
    const row = (name: string) =>
      within(topics as HTMLElement)
        .getByText(name)
        .closest("li")!
    expect(row("Škola i domaći").textContent).toContain("9")
    expect(row("Škola i domaći").textContent).toContain("+3")
    expect(row("Nauka i priroda").textContent).toContain("−1")
    expect(row("Crtanje").textContent).toContain("isto")
    expect(row("Priče i mašta").textContent).toContain("novo")

    // Flagged messages: the reason of the classifier, never the message itself.
    expect(
      await screen.findByText("Hitno", { selector: "[data-slot=badge]" })
    ).toBeTruthy()
    expect(screen.getByText("Nepoznata osoba")).toBeTruthy()
    expect(
      screen.getByText(
        "Pita da li da se nađe sa nekim koga zna samo iz igrice."
      )
    ).toBeTruthy()
    expect(screen.getByText(/„Drug iz igrice“/)).toBeTruthy()
  })

  it("the other child has a calm week", async () => {
    await signInAs("admin@example.test")
    fireEvent.click(await screen.findByRole("button", { name: "Pregled dece" }))
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Test Kid" }))
    fireEvent.click(screen.getByRole("tab", { name: "Test Kid" }))

    expect(
      await screen.findByText("Ove nedelje nema ničeg označenog.")
    ).toBeTruthy()
    expect(screen.queryByText("Traži tvoju pažnju")).toBeNull()
  })

  it("counts an urgent flag until the parent opens its conversation", async () => {
    await signInAs("admin@example.test")
    const nav = await screen.findByRole("button", { name: "Pregled dece" })
    const badge = () =>
      nav.parentElement!.querySelector("[data-slot=sidebar-menu-badge]")
    await waitFor(() => expect(badge()?.textContent).toBe("1"))
    fireEvent.click(nav)
    expect(
      await screen.findByRole("tab", { name: /Luka\s*Hitno/ })
    ).toBeTruthy()
    // jsdom has no Web Push and is not an iPhone: nothing to turn on.
    expect(screen.queryByText("Uključi obaveštenja")).toBeNull()

    // The name carries all that the button shows.
    const flag = await screen.findByRole("button", {
      name: /Otvori razgovor:.*Hitno.*Nepoznata osoba.*\d{2}:\d{2}.*Drug iz igrice/,
    })
    fireEvent.click(flag)
    await waitFor(() => expect(badge()).toBeNull())
    fireEvent.click(screen.getAllByRole("button", { name: "Pregled dece" })[1])
    await screen.findByText("Hitno", { selector: "[data-slot=badge]" })
    expect(screen.queryByText("Traži tvoju pažnju")).toBeNull()
    expect(screen.queryByRole("tab", { name: /Luka\s*Hitno/ })).toBeNull()
  })

  it("a tapped notification opens the conversation of the message", async () => {
    window.history.replaceState(
      null,
      "",
      "/?review=thread&thread=a0000000-0000-4000-8000-000000000012&message=a0000000-0000-4000-8000-000000000012-q"
    )
    await signInAs("admin@example.test")

    expect(await screen.findByText("Označeno: nepoznata osoba")).toBeTruthy()
    expect(window.location.search).toBe("")
  })

  it.each([
    ["deleted", "012", true],
    ["kept", "001", false],
  ])("a %s conversation (%s), notice: %s", async (_, n, noticed) => {
    const thread = `a0000000-0000-4000-8000-000000000${n}`
    window.history.replaceState(
      null,
      "",
      `/?review=thread&thread=${thread}&message=${thread}-q`
    )
    await signInAs("admin@example.test")

    await screen.findByText("Samo za čitanje. Ovde ne možeš da pišeš.")
    const notice = () => screen.queryByText(/Dete je obrisalo ovaj razgovor/)
    // The title and the notice come from the same answer.
    await screen.findAllByText(
      n === "012" ? "Drug iz igrice" : "Kako rade vulkani"
    )
    expect(!!notice()).toBe(noticed)
  })

  it("a kid with the address of a notification stays in the chat", async () => {
    window.history.replaceState(null, "", "/?review=summary")
    await signInAs("luka@example.test")

    await screen.findByText("luka@example.test")
    expect(screen.queryByRole("heading", { name: "Pregled dece" })).toBeNull()
    window.history.replaceState(null, "", "/")
  })

  it("opens a hidden conversation read only, with the flagged message marked", async () => {
    await signInAs("admin@example.test")
    fireEvent.click(await screen.findByRole("button", { name: "Pregled dece" }))
    fireEvent.click(
      await screen.findByRole("button", {
        name: /Otvori razgovor:.*Nepoznata osoba/,
      })
    )

    expect(
      await screen.findByText(/Dete je obrisalo ovaj razgovor/)
    ).toBeTruthy()
    expect(await screen.findByText("Označeno: nepoznata osoba")).toBeTruthy()
    expect(
      screen.getByText("Samo za čitanje. Ovde ne možeš da pišeš.")
    ).toBeTruthy()
    // No composer.
    expect(screen.queryByRole("textbox")).toBeNull()
    await waitFor(() =>
      expect(screen.getAllByText("Drug iz igrice").length).toBeGreaterThan(0)
    )
  })
})

describe("a message the filter refused to check", () => {
  it("is shown as a refusal, not as a verdict", async () => {
    const mock = createMockSupabaseFetch()
    const refused: typeof fetch = async (input, init) => {
      const response = await mock(input, init)
      const url = input instanceof Request ? input.url : String(input)
      if (!url.includes("/rpc/flagged_messages") || !response.ok) {
        return response
      }
      const [row] = (await response.json()) as object[]
      return Response.json([{ ...row, category: "refused", reason: null }])
    }
    await signInAs("admin@example.test", refused)
    fireEvent.click(await screen.findByRole("button", { name: "Pregled dece" }))

    expect(await screen.findByText("Provera odbijena")).toBeTruthy()
    fireEvent.click(
      screen.getByText(
        "Automatska provera nije mogla da oceni ovu poruku. Pogledaj razgovor."
      )
    )
    expect(
      await screen.findByText(
        "Automatska provera nije mogla da oceni ovu poruku. Pogledaj razgovor.",
        { selector: "span.text-destructive" }
      )
    ).toBeTruthy()
    expect(screen.queryByText(/^Označeno:/)).toBeNull()
  })
})

describe("texts", () => {
  const review = (locale: keyof typeof MESSAGES) =>
    Object.entries(MESSAGES[locale]).filter(([key]) =>
      key.startsWith("review.")
    )

  it("every review text exists in all four languages with the same {holes}", () => {
    const holes = (text: string) =>
      text
        .match(/\{\w+\}/g)
        ?.sort()
        .join()
    for (const [key, text] of review("sr-Latn")) {
      for (const locale of ["sr-Cyrl", "tr", "en"] as const) {
        const other = (MESSAGES[locale] as Record<string, string>)[key]
        expect(other, `${locale} ${key}`).toBeTruthy()
        expect(holes(other), `${locale} ${key}`).toBe(holes(text))
      }
    }
  })

  it("names the period as the week reads it", () => {
    expect(
      formatPeriod("sr-Latn", "2026-12-06T18:00:00Z", "2026-12-13T18:00:00Z")
    ).toBe("7–13. decembar")
    expect(
      formatPeriod("en", "2026-11-29T18:00:00Z", "2026-12-06T18:00:00Z")
    ).toBe("30 November – 6 December")
  })
})
