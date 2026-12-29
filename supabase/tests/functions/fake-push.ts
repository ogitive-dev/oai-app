// A push service that keeps what it gets and reads it the way the browser would:
// decrypts with the device's private key and checks the VAPID signature.
import {
  fromBase64url,
  toBase64url,
  type VapidKeys,
} from "../../functions/oai-review/webpush.ts"

const ecdh = { name: "ECDH", namedCurve: "P-256" }
const ecdsa = { name: "ECDSA", namedCurve: "P-256" }
const text = (value: string) => new TextEncoder().encode(value)

async function rawPublic(key: CryptoKey): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.exportKey("raw", key))
}

export async function newVapidKeys(): Promise<VapidKeys> {
  const pair = (await crypto.subtle.generateKey(ecdsa, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey)
  return {
    publicKey: toBase64url(await rawPublic(pair.publicKey)),
    privateKey: jwk.d!,
  }
}

interface Device {
  keys: CryptoKeyPair
  auth: Uint8Array<ArrayBuffer>
}

export interface ReceivedPush {
  device: string
  headers: Record<string, string>
  payload: { title: string; body: string; url: string; tag: string }
  vapid: { claims: Record<string, unknown>; valid: boolean }
}

async function hkdf(
  salt: Uint8Array<ArrayBuffer>,
  secret: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  length: number
) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, [
    "deriveBits",
  ])
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "HKDF", hash: "SHA-256", salt, info },
      key,
      length * 8
    )
  )
}

async function decrypt(device: Device, body: Uint8Array<ArrayBuffer>) {
  const salt = body.slice(0, 16)
  const sender = body.slice(21, 21 + body[20])
  const receiver = await rawPublic(device.keys.publicKey)
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "ECDH",
        public: await crypto.subtle.importKey("raw", sender, ecdh, false, []),
      },
      device.keys.privateKey,
      256
    )
  )
  const info = new Uint8Array([
    ...text("WebPush: info\0"),
    ...receiver,
    ...sender,
  ])
  const ikm = await hkdf(device.auth, shared, info, 32)
  const key = await crypto.subtle.importKey(
    "raw",
    await hkdf(salt, ikm, text("Content-Encoding: aes128gcm\0"), 16),
    "AES-GCM",
    false,
    ["decrypt"]
  )
  const record = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: await hkdf(salt, ikm, text("Content-Encoding: nonce\0"), 12),
      },
      key,
      body.slice(21 + body[20])
    )
  )
  // The last byte is the delimiter of the record.
  return JSON.parse(new TextDecoder().decode(record.slice(0, -1)))
}

async function readVapid(header: string) {
  const [, token, publicKey] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!
  const [head, claims, signature] = token.split(".")
  const key = await crypto.subtle.importKey(
    "raw",
    fromBase64url(publicKey),
    ecdsa,
    false,
    ["verify"]
  )
  return {
    claims: JSON.parse(new TextDecoder().decode(fromBase64url(claims))),
    valid: await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      fromBase64url(signature),
      text(`${head}.${claims}`)
    ),
  }
}

export async function fakePushService() {
  const devices = new Map<string, Device>()
  const service = {
    received: [] as ReceivedPush[],
    /** HTTP status per device name; 201 where none is set. */
    status: {} as Record<string, number>,
    /** A new browser subscription of one device. */
    async subscribe(name: string) {
      const keys = (await crypto.subtle.generateKey(ecdh, false, [
        "deriveBits",
      ])) as CryptoKeyPair
      const auth = crypto.getRandomValues(new Uint8Array(16))
      devices.set(name, { keys, auth })
      return {
        endpoint: `https://push.test/${name}`,
        p256dh: toBase64url(await rawPublic(keys.publicKey)),
        auth: toBase64url(auth),
      }
    },
    fetch: (async (url: string, init: RequestInit) => {
      const name = url.split("/").at(-1)!
      const headers = init.headers as Record<string, string>
      service.received.push({
        device: name,
        headers,
        payload: await decrypt(
          devices.get(name)!,
          init.body as Uint8Array<ArrayBuffer>
        ),
        vapid: await readVapid(headers.Authorization),
      })
      return new Response(null, { status: service.status[name] ?? 201 })
    }) as unknown as typeof fetch,
  }
  return service
}
