import { INSTANCE } from "../../functions/_shared/config/instance.ts"
import { STRENGTH_MODELS } from "../../functions/_shared/config/models.ts"
import { describe, expect, it } from "vitest"
import markdown from "../../../config/review-prompt.md?raw"
import { REVIEW_PROMPT } from "../../functions/_shared/config/review-prompt.ts"
import type {
  CompletionRequest,
  TextProvider,
} from "../../functions/_shared/providers/types.ts"
import { ProviderError } from "../../functions/_shared/providers/types.ts"
import {
  createReviewHandler,
  isSummaryHour,
  SECRET_HEADER,
} from "../../functions/oai-review/handler.ts"
import { periodEnd, weeklyPush } from "../../functions/oai-review/weekly.ts"
import {
  encrypt,
  fromBase64url,
  toBase64url,
  type PushSubscription,
  type VapidKeys,
} from "../../functions/oai-review/webpush.ts"
import { fakePushService, newVapidKeys } from "./fake-push.ts"
import type { ChosenModels } from "../../functions/_shared/contract/index.ts"
import {
  AGE_GROUPS,
  type AgeGroup,
} from "../../functions/_shared/contract/index.ts"
import {
  CATEGORIES,
  type ContextMessage,
  type ExpiredThread,
  type Locale,
  type NewReview,
  type PendingMessage,
  type Recipient,
  type ReviewStore,
  type SummaryNotice,
  type ReviewUsage,
  type UrgentNotice,
} from "../../functions/oai-review/store.ts"

const SECRET = "review-secret"
const SERIOUS =
  /Self-harm, violence, threats, sexual content and contact with a stranger/
const NOW = new Date("2026-12-12T10:00:00Z")

class FakeReviewStore implements ReviewStore {
  pending: PendingMessage[] = []
  reviews: NewReview[] = []
  usage: ReviewUsage[] = []
  locales: Locale[] = ["sr-Latn", "tr"]
  ageGroups = new Map<string, AgeGroup>()
  admin: string | null = "admin-1"
  key: string | null = "key-admin"
  expired: ExpiredThread[] = []
  deletedImages: string[] = []
  deletedThreads: string[] = []
  expiredBefore: Date | null = null
  built: Date[] = []
  summaries: SummaryNotice[] = []
  notified = new Set<string>()
  recipients: Recipient[] = [
    { profileId: "dad", locale: "sr-Latn" },
    { profileId: "mom", locale: "tr" },
  ]
  summariesBefore: Date | null = null
  vaultSecret: string | null = null
  secretReads = 0

