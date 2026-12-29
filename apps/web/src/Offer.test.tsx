// The app shows only what the instance offers (api-contract §5.3).

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import App from "./App.tsx"
import { createOaiClient } from "./lib/supabase.ts"
import {
  createMockSupabaseFetch,
  MOCK_PASSWORD,
  MOCK_SUPABASE_CONFIG,
  mockAccounts,
  mockThreads,
} from "./mocks/supabase.ts"

beforeEach(() => {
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
  vi.unstubAllGlobals()
})

type Offer = Parameters<typeof createMockSupabaseFetch>[0] extends infer O
  ? O extends { offer?: infer T }
    ? NonNullable<T>
    : never
  : never

const ALL: Offer = {
  strengths: ["fast", "normal", "smart", "power"],
  draw: true,
  quota: "credits",
}

async function signIn(offer: Offer | undefined, email = "admin@example.test") {
  await enter(
    createMockSupabaseFetch({ accounts: mockAccounts(), offer }),
    email
  )
}

async function enter(
  server: ReturnType<typeof createMockSupabaseFetch>,
  email: string
) {
  render(
    <App
      client={createOaiClient(MOCK_SUPABASE_CONFIG, server)!}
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
  await screen.findByRole("radio", { name: "Piši" })
}

const picker = () => screen.queryByRole("combobox", { name: /^Jačina/ })
const draw = () => screen.queryByRole("radio", { name: "Nacrtaj" })
const bar = () => screen.queryByRole("progressbar", { name: "Ovaj mesec" })

describe("what the instance offers", () => {
  it("is everything when the function does not say", async () => {
    await signIn(undefined)
    expect(picker()).toBeTruthy()
    expect(draw()).toBeTruthy()
    expect(await screen.findByRole("progressbar", { name: "Ovaj mesec" }))
  })

  it("lists only the offered strengths and picks the first", async () => {
    await signIn({ ...ALL, strengths: ["smart", "power"] })
    const select = await screen.findByRole("combobox", {
      name: "Jačina: Najpametnije",
    })
    fireEvent.keyDown(select, { key: "Enter" })
    expect(screen.getAllByRole("option")).toHaveLength(2)
  })

  it("has no picker for one strength and no drawing without a painter", async () => {
    await signIn({ ...ALL, strengths: ["fast"], draw: false })
    await vi.waitFor(() => expect(draw()).toBeNull())
    expect(picker()).toBeNull()
    expect(screen.queryByText(/Nacrtaj/)).toBeNull()
  })

  it("locks the composer when nobody can answer", async () => {
    await signIn({ ...ALL, strengths: [], draw: false })
    expect(
      await screen.findByText("Još nijedan AI servis nije povezan.")
    ).toBeTruthy()
    expect(
      screen.getByText("Obrati se osobi koja vodi aplikaciju.")
    ).toBeTruthy()
    expect(screen.getByRole("textbox")).toHaveProperty("disabled", true)
  })

  it("shows no quota when the month is not limited", async () => {
    await signIn({ ...ALL, quota: "off" })
    fireEvent.click(await screen.findByRole("button", { name: "Porodica" }))
    const luka = within(await screen.findByRole("group", { name: "Luka" }))
    expect(bar()).toBeNull()
    expect(screen.queryByRole("progressbar")).toBeNull()
    expect(luka.queryByLabelText("Mesečni plan (krediti)")).toBeNull()
    expect(screen.queryByText("AI pregled dečjih poruka")).toBeNull()
  })

  it("has one bar per member for a plan in dollars", async () => {
    await signIn({ ...ALL, quota: "usd", models: false })
    fireEvent.click(await screen.findByRole("button", { name: "Porodica" }))
    const adult = within(
      await screen.findByRole("group", { name: "Test Adult" })
    )
    expect(adult.getAllByRole("progressbar")).toHaveLength(1)
    expect(screen.queryByRole("group", { name: "Modeli" })).toBeNull()
  })

  it("locks every strength once a plan in dollars is used up", async () => {
    await signIn({ ...ALL, quota: "usd" })
    const input = screen.getByRole("textbox")
    fireEvent.change(input, { target: { value: "#limit" } })
    fireEvent.click(screen.getByRole("button", { name: "Pošalji" }))
    await vi.waitFor(() => expect(input).toHaveProperty("disabled", true))
    expect(picker()).toHaveProperty("disabled", true)
  })

  it.each(["kid@example.test", "luka@example.test"])(
    "offers %s no retry for a refused question opened again",
    async (email) => {
      const accounts = mockAccounts()
      const kid = accounts.find((account) => account.email === email)!
      kid.ui_locale = "sr-Latn"
      const server = createMockSupabaseFetch({
        accounts,
        offer: { ...ALL, strengths: [], draw: false },
        threads: [
          ...mockThreads(),
          {
            id: "refused",
            owner_id: kid.id,
            title: "Odbijeno",
            updated_at: new Date().toISOString(),
            images: [],
            messages: [
              {
                id: "q",
                role: "user",
                content: "Pitanje",
                status: "complete",
                image_path: null,
              },
            ],
          },
        ],
      })
      await enter(server, email)
      fireEvent.click(await screen.findByRole("button", { name: "Odbijeno" }))
      expect(
        await screen.findByText("Ovo još nije uključeno za decu")
      ).toBeTruthy()
      expect(
        screen.queryByRole("button", { name: "Pokušaj ponovo" })
      ).toBeNull()
      expect(screen.queryByText("Odgovor nije stigao do kraja.")).toBeNull()
    }
  )

  it("tells a child on an empty conversation that it is not on yet", async () => {
    const accounts = mockAccounts()
    accounts.find((a) => a.email === "luka@example.test")!.ui_locale = "sr-Latn"
    await enter(
      createMockSupabaseFetch({
        accounts,
        offer: { ...ALL, strengths: [], draw: false },
      }),
      "luka@example.test"
    )
    expect(
      await screen.findByText("Ovo još nije uključeno za decu")
    ).toBeTruthy()
    expect(screen.queryByText("Još nijedan AI servis nije povezan.")).toBeNull()
    expect(screen.getByRole("textbox")).toHaveProperty("disabled", true)
  })

  it("does not look calm while nothing is reviewed", async () => {
    await signIn({ ...ALL, review: false })
    fireEvent.click(screen.getByRole("button", { name: "Pregled dece" }))
    expect(
      await screen.findByText("Dečje poruke se sada ne pregledaju")
    ).toBeTruthy()
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Test Kid" }))
    expect(
      await screen.findByText("Nove poruke se ne pregledaju.")
    ).toBeTruthy()
    expect(screen.queryByText("Ove nedelje nema ničeg označenog.")).toBeNull()
  })
})
