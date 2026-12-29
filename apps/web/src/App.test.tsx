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
})

afterEach(async () => {
  cleanup()
  localStorage.clear()
  document.documentElement.className = ""
  vi.unstubAllGlobals()
})

const chatOf = (fetch: typeof globalThis.fetch) => ({
  supabaseUrl: MOCK_SUPABASE_CONFIG.url,
  anonKey: MOCK_SUPABASE_CONFIG.anonKey,
  fetch,
})

function start() {
  const accounts = mockAccounts()
  const threads = mockThreads()
  const server = vi.fn(createMockSupabaseFetch({ accounts, threads }))
  const client = createOaiClient(MOCK_SUPABASE_CONFIG, server)!
  const view = render(<App client={client} chat={chatOf(server)} />)
  return { ...view, accounts, threads, server, client }
}

async function logIn(email: string, password = MOCK_PASSWORD) {
  fireEvent.change(await screen.findByLabelText("Email"), {
    target: { value: email },
  })
  fireEvent.change(screen.getByLabelText("Lozinka"), {
    target: { value: password },
  })
  fireEvent.click(screen.getByRole("button", { name: "Uđi" }))
}

const heading = (name: string) => screen.findByRole("heading", { name })

describe("App", () => {
  it("shows the login and a clear error without a configured server", () => {
    render(<App client={null} chat={null} />)

    expect(screen.getByRole("heading", { name: "Prijava" })).toBeTruthy()
    expect(screen.getByRole("alert").textContent).toContain("Veza je pukla")
    const submit = screen.getByRole("button", { name: "Uđi" })
    expect(submit).toHaveProperty("disabled", true)
  })

  it("says that the password is wrong and marks both fields", async () => {
    start()
    await logIn("luka@example.test", "wrong")

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("Email ili lozinka nisu tačni.")
    for (const label of ["Email", "Lozinka"]) {
      const field = screen.getByLabelText(label)
      expect(field.getAttribute("aria-invalid")).toBe("true")
    }
    expect(screen.getByRole("button", { name: "Uđi" })).toHaveProperty(
      "disabled",
      false
    )
  })

  it("does not blame the password when the server is unreachable", async () => {
    const offline = () => Promise.reject(new TypeError("Failed to fetch"))
    const client = createOaiClient(MOCK_SUPABASE_CONFIG, offline)!
    render(<App client={client} chat={null} />)
    await logIn("luka@example.test")

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("Veza je pukla")
    expect(screen.getByLabelText("Lozinka").getAttribute("aria-invalid")).toBe(
      "false"
    )
  })

  it("shows and hides the password", async () => {
    start()
    const password = await screen.findByLabelText("Lozinka")
    const eye = screen.getByRole("button", { name: "Prikaži lozinku" })

    expect(password.getAttribute("type")).toBe("password")
    fireEvent.click(eye)
    expect(password.getAttribute("type")).toBe("text")
    expect(eye.getAttribute("aria-pressed")).toBe("true")
  })

  it("signs a kid in and greets them in the language of the profile", async () => {
    start()
    await logIn("kid@example.test")

    await heading("Ћао, Test Kid!")
    expect(document.documentElement.lang).toBe("sr-Cyrl")
    expect(screen.getByText("kid@example.test")).toBeTruthy()
    // Nobody can sign out from inside the app (D-034).
    expect(screen.queryByText("Одјави се")).toBeNull()
  })

  it("greets an adult in Turkish", async () => {
    start()
    await logIn("adult@example.test")

    await heading("Merhaba Test Adult")
    expect(screen.getByText("Bugün ne yapalım?")).toBeTruthy()
  })

  it("greets an adult in English", async () => {
    start()
    await logIn("en@example.test")

    await heading("Hello, Test English")
    expect(screen.getByText("What shall we do today?")).toBeTruthy()
    expect(document.documentElement.lang).toBe("en")
  })

  it("keeps the session over a reload", async () => {
    const first = start()
    await logIn("luka@example.test")
    await heading("Ćao, Luka!")
    first.unmount()

    render(
      <App
        chat={null}
        client={createOaiClient(
          MOCK_SUPABASE_CONFIG,
          createMockSupabaseFetch()
        )}
      />
    )
    await heading("Ćao, Luka!")
  })

  it("turns an inactive profile away and lets it sign out", async () => {
    const { accounts } = start()
    await logIn("inactive@example.test")

    await heading("Nemaš pristup")
    expect(screen.getByText("403")).toBeTruthy()
    // A device that never saw the profile does not know it is a child.
    expect(screen.getByText(/porodičnoj listi/)).toBeTruthy()

    accounts.find((a) => a.email === "inactive@example.test")!.active = true
    fireEvent.click(screen.getByRole("button", { name: "Proveri ponovo" }))
    await heading("Ćao, Test Off!")
  })

  it("signs out from the no access screen", async () => {
    start()
    await logIn("inactive@example.test")
    await heading("Nemaš pristup")

    fireEvent.click(screen.getByRole("button", { name: "Odjavi se" }))
    await heading("Prijava")
  })

  it("tells a child who was turned off to ask dad", async () => {
    const first = start()
    await logIn("luka@example.test")
    await heading("Ćao, Luka!")
    first.unmount()

    const accounts = mockAccounts()
    accounts.find((a) => a.email === "luka@example.test")!.active = false
    render(
      <App
        chat={null}
        client={createOaiClient(
          MOCK_SUPABASE_CONFIG,
          createMockSupabaseFetch({ accounts })
        )}
      />
    )

    await heading("Nemaš pristup")
    expect(
      screen.getByText(/Obrati se osobi koja vodi aplikaciju\./)
    ).toBeTruthy()
  })

  it.each([
    ["a name", { contactName: "Test Admin" }, "Za pomoć je tu: Test Admin."],
    ["no name", {}, "Obrati se osobi koja vodi aplikaciju."],
    [
      "a database without the function",
      { instanceSettings: false },
      "Obrati se osobi koja vodi aplikaciju.",
    ],
  ])("says before sign-in who helps, with %s", async (_, options, help) => {
    render(
      <App
        chat={null}
        client={createOaiClient(
          MOCK_SUPABASE_CONFIG,
          createMockSupabaseFetch(options)
        )}
      />
    )
    expect(await screen.findByText(`Nemaš nalog? ${help}`)).toBeTruthy()
  })

  it("offers to try again when the profile cannot be read", async () => {
    const mock = createMockSupabaseFetch()
    let down = true
    const client = createOaiClient(MOCK_SUPABASE_CONFIG, (input, init) =>
      down && String(input).includes("/rest/")
        ? Promise.resolve(Response.json({ message: "boom" }, { status: 400 }))
        : mock(input, init)
    )!
    render(<App client={client} chat={null} />)
    await logIn("luka@example.test")

    await heading("Veza je pukla")
    down = false
    fireEvent.click(screen.getByRole("button", { name: "Pokušaj ponovo" }))
    await heading("Ćao, Luka!")
  })

  it("keeps the language of the profile on the error screen", async () => {
    const first = start()
    await logIn("adult@example.test")
    await heading("Merhaba Test Adult")
    first.unmount()

    const mock = createMockSupabaseFetch()
    const client = createOaiClient(MOCK_SUPABASE_CONFIG, (input, init) =>
      String(input).includes("/rest/")
        ? Promise.resolve(Response.json({ message: "boom" }, { status: 400 }))
        : mock(input, init)
    )!
    render(<App client={client} chat={null} />)

    await heading("Bağlantı koptu")
    expect(screen.getByRole("button", { name: "Tekrar dene" })).toBeTruthy()
    expect(document.documentElement.lang).toBe("tr")
  })

  it("rotates the theme and saves it in the profile", async () => {
    // Wider than a phone, so the sidebar is on the page without opening it.
    const { accounts } = start()
    await logIn("luka@example.test")
    await heading("Ćao, Luka!")
    const luka = accounts.find((a) => a.email === "luka@example.test")!
    const toggle = screen.getByRole("button", { name: "Promeni temu" })

    // The system is light, so the first tap goes to dark.
    fireEvent.click(toggle)
    expect(screen.getByRole("status").textContent).toBe("Tema: Crna")
    fireEvent.click(toggle)
    expect(screen.getByRole("status").textContent).toBe("Tema: Tamno plava")

    expect([...document.documentElement.classList]).toEqual(["dark", "t-plava"])
    expect(localStorage.getItem("oai.theme")).toBe("plava")
    await vi.waitFor(() => expect(luka.theme).toBe("plava"))
  })

  it("applies the theme of the profile", async () => {
    const accounts = mockAccounts()
    accounts.find((a) => a.email === "luka@example.test")!.theme = "bordo"
    const client = createOaiClient(
      MOCK_SUPABASE_CONFIG,
      createMockSupabaseFetch({ accounts })
    )
    render(<App client={client} chat={null} />)
    await logIn("luka@example.test")
    await heading("Ćao, Luka!")

    expect([...document.documentElement.classList]).toEqual(["dark", "t-bordo"])
  })
})