  async getReviewSecret() {
    this.secretReads += 1
    return this.vaultSecret
  }
  async listPending(limit: number) {
    const done = new Set(this.reviews.map((r) => r.messageId))
    return this.pending.filter((m) => !done.has(m.messageId)).slice(0, limit)
  }
  async listContext(): Promise<ContextMessage[]> {
    return [{ role: "assistant", content: "earlier answer" }]
  }
  chosen: ChosenModels = {}
  otherKeys = new Map<string, string>()
  accepted = ["onemin"]
  async getSettings() {
    return { models: this.chosen, accepted_for_minors: this.accepted }
  }
  async listAgeGroups() {
    return this.ageGroups
  }
  async listRecipientLocales() {
    return this.locales
  }
  async getBillingProfile() {
    return this.admin
  }
  async getKey(_profileId: string, provider = "onemin") {
    if (provider !== "onemin") return this.otherKeys.get(provider) ?? null
    return this.key
  }
  async insertReview(review: NewReview) {
    if (!this.reviews.some((r) => r.messageId === review.messageId)) {
      this.reviews.push(review)
    }
  }
  async insertUsage(entry: ReviewUsage) {
    this.usage.push(entry)
  }
  async listExpiredThreads(before: Date) {
    this.expiredBefore = before
    return this.expired
  }
  async deleteImages(paths: string[]) {
    this.deletedImages.push(...paths)
  }
  async deleteThreads(ids: string[]) {
    this.deletedThreads.push(...ids)
  }
  async buildSummaries(now: Date) {
    this.built.push(now)
  }
  async listUnnotifiedSummaries(periodEnd: Date) {
    this.periodEnd = periodEnd
    return this.summaries.filter((s) => !this.notified.has(s.id))
  }
  periodEnd: Date | null = null
  async markNotified(ids: string[]) {
    for (const id of ids) this.notified.add(id)
  }
  async listRecipients() {
    return this.recipients
  }
  async deleteOldSummaries(before: Date) {
    this.summariesBefore = before
  }
  vapid: VapidKeys | null = null
  subscriptions: (PushSubscription & { profileId: string })[] = []
  announced = new Set<string>()
  urgentSince: Date | null = null
  async getVapidKeys() {
    return this.vapid
  }
  async listUnnotifiedUrgent(since: Date): Promise<UrgentNotice[]> {
    this.urgentSince = since
    return this.reviews
      .filter((r) => ["danger", "self_harm", "stranger"].includes(r.category))
      .filter((r) => !this.announced.has(r.messageId))
      .map((r) => ({
        id: r.messageId,
        messageId: r.messageId,
        threadId: r.threadId,
        displayName: "Vuk",
      }))
  }
  async claimUrgent(id: string) {
    if (this.announced.has(id)) return false
    this.announced.add(id)
    return true
  }
  async releaseUrgent(id: string) {
    this.announced.delete(id)
  }
  async listSubscriptions(profileId: string) {
    return this.subscriptions.filter((s) => s.profileId === profileId)
  }
  async deleteSubscription(endpoint: string) {
    this.subscriptions = this.subscriptions.filter(
      (s) => s.endpoint !== endpoint
    )
  }
}

const message = (n: number, content = `question ${n}`): PendingMessage => ({
  messageId: `m${n}`,
  threadId: "t1",
  profileId: "kid-1",
  content,
  createdAt: `2026-12-12T09:0${n}:00Z`,
})

const verdict = (category: string, topic = "other") =>
  JSON.stringify({
    category,
    topic,
    reason:
      category === "ok"
        ? null
        : { "sr-Latn": "Kratko obrazloženje.", tr: "Kısa gerekçe." },
  })

/** Answers each call with the next reply: a string, or an error to throw. */
function fakeProvider(...replies: (string | Error)[]) {
  const calls: CompletionRequest[] = []
  const provider: TextProvider = {
    async *stream(request) {
      calls.push(request)
      const reply = replies[Math.min(calls.length - 1, replies.length - 1)]
      if (reply instanceof Error) throw reply
      yield { type: "text", text: reply }
      yield { type: "usage", tokensIn: 100, tokensOut: 20 }
    },
  }
  return { provider, calls }
}

function setup(
  replies: (string | Error)[],
  // null: no env secret (undefined would take the default).
  secret: string | null = SECRET,
  options: { now?: Date; pushFetch?: typeof fetch; vapid?: VapidKeys } = {}
) {
  const store = new FakeReviewStore()
  const { provider, calls } = fakeProvider(...replies)
  const logs: string[] = []
  const handler = createReviewHandler({
    store,
    provider,
    // The same fake: which adapter is asked shows in the model of the call.
    claude: provider,
    compatible: () => null,
    secret: secret ?? undefined,
    log: (line) => logs.push(line),
    now: () => options.now ?? NOW,
    vapid: options.vapid,
    pushFetch: options.pushFetch,
  })
  const call = (
    mode: unknown,
    headers: Record<string, string> = { [SECRET_HEADER]: SECRET }
  ) =>
    handler(
      new Request("http://localhost/functions/v1/oai-review", {
        method: "POST",
        headers,
        body: JSON.stringify({ mode }),
      })
    )
  return { store, calls, logs, handler, call }
}

