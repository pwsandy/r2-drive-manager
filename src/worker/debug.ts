import { Hono } from "hono"
import type { Env } from "./types"
// import { getDB, ensureBucketsTable } from "./db"
// import { requireBearer } from "./middleware/jwt"

export const debugApp = new Hono<Env>()

// Protect debug page (allows ?token= query as well)
//debugApp.use("*", requireBearer)

// If a browser navigates here (Accept: text/html), redirect to React app root.
// API clients (e.g., Postman) typically send Accept: application/json and will receive JSON.
debugApp.use("*", async (c, next) => {
  const accept = c.req.header("accept") || ""
  if (accept.includes("text/html")) {
    return c.redirect("/", 302)
  }
  await next()
})

debugApp.get("/debug/", (c) => c.json({ name: "Debug" }));
