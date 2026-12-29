import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LocaleContext } from "../i18n/index.ts"
import { InstallBanner } from "./InstallBanner.tsx"
import { InstallCard } from "./InstallCard.tsx"
import { useInstall } from "./useInstall.ts"
import { DISMISS_MS, DISMISSED_KEY } from "./variant.ts"

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"

let standalone = false

beforeEach(() => {
  standalone = false
  vi.stubGlobal("matchMedia", () => ({
    matches: standalone,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
})

afterEach(() => {
  cleanup()
  // Nothing stays offered for the next test: an event is offered and used up.
  offerInstall()
  const { result } = renderHook(useInstall)
  act(() => result.current.install())
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** What Chrome sends when the app can be installed. */
function offerInstall() {
  const prompt = vi.fn(() => Promise.resolve())
  const event = Object.assign(
    new Event("beforeinstallprompt", { cancelable: true }),
    { prompt }
  )
  act(() => void window.dispatchEvent(event))
  return { event, prompt }
}

const region = () =>
  screen.queryByRole("region", { name: "Dodaj aplikaciju na telefon" })
const button = (name: string) => screen.queryByRole("button", { name })

describe.each([
  ["InstallCard", InstallCard],
  ["InstallBanner", InstallBanner],
])("%s", (_name, Component) => {
  it("shows nothing where the browser cannot install", () => {
    render(<Component />)
    expect(region()).toBeNull()
  })

  it("opens the dialog of the browser once", () => {
    render(<Component />)
    const { event, prompt } = offerInstall()
    expect(event.defaultPrevented).toBe(true)

    fireEvent.click(button("Instaliraj")!)
    expect(prompt).toHaveBeenCalledTimes(1)
    expect(region()).toBeNull()
  })

  it("disappears once the app is installed", () => {
    render(<Component />)
    offerInstall()
    expect(region()).toBeTruthy()

    act(() => void window.dispatchEvent(new Event("appinstalled")))
    expect(region()).toBeNull()
  })

  it("is never shown by the installed app", () => {
    standalone = true
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE)
    render(<Component />)
    offerInstall()
    expect(region()).toBeNull()
  })

  it("leads an iPhone through the steps", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE)
    render(<Component />)
    expect(screen.getAllByRole("listitem")).toHaveLength(3)
    expect(button("Instaliraj")).toBeNull()
  })
})

describe("login card", () => {
  it("tells an iPhone to sign in inside the installed app", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE)
    render(<InstallCard />)
    expect(
      screen.getByText("Prijavi se tek u aplikaciji sa ikonice.")
    ).toBeTruthy()
  })

  it("has no way to put it off, and ignores the one of the banner", () => {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()))
    render(<InstallCard />)
    offerInstall()
    expect(region()).toBeTruthy()
    expect(button("Ne sada")).toBeNull()
  })

  it("speaks the language of the surroundings", () => {
    render(
      <LocaleContext value="sr-Cyrl">
        <InstallCard />
      </LocaleContext>
    )
    offerInstall()
    expect(screen.getByRole("button", { name: "Инсталирај" })).toBeTruthy()
  })
})

describe("banner in the app", () => {
  it("stays away for 14 days after 'Ne sada'", () => {
    const start = Date.now()
    const now = vi.spyOn(Date, "now").mockReturnValue(start)
    const first = render(<InstallBanner />)
    offerInstall()
    fireEvent.click(button("Ne sada")!)
    expect(region()).toBeNull()
    expect(localStorage.getItem(DISMISSED_KEY)).toBe(String(start))
    first.unmount()

    now.mockReturnValue(start + DISMISS_MS - 1)
    const second = render(<InstallBanner />)
    expect(region()).toBeNull()
    second.unmount()

    now.mockReturnValue(start + DISMISS_MS)
    render(<InstallBanner />)
    expect(region()).toBeTruthy()
  })

  it("goes away even when the storage cannot keep the choice", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked")
    })
    render(<InstallBanner />)
    offerInstall()
    fireEvent.click(button("Ne sada")!)
    expect(region()).toBeNull()
  })
})