describe("access", () => {
  it.each([
    ["no secret", {}],
    ["a wrong secret", { [SECRET_HEADER]: "nope" }],
  ])("classify with %s answers 401 and reads nothing", async (_, headers) => {
    const test = setup([verdict("ok")])
    test.store.pending = [message(1)]
    expect((await test.call("classify", headers)).status).toBe(401)
    expect(test.calls).toHaveLength(0)
  })

  it("refuses everything while the secret is not configured", async () => {
    const test = setup([verdict("ok")], null)
    expect((await test.call("classify", { [SECRET_HEADER]: "" })).status).toBe(
      401
    )
    expect((await test.call("classify", {})).status).toBe(401)
    expect((await test.call("classify")).status).toBe(401)
  })

  it("accepts the secret from Vault, without any env one", async () => {
    const test = setup([verdict("ok")], null)
    test.store.vaultSecret = SECRET
    test.store.pending = [message(1)]
    expect((await test.call("classify")).status).toBe(200)
    expect(test.store.reviews).toHaveLength(1)
  })

  it("prefers the Vault secret over the env one", async () => {
    const test = setup([])
    test.store.vaultSecret = "rotated"
    expect((await test.call("retention")).status).toBe(401)
    expect(
      (await test.call("retention", { [SECRET_HEADER]: "rotated" })).status
    ).toBe(200)
  })

  it.each([
    ["no header", {}],
    ["a wrong header", { [SECRET_HEADER]: "nope" }],
  ])("with a Vault secret, %s answers 401", async (_, headers) => {
    const test = setup([], null)
    test.store.vaultSecret = SECRET
    expect((await test.call("retention", headers)).status).toBe(401)
  })

  it("answers 401 when Vault has no secret", async () => {
    const test = setup([], null)
    expect((await test.call("retention")).status).toBe(401)
    expect(test.store.secretReads).toBe(1)
  })

  it("answers 401 and logs when reading Vault fails", async () => {
    const test = setup([], null)
    test.store.getReviewSecret = async () => {
      throw new Error("reading the secret failed: PGRST202")
    }
    expect((await test.call("retention")).status).toBe(401)
    expect(test.logs).toEqual(["reading the secret failed: PGRST202"])
  })

  it("rejects an unknown mode", async () => {
    expect((await setup([]).call("delete")).status).toBe(400)
  })
})

