import { useEffect, useState } from "react"
import { LoginScreen } from "./auth/LoginScreen.tsx"
import { NoAccessScreen } from "./auth/NoAccessScreen.tsx"
import { signIn, signOut } from "./auth/sign-in.ts"
import { LoadErrorScreen, LoadingScreen } from "./auth/StatusScreens.tsx"
import { useAccount } from "./auth/useAccount.ts"
import type { ChatClientConfig } from "./chat/stream.ts"
import { ContactContext, DEFAULT_LOCALE, LocaleContext } from "./i18n/index.ts"
import type { OaiClient } from "./lib/supabase.ts"
import { AppShell } from "./shell/AppShell.tsx"
import { readCachedTheme } from "./theme/theme.ts"
import { useTheme } from "./theme/useTheme.ts"

/** Both are null when the build has no server configured. */
export default function App({
  client,
  chat,
}: {
  client: OaiClient | null
  chat: ChatClientConfig | null
}) {
  const { account, uiLocale, retry, setTheme } = useAccount(client)
  const theme = useTheme(
    account.status === "ready" ? account.profile.theme : readCachedTheme()
  )

  const locale = uiLocale ?? DEFAULT_LOCALE

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  // Asked beside the sign-in, never before it: without an answer (also from a
  // database without the function) the texts name nobody.
  const [contact, setContact] = useState<string | null>(null)
  useEffect(() => {
    void client?.rpc("contact_name").then(({ data }) => setContact(data))
  }, [client])

  function screen() {
    switch (account.status) {
      case "loading":
        return <LoadingScreen />
      case "signed-out":
        return (
          <LoginScreen
            onSignIn={
              client && ((email, password) => signIn(client, email, password))
            }
          />
        )
      case "no-access":
        return (
          <NoAccessScreen
            // Unknown on a device that never saw the profile: the neutral text.
            kid={account.member?.role === "kid"}
            busy={account.busy}
            onRetry={retry}
            onSignOut={() => client && void signOut(client)}
          />
        )
      case "error":
        return <LoadErrorScreen busy={account.busy} onRetry={retry} />
      case "ready":
        return (
          <AppShell
            // Only a configured client can sign anyone in.
            client={client!}
            chatConfig={chat!}
            onAccessLost={retry}
            // Nothing of one member stays on the screen of the next.
            key={account.profile.id}
            profile={account.profile}
            theme={theme}
            onThemeChange={setTheme}
          />
        )
    }
  }

  return (
    <LocaleContext value={locale}>
      <ContactContext value={contact}>{screen()}</ContactContext>
    </LocaleContext>
  )
}
