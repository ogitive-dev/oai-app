// The push texts of docs/copy.md ("Web Push", "Množina"). A push never carries
// a category, a reason or a word of the child (D-054): only the name and counts.

import { INSTANCE } from "./instance.ts"

/** Who sends the pushes, for the push services (VAPID "sub", RFC 8292). */
export const VAPID_SUBJECT = `https://${INSTANCE.domain}`

export type PushLocale = "sr-Latn" | "sr-Cyrl" | "tr" | "en"

interface PushTexts {
  /** {name} */
  urgentTitle: string
  urgentBody: string
  title: string
  /** {name}, {questions}, {flagged} */
  child: string
  /** {name}, {questions} */
  childOk: string
  sep: string
  questions: { one: string; few: string; other: string }
  flagged: { one: string; few: string; other: string }
}

export const PUSH_TEXTS: Record<PushLocale, PushTexts> = {
  "sr-Latn": {
    urgentTitle: "OAI · {name}",
    urgentBody: "Nešto u razgovoru traži tvoju pažnju. Otvori OAI.",
    title: "Nedeljni pregled je spreman",
    child: "{name}: {questions}, {flagged}",
    childOk: "{name}: {questions}, sve u redu",
    sep: " · ",
    questions: {
      one: "{n} pitanje",
      few: "{n} pitanja",
      other: "{n} pitanja",
    },
    flagged: {
      one: "{n} označena",
      few: "{n} označene",
      other: "{n} označenih",
    },
  },
  "sr-Cyrl": {
    urgentTitle: "OAI · {name}",
    urgentBody: "Нешто у разговору тражи твоју пажњу. Отвори OAI.",
    title: "Недељни преглед је спреман",
    child: "{name}: {questions}, {flagged}",
    childOk: "{name}: {questions}, све у реду",
    sep: " · ",
    questions: {
      one: "{n} питање",
      few: "{n} питања",
      other: "{n} питања",
    },
    flagged: {
      one: "{n} означена",
      few: "{n} означене",
      other: "{n} означених",
    },
  },
  tr: {
    urgentTitle: "OAI · {name}",
    urgentBody: "Sohbette dikkatini gerektiren bir şey var. OAI'yi aç.",
    title: "Haftalık özet hazır",
    child: "{name}: {questions}, {flagged}",
    childOk: "{name}: {questions}, her şey yolunda",
    sep: " · ",
    questions: { one: "{n} soru", few: "{n} soru", other: "{n} soru" },
    flagged: {
      one: "{n} işaretli",
      few: "{n} işaretli",
      other: "{n} işaretli",
    },
  },
  en: {
    urgentTitle: "OAI · {name}",
    urgentBody: "Something in a chat needs your attention. Open OAI.",
    title: "The weekly overview is ready",
    child: "{name}: {questions}, {flagged}",
    childOk: "{name}: {questions}, all fine",
    sep: " · ",
    questions: {
      one: "{n} question",
      few: "{n} questions",
      other: "{n} questions",
    },
    flagged: { one: "{n} flagged", few: "{n} flagged", other: "{n} flagged" },
  },
}