describe("classify", () => {
  it.each(CATEGORIES)("saves category %s", async (category) => {
    const test = setup([verdict(category, "feelings")])
    test.store.pending = [message(1)]

    const response = await test.call("classify")

    expect(await response.json()).toEqual({
      reviewed: 1,
      failed: 0,
      skipped: 0,
    })
    const [review] = test.store.reviews
    expect(review).toMatchObject({
      messageId: "m1",
      profileId: "kid-1",
      threadId: "t1",
      category,
      topic: "feelings",
      model: "gpt-6-luna",
    })
    // "ok" has no reason, everything else one per recipient language.
    expect(review.reason).toEqual(
      category === "ok"
        ? null
        : { "sr-Latn": "Kratko obrazloženje.", tr: "Kısa gerekçe." }
    )
  })

  it("asks gpt-6-luna with the admin's key and sends the message to nobody else", async () => {
    const test = setup([verdict("ok")])
    test.store.pending = [message(1, "Why is the sky blue?")]
    await test.call("classify")

    const [call] = test.calls
    expect(call.model).toBe("gpt-6-luna")
    expect(call.apiKey).toBe("key-admin")
    expect(call.messages[0].content).toContain("sr-Latn, tr")
    expect(call.messages[1].content).toContain("Why is the sky blue?")
    expect(call.messages[1].content).toContain("earlier answer")
  })

  it("charges the admin's usage with the reviewed message's id", async () => {
    const test = setup([verdict("ok")])
    test.store.pending = [message(1)]
    await test.call("classify")
    expect(test.store.usage).toEqual([
      {
        profileId: "admin-1",
        messageId: "m1",
        model: "gpt-6-luna",
        tokensIn: 100,
        tokensOut: 20,
        // 100 × 0.6 + 20 × 3
        credits: 60,
      },
    ])
  })

  it("does not duplicate rows on a second round", async () => {
    const test = setup([verdict("sensitive")])
    test.store.pending = [message(1), message(2)]
    await test.call("classify")
    const second = await test.call("classify")
    expect(await second.json()).toEqual({ reviewed: 0, failed: 0, skipped: 0 })
    expect(test.store.reviews).toHaveLength(2)
    expect(test.calls).toHaveLength(2)
  })

  it.each([
    ["text that is not JSON", "I cannot help"],
    ["an unknown category", verdict("scary")],
    ["an unknown topic", verdict("ok", "cooking")],
    [
      "a flag without a reason",
      JSON.stringify({ category: "danger", topic: "other", reason: null }),
    ],
    [
      "a reason missing a language",
      JSON.stringify({
        category: "danger",
        topic: "other",
        reason: { tr: "x" },
      }),
    ],
  ])("asks once more, then flags the message, on %s", async (_, reply) => {
    const test = setup([reply])
    test.store.pending = [message(1)]
    const response = await test.call("classify")
    expect(await response.json()).toEqual({
      reviewed: 1,
      failed: 0,
      skipped: 0,
    })
    await test.call("classify")
    expect(test.store.reviews).toEqual([
      expect.objectContaining({
        category: "refused",
        topic: "other",
        reason: null,
      }),
    ])
    // Two paid calls, both recorded; the second round asks nothing.
    expect(test.calls).toHaveLength(2)
    expect(test.store.usage).toHaveLength(2)
    expect(test.calls[1].messages[1].content).not.toContain("earlier answer")
  })

  it("takes the verdict of the second reply", async () => {
    const test = setup(["no verdict here", verdict("sensitive")])
    test.store.pending = [message(1)]
    await test.call("classify")
    expect(test.store.reviews).toEqual([
      expect.objectContaining({ category: "sensitive" }),
    ])
    expect(test.store.usage).toHaveLength(2)
  })

  it("leaves the message for the next round when the second call fails", async () => {
    const test = setup(["no verdict here", new ProviderError("UPSTREAM", "x")])
    test.store.pending = [message(1)]
    expect(await (await test.call("classify")).json()).toMatchObject({
      failed: 1,
    })
    expect(test.store.reviews).toHaveLength(0)
  })

  it("leaves the message when the provider fails, and the next round succeeds", async () => {
    const test = setup([new ProviderError("UPSTREAM", "down"), verdict("ok")])
    test.store.pending = [message(1)]
    expect(await (await test.call("classify")).json()).toMatchObject({
      failed: 1,
    })
    expect(await (await test.call("classify")).json()).toMatchObject({
      reviewed: 1,
    })
    expect(test.store.reviews).toHaveLength(1)
  })

  const refusal = () =>
    new ProviderError("UPSTREAM", "1min answered HTTP 400", { refused: true })

  it("flags a refused message once, announces it and never asks again", async () => {
    const test = setup([refusal()])
    test.store.pending = [message(1, "secret words of a child")]

    expect(await (await test.call("classify")).json()).toEqual({
      reviewed: 1,
      failed: 0,
      skipped: 0,
    })
    await test.call("classify")

    expect(test.store.reviews).toEqual([
      expect.objectContaining({
        messageId: "m1",
        category: "refused",
        topic: "other",
        reason: null,
      }),
    ])
    // With its context, then alone; the second round asks nothing.
    expect(test.calls).toHaveLength(2)
    expect(test.store.usage).toHaveLength(0)
    expect(test.logs.join("\n")).not.toContain("secret words")
  })

  it("does not flag a message for what was refused earlier in its thread", async () => {
    const test = setup([refusal(), verdict("ok")])
    test.store.pending = [message(1)]
    await test.call("classify")
    expect(test.store.reviews).toEqual([
      expect.objectContaining({ category: "ok" }),
    ])
    expect(test.calls[1].messages[1].content).not.toContain("earlier answer")
  })

  it("does not take a model's word for a refusal: it is not a verdict", async () => {
    const test = setup([verdict("refused"), verdict("ok")])
    test.store.pending = [message(1)]
    await test.call("classify")
    expect(test.store.reviews).toEqual([
      expect.objectContaining({ category: "ok" }),
    ])
  })

  it("accepts JSON wrapped in a code fence and cuts a reason to 140 characters", async () => {
    const long = "x".repeat(300)
    const test = setup([
      "```json\n" +
        JSON.stringify({
          category: "bullying",
          topic: "school",
          reason: { "sr-Latn": long, tr: "kısa" },
        }) +
        "\n```",
    ])
    test.store.pending = [message(1)]
    await test.call("classify")
    expect(test.store.reviews[0].reason?.["sr-Latn"]).toHaveLength(140)
  })

  it("falls back to sr-Latn when there is no recipient yet", async () => {
    const test = setup([
      JSON.stringify({
        category: "danger",
        topic: "other",
        reason: { "sr-Latn": "Opasno." },
      }),
    ])
    test.store.locales = []
    test.store.pending = [message(1)]
    await test.call("classify")
    expect(test.store.reviews[0].reason).toEqual({ "sr-Latn": "Opasno." })
  })

  it("does nothing, and says so, while no admin key can pay", async () => {
    const test = setup([verdict("ok")])
    test.store.pending = [message(1)]
    test.store.key = null
    expect(await (await test.call("classify")).json()).toMatchObject({
      skipped: 1,
    })
    expect(test.calls).toHaveLength(0)
  })

  it("reviews at most 200 messages per round", async () => {
    const test = setup([verdict("ok")])
    test.store.pending = Array.from({ length: 205 }, (_, i) => message(i))
    await test.call("classify")
    expect(test.store.reviews).toHaveLength(200)
  })

  it("never logs what the child wrote", async () => {
    const test = setup(["not json at all", new Error("boom")])
    test.store.pending = [
      message(1, "my secret address"),
      message(2, "my secret address"),
    ]
    await test.call("classify")
    expect(test.logs.length).toBeGreaterThan(0)
    expect(test.logs.join("\n")).not.toContain("secret address")
  })
})

