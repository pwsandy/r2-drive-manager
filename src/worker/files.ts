import { Hono } from "hono"
import type { Context } from "hono"
import type { Env } from "./types"
import { getDB, ensureBucketsTable } from "./libs/db"
import { R2HelperInternals } from "./libs/r2-helper"
import { requireBearer } from "./middleware/jwt"

type BucketRow = {
  id: string
  label?: string | null
  name: string
  endpoint: string
  access_key: string
  secret_key: string
  region: string
}

async function getBucketById(c: Context<Env>, id: string): Promise<BucketRow | null> {
  const db = getDB(c)
  if (!db) return null
  await ensureBucketsTable(db)
  const row = await db
    .prepare(
      "SELECT id, label, name, endpoint, access_key, secret_key, region FROM buckets WHERE id = ?",
    )
    .bind(id)
    .first<BucketRow>()
  return (row as any) ?? null
}

function joinUrl(endpoint: string, bucket: string, key?: string) {
  const base = endpoint.replace(/\/$/, "")
  let path = `/${bucket}`
  if (key) {
    if (key.startsWith("/")) key = key.slice(1)
    path += `/${key}`
  }
  return new URL(base + path)
}

async function signAndFetch(
  method: string,
  url: URL,
  region: string,
  accessKey: string,
  secretKey: string,
  headers: Record<string, string>,
  body?: ArrayBuffer | Uint8Array,
) {
  const { formatAmzDate, getSignatureKey, hmacSignRaw, sha256Hex, toHex } = R2HelperInternals
  const { dateStamp, amzDate } = formatAmzDate(new Date())

  const service = "s3"
  const host = url.host

  // Normalize path encoding: decode any existing escapes, then encode per segment
  const canonicalUri = R2HelperInternals.uriEncodePath(decodeURIComponent(url.pathname))
  const q = new URLSearchParams(url.searchParams)
  const qsKeys = Array.from(q.keys()).sort()
  const canonicalQuery = qsKeys.map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(q.get(k) ?? "")}`).join("&")

  // For S3 SigV4, using UNSIGNED-PAYLOAD simplifies signing for binary bodies
  const payloadHash = body
    ? "UNSIGNED-PAYLOAD"
    : "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

  const allHeaders: Record<string, string> = {
    host,
    "x-amz-date": amzDate,
    "x-amz-content-sha256": payloadHash,
    ...headers,
  }
  const signedHeaderKeys = Object.keys(allHeaders)
    .map((k) => k.toLowerCase())
    .sort()
  const canonicalHeaders = signedHeaderKeys.map((k) => `${k}:${allHeaders[k]}`).join("\n") + "\n"
  const signedHeaders = signedHeaderKeys.join(";")

  const canonicalRequest = [method, canonicalUri, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join("\n")
  const canonicalRequestHash = await sha256Hex(canonicalRequest)
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, canonicalRequestHash].join("\n")
  const signingKey = await getSignatureKey(secretKey, dateStamp, region, service)
  const signature = toHex(await hmacSignRaw(signingKey, stringToSign))

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`

  const fetchHeaders = new Headers()
  for (const k of Object.keys(allHeaders)) fetchHeaders.set(k, allHeaders[k])
  fetchHeaders.set("authorization", authorization)

  return fetch(url.toString(), { method, headers: fetchHeaders, body: body ? body : undefined })
}

