// The open conversation and the answers on their way. Every conversation keeps
// its own state, so an answer goes on while the user looks at another one.

import type { ChatMode, Quota, RequestStrength } from "@oai/shared"
import { isAuthRetryableFetchError } from "@supabase/supabase-js"
import { useCallback, useEffect, useRef, useState } from "react"
import type { OaiClient } from "../lib/supabase.ts"
import { listThreads } from "../threads/api.ts"
import { listMessages, type Message } from "./api.ts"
import {
  streamChat,
  type ChatClientConfig,
  type ChatFailureReason,
  type ChatOutcome,
  type MessageSaved,
} from "./stream.ts"

export type ChatMessage = Omit<Message, "status"> & {
  /** "streaming" while the answer is on its way. */
  status: Message["status"] | "streaming"
  /** The answer on its way is a picture. */
  drawing?: boolean
}

export interface Failure {
  reason: ChatFailureReason
  mode: ChatMode
  saved: MessageSaved
  /** The question, to send it again if the server never got it. */
  text: string
  /** The conversations that existed before it was sent. */
  knownThreads: string[]
}

export interface Conversation {
  /** null until the history has arrived. */
  messages: ChatMessage[] | null
  loadFailed: boolean
  /** An answer is on its way. */
  busy: boolean
  /** "Try again" is finding out what the server has. */
  checking: boolean
  /** The user stopped the last answer. */
  stopped: boolean
  failure: Failure | null
}

const UNKNOWN: Conversation = {
  messages: null,
  loadFailed: false,
  busy: false,
  checking: false,
  stopped: false,
  failure: null,
}

interface View {
  /** The open conversation; null is a new one. */
  activeId: string | null
  /** Tells one new conversation from the next. */
  draft: number
}

const keyOf = ({ activeId, draft }: View) => activeId ?? `new:${draft}`
const isNew = (key: string) => key.startsWith("new:")
const emptyFor = (key: string): Conversation =>
  isNew(key) ? { ...UNKNOWN, messages: [] } : UNKNOWN

/**
 * What "Try again" would do. A saved question without a complete answer asks for
 * it too, for example after the app was closed (api-contract §7).
 */
export function openFailure(
  { messages, busy, stopped, failure }: Conversation,
  mode: ChatMode
): Failure | null {
  if (failure || busy || stopped) return failure
  const last = messages?.at(-1)
  if (!last || (last.role === "assistant" && last.status !== "error")) {
    return null
  }
  const question = messages!.findLast((m) => m.role === "user")
  return question
    ? {
        // Why it failed is not known. The history has just been read, so the
        // connection is not to blame.
        reason: "UPSTREAM",
        mode,
        saved: "yes",
        text: question.text,
        knownThreads: [],
      }
    : null
}

/** Starts the id of a message the server has not confirmed. */
const LOCAL = "local:"

/** The screen without a question that never reached the server. */
const confirmed = (messages: ChatMessage[]) =>
  messages.filter((m) => !m.id.startsWith(LOCAL))

interface Turn {
  /** Changes when a new conversation gets its id. */
  key: string
  controller: AbortController
}

interface Send {
  mode: ChatMode
  strength: RequestStrength
  text: string
  /** The saved question to answer again; null sends a new message. */
  retryId: string | null
  /** What is on the screen before the question and its answer. */
  history: ChatMessage[]
}

export interface ChatOptions {
  client: OaiClient
  config: ChatClientConfig
  /** The conversations in the sidebar. */
  threadIds: string[]
  /** Something was saved: read the list of conversations again. */
  onSaved: () => void
  /** The quota after a finished answer. */
  onQuota: (quota: Quota) => void
  /** An answer ended without `done`; null means the user stopped it. */
  onUnfinished: (reason: ChatFailureReason | null) => void
  /** The profile was turned off. */
  onAccessLost: () => void
}