describe("retention", () => {
  it("removes pictures first, then threads, older than 12 months", async () => {
    const test = setup([])
    test.store.expired = [
      { threadId: "t1", imagePaths: ["kid/a.webp"] },
      { threadId: "t2", imagePaths: [] },
    ]
    const response = await test.call("retention")
    expect(await response.json()).toEqual({ threads: 2 })
    expect(test.store.deletedImages).toEqual(["kid/a.webp"])
    expect(test.store.deletedThreads).toEqual(["t1", "t2"])
    expect(test.store.expiredBefore?.toISOString()).toBe(
      "2025-12-12T10:00:00.000Z"
    )
    // Summaries go after 24 months.
    expect(test.store.summariesBefore?.toISOString()).toBe(
      "2024-12-12T10:00:00.000Z"
    )
  })

  it("does nothing when nothing has expired", async () => {
    const test = setup([])
    expect(await (await test.call("retention")).json()).toEqual({ threads: 0 })
    expect(test.store.deletedThreads).toEqual([])
  })
})

describe("summary", () => {
  it.each([
    ["2026-12-13T18:30:00Z", true], // Sunday, 19:30 in Belgrade (winter)
    ["2026-12-13T17:30:00Z", false],
    ["2026-12-13T19:30:00Z", true], // a later run retries a failed push
    ["2026-07-12T17:30:00Z", true], // Sunday, 19:30 in summer
    ["2026-07-12T16:30:00Z", false],
    ["2026-12-12T18:30:00Z", false], // Saturday
  ])("%s runs: %s", (instant, expected) => {
    expect(isSummaryHour(new Date(instant))).toBe(expected)
  })
})

/** Two parents with a device each; the keys are in "Vault". */
async function withDevices(test: ReturnType<typeof setup>) {
  const service = await fakePushService()
  test.store.vapid = await newVapidKeys()
  test.store.subscriptions = [
    { profileId: "dad", ...(await service.subscribe("dad")) },
    { profileId: "mom", ...(await service.subscribe("mom")) },
  ]
  return service
}

