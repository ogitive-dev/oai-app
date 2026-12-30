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
  mockAccounts,
} from "../mocks/supabase.ts"
import { powerPercent } from "./api.ts"

beforeEach(() => {
  // Radix Select scrolls to the chosen option; jsdom cannot.
  Element.prototype.scrollIntoView = () => {}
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
  accounts = mockAccounts(),
  server = createMockSupabaseFetch({ accounts })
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
  return client
}

describe("the Family screen", () => {
  it.each(["luka@example.test", "en@example.test"])(
    "%s has no entry: only the admin",
    async (email) => {
      const client = await signInAs(email)
      // The sidebar shows the email of the signed-in member.
      await screen.findByText(email)
      expect(
        screen.queryByRole("button", { name: /Porodica|Family/ })
      ).toBeNull()
      // And the server refuses, whatever the app shows.
      const { error } = await client.rpc("family_overview")
      expect(error?.code).toBe("42501")
    }
  )

  it("shows the spending and saves a kid's plan", async () => {
    const accounts = mockAccounts()
    await signInAs("admin@example.test", accounts)
    fireEvent.click(await screen.findByRole("button", { name: "Porodica" }))

    const luka = await screen.findByRole("group", { name: "Luka" })
    expect(within(luka).getByText("50% plana")).toBeTruthy()
    const save = within(luka).getByRole("button", { name: "Sačuvaj" })
    // No pack is saved yet: saving writes the one on the screen.
    expect(save).toHaveProperty("disabled", false)

    fireEvent.change(within(luka).getByLabelText("Mesečni plan (krediti)"), {
      target: { value: "7560000" },
    })
    fireEvent.click(save)
    await waitFor(() =>
      expect(within(luka).getByText("25% plana")).toBeTruthy()
    )
    expect(save).toHaveProperty("disabled", true)

    // No settings for a grown-up, and the review is counted apart.
    const adult = screen.getByRole("group", { name: "Test Adult" })
    expect(within(adult).queryByRole("button")).toBeNull()
    expect(screen.getByText("AI pregled dečjih poruka")).toBeTruthy()
    expect(screen.getByText("1% plana")).toBeTruthy()
  })

  it("saves a kid's age group, only for a kid", async () => {
    const accounts = mockAccounts()
    await signInAs("admin@example.test", accounts)
    fireEvent.click(await screen.findByRole("button", { name: "Porodica" }))
    const luka = await screen.findByRole("group", { name: "Luka" })
    const pack = within(luka).getByRole("combobox", { name: "Paket" })
    expect(pack.textContent).toBe("9–12 godina")

    fireEvent.keyDown(pack, { key: "Enter" })
    fireEvent.click(screen.getByRole("option", { name: "13–17 godina" }))
    expect(within(luka).getByText(/Otvoreniji odgovori/)).toBeTruthy()
    fireEvent.click(within(luka).getByRole("button", { name: "Sačuvaj" }))
    await waitFor(() =>
      expect(accounts.find((a) => a.display_name === "Luka")!.age_group).toBe(
        "13-17"
      )
    )
    const adult = screen.getByRole("group", { name: "Test Adult" })
    expect(within(adult).queryByRole("combobox")).toBeNull()
  })

  it("works as before on a database without age groups", async () => {
    const accounts = mockAccounts()
    for (const a of accounts) delete a.age_group
    await signInAs("admin@example.test", accounts)
    fireEvent.click(await screen.findByRole("button", { name: "Porodica" }))
    const luka = await screen.findByRole("group", { name: "Luka" })
    expect(within(luka).queryByRole("combobox", { name: "Paket" })).toBeNull()

    fireEvent.change(within(luka).getByLabelText("Mesečni plan (krediti)"), {
      target: { value: "7560000" },
    })
    fireEvent.click(within(luka).getByRole("button", { name: "Sačuvaj" }))
    await waitFor(() =>
      expect(within(luka).getByText("25% plana")).toBeTruthy()
    )
    expect(accounts.some((a) => "age_group" in a)).toBe(false)
  })

  async function openFamily(
    accounts = mockAccounts(),
    server = createMockSupabaseFetch({ accounts })
  ) {
    await signInAs("admin@example.test", accounts, server)
    fireEvent.click(await screen.findByRole("button", { name: "Porodica" }))
    return within(await screen.findByRole("group", { name: "Luka" }))
  }
  const withPack = () => {
    const accounts = mockAccounts()
    accounts.find((a) => a.display_name === "Luka")!.age_group = "9-12"
    return accounts
  }
  const editButton = (card: ReturnType<typeof within>) =>
    card.getByRole("button", { name: "Izmeni tekst" }) as HTMLButtonElement
  const openText = async (card: ReturnType<typeof within>) => {
    fireEvent.click(editButton(card))
    return within(await screen.findByRole("dialog", { name: /Tekst za: Luka/ }))
  }
  const field = (panel: ReturnType<typeof within>, name: string) =>
    panel.findByRole("textbox", { name }) as Promise<HTMLTextAreaElement>
  const button = (panel: ReturnType<typeof within>, name: string) =>
    panel.getByRole("button", { name }) as HTMLButtonElement

  it("edits a kid's text, keeps it and restores it", async () => {
    const accounts = withPack()
    const card = await openFamily(accounts)
    let panel = await openText(card)

    const style = await field(panel, "Kako piše")
    const original = style.value
    expect(original).toMatch(/^Kratko: obično 3 do 6/)
    expect(panel.getByText("Bezbednosna pravila")).toBeTruthy()
    expect(panel.getByText(/^Ti si program na računaru/)).toBeTruthy()
    expect(panel.getAllByRole("textbox")).toHaveLength(2)
    expect(button(panel, "Sačuvaj").disabled).toBe(true)
    expect(button(panel, "Vrati početni tekst").disabled).toBe(true)

    fireEvent.change(style, { target: { value: "   " } })
    expect(panel.getByText("Polje ne sme da bude prazno.")).toBeTruthy()
    expect(button(panel, "Sačuvaj").disabled).toBe(true)
    fireEvent.change(style, { target: { value: "a".repeat(1001) } })
    expect(panel.getByText(/Tekst je predugačak/)).toBeTruthy()
    expect(panel.getByText("1001 / 1000 znakova")).toBeTruthy()
    expect(style.value).toHaveLength(1001)
    expect(button(panel, "Sačuvaj").disabled).toBe(true)

    fireEvent.change(style, { target: { value: "Kratko i veselo." } })
    fireEvent.click(button(panel, "Sačuvaj"))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(card.getByText("Izmenjen")).toBeTruthy()

    panel = await openText(card)
    expect((await field(panel, "Kako piše")).value).toBe("Kratko i veselo.")
    fireEvent.click(button(panel, "Vrati početni tekst"))
    fireEvent.click(await screen.findByRole("button", { name: "Vrati" }))
    await waitFor(async () =>
      expect((await field(panel, "Kako piše")).value).toBe(original)
    )
    expect(card.queryByText("Izmenjen")).toBeNull()
  })

  it("asks before unsaved text is lost: cancel, Esc and back", async () => {
    const card = await openFamily(withPack())
    const panel = await openText(card)
    const style = await field(panel, "Kako piše")
    fireEvent.change(style, { target: { value: "Drugačije." } })

    const keep = async () => {
      fireEvent.click(
        await screen.findByRole("button", { name: "Nastavi uređivanje" })
      )
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
      expect(style.value).toBe("Drugačije.")
    }
    fireEvent.click(button(panel, "Odustani"))
    await keep()
    fireEvent.keyDown(style, { key: "Escape" })
    await keep()
    window.history.back()
    await keep()

    fireEvent.click(button(panel, "Odustani"))
    fireEvent.click(await screen.findByRole("button", { name: "Odbaci" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(editButton(card)))
  })

  it("closes on back when nothing was typed", async () => {
    const card = await openFamily(withPack())
    await openText(card)
    window.history.back()
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("keeps the text on a failed save and on a failed load", async () => {
    const accounts = withPack()
    const server = createMockSupabaseFetch({ accounts })
    let failing = "get_kid_prompt"
    const card = await openFamily(accounts, (input, init) =>
      String(input).endsWith(failing)
        ? Promise.resolve(Response.json({ message: "no" }, { status: 500 }))
        : server(input, init)
    )
    const panel = await openText(card)
    expect(
      await panel.findByText("Podaci nisu stigli. Pokušaj ponovo.")
    ).toBeTruthy()
    failing = "set_kid_prompt"
    fireEvent.click(button(panel, "Pokušaj ponovo"))
    const style = await field(panel, "Kako piše")
    fireEvent.change(style, { target: { value: "Ostaje." } })
    fireEvent.click(button(panel, "Sačuvaj"))
    expect(
      await screen.findByText("Nije sačuvano. Pokušaj ponovo.")
    ).toBeTruthy()
    expect(style.value).toBe("Ostaje.")
  })

  it("says why the text cannot be opened, and warns on a new pack", async () => {
    const accounts = mockAccounts()
    const card = await openFamily(accounts)
    expect(editButton(card).disabled).toBe(true)
    expect(card.getByText(/Prvo sačuvaj paket/)).toBeTruthy()

    const choose = (name: string) => {
      fireEvent.keyDown(card.getByRole("combobox", { name: "Paket" }), {
        key: "Enter",
      })
      fireEvent.click(screen.getByRole("option", { name }))
    }
    choose("9–12 godina")
    expect(card.getByText("Prvo sačuvaj paket.")).toBeTruthy()
    fireEvent.click(card.getByRole("button", { name: "Sačuvaj" }))
    await waitFor(() => expect(editButton(card).disabled).toBe(false))

    const panel = await openText(card)
    fireEvent.change(await field(panel, "Domaći zadatak"), {
      target: { value: "Vodi ga korak po korak." },
    })
    fireEvent.click(button(panel, "Sačuvaj"))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

    choose("13–17 godina")
    expect(
      card.getByText(
        "Izmenjen tekst ostaje uz paket 9\u2060–\u206012 godina. Paket 13\u2060–\u206017 godina koristi svoj tekst."
      )
    ).toBeTruthy()
    expect(editButton(card).disabled).toBe(true)
  })

  it("has no text to edit on a database without it", async () => {
    const accounts = withPack()
    const card = await openFamily(
      accounts,
      createMockSupabaseFetch({ accounts, kidPrompts: false })
    )
    expect(card.getByRole("combobox", { name: "Paket" })).toBeTruthy()
    expect(card.queryByRole("button", { name: "Izmeni tekst" })).toBeNull()
  })

  const openModels = async (options = {}) => {
    const accounts = mockAccounts()
    const server = vi.fn(createMockSupabaseFetch({ accounts, ...options }))
    await signInAs("admin@example.test", accounts, server)
    fireEvent.click(await screen.findByRole("button", { name: "Porodica" }))
    await screen.findByRole("group", { name: "Luka" })
    return server
  }

  it("chooses a model for a strength and goes back to the default", async () => {
    const server = await openModels()
    const models = within(await screen.findByRole("group", { name: "Modeli" }))
    const fast = await models.findByRole("combobox", { name: "Brzo" })
    const save = models.getByRole("button", { name: "Sačuvaj" })
    expect(save).toHaveProperty("disabled", true)
    const choose = (name: RegExp) => {
      fireEvent.keyDown(fast, { key: "Enter" })
      fireEvent.click(screen.getByRole("option", { name }))
    }
    const sent = () =>
      server.mock.calls
        .filter(([input]) => String(input).endsWith("set_settings"))
        .map(([, init]) => JSON.parse(String(init!.body)).p_patch)

    choose(/^gpt-5\.4 · 30× skuplji$/)
    fireEvent.click(save)
    await waitFor(() =>
      expect(sent()).toEqual([{ models: { fast: "gpt-5.4" } }])
    )
    await waitFor(() => expect(save).toHaveProperty("disabled", true))

    choose(/\(početni\)$/)
    fireEvent.click(save)
    await waitFor(() => expect(sent()[1]).toEqual({ models: {} }))
  })

  it("has no models to choose on a database without them", async () => {
    await openModels({ instanceSettings: false })
    await waitFor(() =>
      expect(screen.queryByRole("group", { name: "Modeli" })).toBeNull()
    )
  })

  it.each([
    // A child answered by Claude: $1.10 of a $20 plan, no credits.
    ["a child without a 1min key", "Luka", 0, "claude-haiku-5-5", "5% plana"],
    // On 1min the dollars of others do not exist: the share of the credits.
    ["a child on 1min", "Luka", 1_890_000, "gpt-5.4-mini", "50% plana"],
  ])("shows %s the share it spends", async (_, name, credits, model, shown) => {
    const server = createMockSupabaseFetch({ accounts: mockAccounts() })
    await signInAs(
      "admin@example.test",
      mockAccounts(),
      async (input, init) => {
        const response = await server(input, init)
        if (!String(input).endsWith("/rpc/family_overview")) return response
        const members = (await response.json()) as { display_name: string }[]
        return Response.json(
          members.map((m) =>
            m.display_name === name
              ? {
                  ...m,
                  credits,
                  tokens: [{ model, tokens_in: 11_000_000, tokens_out: 0 }],
                }
              : m
          )
        )
      }
    )
    fireEvent.click(await screen.findByRole("button", { name: "Porodica" }))
    const card = await screen.findByRole("group", { name })
    expect(within(card).getByText(shown)).toBeTruthy()
  })

  it("counts Power in dollars, as the server does", () => {
    expect(
      powerPercent({
        monthly_usd_plan: 20,
        // 500 000 × $4 + 150 000 × $20 per million = $5.
        tokens: [
          { model: "claude-opus-5-6", tokens_in: 500_000, tokens_out: 150_000 },
          { model: "gpt-4.1-mini", tokens_in: 9, tokens_out: 9 },
        ],
      } as Parameters<typeof powerPercent>[0])
    ).toBe(25)
  })
})
