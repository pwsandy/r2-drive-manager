import { createContext, useContext, useState, useEffect } from "react"
import { authFetch } from "@/lib/utils"
import { useAuth } from "./use-auth"

export interface R2Bucket {
  id: string
  label?: string
  name: string
  endpoint: string
  region: string
  visibility: "public" | "private"
  publicUrl?: string | null
  createdAt: Date
}

interface BucketContextType {
  buckets: R2Bucket[]
  activeBucket: R2Bucket | null
  addBucket: (bucket: Omit<R2Bucket, "id" | "createdAt">) => Promise<{ ok: boolean; message?: string }>
  removeBucket: (id: string) => void
  updateBucket: (bucket: R2Bucket) => void
  setActiveBucket: (bucket: R2Bucket | null) => void
}

const BucketContext = createContext<BucketContextType | undefined>(undefined)

export function BucketProvider({ children }: { children: React.ReactNode }) {
  const [buckets, setBuckets] = useState<R2Bucket[]>([])
  const [activeBucket, _setActiveBucket] = useState<R2Bucket | null>(null)
  const { user, isLoading: authLoading } = useAuth()

  // Persist active bucket id in localStorage
  const setActiveBucket = (bucket: R2Bucket | null) => {
    _setActiveBucket(bucket)
    try {
      if (bucket) localStorage.setItem('r2-active-bucket', bucket.id)
      else localStorage.removeItem('r2-active-bucket')
    } catch {}
  }

  useEffect(() => {
    // Only load after auth is ready and user is present
    const load = async () => {
      try {
        const res = await authFetch("/api/buckets")
        if (!res.ok) return
        const data = await res.json()
        const list = (data?.buckets ?? []).map((bucket: any) => ({
          id: bucket.id,
          label: bucket.label ?? undefined,
          name: bucket.name,
          endpoint: bucket.endpoint,
          region: bucket.region,
          visibility: bucket.visibility ?? "private",
          publicUrl: bucket.publicUrl ?? null,
          createdAt: new Date(bucket.createdAt),
        })) as R2Bucket[]
        setBuckets(list)
        if (list.length > 0) {
          // Prefer saved id, then previous active, otherwise first bucket
          let savedId: string | null = null
          try { savedId = localStorage.getItem('r2-active-bucket') } catch {}
          const fromSaved = savedId ? list.find(b => b.id === savedId) ?? null : null
          const fromPrev = activeBucket ? list.find(b => b.id === activeBucket.id) ?? null : null
          const next = fromSaved || fromPrev || list[0]
          setActiveBucket(next)
        } else {
          setActiveBucket(null)
        }
      } catch {
        // ignore
      }
    }
    if (!authLoading && user) {
      load()
    } else if (!authLoading && !user) {
      // Clear when logged out
      setBuckets([])
      setActiveBucket(null)
    }
  }, [user, authLoading])

  const addBucket = async (bucketData: Omit<R2Bucket, "id" | "createdAt">): Promise<{ ok: boolean; message?: string }> => {
    try {
      const res = await authFetch("/api/buckets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bucketData),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.ok || !data?.bucket) {
        const msg = data?.message || `Request failed with status ${res.status}`
        return { ok: false, message: msg }
      }

      const created: R2Bucket = {
        id: data.bucket.id,
        label: data.bucket.label ?? undefined,
        name: data.bucket.name,
        endpoint: data.bucket.endpoint,
        region: data.bucket.region,
        visibility: data.bucket.visibility ?? "private",
        publicUrl: data.bucket.publicUrl ?? null,
        createdAt: new Date(data.bucket.createdAt),
      }

      const updatedBuckets = [...buckets, created]
      setBuckets(updatedBuckets)
      if (buckets.length === 0) setActiveBucket(created)
      return { ok: true }
    } catch {
      return { ok: false, message: "Network error" }
    }
  }

  const removeBucket = (id: string) => {
    const updatedBuckets = buckets.filter(bucket => bucket.id !== id)
    setBuckets(updatedBuckets)
    
    // If we removed the active bucket, set a new one
    if (activeBucket?.id === id) {
      setActiveBucket(updatedBuckets.length > 0 ? updatedBuckets[0] : null)
    }
  }

  const updateBucket = (updated: R2Bucket) => {
    const next = buckets.map(b => (b.id === updated.id ? updated : b))
    setBuckets(next)
    if (activeBucket?.id === updated.id) {
      setActiveBucket(updated)
    }
  }

  return (
    <BucketContext.Provider value={{
      buckets,
      activeBucket,
      addBucket,
      removeBucket,
      updateBucket,
      setActiveBucket
    }}>
      {children}
    </BucketContext.Provider>
  )
}

export function useBuckets() {
  const context = useContext(BucketContext)
  if (context === undefined) {
    throw new Error("useBuckets must be used within a BucketProvider")
  }
  return context
}