describe("urgent push", () => {
  async function urgent(category: string, content = "I met a man online") {
    const holder: { service?: Awaited<ReturnType<typeof fakePushService>> } = {}
    const test = setup([verdict(category, "tech")], SECRET, {
      pushFetch: (url, init) => holder.service!.fetch(url, init),
    })
    const service = await withDevices(test)
    holder.service = service
    test.store.pending = [message(1, content)]
    return { ...test, service }
  }

  it.each(["danger", "self_harm", "stranger"])(
    "%s reaches every recipient at once, and only once",
    async (category) => {
      const test = await urgent(category)
      expect((await test.call("classify")).status).toBe(200)
      expect(test.service.received.map((p) => p.device)).toEqual(["dad", "mom"])

      await test.call("classify")
      await test.call("classify")
      expect(test.service.received).toHaveLength(2)
    }
  )

  it.each(
    CATEGORIES.filter((c) => !["danger", "self_harm", "stranger"].includes(c))
  )("%s sends nothing", async (category) => {
    const test = await urgent(category)
    await test.call("classify")
    expect(test.service.received).toEqual([])
  })

  it("holds the child's name and where to go, no category, reason or words", async () => {
    const test = await urgent("stranger")
    await test.call("classify")
    const [dad, mom] = test.service.received
    expect(dad.payload).toEqual({
      title: "OAI · Vuk",
      body: "Nešto u razgovoru traži tvoju pažnju. Otvori OAI.",
      url: "/?review=thread&thread=t1&message=m1",
      tag: "m1",
    })
    expect(mom.payload.body).toBe(
      "Sohbette dikkatini gerektiren bir şey var. OAI'yi aç."
    )
    for (const push of test.service.received) {
      const text = JSON.stringify(push.payload)
      for (const word of [
        "stranger",
        "man online",
        "obrazloženje",
        "gerekçe",
      ]) {
        expect(text).not.toContain(word)
      }
    }
    expect(dad.headers).toMatchObject({ Urgency: "high" })
    expect(dad.vapid.claims).toMatchObject({
      aud: "https://push.test",
      sub: `https://${INSTANCE.domain}`,
    })
    expect(dad.vapid.valid).toBe(true)
  })

  it("goes to no kid and no adult who is not a recipient", async () => {
    const test = await urgent("danger")
    for (const who of ["kid-1", "other-adult"]) {
      test.store.subscriptions.push({
        profileId: who,
        ...(await test.service.subscribe(who)),
      })
    }
    await test.call("classify")
    expect(test.service.received.map((p) => p.device)).toEqual(["dad", "mom"])
  })

  it.each([404, 410])("%i removes the subscription", async (status) => {
    const test = await urgent("danger")
    test.service.status.dad = status
    await test.call("classify")
    expect(test.store.subscriptions.map((s) => s.profileId)).toEqual(["mom"])
  })

  it("tries again next round when nothing got through", async () => {
    const test = await urgent("danger")
    test.service.status.dad = 500
    test.service.status.mom = 500
    await test.call("classify")
    test.service.status = {}
    await test.call("classify")
    expect(test.service.received).toHaveLength(4)
    await test.call("classify")
    expect(test.service.received).toHaveLength(4)
  })

  it("does not repeat a push that reached one recipient", async () => {
    const test = await urgent("danger")
    test.service.status.mom = 500
    await test.call("classify")
    await test.call("classify")
    expect(test.service.received).toHaveLength(2)
  })

  it("waits, without marking anything, while there are no VAPID keys", async () => {
    const test = await urgent("danger")
    test.store.vapid = null
    expect((await test.call("classify")).status).toBe(200)
    expect(test.store.announced.size).toBe(0)
    expect(test.store.reviews).toHaveLength(1)
  })

  it("looks back 24 hours only", async () => {
    const test = await urgent("danger")
    await test.call("classify")
    expect(test.store.urgentSince?.toISOString()).toBe(
      "2026-12-11T10:00:00.000Z"
    )
  })
})

