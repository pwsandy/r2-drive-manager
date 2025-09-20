import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { isInvalidOrExpiredTokenPayload, performLogoutAndRedirect } from "./auth-session";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function authHeaders(init?: HeadersInit): HeadersInit {
  // Token is stored in HttpOnly cookie; no Authorization header needed
  return init || {}
}

export async function authFetch(input: RequestInfo | URL, init?: RequestInit) {
  // Cookie will be sent automatically for same-origin requests
  const resp = await fetch(input as any, init)
  try {
    const ct = resp.headers.get("content-type") || ""
    if (ct.includes("application/json")) {
      // Safe to read via clone
      const data = await resp.clone().json().catch(() => null)
      if (isInvalidOrExpiredTokenPayload(data)) {
        await performLogoutAndRedirect()
      }
    }
  } catch {
    // ignore parsing errors
  }
  return resp
}

// Extract <Message> from an S3-style XML error string
export function extractS3ErrorMessage(raw: unknown): string {
  const text = typeof raw === 'string'
    ? raw
    : (raw && typeof raw === 'object' && 'message' in (raw as any))
      ? String((raw as any).message)
      : ''
  if (!text) return ''
  const m = text.match(/<Message>([\s\S]*?)<\/Message>/i)
  let msg = m ? m[1] : text
  // Decode basic XML entities
  // Avoid String.prototype.replaceAll to stay compatible with ES2020 lib
  msg = msg
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
  return msg.trim()
}

// Sanitize filenames to safe keys: lowercase, spaces->_, only [a-z0-9_-], keep extension
export function sanitizeFilename(name: string): string {
  const idx = name.lastIndexOf('.')
  const hasExt = idx > 0 && idx < name.length - 1
  let base = hasExt ? name.slice(0, idx) : name
  let ext = hasExt ? name.slice(idx + 1) : ''
  base = base
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/_+/g, '_')
    .replace(/-+/g, '-')
    .replace(/^[_-]+|[_-]+$/g, '')
  if (!base) base = 'file'
  ext = ext
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
  return ext ? `${base}.${ext}` : base
}