export function useChat({
  client,
  config,
  threadIds,
  onSaved,
  onQuota,
  onUnfinished,
  onAccessLost,
}: ChatOptions) {
  const [view, setView] = useState<View>({ activeId: null, draft: 0 })
  const [conversations, setConversations] = useState<
    Record<string, Conversation>
  >({})
  const [loadAttempt, setLoadAttempt] = useState(0)
  const turns = useRef(new Set<Turn>())
  /** Raised when an answer starts and ends, to drop an older history. */
  const revisions = useRef(new Map<string, number>())
  const localIds = useRef(0)

  const { activeId } = view
  const key = keyOf(view)
  const conversation = conversations[key] ?? emptyFor(key)

  const update = useCallback(
    (key: string, change: (current: Conversation) => Conversation) =>
      setConversations((all) => ({
        ...all,
        [key]: change(all[key] ?? emptyFor(key)),
      })),
    []
  )

  const bump = (key: string) =>
    revisions.current.set(key, (revisions.current.get(key) ?? 0) + 1)

  useEffect(() => {
    if (!activeId) return
    let active = true
    const revision = revisions.current.get(activeId)
    const current = () => active && revisions.current.get(activeId) === revision

    listMessages(client, activeId).then(
      (messages) => {
        if (!current()) return
        update(activeId, (c) =>
          // What only this screen knows about stays.
          c.busy || c.checking || c.stopped || c.failure
            ? c
            : { ...c, messages, loadFailed: false }
        )
      },
      () => {
        if (current()) update(activeId, (c) => ({ ...c, loadFailed: true }))
      }
    )

    return () => {
      active = false
    }
  }, [client, activeId, loadAttempt, update])

  // Signing out or losing access closes every connection.
  useEffect(() => {
    const open = turns.current
    return () => open.forEach((turn) => turn.controller.abort())
  }, [])

  /** Moves a new conversation to the id the server gave it. */
  function adopt(from: string, to: string) {
    if (from === to) return
    setConversations((all) => {
      const { [from]: moved = emptyFor(from), ...rest } = all
      return { ...rest, [to]: moved }
    })
    setView((v) => (keyOf(v) === from ? { ...v, activeId: to } : v))
  }

  async function refreshSession() {
    const { error } = await client.auth.refreshSession()
    // Offline is not a reason to ask for the password.
    if (error && !isAuthRetryableFetchError(error)) {
      await client.auth.signOut({ scope: "local" })
    }
  }

  /** Resolves with the text to put back into the composer, or null. */
  async function run(
    startKey: string,
    { mode, strength, text, retryId, history }: Send
  ): Promise<string | null> {
    const turn: Turn = { key: startKey, controller: new AbortController() }
    turns.current.add(turn)
    bump(startKey)
    const knownThreads = threadIds
    const local = ++localIds.current
    let questionId = retryId ?? `${LOCAL}question:${local}`
    let answerId = `${LOCAL}answer:${local}`
    const answer: ChatMessage = {
      id: answerId,
      role: "assistant",
      text: "",
      imagePath: null,
      status: "streaming",
      drawing: mode === "draw",
    }
    const question: ChatMessage = {
      id: questionId,
      role: "user",
      text,
      imagePath: null,
      status: "complete",
    }

    update(startKey, (c) => ({
      ...c,
      busy: true,
      checking: false,
      stopped: false,
      failure: null,
      messages: [...history, question, answer],
    }))

    /** Changes the answer, or removes it with null. */
    const changeAnswer = (
      change: (answer: ChatMessage) => ChatMessage | null,
      rest: Partial<Conversation> = {}
    ) => {
      const id = answerId
      update(turn.key, (c) => ({
        ...c,
        ...rest,
        messages:
          c.messages?.flatMap((m) => (m.id === id ? (change(m) ?? []) : m)) ??
          null,
      }))
    }

    const finish = () => {
      turns.current.delete(turn)
      bump(turn.key)
    }

    let drawn = false
    const send = async (): Promise<ChatOutcome> => {
      const { data, error } = await client.auth.getSession()
      if (!data.session) {
        const reason = isAuthRetryableFetchError(error)
          ? "INTERRUPTED"
          : "UNAUTHORIZED"
        return { status: "failed", reason, saved: "no" }
      }
      const base = { mode, strength }
      return streamChat(
        config,
        retryId
          ? { ...base, thread_id: startKey, retry_message_id: retryId }
          : {
              ...base,
              thread_id: isNew(startKey) ? null : startKey,
              message: text,
            },
        {
          accessToken: data.session.access_token,
          signal: turn.controller.signal,
          onEvent: (event) => {
            switch (event.event) {
              case "meta": {
                const { thread_id, user_message_id, message_id } = event.data
                const ids = new Map([
                  [questionId, user_message_id],
                  [answerId, message_id],
                ])
                update(turn.key, (c) => ({
                  ...c,
                  messages:
                    c.messages?.map((m) => ({
                      ...m,
                      id: ids.get(m.id) ?? m.id,
                    })) ?? null,
                }))
                questionId = user_message_id
                answerId = message_id
                adopt(turn.key, thread_id)
                turn.key = thread_id
                break
              }
              case "delta":
                changeAnswer((m) => ({ ...m, text: m.text + event.data.text }))
                break
              case "image":
                drawn = true
                changeAnswer((m) => ({ ...m, imagePath: event.data.path }))
                break
              case "done":
                // The connection stays open while the server writes the title.
                changeAnswer((m) => ({ ...m, status: "complete" }), {
                  busy: false,
                })
                finish()
                onSaved()
                onQuota(event.data.quota)
                break
            }
          },
        }
      )
    }

    const outcome = await send().catch((): ChatOutcome => ({
      status: "failed",
      reason: "UPSTREAM",
      saved: "unknown",
    }))
    if (outcome.status === "done") {
      onSaved()
      return null
    }
    finish()
    onUnfinished(outcome.status === "failed" ? outcome.reason : null)

    // A picture is saved before it is sent, so whatever follows it, the answer
    // is complete (api-contract §9).
    if (drawn) {
      changeAnswer((m) => ({ ...m, status: "complete" }), { busy: false })
      onSaved()
      return null
    }

    // A retried question is in the database whatever happened.
    const saved = retryId ? "yes" : outcome.saved
    const cutShort = (status: "stopped" | "error") => (m: ChatMessage) =>
      m.text || m.imagePath ? { ...m, status } : null
    /** Takes the unsaved question and its answer off the screen again. */
    const withdraw = (rest: Partial<Conversation>) =>
      update(turn.key, (c) => ({
        ...c,
        ...rest,
        busy: false,
        messages: history,
      }))
    let restore: string | null = null

    if (outcome.status === "stopped") {
      if (saved === "yes") {
        changeAnswer(cutShort("stopped"), { busy: false, stopped: true })
      } else {
        withdraw({})
        restore = text
      }
    } else if (outcome.reason === "BAD_REQUEST" && retryId) {
      // The server knows better, for example that the answer did arrive.
      changeAnswer(() => null, { busy: false })
      setLoadAttempt((n) => n + 1)
    } else {
      const failure: Failure = {
        reason: outcome.reason,
        mode,
        saved,
        text,
        knownThreads,
      }
      if (outcome.reason === "BAD_REQUEST") {
        withdraw({ failure })
        restore = text
      } else {
        changeAnswer(cutShort("error"), { busy: false, failure })
      }
      if (outcome.reason === "NO_ACCESS") onAccessLost()
      if (outcome.reason === "UNAUTHORIZED") void refreshSession()
    }
    onSaved()
    return restore
  }

  async function send(text: string, mode: ChatMode, strength: RequestStrength) {
    if (conversation.busy || conversation.checking) return text
    if (!conversation.messages) return text
    return run(key, {
      mode,
      strength,
      text: text.trim(),
      retryId: null,
      history: confirmed(conversation.messages),
    })
  }

  /**
   * The server may or may not have the question, or the picture it asked for:
   * reads what it has before anything is paid for twice (api-contract §4.2, §9).
   */
  async function resolveUnknown(failure: Failure, strength: RequestStrength) {
    const startKey = key
    const history = conversation.messages ?? []
    const known = new Set(history.map((m) => m.id))
    const text = failure.text.trim()
    // A saved question is on the screen already; a new one cannot be.
    const isTheQuestion = (m: Message | undefined) =>
      m?.text === text && (failure.saved === "yes" || !known.has(m.id))
    update(startKey, (c) => ({ ...c, checking: true }))

    try {
      let threadId = isNew(startKey) ? null : startKey
      let messages: Message[] = []
      if (threadId) {
        messages = await listMessages(client, threadId)
      } else {
        const before = new Set(failure.knownThreads)
        const threads = await listThreads(client)
        // Newest first: the new one would be at the top.
        const unseen = threads.filter((t) => !before.has(t.id)).slice(0, 3)
        for (const { id } of unseen) {
          const found = await listMessages(client, id)
          if (isTheQuestion(found.findLast((m) => m.role === "user"))) {
            threadId = id
            messages = found
            break
          }
        }
      }

      const index = messages.findLastIndex((m) => m.role === "user")
      const question = messages[index]
      const base = { mode: failure.mode, strength, text }
      // The conversation has moved on elsewhere: show it, send nothing.
      if (failure.saved === "yes" && !isTheQuestion(question)) {
        update(startKey, (c) => ({
          ...c,
          messages,
          checking: false,
          failure: null,
        }))
        return
      }
      if (!threadId || !question || !isTheQuestion(question)) {
        // It never arrived.
        const rest = history.slice(
          0,
          history.findLastIndex((m) => m.role === "user")
        )
        await run(startKey, {
          ...base,
          retryId: null,
          history: threadId ? messages : rest,
        })
        return
      }

      adopt(startKey, threadId)
      if (messages.slice(index + 1).some((m) => m.status === "complete")) {
        update(threadId, (c) => ({
          ...c,
          messages,
          checking: false,
          failure: null,
        }))
        onSaved()
        return
      }
      await run(threadId, {
        ...base,
        retryId: question.id,
        history: messages.slice(0, index),
      })
    } catch {
      update(startKey, (c) => ({ ...c, checking: false }))
    }
  }

  async function retry(mode: ChatMode, strength: RequestStrength) {
    const failure = openFailure(conversation, mode)
    if (!failure || conversation.busy || conversation.checking) return
    // The server may have finished a picture after the connection broke.
    const lostPicture = failure.mode === "draw" && failure.saved === "yes"
    if (failure.saved === "unknown" || lostPicture) {
      return resolveUnknown(failure, strength)
    }

    const messages = conversation.messages ?? []
    const index = messages.findLastIndex((m) => m.role === "user")
    const saved = failure.saved === "yes"
    await run(key, {
      mode: failure.mode,
      strength,
      text: failure.text,
      retryId: saved ? messages[index].id : null,
      history: saved ? messages.slice(0, index) : confirmed(messages),
    })
  }

  return {
    activeId,
    conversation,
    /** null starts a new conversation. */
    open(id: string | null) {
      setView((v) =>
        id ? { ...v, activeId: id } : { activeId: null, draft: v.draft + 1 }
      )
    },
    /** Reads the history again after it failed. */
    reload() {
      update(key, (c) => ({ ...c, loadFailed: false }))
      setLoadAttempt((n) => n + 1)
    },
    send,
    retry,
    stop() {
      turns.current.forEach((turn) => {
        if (turn.key === key) turn.controller.abort()
      })
    },
    /** Forgets a deleted conversation. */
    remove(id: string) {
      turns.current.forEach((turn) => {
        if (turn.key === id) turn.controller.abort()
      })
      setView((v) =>
        v.activeId === id ? { activeId: null, draft: v.draft + 1 } : v
      )
    },
  }
}

export type Chat = ReturnType<typeof useChat>
