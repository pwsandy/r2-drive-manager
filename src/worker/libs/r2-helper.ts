// Helper functions for AWS S3-compatible signing and simple connectivity checks

const encoder = new TextEncoder()

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let out = ""
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0")
  return out
}

async function sha256Hex(message: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(message))
  return toHex(hash)
}

async function hmacSignRaw(key: BufferSource, data: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(data))
  return sig
}

async function getSignatureKey(secretKey: string, dateStamp: string, region: string, service: string): Promise<ArrayBuffer> {
  const kDate = await hmacSignRaw(encoder.encode("AWS4" + secretKey), dateStamp)
  const kRegion = await hmacSignRaw(kDate, region)
  const kService = await hmacSignRaw(kRegion, service)
  const kSigning = await hmacSignRaw(kService, "aws4_request")
  return kSigning
}

function formatAmzDate(date: Date) {
  const pad = (n: number) => n.toString().padStart(2, "0")
  const yyyy = date.getUTCFullYear()
  const mm = pad(date.getUTCMonth() + 1)
  const dd = pad(date.getUTCDate())
  const HH = pad(date.getUTCHours())
  const MM = pad(date.getUTCMinutes())
  const SS = pad(date.getUTCSeconds())
  const dateStamp = `${yyyy}${mm}${dd}`
  const amzDate = `${dateStamp}T${HH}${MM}${SS}Z`
  return { dateStamp, amzDate }
}

function uriEncodePath(path: string) {
  return path
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/")
}

export type CheckParams = {
  name: string
  endpoint: string
  accessKey: string
  secretKey: string
  region: string
}

export async function checkR2Connection(params: CheckParams): Promise<{ ok: boolean; status?: number; message?: string }> {
  const method = "GET"
  const endpoint = params.endpoint.replace(/\/$/, "")
  const bucket = params.name
  const region = params.region
  const accessKey = params.accessKey
  const secretKey = params.secretKey

  const url = new URL(endpoint)
  url.pathname = `/${bucket}`
  url.search = ""
  url.searchParams.set("list-type", "2")
  url.searchParams.set("max-keys", "1")

  const service = "s3"
  const { dateStamp, amzDate } = formatAmzDate(new Date())

  const payloadHashEmpty = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" // SHA256("")
  // Normalize: decode raw then encode per segment for canonical URI
  const canonicalUri = uriEncodePath(decodeURIComponent(url.pathname))

  const q = new URLSearchParams(url.searchParams)
  const qsKeys = Array.from(q.keys()).sort()
  const canonicalQuery = qsKeys.map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(q.get(k) ?? "")}`).join("&")

  const host = url.host
  const canonicalHeaders = `host:${host}\n` + `x-amz-content-sha256:${payloadHashEmpty}\n` + `x-amz-date:${amzDate}\n`
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date"

  const canonicalRequest = [method, canonicalUri, canonicalQuery, canonicalHeaders, signedHeaders, payloadHashEmpty].join("\n")
  const canonicalRequestHash = await sha256Hex(canonicalRequest)
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, canonicalRequestHash].join("\n")

  const signingKey = await getSignatureKey(secretKey, dateStamp, region, service)
  const signature = toHex(await hmacSignRaw(signingKey, stringToSign))

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`

  const headers: Record<string, string> = {
    Authorization: authorization,
    "x-amz-date": amzDate,
    "x-amz-content-sha256": payloadHashEmpty,
  }

  const resp = await fetch(url.toString(), { method, headers })
  if (resp.status === 200) {
    return { ok: true, status: 200 }
  }
  const text = await resp.text()
  return { ok: false, status: resp.status, message: text?.slice(0, 2000) ?? "Request failed" }
}

export const R2HelperInternals = {
  toHex,
  sha256Hex,
  hmacSignRaw,
  getSignatureKey,
  formatAmzDate,
  uriEncodePath,
}
