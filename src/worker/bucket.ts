import { Hono } from "hono"
import { checkR2Connection } from "./libs/r2-helper"
import type { Env } from "./types"
import { getDB, ensureBucketsTable } from "./libs/db"
import { requireBearer } from "./middleware/jwt"

export const bucketApp = new Hono<Env>()

// Protect all bucket endpoints with Bearer
bucketApp.use("*", requireBearer)

// Add new bucket
bucketApp.post("/buckets", async (c) => {
    const db = getDB(c)
    if (!db) return c.json({ ok: false, message: "D1 binding not configured (DB)" }, 500)
    try {
      const body = (await c.req.json()) as Partial<{
        id: string
        label?: string
        name: string
        endpoint: string
        accessKey: string
        secretKey: string
        region: string
        visibility: "public" | "private"
        publicUrl?: string | null
      }>

      const required = ["name", "endpoint", "accessKey", "secretKey", "region"]
      for (const key of required) {
        if (!((body as any)[key] && String((body as any)[key]).length > 0)) {
          return c.json({ ok: false, message: `Missing field: ${key}` }, 400)
        }
      }

      const id = body.id ?? crypto.randomUUID()
      const createdAt = new Date().toISOString()

      // Server-side validation: verify credentials can connect to R2 BEFORE saving
      try {
        const result = await checkR2Connection({
          name: body.name!,
          endpoint: body.endpoint!,
          accessKey: body.accessKey!,
          secretKey: body.secretKey!,
          region: body.region!,
        })
        if (!result.ok) {
          return c.json({ ok: false, message: result.message ?? "Connection validation failed", status: result.status ?? 400 }, 400)
        }
      } catch (e: any) {
        return c.json({ ok: false, message: e?.message || "Connection validation error" }, 400)
      }

      // Server-side validation: verify credentials can connect to R2
      try {
        const chk = await checkR2Connection({
          name: body.name!,
          endpoint: body.endpoint!,
          accessKey: body.accessKey!,
          secretKey: body.secretKey!,
          region: body.region!,
        })
        if (!chk.ok) {
          return c.json({ ok: false, message: chk.message ?? "Connection validation failed", status: chk.status ?? 400 }, 400)
        }
      } catch (e: any) {
        return c.json({ ok: false, message: e?.message || "Connection validation error" }, 400)
      }

      try {
        await ensureBucketsTable(db)
      } catch (e: any) {
        console.error("ensureBucketsTable failed", e?.message || e)
        return c.json({ ok: false, message: "Failed to ensure buckets table" }, 500)
      }

      const stmt = db.prepare(
        `INSERT INTO buckets (id, label, name, endpoint, access_key, secret_key, region, bucket_visibility, bucket_url, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      const result = await stmt
        .bind(
          id,
          body.label ?? null,
          body.name!,
          body.endpoint!,
          body.accessKey!,
          body.secretKey!,
          body.region!,
          (body.visibility ?? "private"),
          body.publicUrl ?? null,
          createdAt,
        )
        .run()

      if (result.success !== true) {
        return c.json({ ok: false, message: "Insert failed" }, 500)
      }

      // Do not expose accessKey/secretKey in response
      return c.json({
        ok: true,
        bucket: {
          id,
          label: body.label ?? null,
          name: body.name,
          endpoint: body.endpoint,
          region: body.region,
          visibility: body.visibility ?? "private",
          publicUrl: body.publicUrl ?? null,
          createdAt,
        },
      })
    } catch (e: any) {
      console.error("/api/buckets error", e?.message || e)
      return c.json({ ok: false, message: e?.message || "Failed to add bucket" }, 500)
    }
  })

// List buckets
bucketApp.get("/buckets", async (c) => {
    const db = getDB(c)
    if (!db) return c.json({ ok: false, message: "D1 binding not configured (DB)" }, 500)
    try {
      try {
        await ensureBucketsTable(db)
      } catch (e: any) {
        console.error("ensureBucketsTable (list) failed", e?.message || e)
        return c.json({ ok: false, message: "Failed to ensure buckets table" }, 500)
      }
      const rs = await db
        .prepare(
          // Never select access_key or secret_key for client responses
          "SELECT id, label, name, endpoint, region, bucket_visibility AS visibility, bucket_url AS publicUrl, created_at AS createdAt FROM buckets ORDER BY created_at DESC",
        )
        .all()
      return c.json({ ok: true, buckets: rs.results ?? [] })
    } catch (e: any) {
      console.error("/api/buckets(list) error", e?.message || e)
      return c.json({ ok: false, message: e?.message || "Failed to list buckets" }, 500)
    }
  })

// Update bucket
bucketApp.put("/buckets/:id", async (c) => {
    const db = getDB(c)
    if (!db) return c.json({ ok: false, message: "D1 binding not configured (DB)" }, 500)
    const id = c.req.param("id")
    try {
      const body = (await c.req.json()) as Partial<{
        label?: string | null
        name?: string
        endpoint?: string
        accessKey?: string
        secretKey?: string
        region?: string
        visibility?: "public" | "private"
        publicUrl?: string | null
      }>

      await ensureBucketsTable(db)

      // Load existing row to support patch-like behavior
      const existing = await db
        .prepare(
          "SELECT id, label, name, endpoint, access_key AS accessKey, secret_key AS secretKey, region, bucket_visibility AS visibility, bucket_url AS publicUrl, created_at AS createdAt FROM buckets WHERE id = ?",
        )
        .bind(id)
        .first<any>()

      if (!existing) return c.json({ ok: false, message: "Bucket not found" }, 404)

      // Merge: if a field is undefined or an empty string (for keys), keep existing
      const effective = {
        label: body.label !== undefined ? body.label : (existing.label ?? null),
        name: body.name && body.name.length > 0 ? body.name : existing.name,
        endpoint: body.endpoint && body.endpoint.length > 0 ? body.endpoint : existing.endpoint,
        accessKey: body.accessKey !== undefined && body.accessKey !== "" ? body.accessKey : existing.accessKey,
        secretKey: body.secretKey !== undefined && body.secretKey !== "" ? body.secretKey : existing.secretKey,
        region: body.region && body.region.length > 0 ? body.region : existing.region,
        visibility: body.visibility ?? existing.visibility ?? "private",
        publicUrl: body.publicUrl !== undefined ? body.publicUrl : (existing.publicUrl ?? null),
      }

      // Validate connection with effective values before saving
      try {
        const check = await checkR2Connection({
          name: effective.name,
          endpoint: effective.endpoint,
          accessKey: effective.accessKey,
          secretKey: effective.secretKey,
          region: effective.region,
        })
        if (!check.ok) {
          return c.json({ ok: false, message: check.message ?? "Connection validation failed", status: check.status ?? 400 }, 400)
        }
      } catch (e: any) {
        return c.json({ ok: false, message: e?.message || "Connection validation error" }, 400)
      }

      const upd = await db
        .prepare(
          `UPDATE buckets
           SET label = ?, name = ?, endpoint = ?, access_key = ?, secret_key = ?, region = ?, bucket_visibility = ?, bucket_url = ?
           WHERE id = ?`,
        )
        .bind(
          effective.label ?? null,
          effective.name,
          effective.endpoint,
          effective.accessKey,
          effective.secretKey,
          effective.region,
          effective.visibility,
          effective.publicUrl ?? null,
          id,
        )
        .run()

      if (upd.success !== true) {
        return c.json({ ok: false, message: "Update failed" }, 500)
      }

      const rs = await db
        .prepare(
          // Never select access_key or secret_key for client responses
          "SELECT id, label, name, endpoint, region, bucket_visibility AS visibility, bucket_url AS publicUrl, created_at AS createdAt FROM buckets WHERE id = ?",
        )
        .bind(id)
        .first()

      if (!rs) return c.json({ ok: false, message: "Bucket not found" }, 404)

      const { id: bid, label, name, endpoint, region, visibility, publicUrl, createdAt } = rs as any
      return c.json({ ok: true, bucket: { id: bid, label, name, endpoint, region, visibility, publicUrl, createdAt } })
    } catch (e: any) {
      console.error("/api/buckets(update) error", e?.message || e)
      return c.json({ ok: false, message: e?.message || "Failed to update bucket" }, 500)
    }
  })

// Delete bucket
bucketApp.delete("/buckets/:id", async (c) => {
    const db = getDB(c)
    if (!db) return c.json({ ok: false, message: "D1 binding not configured (DB)" }, 500)
    const id = c.req.param("id")
    try {
      try {
        await ensureBucketsTable(db)
      } catch (e: any) {
        console.error("ensureBucketsTable (delete) failed", e?.message || e)
        return c.json({ ok: false, message: "Failed to ensure buckets table" }, 500)
      }

      const del = await db.prepare("DELETE FROM buckets WHERE id = ?").bind(id).run()
      if (del.success !== true) {
        return c.json({ ok: false, message: "Delete failed" }, 500)
      }
      return c.json({ ok: true })
    } catch (e: any) {
      console.error("/api/buckets(delete) error", e?.message || e)
      return c.json({ ok: false, message: e?.message || "Failed to delete bucket" }, 500)
    }
  })

// (Removed) Separate check endpoint to avoid sending secrets from the client multiple times
