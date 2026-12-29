// Web Push with WebCrypto only: VAPID (RFC 8292) and the aes128gcm encryption of
// RFC 8291. No library and no service of a third party (D-053).

export interface VapidKeys {
  /** Uncompressed P-256 point, base64url: the key the browser subscribed with. */
  publicKey: string
  /** The private scalar, base64url. */
  privateKey: string
}

export interface PushSubscription {
  endpoint: string
  p256dh: string
  auth: string
}

/** "gone": the device unsubscribed, so the subscription is to be removed. */
export type PushOutcome = "sent" | "gone" | "failed"

const TTL_SECONDS = 24 * 60 * 60
const JWT_SECONDS = 12 * 60 * 60
const TIMEOUT_MS = 10_000
const RECORD_SIZE = 4096

type Bytes = Uint8Array<ArrayBuffer>

const text = (value: string): Bytes => new TextEncoder().encode(value) as Bytes

export function fromBase64url(value: string): Bytes {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"))
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

export function toBase64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

async function hkdf(
  salt: Bytes,
  secret: Bytes,
  info: Bytes,
  length: number
): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, [
    "deriveBits",
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info },
    key,
    length * 8
  )
  return new Uint8Array(bits)
}

/** The private key of a raw P-256 pair, for ECDH or ECDSA. */
function privateJwk(publicKey: string, privateKey: string) {
  const point = fromBase64url(publicKey)
  return {
    kty: "EC",
    crv: "P-256",
    x: toBase64url(point.slice(1, 33)),
    y: toBase64url(point.slice(33, 65)),
    d: privateKey,
  }
}

/** Fixed values of the message, for the test vector of RFC 8291. */
export interface Ephemeral {
  salt: Bytes
  publicKey: string
  privateKey: string
}

async function newEphemeral(): Promise<Ephemeral> {
  const pair = (await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  )) as CryptoKeyPair
  const raw = await crypto.subtle.exportKey("raw", pair.publicKey)
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey)
  return {
    salt: crypto.getRandomValues(new Uint8Array(16)),
    publicKey: toBase64url(new Uint8Array(raw)),
    privateKey: jwk.d!,
  }
}

/** The body of a push message (RFC 8291 over RFC 8188, one record). */
export async function encrypt(
  subscription: Pick<PushSubscription, "p256dh" | "auth">,
  payload: string,
  fixed?: Ephemeral
): Promise<Bytes> {
  const { salt, publicKey, privateKey } = fixed ?? (await newEphemeral())
  const curve = { name: "ECDH", namedCurve: "P-256" }
  const receiver = fromBase64url(subscription.p256dh)
  const sender = fromBase64url(publicKey)
  const shared = await crypto.subtle.deriveBits(
    {
      name: "ECDH",
      public: await crypto.subtle.importKey("raw", receiver, curve, false, []),
    },
    await crypto.subtle.importKey(
      "jwk",
      privateJwk(publicKey, privateKey),
      curve,
      false,
      ["deriveBits"]
    ),
    256
  )
  const ikm = await hkdf(
    fromBase64url(subscription.auth),
    new Uint8Array(shared),
    concat(text("WebPush: info\0"), receiver, sender),
    32
  )
  const key = await crypto.subtle.importKey(
    "raw",
    await hkdf(salt, ikm, text("Content-Encoding: aes128gcm\0"), 16),
    "AES-GCM",
    false,
    ["encrypt"]
  )
  const iv = await hkdf(salt, ikm, text("Content-Encoding: nonce\0"), 12)
  // 0x02 marks the last record.
  const record = concat(text(payload), new Uint8Array([2]))
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    record
  )
  const header = new Uint8Array(21)
  header.set(salt)
  new DataView(header.buffer).setUint32(16, RECORD_SIZE)
  header[20] = sender.length
  return concat(header, sender, new Uint8Array(sealed))
}

/** The `Authorization` of a push to `endpoint` (RFC 8292). */
export async function vapidHeader(
  endpoint: string,
  keys: VapidKeys,
  subject: string,
  now: Date
): Promise<string> {
  const part = (value: unknown) => toBase64url(text(JSON.stringify(value)))
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now.getTime() / 1000) + JWT_SECONDS,
    sub: subject,
  })}`
  const key = await crypto.subtle.importKey(
    "jwk",
    privateJwk(keys.publicKey, keys.privateKey),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  )
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    text(unsigned)
  )
  const token = `${unsigned}.${toBase64url(new Uint8Array(signature))}`
  return `vapid t=${token}, k=${keys.publicKey}`
}

export async function sendWebPush(
  subscription: PushSubscription,
  payload: string,
  options: {
    keys: VapidKeys
    subject: string
    urgency: "high" | "normal"
    now: Date
    fetch?: typeof fetch
  }
): Promise<PushOutcome> {
  try {
    const response = await (options.fetch ?? fetch)(subscription.endpoint, {
      method: "POST",
      headers: {
        Authorization: await vapidHeader(
          subscription.endpoint,
          options.keys,
          options.subject,
          options.now
        ),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(TTL_SECONDS),
        Urgency: options.urgency,
      },
      body: await encrypt(subscription, payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.ok) return "sent"
    return response.status === 404 || response.status === 410
      ? "gone"
      : "failed"
  } catch {
    return "failed"
  }
}
