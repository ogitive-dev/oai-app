// The main flows against the local stack: real GoTrue, PostgREST, Storage and
// oai-chat, with a mock only in place of 1min (mock-onemin.ts).

import { expect, type Page } from "@playwright/test"
import {
  ask,
  closeSidebar,
  consoleErrors,
  deleteOpenThread,
  newThread,
  openSidebar,
  openThread,
  reloadWithThreads,
  row,
  signIn,
} from "../app.ts"
import { STACK_URL } from "../target.ts"
import {
  pictures,
  rows,
  seedThread,
  spend,
  test,
  type Member,
} from "./fixtures.ts"

test.skip(
  !STACK_URL,
  "needs the local Supabase: scripts/oai/docker-host.sh run -- pnpm e2e"
)

// What mock-onemin.ts answers, and how it names a conversation.
const ANSWER = "Небо је плаво јер ваздух расипа плаву светлост."
const TITLE = "Зашто је небо плаво"
/** The first answer of a run also starts the function. */
const SLOW = { timeout: 20_000 }

const greeting = (page: Page) =>
  page.getByRole("heading", { name: /(Ćao|Zdravo), Luka/ })

async function logIn(page: Page, member: Member) {
  await page.goto("/")
  await signIn(page, member.email, member.password)
  await expect(greeting(page)).toBeVisible()
}

const messagesOf = (threadId: string) =>
  rows(
    `messages?thread_id=eq.${threadId}&order=created_at&select=role,content,status,image_path`
  )

const threadsOf = (member: Member) =>
  rows<{ id: string; title: string | null }>(
    `threads?owner_id=eq.${member.id}&order=created_at&select=id,title`
  )

test("signs in with the right password only, and stays signed in", async ({
  page,
  isMobile,
  join,
}) => {
  const member = await join()
  await page.goto("/")
  await signIn(page, member.email, "wrong-password")
  await expect(page.getByRole("alert")).toContainText(
    "Email ili lozinka nisu tačni."
  )

  // The refused sign-in is in the console; nothing after it may be.
  const errors = consoleErrors(page)
  await signIn(page, member.email, member.password)
  await expect(greeting(page)).toBeVisible()
  await openSidebar(page, isMobile)
  await expect(page.getByText(member.email)).toBeVisible()
  await expect(page.getByText("Još nema razgovora")).toBeVisible()

  await page.reload()
  await expect(greeting(page)).toBeVisible()
  expect(errors).toEqual([])
})

