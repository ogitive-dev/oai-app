// Made-up paragraphs about a country, as an admin would store them (#91).
import type { CountryTexts } from "../../functions/_shared/contract/index.ts"

const bands = (text: string) => ({
  "6-12": `${text} (child)`,
  "13-17": `${text} (teen)`,
})

export const COUNTRY: CountryTexts = {
  "sr-Latn": bands("Dete živi u Primeriji."),
  "sr-Cyrl": bands("Дете живи у Примерији."),
  tr: bands("Çocuk Örnekya'da yaşıyor."),
  en: bands("The child lives in Exampleland."),
}
