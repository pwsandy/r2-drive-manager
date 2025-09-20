import type { Env } from "../types"
import type { Context, Next } from "hono"
import { getCookie } from "hono/cookie"

// Base64URL helpers
function base64urlEncode(data: ArrayBuffer | Uint8Array | string): string {
  let bytes: Uint8Array
  if (typeof data === "string") bytes = new TextEncoder().encode(data)
  else bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  let bin = ""
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  const b64 = btoa(bin)
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

function base64urlDecodeToBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - (b64url.length % 4)) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function importHmacKey(secretB64: string): Promise<CryptoKey> {
  const raw = base64urlDecodeToBytes(secretB64)
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"])
}

export type JWTClaims = Record<string, any>

export async function signJWT(payload: JWTClaims, secretB64: string): Promise<string> {
  const header = { alg: "HS256", typ: "JWT" }
  const encHeader = base64urlEncode(JSON.stringify(header))
  const encPayload = base64urlEncode(JSON.stringify(payload))
  const data = `${encHeader}.${encPayload}`
  const key = await importHmacKey(secretB64)
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data))
  const encSig = base64urlEncode(sig)
  return `${data}.${encSig}`
}

export async function verifyJWT(token: string, secretB64: string): Promise<JWTClaims | null> {
  const parts = token.split(".")
  if (parts.length !== 3) return null
  const [h, p, s] = parts
  const data = `${h}.${p}`
  const key = await importHmacKey(secretB64)
  const sigBytes = base64urlDecodeToBytes(s)
  const ok = await crypto.subtle.verify("HMAC", key, sigBytes, new TextEncoder().encode(data))
  if (!ok) return null
  try {
    const payload = JSON.parse(new TextDecoder().decode(base64urlDecodeToBytes(p)))
    const now = Math.floor(Date.now() / 1000)
    if (payload.exp && typeof payload.exp === "number" && now >= payload.exp) return null
    return payload
  } catch {
    return null
  }
}

export async function requireBearer(c: Context<Env>, next: Next) {
  // Prefer HttpOnly cookie, fall back to Authorization header or token query param
  const cookieToken = getCookie(c, "r2_token")
  const auth = c.req.header("authorization") || c.req.header("Authorization")
  let token: string | null = null
  if (cookieToken) token = cookieToken
  else if (auth && auth.toLowerCase().startsWith("bearer ")) token = (auth as string).slice(7)
  else token = c.req.query("token") ?? null
  if (!token) return c.json({ ok: false, message: "Missing bearer token" }, 401)
  const claims = await verifyJWT(token, c.env.SESSION_SIGNING_KEY)
  if (!claims) return c.json({ ok: false, message: "Invalid or expired token" }, 401)
  c.set("user", claims)
  await next()
}

export default { signJWT, verifyJWT, requireBearer }