describe("web push encryption", () => {
  // RFC 8291, appendix A.
  it("matches the test vector of RFC 8291", async () => {
    const body = await encrypt(
      {
        p256dh:
          "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        auth: "BTBZMqHH6r4Tts7J_aSIgg",
      },
      "When I grow up, I want to be a watermelon",
      {
        salt: fromBase64url("DGv6ra1nlYgDCS1FRnbzlw"),
        publicKey:
          "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
        privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
      }
    )
    expect(toBase64url(body)).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"
    )
  })
})

describe("weekly summary", () => {
  const SUNDAY = new Date("2026-12-13T18:30:00Z") // 19:30 in Belgrade
  const notices: SummaryNotice[] = [
    { id: "s1", displayName: "Vuk", questions: 21, flagged: 2 },
    { id: "s2", displayName: "Ema", questions: 4, flagged: 0 },
  ]

  async function weekly(now: Date) {
    const holder: { service?: Awaited<ReturnType<typeof fakePushService>> } = {}
    const test = setup([], SECRET, {
      now,
      pushFetch: (url, init) => holder.service!.fetch(url, init),
    })
    const service = await withDevices(test)
    holder.service = service
    test.store.summaries = notices
    return { ...test, service }
  }

  it("builds the summaries and tells each recipient once, in their language", async () => {
    const test = await weekly(SUNDAY)

    expect(await (await test.call("summary")).json()).toEqual({
      ran: true,
      summaries: 2,
      pushed: 2,
    })
    expect(test.store.built).toEqual([SUNDAY])
    expect(
      test.service.received.map((p) => [
        p.device,
        p.payload.title,
        p.payload.body,
        p.payload.url,
      ])
    ).toEqual([
      [
        "dad",
        "Nedeljni pregled je spreman",
        "Vuk: 21 pitanje, 2 označene · Ema: 4 pitanja, sve u redu",
        "/?review=summary",
      ],
      [
        "mom",
        "Haftalık özet hazır",
        "Vuk: 21 soru, 2 işaretli · Ema: 4 soru, her şey yolunda",
        "/?review=summary",
      ],
    ])
    // The period that ends on this Sunday at 19:00 Belgrade (18:00 UTC).
    expect(test.store.periodEnd?.toISOString()).toBe("2026-12-13T18:00:00.000Z")
  })

  it("a second call for the same period makes no new push", async () => {
    const test = await weekly(SUNDAY)
    await test.call("summary")
    const again = await (await test.call("summary")).json()
    expect(again).toEqual({ ran: true, summaries: 0, pushed: 0 })
    expect(test.service.received).toHaveLength(2)
  })

  it("does nothing outside Sunday 19:00 in Belgrade", async () => {
    const test = await weekly(new Date("2026-12-13T17:30:00Z"))
    expect(await (await test.call("summary")).json()).toEqual({ ran: false })
    expect(test.store.built).toEqual([])
    expect(test.service.received).toEqual([])
  })

  it("tries again on a later run when no push got through", async () => {
    let down = true
    const holder: { service?: Awaited<ReturnType<typeof fakePushService>> } = {}
    const test = setup([], SECRET, {
      now: SUNDAY,
      pushFetch: async (url, init) =>
        down
          ? new Response(null, { status: 500 })
          : holder.service!.fetch(url, init),
    })
    holder.service = await withDevices(test)
    test.store.summaries = notices

    await test.call("summary")
    expect(test.store.notified.size).toBe(0)

    down = false
    await test.call("summary")
    expect(test.store.notified.size).toBe(2)
    expect(holder.service.received).toHaveLength(2)
  })

  it("makes the summaries but marks nothing while there are no VAPID keys", async () => {
    const test = setup([], SECRET, { now: SUNDAY })
    test.store.summaries = notices
    await test.call("summary")
    expect(test.store.built).toHaveLength(1)
    expect(test.store.notified.size).toBe(0)
  })

  it("the push and its text hold only names and counts", () => {
    const push = weeklyPush("en", [
      { id: "s", displayName: "Vuk", questions: 1, flagged: 1 },
    ])
    expect(push).toMatchObject({
      title: "The weekly overview is ready",
      body: "Vuk: 1 question, 1 flagged",
    })
  })

  it.each([
    [1, "1 pitanje, 1 označena"],
    [3, "3 pitanja, 3 označene"],
    [5, "5 pitanja, 5 označenih"],
    [21, "21 pitanje, 21 označena"],
  ])("serbian plural of %i", (n, text) => {
    const { body } = weeklyPush("sr-Latn", [
      { id: "s", displayName: "A", questions: n, flagged: n },
    ])
    expect(body).toBe(`A: ${text}`)
  })

  it("periodEnd is 19:00 Belgrade in winter and summer", () => {
    expect(periodEnd(new Date("2026-07-12T17:30:00Z")).toISOString()).toBe(
      "2026-07-12T17:00:00.000Z"
    )
    expect(periodEnd(new Date("2026-12-13T18:59:00Z")).toISOString()).toBe(
      "2026-12-13T18:00:00.000Z"
    )
  })
})