describe("conversations", () => {
  const button = (name: string) => screen.findByRole("button", { name })
  const noButton = (name: string) => screen.queryByRole("button", { name })

  /** Opens the menu of a conversation and picks one of its items. */
  async function pick(title: string, item: string) {
    const row = (await button(title)).closest("li")!
    // The menu opens on a pointer or a key, which jsdom has only as a key.
    fireEvent.keyDown(within(row).getByRole("button", { name: "Još opcija" }), {
      key: "Enter",
    })
    fireEvent.click(await screen.findByRole("menuitem", { name: item }))
  }

  async function logInAsLuka(view = start()) {
    await logIn("luka@example.test")
    await button("Kako rade vulkani")
    return view
  }

  it("lists the own ones by date and marks those with a picture", async () => {
    await logInAsLuka()

    const groups = ["Danas", "Juče", "Ranije"].map((label) => {
      // The quota in the footer says "Danas" too.
      const group = screen.getByText(label, {
        selector: "[data-slot=sidebar-group-label]",
      }).parentElement!
      return within(group)
        .getAllByRole("listitem")
        .map((row) => row.textContent)
    })
    expect(groups).toEqual([
      ["Kako rade vulkani", "Razlomci na primeru pice"],
      ["Kviz o fudbalu", "Robot košarkaš"],
      ["Domaći iz srpskog", "Najbrže životinje", "Priča o zmaju"],
    ])
    expect((await button("Robot košarkaš")).querySelector("svg")).toBeTruthy()
    expect((await button("Kviz o fudbalu")).querySelector("svg")).toBeNull()
  })

  it("opens one and starts a new one", async () => {
    await logInAsLuka()
    const row = await button("Kviz o fudbalu")

    fireEvent.click(row)
    expect(row.getAttribute("aria-current")).toBe("page")
    // The header of a child shows the title, in place of the greeting.
    expect(screen.getByRole("banner").textContent).toBe("Kviz o fudbalu")
    expect(screen.queryByRole("heading", { name: "Ćao, Luka!" })).toBeNull()

    fireEvent.click(screen.getAllByText("Novi razgovor")[0])
    await heading("Ćao, Luka!")
    expect(row.getAttribute("aria-current")).toBeNull()
  })

  it("renames one and saves the new title", async () => {
    const { threads } = await logInAsLuka()
    await pick("Kako rade vulkani", "Preimenuj")

    const input = await screen.findByRole("textbox", {
      name: "Preimenuj razgovor",
    })
    expect(input).toHaveProperty("value", "Kako rade vulkani")
    fireEvent.change(input, { target: { value: "   " } })
    expect(await button("Sačuvaj")).toHaveProperty("disabled", true)
    fireEvent.change(input, { target: { value: "  Vulkani za domaći " } })
    fireEvent.click(await button("Sačuvaj"))

    await button("Vulkani za domaći")
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(threads.map((t) => t.title)).toContain("Vulkani za domaći")
  })

  it("does not delete without a confirmation", async () => {
    const { threads, server } = await logInAsLuka()
    await pick("Robot košarkaš", "Obriši")

    const dialog = await screen.findByRole("alertdialog")
    expect(dialog.textContent).toContain("„Robot košarkaš“ će nestati zauvek.")
    fireEvent.click(within(dialog).getByRole("button", { name: "Odustani" }))

    await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(await button("Robot košarkaš")).toBeTruthy()
    expect(threads.map((t) => t.title)).toContain("Robot košarkaš")
    expect(server.mock.calls.map(([, init]) => init?.method)).not.toContain(
      "DELETE"
    )
  })

  it("only hides the conversation of a kid, pictures and row stay (D-049)", async () => {
    const { threads, server } = await logInAsLuka()
    fireEvent.click(await button("Robot košarkaš"))
    await pick("Robot košarkaš", "Obriši")
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Obriši",
      })
    )

    await heading("Ćao, Luka!")
    expect(noButton("Robot košarkaš")).toBeNull()
    const kept = threads.find((t) => t.title === "Robot košarkaš")
    expect(kept?.deleted_at).toBeTruthy()
    const writes = server.mock.calls
      .filter(([, init]) => init?.method !== "GET" && init?.method)
      .map(
        ([input, init]) => `${init?.method} ${new URL(String(input)).pathname}`
      )
    expect(writes).toContain("POST /rest/v1/rpc/hide_thread")
    expect(writes.filter((w) => w.startsWith("DELETE"))).toEqual([])
  })

  it("keeps the dialog and the conversation when saving fails", async () => {
    const threads = mockThreads()
    const mock = createMockSupabaseFetch({ threads })
    const client = createOaiClient(MOCK_SUPABASE_CONFIG, (input, init) =>
      String(input).includes("hide_thread")
        ? Promise.resolve(Response.json({ message: "boom" }, { status: 400 }))
        : mock(input, init)
    )!
    render(<App client={client} chat={null} />)
    await logIn("luka@example.test")
    await pick("Kviz o fudbalu", "Obriši")
    const dialog = await screen.findByRole("alertdialog")
    const confirm = within(dialog).getByRole("button", { name: "Obriši" })
    fireEvent.click(confirm)

    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "Veza je pukla"
    )
    expect(confirm).toHaveProperty("disabled", false)
    expect(threads.map((t) => t.title)).toContain("Kviz o fudbalu")
  })

  it("says that there are none yet", async () => {
    start()
    await logIn("admin@example.test")

    await screen.findByText("Još nema razgovora")
  })

  it("offers to read the list again when that fails", async () => {
    const mock = createMockSupabaseFetch()
    let down = true
    const client = createOaiClient(MOCK_SUPABASE_CONFIG, (input, init) =>
      down && String(input).includes("/rest/v1/threads")
        ? Promise.resolve(Response.json({ message: "boom" }, { status: 400 }))
        : mock(input, init)
    )!
    render(<App client={client} chat={null} />)
    await logIn("luka@example.test")

    const retry = await button("Pokušaj ponovo")
    down = false
    fireEvent.click(retry)
    await button("Kako rade vulkani")
  })

  it("names an untitled one and shows only the own ones", async () => {
    start()
    await logIn("kid@example.test")

    await button("Зашто је небо плаво")
    // The sidebar action and the untitled conversation.
    expect(screen.getByText("Раније").parentElement!.textContent).toContain(
      "Нови разговор"
    )
    expect(noButton("Kako rade vulkani")).toBeNull()
  })
})