function parseListV2Xml(xml: string) {
  const files: Array<{ key: string; size: number; lastModified: string }> = []
  const folders: Array<{ prefix: string }> = []
  let token: string | null = null
  const get = (tag: string, s: string) => {
    const m = s.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`))
    return m ? m[1] : null
  }
  const contentsRe = /<Contents>([\s\S]*?)<\/Contents>/g
  let m: RegExpExecArray | null
  while ((m = contentsRe.exec(xml))) {
    const block = m[1]
    const key = get("Key", block)
    if (!key) continue
    const sizeStr = get("Size", block) ?? "0"
    const lm = get("LastModified", block) ?? ""
    files.push({ key, size: Number(sizeStr), lastModified: lm })
  }
  const commonRe = /<CommonPrefixes>([\s\S]*?)<\/CommonPrefixes>/g
  while ((m = commonRe.exec(xml))) {
    const block = m[1]
    const prefix = get("Prefix", block)
    if (prefix) folders.push({ prefix })
  }
  const tokenMatch = get("NextContinuationToken", xml)
  if (tokenMatch) token = tokenMatch
  return { files, folders, token }
}

export const filesApp = new Hono<Env>()

// Protect all file endpoints with Bearer
filesApp.use("*", requireBearer)

// List objects in a bucket with optional prefix and pagination token
filesApp.get("/files/:bucketId", async (c) => {
  const bucketId = c.req.param("bucketId")
  const prefix = c.req.query("prefix") ?? ""
  const token = c.req.query("token") ?? ""
  const maxKeys = c.req.query("max") ?? "1000"

  const bucket = await getBucketById(c, bucketId)
  if (!bucket) return c.json({ ok: false, message: "Bucket not found" }, 404)

  const url = joinUrl(bucket.endpoint, bucket.name)
  url.searchParams.set("list-type", "2")
  if (prefix) url.searchParams.set("prefix", prefix)
  url.searchParams.set("delimiter", "/")
  url.searchParams.set("max-keys", maxKeys)
  if (token) url.searchParams.set("continuation-token", token)

  const resp = await signAndFetch("GET", url, bucket.region, bucket.access_key, bucket.secret_key, {})
  const text = await resp.text()
  if (resp.status !== 200) {
    c.status(resp.status as any)
    return c.json({ ok: false, status: resp.status, message: text.slice(0, 2000) })
  }
  const { files, folders, token: nextToken } = parseListV2Xml(text)
  return c.json({ ok: true, prefix, files, folders, token: nextToken ?? null })
})

// Upload object (multipart form-data with fields: file, key, contentType?)
filesApp.post("/files/:bucketId/upload", async (c) => {
  const bucketId = c.req.param("bucketId")
  const bucket = await getBucketById(c, bucketId)
  if (!bucket) return c.json({ ok: false, message: "Bucket not found" }, 404)

  const form = await c.req.formData()
  const file = form.get("file") as unknown as File | null
  const key = (form.get("key") as string | null) ?? null
  const contentType = (form.get("contentType") as string | null) ?? undefined
  if (!file || !key) return c.json({ ok: false, message: "Missing file or key" }, 400)
  // Validate key path: folders [a-z0-9_-]+ and filename [a-z0-9_-]+(.[a-z0-9]+)?
  {
    const segs = key.split("/").filter(Boolean)
    if (segs.length === 0) return c.json({ ok: false, message: "Invalid key" }, 400)
    const folderOk = segs.slice(0, -1).every((s) => /^[a-z0-9_-]+$/.test(s))
    const fileOk = /^[a-z0-9_-]+(\.[a-z0-9]+)?$/.test(segs[segs.length - 1])
    if (!folderOk || !fileOk) {
      return c.json({ ok: false, message: "Invalid key format. Use lowercase letters, numbers, '-' or '_', with optional lowercase extension." }, 400)
    }
  }
  const buf = await file.arrayBuffer()
  const url = joinUrl(bucket.endpoint, bucket.name, key)
  // Do NOT include content-length: Workers may strip it, causing SigV4 mismatch
  const headers: Record<string, string> = {}
  if (contentType) headers["content-type"] = contentType
  const resp = await signAndFetch("PUT", url, bucket.region, bucket.access_key, bucket.secret_key, headers, buf)
  if (resp.status === 200) return c.json({ ok: true })
  const text = await resp.text()
  return c.json({ ok: false, status: resp.status, message: text.slice(0, 2000) })
})

// Create a folder (zero-byte object with trailing slash)
filesApp.post("/files/:bucketId/folders", async (c) => {
  const bucketId = c.req.param("bucketId")
  const bucket = await getBucketById(c, bucketId)
  if (!bucket) return c.json({ ok: false, message: "Bucket not found" }, 404)
  const body = (await c.req.json().catch(() => ({}))) as Partial<{ prefix: string }>
  let prefix = body?.prefix ?? ""
  if (!prefix) return c.json({ ok: false, message: "Missing prefix" }, 400)
  if (!prefix.endsWith("/")) prefix += "/"
  // Validate each folder segment
  {
    const segs = prefix.split("/").filter(Boolean)
    const ok = segs.every((s) => /^[a-z0-9_-]+$/.test(s))
    if (!ok) return c.json({ ok: false, message: "Invalid folder name. Use only lowercase letters, numbers, '-' or '_' with no spaces." }, 400)
  }
  const url = joinUrl(bucket.endpoint, bucket.name, prefix)
  // Avoid content-length header in signing; send empty body
  const resp = await signAndFetch("PUT", url, bucket.region, bucket.access_key, bucket.secret_key, {}, new ArrayBuffer(0))
  if (resp.status === 200) return c.json({ ok: true })
  const text = await resp.text()
  return c.json({ ok: false, status: resp.status, message: text.slice(0, 2000) })
})

// Delete an object by key
filesApp.delete("/files/:bucketId", async (c) => {
  const bucketId = c.req.param("bucketId")
  const key = c.req.query("key") ?? ""
  const bucket = await getBucketById(c, bucketId)
  if (!bucket) return c.json({ ok: false, message: "Bucket not found" }, 404)
  if (!key) return c.json({ ok: false, message: "Missing key" }, 400)
  const url = joinUrl(bucket.endpoint, bucket.name, key)
  const resp = await signAndFetch("DELETE", url, bucket.region, bucket.access_key, bucket.secret_key, {})
  if (resp.status === 204 || resp.status === 200) return c.json({ ok: true })
  const text = await resp.text()
  return c.json({ ok: false, status: resp.status, message: text.slice(0, 2000) })
})

// Download an object by key (proxy with attachment headers)
filesApp.get("/files/:bucketId/download", async (c) => {
  const bucketId = c.req.param("bucketId")
  const key = c.req.query("key") ?? ""
  const bucket = await getBucketById(c, bucketId)
  if (!bucket) return c.json({ ok: false, message: "Bucket not found" }, 404)
  if (!key) return c.json({ ok: false, message: "Missing key" }, 400)

  const url = joinUrl(bucket.endpoint, bucket.name, key)
  const resp = await signAndFetch("GET", url, bucket.region, bucket.access_key, bucket.secret_key, {})

  // Pass through status/body and set Content-Disposition for download
  const headers = new Headers(resp.headers)
  const filename = key.split("/").pop() || "download"
  // Only set attachment if not already defined
  if (!headers.has("content-disposition")) {
    headers.set("content-disposition", `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`)
  }
  return new Response(resp.body, { status: resp.status, headers })
})