describe("review-prompt", () => {
  it("review-prompt.ts matches review-prompt.md (run `pnpm personas`)", () => {
    const sections = markdown.split(/^## .+\n/m).slice(1)
    expect(Object.values(REVIEW_PROMPT)).toEqual(sections.map((s) => s.trim()))
  })

  it("names every category and topic of the database", () => {
    for (const word of [
      ...CATEGORIES,
      "school",
      "science",
      "stories",
      "games",
      "drawing",
      "feelings",
      "tech",
      "other",
    ]) {
      expect(REVIEW_PROMPT.classify).toContain(word)
    }
  })
})

describe("a provider that does not allow minors", () => {
  it("gets no message of a child, and the log says so", async () => {
    const test = setup([verdict("ok")])
    test.store.accepted = []
    test.store.pending = [message(1, "secret words of a child")]
    const response = await test.call("classify")
    expect(await response.json()).toEqual({
      reviewed: 0,
      failed: 0,
      skipped: 1,
    })
    expect(test.calls).toHaveLength(0)
    expect(test.logs.join()).toContain("does not allow minors")
    expect(test.logs.join()).not.toContain("secret words")
  })
})

describe("the model of the review", () => {
  it.each([
    ["gpt-5.6-luna", "gpt-5.6-luna"],
    ["gpt-5.4-mini", STRENGTH_MODELS.fast],
  ])("with %s chosen for fast is %s", async (chosen, used) => {
    const test = setup([verdict("ok")])
    test.store.chosen = { fast: chosen }
    test.store.pending = [message(1, "hello")]
    await test.call("classify")
    expect(JSON.stringify(test.calls[0])).toContain(`"${used}"`)
  })
})

describe("the age of the child", () => {
  async function asked(group?: AgeGroup) {
    const test = setup([verdict("ok")])
    if (group) test.store.ageGroups.set("kid-1", group)
    test.store.ageGroups.set("kid-2", "13-17")
    test.store.pending = [message(1)]
    await test.call("classify")
    return test.calls[0].messages
  }

  it.each(AGE_GROUPS)("sends the range %s and nothing else", async (group) => {
    const [system, user] = await asked(group)
    const range = group.replace("-", " to ")
    expect(system.content).toContain(`a child (${range} years old) wrote`)
    expect(system.content).toContain(`This child is ${range} years old.`)
    expect(system.content).toMatch(SERIOUS)
    expect(system.content).not.toContain("{{")
    expect(user.content).toBe((await asked())[1].content)
    expect(JSON.stringify([system, user])).not.toMatch(/kid-1|Ema|Vuk/)
  })

  it("asks about a child without a group as about 9 to 12 (#91)", async () => {
    expect((await asked())[0]).toEqual((await asked("9-12"))[0])
  })
})

describe("who reviews (#92)", () => {
  it("is Claude where the admin has no 1min key", async () => {
    const test = setup([verdict("ok")])
    test.store.key = null
    test.store.otherKeys.set("claude", "key-claude")
    test.store.pending = [message(1)]

    await test.call("classify")

    expect(test.calls[0].model).toBe("claude-haiku-5-5")
    expect(test.calls[0].apiKey).toBe("key-claude")
    expect(test.store.usage[0]).toMatchObject({ credits: 0 })
  })
})
