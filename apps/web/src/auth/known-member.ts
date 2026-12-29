// A profile that cannot be read (loading, offline, or turned off: RLS) still
// has a language, and the "no access" screen its wording: both come from the
// last time this device saw it.

import { isLocale } from "../i18n/index.ts"
import { readStored, writeStored } from "../lib/storage.ts"
import type { Profile } from "../lib/supabase.ts"

export type KnownMember = Pick<Profile, "id" | "role" | "ui_locale">

const STORAGE_KEY = "oai.member"

export function rememberMember({ id, role, ui_locale }: Profile) {
  writeStored(STORAGE_KEY, JSON.stringify({ id, role, ui_locale }))
}

/** `null`: nobody to compare with, so the member last seen on this device. */
export function recallMember(id: string | null): KnownMember | null {
  try {
    const member = JSON.parse(readStored(STORAGE_KEY) ?? "") as KnownMember
    const same = id === null || member?.id === id
    return same && isLocale(member?.ui_locale) ? member : null
  } catch {
    return null
  }
}
