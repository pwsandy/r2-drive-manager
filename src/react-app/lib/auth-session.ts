// Centralized session helpers
export function clearLocalSession() {
  try {
    localStorage.removeItem("r2-manager-user")
    localStorage.removeItem("r2-buckets")
  } catch {}
}

export async function performLogoutAndRedirect() {
  try {
    await fetch("/api/auth/logout", { method: "POST" })
  } catch {}
  clearLocalSession()
  try {
    // Redirect to login
    window.location.href = "/"
  } catch {}
}

export function isInvalidOrExpiredTokenPayload(data: any): boolean {
  if (!data || typeof data !== "object") return false
  const msg = (data as any).message
  const ok = (data as any).ok
  if (ok === false && typeof msg === "string") {
    return /invalid or expired token/i.test(msg)
  }
  return false
}