test("starts a new conversation, whose answer streams in", async ({
  page,
  isMobile,
  join,
}) => {
  const errors = consoleErrors(page)
  const member = await join()
  await seedThread(member, "Stari razgovor", 8, ["Prvo pitanje", "Odgovor"])
  await logIn(page, member)
  await openThread(page, isMobile, "Stari razgovor")
  await expect(page.getByText("Prvo pitanje")).toBeVisible()

  await newThread(page)
  await expect(greeting(page)).toBeVisible()
  await expect(page.getByText("Prvo pitanje")).toBeHidden()

  await ask(page, "Koje je boje nebo?")
  // The start is on the screen while the end is still on its way.
  await page.waitForFunction(() =>
    [...document.querySelectorAll('[aria-busy="true"]')].some(
      ({ textContent }) =>
        textContent!.includes("Небо") &&
        !textContent!.includes("светлост") &&
        !!document.querySelector('button[aria-label="Stani"]')
    )
  )
  await expect(page.getByText(ANSWER)).toBeVisible(SLOW)
  await expect(page.getByRole("button", { name: "Kopiraj" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Stani" })).toBeHidden()
  await expect(page.locator("header")).toHaveText(TITLE, SLOW)
  await openSidebar(page, isMobile)
  await expect(row(page, TITLE)).toBeVisible()

  const threads = await threadsOf(member)
  expect(threads.map((thread) => thread.title)).toEqual([
    "Stari razgovor",
    TITLE,
  ])
  expect(await messagesOf(threads[1].id)).toMatchObject([
    { role: "user", content: "Koje je boje nebo?", status: "complete" },
    { role: "assistant", status: "complete" },
  ])
  expect(errors).toEqual([])
})

test("continues an old conversation, and keeps it", async ({
  page,
  isMobile,
  join,
}) => {
  const errors = consoleErrors(page)
  const member = await join()
  const id = await seedThread(member, "Domaći iz prirode", 8, [
    "Koliko nogu ima pauk?",
    "Pauk ima osam nogu.",
  ])
  await logIn(page, member)
  await openSidebar(page, isMobile)
  await expect(page.getByText("Ranije", { exact: true })).toBeVisible()
  await closeSidebar(page, isMobile)
  await openThread(page, isMobile, "Domaći iz prirode")
  await expect(page.getByText("Pauk ima osam nogu.")).toBeVisible()

  await ask(page, "A koliko očiju?")
  await expect(page.getByText(ANSWER)).toBeVisible(SLOW)
  // Both answers are complete: a reload now would not cut the new one off.
  await expect(page.getByRole("button", { name: "Kopiraj" })).toHaveCount(2)
  // It keeps the name it had.
  await expect(page.locator("header")).toHaveText("Domaći iz prirode")

  await reloadWithThreads(page)
  await openThread(page, isMobile, "Domaći iz prirode")
  await expect(page.getByText("Pauk ima osam nogu.")).toBeVisible()
  await expect(page.getByText("A koliko očiju?")).toBeVisible()
  await expect(page.getByText(ANSWER)).toBeVisible()

  expect((await threadsOf(member)).map((thread) => thread.id)).toEqual([id])
  expect((await messagesOf(id)).map((message) => message.role)).toEqual([
    "user",
    "assistant",
    "user",
    "assistant",
  ])
  expect(errors).toEqual([])
})

test("deletes a conversation with its picture, and nothing else", async ({
  page,
  isMobile,
  join,
}) => {
  const errors = consoleErrors(page)
  // Adults and admins delete for good (a kid only hides, see the next test).
  const member = await join({ role: "admin" })
  const kept = await seedThread(member, "Ostaje", 1, ["Pitanje", "Odgovor"])
  await logIn(page, member)
  await page.getByRole("radio", { name: "Nacrtaj" }).click()
  await ask(page, "Crvena raketa")
  await expect(page.getByRole("img", { name: "Crvena raketa" })).toBeVisible(
    SLOW
  )
  await expect(page.locator("header")).toHaveText(TITLE, SLOW)
  const drawn = (await threadsOf(member)).find((thread) => thread.id !== kept)!
  expect(await pictures(member.id, drawn.id)).toHaveLength(1)

  await deleteOpenThread(page, isMobile)
  await expect(row(page, TITLE)).toHaveCount(0)
  await expect(row(page, "Ostaje")).toBeVisible()
  await closeSidebar(page, isMobile)
  // The deleted conversation is not left on the screen: a new one is, still in
  // the drawing mode.
  await expect(
    page.getByRole("heading", { name: "Šta da nacrtam?" })
  ).toBeVisible()

  await reloadWithThreads(page)
  await openSidebar(page, isMobile)
  await expect(row(page, "Ostaje")).toBeVisible()
  await expect(row(page, TITLE)).toHaveCount(0)

  expect((await threadsOf(member)).map((thread) => thread.id)).toEqual([kept])
  expect(await messagesOf(drawn.id)).toEqual([])
  expect(await pictures(member.id, drawn.id)).toEqual([])
  expect(errors).toEqual([])
})

test("hides a kid's conversation instead of deleting it", async ({
  page,
  isMobile,
  join,
}) => {
  const errors = consoleErrors(page)
  const member = await join()
  const hidden = await seedThread(member, "Sakriven", 1, ["Pitanje", "Odgovor"])
  const kept = await seedThread(member, "Ostaje", 2, ["Pitanje", "Odgovor"])
  await logIn(page, member)
  await openThread(page, isMobile, "Sakriven")
  await deleteOpenThread(page, isMobile)
  await expect(row(page, "Sakriven")).toHaveCount(0)
  await expect(row(page, "Ostaje")).toBeVisible()
  await closeSidebar(page, isMobile)

  await reloadWithThreads(page)
  await openSidebar(page, isMobile)
  await expect(row(page, "Sakriven")).toHaveCount(0)
  await expect(row(page, "Ostaje")).toBeVisible()

  // The row and its messages stay in the database, only marked as deleted.
  const stored = await rows<{ id: string; deleted_at: string | null }>(
    `threads?owner_id=eq.${member.id}&order=created_at&select=id,deleted_at`
  )
  expect(stored.map((thread) => thread.id)).toEqual([kept, hidden])
  expect(stored[0].deleted_at).toBeNull()
  expect(stored[1].deleted_at).not.toBeNull()
  expect(await messagesOf(hidden)).toHaveLength(2)
  expect(errors).toEqual([])
})

test("shows the plan running low, then locks when 1min says it is used up", async ({
  page,
  isMobile,
  join,
}) => {
  const errors = consoleErrors(page)
  const member = await join({ plan: 1_000_000 })
  const today = page.getByRole("progressbar", { name: "Danas" })
  const month = page.getByRole("progressbar", { name: "Ovaj mesec" })
  const warning = page.getByText(
    "Ovog meseca je potrošeno skoro sve što je planirano."
  )
  await logIn(page, member)
  await openSidebar(page, isMobile)
  await expect(today).toHaveAttribute("aria-valuetext", "dosta je ostalo")
  await expect(month).toHaveAttribute("aria-valuetext", /^puni se /)
  await closeSidebar(page, isMobile)
  await expect(warning).toHaveCount(0)

  await spend(member, 820_000)
  await page.reload()
  await expect(warning).toBeVisible()
  await openSidebar(page, isMobile)
  await expect(month).toHaveAttribute("aria-valuetext", "skoro potrošeno")
  // Which of the two depends on the days left in the month.
  await expect(today).toHaveAttribute(
    "aria-valuetext",
    /^(još malo za danas|za danas potrošeno)$/
  )
  await closeSidebar(page, isMobile)

  await ask(page, "mock:limit")
  await expect(page.getByText("Ovog meseca smo potrošili sve")).toBeVisible(
    SLOW
  )
  // Who to ask depends on the contact in the settings (#91).
  await expect(
    page.getByText(
      /^Ponovo radi .+ (Za pomoć je tu: .+|Obrati se osobi koja vodi aplikaciju)\.$/
    )
  ).toBeVisible()
  await expect(page.getByRole("textbox")).toBeDisabled()
  await expect(page.getByRole("button", { name: "Pošalji" })).toBeDisabled()
  await expect(page.getByRole("radio", { name: "Nacrtaj" })).toBeDisabled()
  // Nothing was charged for the refused question.
  expect(await rows(`usage?profile_id=eq.${member.id}&select=id`)).toHaveLength(
    1
  )
  expect(errors).toEqual([])
})

test("says once that the plan of the day is spent, and goes on", async ({
  page,
  isMobile,
  join,
}) => {
  const errors = consoleErrors(page)
  // One answer costs more than the whole of this plan.
  const member = await join({ plan: 1000 })
  await logIn(page, member)

  await ask(page, "Koje je boje nebo?")
  await expect(
    page.getByText(
      "Za danas je potrošeno planirano. Možeš još, sutra ima više."
    )
  ).toBeVisible(SLOW)
  await expect(page.getByRole("textbox")).toBeEnabled()
  await openSidebar(page, isMobile)
  await expect(
    page.getByRole("progressbar", { name: "Danas" })
  ).toHaveAttribute("aria-valuetext", "za danas potrošeno")
  await expect(
    page.getByRole("progressbar", { name: "Ovaj mesec" })
  ).toHaveAttribute("aria-valuetext", "pri kraju")
  expect(errors).toEqual([])
})

test("draws a picture that stays and can be saved", async ({
  page,
  isMobile,
  join,
}) => {
  const errors = consoleErrors(page)
  const member = await join()
  await logIn(page, member)
  await page.getByRole("radio", { name: "Nacrtaj" }).click()
  await ask(page, "Mačka astronaut")

  const picture = page.getByRole("img", { name: "Mačka astronaut" })
  await expect(picture).toBeVisible(SLOW)
  // A broken picture is "visible" too, so check that it really decoded.
  await expect(picture).toHaveJSProperty("complete", true)
  await expect(picture).not.toHaveJSProperty("naturalWidth", 0)
  await expect(page.getByRole("link", { name: "Preuzmi" })).toHaveAttribute(
    "download",
    /^oai-.+\.webp$/
  )
  await expect(page.locator("header")).toHaveText(TITLE, SLOW)
  const download = page.waitForEvent("download")
  await page.getByRole("link", { name: "Preuzmi" }).click()
  expect((await download).suggestedFilename()).toMatch(/\.webp$/)

  await reloadWithThreads(page)
  await openThread(page, isMobile, TITLE)
  await expect(picture).not.toHaveJSProperty("naturalWidth", 0)

  const [thread] = await threadsOf(member)
  const [, answer] = await messagesOf(thread.id)
  expect(answer.image_path).toContain(`${member.id}/${thread.id}/`)
  expect(
    await rows(`usage?profile_id=eq.${member.id}&select=model,credits`)
  ).toContainEqual({ model: "gpt-image-2.5-flare", credits: 17745 })
  expect(errors).toEqual([])
})
