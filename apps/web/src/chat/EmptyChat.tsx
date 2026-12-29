// A conversation without messages (docs/design: chat-empty, draw-input).
// Built on shadcn Empty.

import type { ChatMode } from "@oai/shared"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
} from "@/components/ui/empty"
import { useT } from "../i18n/index.ts"
import type { Profile } from "../lib/supabase.ts"
import { suggestionsFor, type Suggestion } from "./suggestions.ts"

export function EmptyChat({
  profile,
  mode,
  onSuggestion,
  offersDraw,
  offersSuggestions,
}: {
  profile: Profile
  mode: ChatMode
  onSuggestion: (text: string, suggestion: Suggestion) => void
  offersDraw: boolean
  offersSuggestions: boolean
}) {
  const t = useT()
  const audience = profile.role === "kid" ? "kid" : "adult"
  const draw = mode === "draw"

  return (
    <Empty className="min-h-0 flex-1 px-5 md:px-12 justify-center gap-[24px] overflow-y-auto border-0">
      <EmptyHeader className="max-w-md gap-1.5">
        <img src="/oai-app-icon.svg" alt="OAI" className="size-16" />
        <h1 className="mt-2.5 text-[22px] font-semibold tracking-tight">
          {draw
            ? t("draw.title")
            : t(`chat.greeting.${audience}`, { name: profile.display_name })}
        </h1>
        <EmptyDescription>
          {t(draw ? "draw.subtitle" : `chat.subtitle.${audience}`)}
        </EmptyDescription>
      </EmptyHeader>
      {!draw && offersSuggestions && (
        <EmptyContent className="max-w-md gap-2 text-wrap">
          {suggestionsFor(profile)
            .filter((suggestion) => offersDraw || !suggestion.draw)
            .map(({ key, icon: Icon, ...suggestion }) => (
              <Button
                key={key}
                variant="outline"
                className="h-auto w-full justify-start gap-2.5 bg-card px-3 py-[10.5px] text-left text-[13.5px] font-normal whitespace-normal"
                onClick={() =>
                  onSuggestion(t(key), { key, icon: Icon, ...suggestion })
                }
              >
                <Icon className="text-muted-foreground" />
                {t(key)}
              </Button>
            ))}
        </EmptyContent>
      )}
    </Empty>
  )
}
