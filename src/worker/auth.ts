import { Hono } from "hono"
import type { Env } from "./types"
import { signJWT, verifyJWT } from "./middleware/jwt"
import { setCookie, getCookie, deleteCookie } from "hono/cookie"

export const authApp = new Hono<Env>()

// Issue JWT token
async function issueToken(c: any) {
  try {
    const { key, secret } = (await c.req.json()) as Partial<{ key: string; secret: string }>
    if (!key || !secret) return c.json({ ok: false, message: "Missing credentials" }, 400)
    if (key !== c.env.DRIVE_USERNAME || secret !== c.env.DRIVE_PASS)
      return c.json({ ok: false, message: "Invalid credentials" }, 401)

    const now = Math.floor(Date.now() / 1000)
    const exp = now + 60 * 60 * 12 // 12 hours
    const token = await signJWT({ sub: key, iat: now, exp }, c.env.SESSION_SIGNING_KEY)
    // Set HttpOnly cookie with expiration aligned to JWT exp
    // Allow opting out of Secure in development by setting COOKIE_SECURE=false
    const secureCookie = (c.env as any).COOKIE_SECURE !== "false"
    setCookie(c, "r2_token", token, {
      httpOnly: true,
      secure: secureCookie,
      sameSite: "Lax",
      path: "/",
      maxAge: exp - now,
    })
    return c.json({ ok: true, user: { key, token } })
  } catch {
    return c.json({ ok: false, message: "Invalid request" }, 400)
  }
}

// Primary endpoint
authApp.post("/auth/token", issueToken)
// Alias to match /api/token expectation
authApp.post("/token", issueToken)

// Verify JWT token (supports GET or POST). Accepts Authorization: Bearer <jwt> or cookie.
// On success, respond minimally without exposing claims or user info.
authApp.all("/auth/verify", async (c) => {
  const cookieToken = getCookie(c, "r2_token")
  const auth = c.req.header("authorization") || c.req.header("Authorization")
  let token = cookieToken || (auth?.toLowerCase().startsWith("bearer ") ? (auth as string).slice(7) : (c.req.query("token") ?? ""))
  if (!token) return c.json({ ok: false, message: "No token" })
  const claims = await verifyJWT(token, c.env.SESSION_SIGNING_KEY)
  if (!claims) return c.json({ ok: false, message: "Invalid or expired token" }, 401)
  return c.json({ ok: true, message: "Token valid." })
})

// Logout and clear cookie
authApp.post("/auth/logout", async (c) => {
  // Clear the cookie
  deleteCookie(c, "r2_token", { path: "/" })
  return c.json({ ok: true })
})
