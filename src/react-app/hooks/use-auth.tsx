import { createContext, useContext, useState, useEffect } from "react"

interface User { key: string }

interface AuthContextType {
  user: User | null
  login: (key: string, secret: string) => Promise<boolean>
  logout: () => void
  isLoading: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    // Hydrate user from storage, then verify cookie session with server
    const savedUser = localStorage.getItem("r2-manager-user")
    if (savedUser) {
      setUser(JSON.parse(savedUser))
    }
    // Only verify if we already have a saved user; server will read cookie
    if (savedUser) {
      ;(async () => {
        try {
          const res = await fetch("/api/auth/verify")
          const data = await res.json().catch(() => ({}))
          if (!res.ok || !data?.ok) {
            // Session invalid or expired
            setUser(null)
            localStorage.removeItem("r2-manager-user")
          }
        } catch {
          // Network issues: keep whatever local state we had
        } finally {
          setIsLoading(false)
        }
      })()
    } else {
      setIsLoading(false)
    }
  }, [])

  const login = async (key: string, secret: string): Promise<boolean> => {
    try {
      const res = await fetch("/api/auth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, secret }),
        // Cookie is set by server; same-origin so credentials are included by default
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data?.ok && data?.user?.key) {
        const userData = { key: data.user.key as string }
        // Verify via cookie only to ensure it's persisted
        const verify = await fetch("/api/auth/verify")
        const vdata = await verify.json().catch(() => ({}))
        if (verify.ok && vdata?.ok) {
          setUser(userData)
          localStorage.setItem("r2-manager-user", JSON.stringify(userData))
          return true
        }
      }
    } catch (e) {
      // noop; treat as failed login
    }
    return false
  }

  const logout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" })
    } catch {}
    setUser(null)
    localStorage.removeItem("r2-manager-user")
    localStorage.removeItem("r2-buckets") // Clear bucket data on logout
  }

  return (
    <AuthContext.Provider value={{ user, login, logout, isLoading }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}
