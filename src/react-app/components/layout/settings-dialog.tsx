import { useEffect, useState } from "react"
import { Settings as SettingsIcon, Lock, Globe } from "lucide-react"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SidebarMenuButton } from "@/components/ui/sidebar"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useBuckets } from "@/hooks/use-buckets"
import { Input } from "@/components/ui/input"
import { authFetch } from "@/lib/utils"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { toast } from "@/hooks/use-toast"
import { Badge } from "@/components/ui/badge"
import { extractS3ErrorMessage } from "@/lib/utils"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"

type BucketRow = {
  id: string
  label?: string | null
  name: string
  endpoint: string
  accessKey: string
  secretKey: string
  region: string
  visibility?: "public" | "private"
  publicUrl?: string | null
  createdAt?: string
}

export function SettingsDialog() {
  const [open, setOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [selected, setSelected] = useState<BucketRow | null>(null)
  const { activeBucket, updateBucket, removeBucket } = useBuckets()
  const qc = useQueryClient()

  const [formLabel, setFormLabel] = useState<string>("")
  const [formName, setFormName] = useState<string>("")
  const [formEndpoint, setFormEndpoint] = useState<string>("")
  const [formAccessKey, setFormAccessKey] = useState<string>("")
  const [formSecretKey, setFormSecretKey] = useState<string>("")
  const [formRegion, setFormRegion] = useState<string>("")
  const [formVisibility, setFormVisibility] = useState<"public" | "private">("private")
  const [formPublicUrl, setFormPublicUrl] = useState<string>("")
  

  const { data, isLoading, isError } = useQuery<{ ok: boolean; buckets: BucketRow[] }>(
    {
      queryKey: ["buckets", "list"],
      queryFn: async () => {
        const res = await authFetch("/api/buckets")
        if (!res.ok) throw new Error("Failed to fetch buckets")
        return res.json()
      },
      // Refresh whenever dialog opens
      enabled: open,
    }
  )

  const buckets = data?.buckets ?? []

  const openEditor = (b: BucketRow) => {
    setSelected(b)
    setEditOpen(true)
  }

  // When selected changes, populate form
  useEffect(() => {
    if (selected) {
      setFormLabel(selected.label ?? "")
      setFormName(selected.name ?? "")
      setFormEndpoint(selected.endpoint ?? "")
      setFormAccessKey(selected.accessKey ?? "")
      setFormSecretKey(selected.secretKey ?? "")
      setFormRegion(selected.region ?? "")
      setFormVisibility(selected.visibility ?? "private")
      setFormPublicUrl(selected.publicUrl ?? "")
    }
  }, [selected])

  const handleSave = async () => {
    if (!selected) return
    const payload = {
      label: formLabel || null,
      name: formName,
      endpoint: formEndpoint,
      accessKey: formAccessKey,
      secretKey: formSecretKey,
      region: formRegion,
      visibility: formVisibility,
      publicUrl: formVisibility === "public" && formPublicUrl ? formPublicUrl : null,
    }
    const res = await authFetch(`/api/buckets/${selected.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.ok || !data?.bucket) {
      const pretty = extractS3ErrorMessage(data)
      const msg = pretty || data?.message || `Request failed with status ${res.status}`
      toast({ title: "Failed to save", description: msg, variant: "destructive" })
      return
    }
    updateBucket({
      id: data.bucket.id,
      label: data.bucket.label ?? undefined,
      name: data.bucket.name,
      endpoint: data.bucket.endpoint,
      region: data.bucket.region,
      visibility: data.bucket.visibility ?? "private",
      publicUrl: data.bucket.publicUrl ?? null,
      createdAt: new Date(data.bucket.createdAt),
    })
    toast({ title: "Configuration saved" })
    setEditOpen(false)
    await qc.invalidateQueries({ queryKey: ["buckets", "list"], exact: false })
  }

  const handleDelete = async () => {
    if (!selected) return
    const res = await authFetch(`/api/buckets/${selected.id}`, { method: "DELETE" })
    if (!res.ok) return
    removeBucket(selected.id)
    setEditOpen(false)
    await qc.invalidateQueries({ queryKey: ["buckets", "list"], exact: false })
  }

  // No client-side connection check; server validates on save

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <SidebarMenuButton className="justify-start">
          <SettingsIcon className="h-4 w-4" />
          <span>Settings</span>
        </SidebarMenuButton>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
        </DialogHeader>
        <Tabs defaultValue="storage">
          <TabsList>
            <TabsTrigger value="storage">Storage</TabsTrigger>
          </TabsList>
          <TabsContent value="storage">
            <div className="mt-2 space-y-2">
              {isLoading && (
                <p className="text-sm text-muted-foreground">Loading storages…</p>
              )}
              {isError && (
                <p className="text-sm text-destructive">Failed to load storages.</p>
              )}
              {!isLoading && !isError && buckets.length === 0 && (
                <p className="text-sm text-muted-foreground">No storages found.</p>
              )}
              <ul className="divide-y divide-border rounded-md border">
                {buckets.map((b) => (
                  <BucketItem
                    key={b.id}
                    bucket={b}
                    isActive={activeBucket?.id === b.id}
                    onClick={() => openEditor(b)}
                    dialogOpen={open}
                  />
                ))}
              </ul>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
      {/* Edit Storage Dialog (UI only) */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Edit Storage</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="edit-label">Label</Label>
              <Input
                id="edit-label"
                placeholder="Optional display name"
                value={formLabel}
                onChange={(e) => setFormLabel(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-name">Bucket Name</Label>
              <Input id="edit-name" placeholder="example-bucket" value={formName} onChange={(e) => setFormName(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-endpoint">Endpoint</Label>
              <Input id="edit-endpoint" placeholder="https://..." value={formEndpoint} onChange={(e) => setFormEndpoint(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-access">Access Key</Label>
              <Input id="edit-access" placeholder="AKIA..." value={formAccessKey} onChange={(e) => { setFormAccessKey(e.target.value) }} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-secret">Secret Key</Label>
              <Input id="edit-secret" placeholder="••••••••" value={formSecretKey} onChange={(e) => { setFormSecretKey(e.target.value) }} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-region">Region</Label>
              <Input id="edit-region" placeholder="auto" value={formRegion} onChange={(e) => { setFormRegion(e.target.value) }} />
            </div>
            <div className="grid gap-2">
              <Label>Visibility</Label>
              <div className="flex items-center gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="radio" name="edit-visibility" value="private" checked={formVisibility === "private"} onChange={() => setFormVisibility("private")} />
                  Private
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="edit-visibility" value="public" checked={formVisibility === "public"} onChange={() => setFormVisibility("public")} />
                  Public
                </label>
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-public-url">Public URL</Label>
              <Input id="edit-public-url" placeholder="https://public.example.com" value={formPublicUrl} disabled={formVisibility !== "public"} onChange={(e) => setFormPublicUrl(e.target.value)} />
            </div>
            
          </div>
          <DialogFooter>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="destructive">Remove Bucket</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Remove this bucket?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This action will remove the bucket configuration from your database. This cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Remove</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button type="button" onClick={handleSave}>Save Config</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  )
}

function BucketItem({
  bucket,
  isActive,
  onClick,
  dialogOpen,
}: {
  bucket: BucketRow
  isActive: boolean
  onClick: () => void
  dialogOpen: boolean
}) {
  const displayName = (bucket.label && bucket.label.length > 0 ? bucket.label : bucket.name) ?? bucket.name
  const visibility = bucket.visibility ?? "private"

  // Check connectivity by fetching file list (if 200 => Alive)
  const { data: statusOk, isLoading: statusLoading } = useQuery({
    queryKey: ["bucket", "status", bucket.id],
    queryFn: async () => {
      const res = await authFetch(`/api/files/${bucket.id}?max=1`)
      return res.ok
    },
    enabled: dialogOpen, // only when dialog open
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })

  const statusLabel = statusLoading ? "Checking…" : statusOk ? "Alive" : "Not Connected"
  const statusClasses = statusLoading
    ? "bg-muted text-muted-foreground border-transparent"
    : statusOk
    ? "bg-green-100 text-green-700 border-green-200"
    : "bg-red-100 text-red-700 border-red-200"

  const visibilityLabel = visibility === "public" ? "Public" : "Private"
  const visibilityClasses = visibility === "public"
    ? "bg-green-100 text-green-700 border-green-200"
    : "bg-blue-100 text-blue-700 border-blue-200"

  return (
    <li
      className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 hover:bg-accent"
      role="button"
      onClick={onClick}
      title={isActive ? "Active bucket" : undefined}
    >
      <div className="flex items-center gap-2">
        {visibility === "public" ? (
          <Globe className="h-4 w-4 text-muted-foreground" />
        ) : (
          <Lock className="h-4 w-4 text-muted-foreground" />
        )}
        <span className="text-sm font-medium">{displayName}</span>
      </div>
      <div className="flex items-center gap-2">
        <Badge className={`border ${visibilityClasses}`}>{visibilityLabel}</Badge>
        <Badge className={`border ${statusClasses}`}>{statusLabel}</Badge>
      </div>
    </li>
  )
}
