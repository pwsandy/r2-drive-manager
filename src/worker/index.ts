import { Hono } from "hono"
import type { Env } from "./types"
import { authApp } from "./auth"
import { bucketApp } from "./bucket"
import { filesApp } from "./files"

const app = new Hono<Env>()

// Group all API routes under /api
const api = new Hono<Env>()

// If a browser navigates to /api (Accept: text/html), redirect to React app root.
api.use("*", async (c, next) => {
  const accept = c.req.header("accept") || ""
  if (accept.includes("text/html")) {
    return c.redirect("/", 302)
  }
  await next()
})

// If browser hits /login directly (HTML navigation), delay 2s then redirect to /
app.get("/login", async (c) => {
  const accept = c.req.header("accept") || ""
  if (!accept.includes("text/html")) {
    return c.notFound()
  }
  // Delay 2 seconds to test recursion behavior
  await new Promise((r) => setTimeout(r, 2000))
  return c.redirect("/", 302)
})

// Mount sub-apps at the API root to preserve existing paths
api.route("/", authApp)
api.route("/", bucketApp)
api.route("/", filesApp)

// Mount the API group (after routes have been registered on `api`)
app.route("/api", api)

// Do not handle non-API routes here; let the Vite Cloudflare plugin/static asset handler serve
export default app
