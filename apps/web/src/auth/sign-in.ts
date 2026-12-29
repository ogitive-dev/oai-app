import type { OaiClient } from "../lib/supabase.ts"

export type SignInError = "credentials" | "connection"

/** null on success; the new session then arrives through `useAccount`. */
export async function signIn(
  client: OaiClient,
  email: string,
  password: string
): Promise<SignInError | null> {
  try {
    const { error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    if (!error) return null
    // GoTrue answers 400 for a wrong password and for a banned user. Anything
    // else (offline, rate limit, server down) says nothing about the password.
    return error.status === 400 ? "credentials" : "connection"
  } catch {
    return "connection"
  }
}

/** This device only: the member stays signed in elsewhere. */
export async function signOut(client: OaiClient) {
  await client.auth.signOut({ scope: "local" })
}
