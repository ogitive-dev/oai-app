// Which way to install the app this device offers (D-042). Pure, so that every
// platform can be tested; useInstall.ts reads the browser.

/** "prompt": a button; "ios": the Share steps; "mac": the Safari menu. */
export type InstallVariant = "prompt" | "ios" | "mac"

export interface InstallEnvironment {
  /** Opened from the icon of the installed app. */
  standalone: boolean
  /** The browser reported `appinstalled` since the page was opened. */
  installed: boolean
  /** A `beforeinstallprompt` event is waiting to be used. */
  canPrompt: boolean
  userAgent: string
  maxTouchPoints: number
}

/** The other browsers of iOS, which add to the home screen only since 16.4. */
const IOS_THIRD_PARTY = /CriOS|FxiOS|EdgiOS|OPiOS/
/** Browsers of a Mac that name Safari too, but have no "Add to Dock". */
const NOT_SAFARI = /Chrome|Chromium|CriOS|FxiOS|Edg|OPR/

/** null: nothing to offer, the app is installed or cannot be. */
export function installVariant({
  standalone,
  installed,
  canPrompt,
  userAgent,
  maxTouchPoints,
}: InstallEnvironment): InstallVariant | null {
  if (standalone || installed) return null
  if (canPrompt) return "prompt"

  const mac = userAgent.includes("Macintosh")
  // An iPad asks for desktop pages as a Mac, but no Mac has a touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || (mac && maxTouchPoints > 1)) {
    // A page inside another app does not name Safari and cannot be added.
    if (!userAgent.includes("Safari/")) return null
    const os = /OS (\d+)_(\d+)/.exec(userAgent)
    const tooOld =
      IOS_THIRD_PARTY.test(userAgent) &&
      os !== null &&
      Number(os[1]) * 100 + Number(os[2]) < 1604
    return tooOld ? null : "ios"
  }

  if (mac && userAgent.includes("Safari/") && !NOT_SAFARI.test(userAgent)) {
    const version = /Version\/(\d+)/.exec(userAgent)
    return Number(version?.[1]) >= 17 ? "mac" : null
  }
  return null
}

/** When "Ne sada" was pressed, in milliseconds. */
export const DISMISSED_KEY = "oai.installDismissedAt"
export const DISMISS_MS = 14 * 24 * 60 * 60 * 1000

/** "Ne sada" hides the banner inside the app for 14 days. */
export function isDismissed(stored: string | null, now: number) {
  // A time far in the future (a clock that was wrong) does not hide it for good.
  return stored !== null && Math.abs(now - Number(stored)) < DISMISS_MS
}
