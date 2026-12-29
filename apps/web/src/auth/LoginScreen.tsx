// The sign-in screen, by docs/design (login, login-error). Plain shadcn/ui.

import { CircleAlert, Eye, EyeOff } from "lucide-react"
import { useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { useT } from "../i18n/index.ts"
import { InstallCard } from "../install/InstallCard.tsx"
import type { SignInError } from "./sign-in.ts"

export function LoginScreen({
  onSignIn,
}: {
  /** null: the build has no server to sign in to. */
  onSignIn:
    ((email: string, password: string) => Promise<SignInError | null>) | null
}) {
  const t = useT()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [failure, setFailure] = useState<SignInError | null>(null)

  const error = onSignIn ? failure : "connection"
  const wrong = error === "credentials"

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!onSignIn || submitting) return
    setSubmitting(true)
    setFailure(null)
    const result = await onSignIn(email, password)
    // On success the button keeps waiting until the app replaces this screen.
    if (result) {
      setFailure(result)
      setSubmitting(false)
    }
  }

  return (
    <main className="screen-padding flex min-h-svh flex-col items-center justify-center gap-[22px]">
      <img src="/oai-app-icon.svg" alt="OAI" className="size-24" />
      <InstallCard />
      <Card className="w-full max-w-sm border shadow-xs ring-0 gap-[18px] [--card-spacing:--spacing(6)]">
        <form onSubmit={submit} className="contents">
          <CardHeader>
            <h1 className="text-lg font-semibold">{t("login.title")}</h1>
            <CardDescription className="text-[13.5px]">
              {t("login.subtitle")}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4.5">
            {error && (
              <Alert variant="destructive" className="px-4 py-2.5">
                <CircleAlert />
                <AlertTitle>
                  {t(wrong ? "login.error.title" : "chat.error.title")}
                </AlertTitle>
                <AlertDescription>{t("login.error.body")}</AlertDescription>
              </Alert>
            )}
            <div className="grid gap-2">
              <Label htmlFor="login-email">{t("login.email")}</Label>
              <Input
                id="login-email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                required
                placeholder={t("login.email.placeholder")}
                className="h-9 px-3 dark:aria-invalid:border-destructive"
                aria-invalid={wrong}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="login-password">{t("login.password")}</Label>
              <InputGroup className="h-9">
                <InputGroupInput
                  id="login-password"
                  className="px-3"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  autoCapitalize="none"
                  required
                  placeholder="••••••••"
                  aria-invalid={wrong}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    className="text-foreground"
                    aria-label={t("login.password.show")}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((shown) => !shown)}
                  >
                    {showPassword ? <EyeOff /> : <Eye />}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </div>
          </CardContent>
          <CardFooter className="border-0 bg-transparent pt-0">
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={!onSignIn || submitting}
            >
              {t(submitting ? "login.submitting" : "login.submit")}
            </Button>
          </CardFooter>
        </form>
      </Card>
      <p className="text-center text-[13px] text-muted-foreground">
        {t("login.help")}
      </p>
    </main>
  )
}
