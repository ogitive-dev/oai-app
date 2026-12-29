/** A range such as "9–12" stays on one line. */
export const unbroken = (text: string) => text.replace("–", "\u2060–\u2060")
