import { useImperativeHandle, useMemo, useRef, useState, forwardRef } from "react"
import { createPortal } from "react-dom"
import { useQuery } from "@tanstack/react-query"
import { authFetch, sanitizeFilename } from "@/lib/utils"
import { isInvalidOrExpiredTokenPayload, performLogoutAndRedirect } from "@/lib/auth-session"
import { Button } from "@/components/ui/button"
import { toast } from "@/hooks/use-toast"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Folder, File as FileIcon, Upload, FolderPlus, Trash2, ArrowLeft, Download as DownloadIcon, Home as HomeIcon, ArrowUp, ArrowDown, Eye as EyeIcon, Link as LinkIcon, MoreVertical, FileText, Music, Image as ImageIcon, FolderArchive, Youtube } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useBuckets } from "@/hooks/use-buckets"

type FileItem = { key: string; size: number; lastModified: string }
type FolderItem = { prefix: string }

export type FileExplorerHandle = {
  clearSelection: () => void
  downloadSelected: () => void
  deleteSelected: () => Promise<void>
  copyLinksSelected: () => Promise<void>
  openLinksSelected: () => void
}

export const FileExplorer = forwardRef<FileExplorerHandle, { bucketId: string; view: "grid" | "list"; search?: string; onSelectionUpdate?: (info: { keys: string[]; multi: boolean }) => void }>(
  function FileExplorer({ bucketId, view, search, onSelectionUpdate }, ref) {
  const { buckets } = useBuckets()
  const bucket = useMemo(() => buckets.find(b => b.id === bucketId), [buckets, bucketId])
  const isPublicBucket = bucket?.visibility === "public" && !!bucket?.publicUrl

  const [prefix, setPrefix] = useState("")
  const [creating, setCreating] = useState(false)
  const [newFolder, setNewFolder] = useState("")
  const [addOpen, setAddOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const lastMultiRef = useRef(false)

  // Upload tray state
  type UploadItem = {
    id: string
    name: string
    size: number
    progress: number // 0-100
    status: "uploading" | "done" | "error"
    error?: string
  }
  const [uploads, setUploads] = useState<UploadItem[]>([])
  // Multi-delete confirmation dialog state
  const [confirmMultiOpen, setConfirmMultiOpen] = useState(false)
  const [pendingDeleteKeys, setPendingDeleteKeys] = useState<string[]>([])
  // Delete-folder confirmation state
  const [confirmDeleteFolderOpen, setConfirmDeleteFolderOpen] = useState(false)
  const [deleteFolderName, setDeleteFolderName] = useState<string>("")
  const [deleteFolderChecking, setDeleteFolderChecking] = useState(false)
  const [deleteFolderBlockedMsg, setDeleteFolderBlockedMsg] = useState<string>("")

  const { data, isLoading, isError, refetch } = useQuery<{ ok: boolean; files: FileItem[]; folders: FolderItem[]; token?: string | null }>(
    {
      queryKey: ["files", bucketId, prefix],
      queryFn: async () => {
        const q = new URLSearchParams()
        if (prefix) q.set("prefix", prefix)
        const res = await authFetch(`/api/files/${bucketId}?` + q.toString())
        if (!res.ok) throw new Error("Failed to list files")
        const json = await res.json()
        return json
      },
    }
  )

  const folders = (data?.folders ?? []).sort((a, b) => a.prefix.localeCompare(b.prefix))
  // Raw files (no sort yet), filter out folder placeholder
  const files = (data?.files ?? []).filter((f) => f.key !== prefix)

  // Map file extension to icon component
  const getFileIconComponent = (filename: string) => {
    const audio = new Set([
      "mp3", "m4a", "aac", "wav", "ogg", "oga", "opus", "flac", "weba", "midi", "mid",
    ])
    const video = new Set([
      "mp4", "m4v", "webm", "mov", "mkv", "avi", "wmv", "mpeg", "mpg", "3gp", "3g2",
    ])
    const images = new Set([
      "jpg", "jpeg", "png", "gif", "webp", "bmp", "svg", "tiff", "tif", "heif", "heic", "ico",
    ])
    const docs = new Set([
      "txt", "md", "html", "htm", "css", "json", "xml", "csv", "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf",
    ])
    const archives = new Set([
      "zip", "rar", "7z", "tar", "gz", "bz2", "xz", "iso", "dmg", "cab", "lzh",
    ])
    const base = filename.split("/").pop() || filename
    const ext = (base.includes(".") ? base.split(".").pop() : "")?.toLowerCase() || ""
    if (images.has(ext)) return ImageIcon
    if (audio.has(ext)) return Music
    if (video.has(ext)) return Youtube
    if (docs.has(ext)) return FileText
    if (archives.has(ext)) return FolderArchive
    return FileIcon
  }

  // Sorting state (persisted)
  type SortBy = "name" | "date" | "size"
  type SortDir = "asc" | "desc"
  const [sortBy, setSortBy] = useState<SortBy>(() => {
    const v = (localStorage.getItem("sort-by") as SortBy | null) ?? "date"
    return v === "name" || v === "size" || v === "date" ? v : "date"
  })
  const [sortDir, setSortDir] = useState<SortDir>(() => {
    const v = (localStorage.getItem("sort-item") as SortDir | null) ?? "desc"
    return v === "asc" || v === "desc" ? v : "desc"
  })
  const applySort = (arr: typeof files) => {
    const sorted = [...arr]
    sorted.sort((a, b) => {
      if (sortBy === "name") {
        const an = a.key.split("/").pop() || a.key
        const bn = b.key.split("/").pop() || b.key
        return an.localeCompare(bn)
      }
      if (sortBy === "size") return a.size - b.size
      // date
      return new Date(a.lastModified).getTime() - new Date(b.lastModified).getTime()
    })
    if (sortDir === "desc") sorted.reverse()
    return sorted
  }
  const onSortClick = (by: SortBy) => {
    setSortBy((prev) => {
      if (prev === by) {
        setSortDir((d) => {
          const next = d === "asc" ? "desc" : "asc"
          localStorage.setItem("sort-item", next)
          return next
        })
        localStorage.setItem("sort-by", by)
        return prev
      } else {
        const defaultDir: SortDir = by === "date" ? "desc" : "asc"
        setSortDir(defaultDir)
        localStorage.setItem("sort-item", defaultDir)
        localStorage.setItem("sort-by", by)
        return by
      }
    })
  }

  const filteredFolders = useMemo(() => {
    if (!search) return folders
    const s = search.toLowerCase()
    return folders.filter((f) => f.prefix.toLowerCase().includes(s))
  }, [folders, search])

  const filteredFiles = useMemo(() => {
    const base = !search
      ? files
      : files.filter((f) => f.key.toLowerCase().includes((search ?? "").toLowerCase()))
    return applySort(base)
  }, [files, search, sortBy, sortDir])

  const crumbs = useMemo(() => {
    const parts = prefix.split("/").filter(Boolean)
    const acc: Array<{ name: string; path: string }> = []
    let cur = ""
    for (const p of parts) {
      cur += p + "/"
      acc.push({ name: p, path: cur })
    }
    return acc
  }, [prefix])

  const folderNameRegex = /^[a-z0-9_-]+$/
  const isValidFolder = useMemo(() => newFolder.trim().length > 0 && folderNameRegex.test(newFolder.trim().toLowerCase()), [newFolder])

  const createFolder = async () => {
    if (!newFolder.trim()) return
    const name = newFolder.trim().toLowerCase()
    if (!folderNameRegex.test(name)) {
      toast({ title: "Invalid folder name", description: "Use only lowercase letters, numbers, '-' or '_' (no spaces).", variant: "destructive" })
      return
    }
    setCreating(true)
    try {
      const body = { prefix: (prefix || "") + (name.endsWith("/") ? name : name + "/") }
      const res = await authFetch(`/api/files/${bucketId}/folders`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      if (res.ok) {
        setNewFolder("")
        setAddOpen(false)
        await refetch()
      }
    } finally {
      setCreating(false)
    }
  }

  const onUploadClick = () => fileInputRef.current?.click()

  const onUploadSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    const toArray = Array.from(files)

    await Promise.all(
      toArray.map(
        (file) =>
          new Promise<void>((resolve) => {
            const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
            const safeName = sanitizeFilename(file.name)
            const item: UploadItem = { id, name: safeName, size: file.size, progress: 0, status: "uploading" }
            setUploads((u) => [...u, item])

            const key = (prefix || "") + safeName
            const fd = new FormData()
            fd.set("file", file)
            fd.set("key", key)
            fd.set("contentType", file.type || "application/octet-stream")

            const xhr = new XMLHttpRequest()
            xhr.open("POST", `/api/files/${bucketId}/upload`)
            xhr.upload.onprogress = (ev) => {
              if (ev.lengthComputable) {
                const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100))
                setUploads((u) => u.map((it) => (it.id === id ? { ...it, progress: pct } : it)))
              }
            }
            xhr.onload = async () => {
              const ok = xhr.status >= 200 && xhr.status < 300
              try {
                const ct = xhr.getResponseHeader("content-type") || ""
                if (ct.includes("application/json")) {
                  const data = JSON.parse(xhr.responseText)
                  if (isInvalidOrExpiredTokenPayload(data)) {
                    await performLogoutAndRedirect()
                    return
                  }
                }
              } catch {}
              setUploads((u) =>
                u.map((it) => (it.id === id ? { ...it, progress: 100, status: ok ? "done" : "error", error: ok ? undefined : xhr.responseText } : it)),
              )
              resolve()
            }
            xhr.onerror = () => {
              setUploads((u) => u.map((it) => (it.id === id ? { ...it, status: "error", error: "Network error" } : it)))
              resolve()
            }
            xhr.send(fd)
          }),
      ),
    )

    e.target.value = ""
    await refetch()
  }

  const deleteFile = async (key: string) => {
    const res = await authFetch(`/api/files/${bucketId}?key=` + encodeURIComponent(key), { method: "DELETE" })
    if (res.ok) await refetch()
  }

  const clearSelection = () => {
    setSelected(new Set())
    lastMultiRef.current = false
    onSelectionUpdate?.({ keys: [], multi: false })
  }

  const toggleSelection = (key: string, multi: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (!multi) {
        if (prev.has(key) && prev.size === 1) {
          // deselect if it's the only one
          const cleared = new Set<string>()
          // notify after state applied
          queueMicrotask(() => onSelectionUpdate?.({ keys: [], multi: false }))
          lastMultiRef.current = false
          return cleared
        }
        const only = new Set<string>([key])
        queueMicrotask(() => onSelectionUpdate?.({ keys: Array.from(only), multi: false }))
        lastMultiRef.current = false
        return only
      }
      if (next.has(key)) next.delete(key)
      else next.add(key)
      queueMicrotask(() => onSelectionUpdate?.({ keys: Array.from(next), multi: true }))
      lastMultiRef.current = true
      return next
    })
  }

  const makeDownloadUrl = (key: string) => {
    const q = new URLSearchParams()
    q.set("key", key)
    return `/api/files/${bucketId}/download?` + q.toString()
  }

  const makePublicUrl = (key: string) => {
    if (!isPublicBucket || !bucket?.publicUrl) return null
    const base = bucket.publicUrl.replace(/\/+$/, "")
    const encodedKey = key
      .split("/")
      .map(encodeURIComponent)
      .join("/")
    return `${base}/${encodedKey}`
  }

  const downloadFile = (key: string) => {
    const a = document.createElement("a")
    a.href = makeDownloadUrl(key)
    a.download = key.split("/").pop() || "download"
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const copyPublicLink = async (key: string) => {
    const url = makePublicUrl(key)
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      toast({ title: "Link copied", description: "Public URL copied to clipboard." })
    } catch (e) {
      toast({ title: "Copy failed", description: "Could not copy link.", variant: "destructive" })
    }
  }

  const openPublicLink = (key: string) => {
    const url = makePublicUrl(key)
    if (!url) return
    window.open(url, "_blank", "noopener,noreferrer")
  }

  useImperativeHandle(ref, () => ({
    clearSelection,
    downloadSelected: () => {
      Array.from(selected).forEach(downloadFile)
    },
    deleteSelected: async () => {
      if (selected.size === 0) return
      const keys = Array.from(selected)
      setPendingDeleteKeys(keys)
      setConfirmMultiOpen(true)
    },
    copyLinksSelected: async () => {
      if (!isPublicBucket) return
      const urls = Array.from(selected)
        .map((k) => makePublicUrl(k))
        .filter(Boolean) as string[]
      if (urls.length === 0) return
      try {
        await navigator.clipboard.writeText(urls.join("\n"))
        toast({ title: "Link(s) copied", description: `${urls.length} URL copied.` })
      } catch {
        toast({ title: "Copy failed", variant: "destructive" })
      }
    },
    openLinksSelected: () => {
      if (!isPublicBucket) return
      Array.from(selected).forEach((k) => openPublicLink(k))
    },
  }))

  const goUp = () => {
    if (!prefix) return
    const parts = prefix.split("/").filter(Boolean)
    parts.pop()
    setPrefix(parts.length ? parts.join("/") + "/" : "")
  }

  return (
    <Card className="card-premium h-full">
      <CardContent className="p-3 sm:p-4 md:p-5 overflow-x-hidden">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <Button variant="outline" size="sm" onClick={goUp} disabled={!prefix}>
            <ArrowLeft className="h-4 w-4 mr-2" /> Up
          </Button>
          <div className="text-xs sm:text-sm text-muted-foreground truncate max-w-[60%] sm:max-w-none flex items-center gap-1">
            <button
              type="button"
              className="flex items-center gap-1 text-foreground hover:text-primary transition-colors"
              onClick={() => setPrefix("")}
              title="Home"
            >
              <HomeIcon className="h-4 w-4" />
            </button>
            {crumbs.map((c) => (
              <span key={c.path} className="flex items-center gap-1">
                <span className="text-muted-foreground">›</span>
                <button
                  type="button"
                  className="truncate max-w-[10ch] sm:max-w-[16ch] text-foreground hover:text-primary transition-colors"
                  onClick={() => setPrefix(c.path)}
                  title={c.name}
                >
                  {c.name}
                </button>
              </span>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <input ref={fileInputRef} type="file" className="hidden" multiple onChange={onUploadSelected} />
            {/* Upload: icon-only on <md, labeled on md+ */}
            <Button variant="outline" size="icon" onClick={onUploadClick} className="md:hidden" aria-label="Upload">
              <Upload className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" onClick={onUploadClick} className="hidden md:inline-flex">
              <Upload className="h-4 w-4 md:mr-2" />
              <span className="hidden md:inline">Upload</span>
            </Button>
            {prefix && (
              <>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={async () => {
                    const parts = prefix.split("/").filter(Boolean)
                    const folder = parts[parts.length - 1] || ""
                    setDeleteFolderName(folder)
                    setDeleteFolderChecking(true)
                    setDeleteFolderBlockedMsg("")
                    try {
                      const q = new URLSearchParams()
                      q.set("prefix", prefix)
                      q.set("max", "2")
                      const res = await authFetch(`/api/files/${bucketId}?` + q.toString())
                      if (!res.ok) {
                        setDeleteFolderBlockedMsg("Failed to check folder contents.")
                      } else {
                        const json = await res.json()
                        const filesList = (json?.files ?? []) as Array<{ key: string }>
                        const foldersList = (json?.folders ?? []) as Array<{ prefix: string }>
                        const fileCount = filesList.filter((f) => f.key !== prefix).length
                        const folderCount = (foldersList ?? []).length
                        if (fileCount === 0 && folderCount === 0) {
                          setConfirmDeleteFolderOpen(true)
                        } else {
                          setDeleteFolderBlockedMsg("Folder is not empty. Delete is not allowed.")
                          setConfirmDeleteFolderOpen(true)
                        }
                      }
                    } catch {
                      setDeleteFolderBlockedMsg("Failed to check folder contents.")
                      setConfirmDeleteFolderOpen(true)
                    } finally {
                      setDeleteFolderChecking(false)
                    }
                  }}
                  className="md:hidden"
                  aria-label="Delete Folder"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    const parts = prefix.split("/").filter(Boolean)
                    const folder = parts[parts.length - 1] || ""
                    setDeleteFolderName(folder)
                    setDeleteFolderChecking(true)
                    setDeleteFolderBlockedMsg("")
                    try {
                      const q = new URLSearchParams()
                      q.set("prefix", prefix)
                      q.set("max", "2")
                      const res = await authFetch(`/api/files/${bucketId}?` + q.toString())
                      if (!res.ok) {
                        setDeleteFolderBlockedMsg("Failed to check folder contents.")
                      } else {
                        const json = await res.json()
                        const filesList = (json?.files ?? []) as Array<{ key: string }>
                        const foldersList = (json?.folders ?? []) as Array<{ prefix: string }>
                        const fileCount = filesList.filter((f) => f.key !== prefix).length
                        const folderCount = (foldersList ?? []).length
                        if (fileCount === 0 && folderCount === 0) {
                          setConfirmDeleteFolderOpen(true)
                        } else {
                          setDeleteFolderBlockedMsg("Folder is not empty. Delete is not allowed.")
                          setConfirmDeleteFolderOpen(true)
                        }
                      }
                    } catch {
                      setDeleteFolderBlockedMsg("Failed to check folder contents.")
                      setConfirmDeleteFolderOpen(true)
                    } finally {
                      setDeleteFolderChecking(false)
                    }
                  }}
                  className="hidden md:inline-flex"
                >
                  <Trash2 className="h-4 w-4 md:mr-2" />
                  <span className="hidden md:inline">Delete Folder</span>
                </Button>
              </>
            )}
            {/* Add Directory: icon-only on <md, labeled on md+ */}
            <Button variant="outline" size="icon" onClick={() => setAddOpen(true)} className="md:hidden" aria-label="Add Directory">
              <FolderPlus className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" onClick={() => setAddOpen(true)} className="hidden md:inline-flex">
              <FolderPlus className="h-4 w-4 md:mr-2" />
              <span className="hidden md:inline">Add Directory</span>
            </Button>
          </div>
        </div>

        {/* Upload tray in a portal so it's fixed to viewport */}
        {uploads.length > 0 &&
          createPortal(
            <div className="fixed bottom-4 right-4 z-[100] w-[90vw] max-w-sm sm:max-w-md shadow-lg border rounded-md bg-background pointer-events-auto">
              <div className="flex items-center justify-between px-3 py-2 border-b">
                <div className="text-sm font-medium">
                  {uploads.every((u) => u.status !== "uploading")
                    ? `${uploads.length} upload complete`
                    : `Uploading ${uploads.filter((u) => u.status === "uploading").length}/${uploads.length}`}
                </div>
                <button
                  className="text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => setUploads([])}
                  title="Clear"
                >
                  ×
                </button>
              </div>
              <div className="max-h-64 overflow-auto p-2 space-y-2">
                {uploads.map((u) => (
                  <div key={u.id} className="flex items-center gap-2">
                    <div className="shrink-0 h-5 w-5 rounded border flex items-center justify-center text-[10px]">
                      {u.status === "done" ? "✓" : u.status === "error" ? "!" : ""}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium" title={u.name}>{u.name}</div>
                      <div className="h-1.5 w-full bg-muted rounded">
                        <div className={`h-1.5 rounded ${u.status === "error" ? "bg-red-500" : "bg-green-500"}`} style={{ width: `${u.progress}%` }} />
                      </div>
                    </div>
                    <div className="text-[10px] w-10 text-right text-muted-foreground">{u.progress}%</div>
                  </div>
                ))}
              </div>
            </div>,
            document.body,
          )}

        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Add Directory</DialogTitle>
            </DialogHeader>
            <div className="space-y-2">
              <Input
                autoFocus
                placeholder="Directory name"
                value={newFolder}
                onChange={(e) => setNewFolder(e.target.value)}
                className="h-9"
              />
              {newFolder && !isValidFolder && (
                <p className="text-xs text-destructive">Only a-z, 0-9, '-' and '_' are allowed. No spaces. Lowercase only.</p>
              )}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setAddOpen(false)} disabled={creating}>Cancel</Button>
              <Button onClick={createFolder} disabled={creating || !isValidFolder} className="btn-premium">
                {creating ? "Creating..." : "Create"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Confirm multi-delete dialog */}
        <AlertDialog open={confirmMultiOpen} onOpenChange={setConfirmMultiOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete selected files?</AlertDialogTitle>
              <AlertDialogDescription>
                This action will permanently delete {pendingDeleteKeys.length} file(s). This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={async () => {
                  const keys = [...pendingDeleteKeys]
                  setConfirmMultiOpen(false)
                  setPendingDeleteKeys([])
                  await Promise.all(keys.map((k) => authFetch(`/api/files/${bucketId}?key=` + encodeURIComponent(k), { method: "DELETE" })))
                  setSelected(new Set())
                  lastMultiRef.current = false
                  onSelectionUpdate?.({ keys: [], multi: false })
                  await refetch()
                }}
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Delete folder dialog */}
        <AlertDialog open={confirmDeleteFolderOpen} onOpenChange={setConfirmDeleteFolderOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete folder “{deleteFolderName || "(current)"}”?</AlertDialogTitle>
              <AlertDialogDescription>
                {deleteFolderChecking
                  ? "Checking folder contents..."
                  : deleteFolderBlockedMsg
                  ? deleteFolderBlockedMsg
                  : "This will permanently delete this empty folder. This cannot be undone."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Close</AlertDialogCancel>
              {!deleteFolderBlockedMsg && !deleteFolderChecking && (
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={async () => {
                    await authFetch(`/api/files/${bucketId}?key=` + encodeURIComponent(prefix), { method: "DELETE" })
                    setConfirmDeleteFolderOpen(false)
                    const parts = prefix.split("/").filter(Boolean)
                    parts.pop()
                    setPrefix(parts.length ? parts.join("/") + "/" : "")
                    await refetch()
                  }}
                >
                  Delete Folder
                </AlertDialogAction>
              )}
              {deleteFolderBlockedMsg && !deleteFolderChecking && (
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={() => {
                    setConfirmDeleteFolderOpen(false)
                    toast({ title: 'Force delete', description: 'Force delete will be supported later.', variant: 'destructive' })
                  }}
                >
                  Force Delete
                </AlertDialogAction>
              )}
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {isError && <p className="text-sm text-destructive">Failed to load objects.</p>}

        {!isLoading && !isError && (
          <div>
            {view === "list" ? (
              <Table className="w-full">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[36px]"></TableHead>
                    <TableHead className="cursor-pointer select-none" onClick={() => onSortClick("name")}>
                      Name {sortBy === "name" && (sortDir === "asc" ? <ArrowUp className="inline h-3 w-3 ml-1" /> : <ArrowDown className="inline h-3 w-3 ml-1" />)}
                    </TableHead>
                    <TableHead className="w-[90px] xl:w-[110px] text-right hidden xl:table-cell cursor-pointer select-none" onClick={() => onSortClick("size")}>
                      Size {sortBy === "size" && (sortDir === "asc" ? <ArrowUp className="inline h-3 w-3 ml-1" /> : <ArrowDown className="inline h-3 w-3 ml-1" />)}
                    </TableHead>
                    <TableHead className="w-[160px] xl:w-[220px] text-right hidden xl:table-cell cursor-pointer select-none" onClick={() => onSortClick("date")}>
                      Last Modified {sortBy === "date" && (sortDir === "asc" ? <ArrowUp className="inline h-3 w-3 ml-1" /> : <ArrowDown className="inline h-3 w-3 ml-1" />)}
                    </TableHead>
                    <TableHead className="w-[132px] xl:w-[156px] whitespace-nowrap text-right hidden xl:table-cell">Actions</TableHead>
                    <TableHead className="w-[36px] xl:hidden"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredFolders.map((f) => {
                    const name = f.prefix.replace(prefix, "").replace(/\/$/, "")
                    return (
                      <TableRow key={f.prefix} className="cursor-pointer hover:bg-accent" onClick={() => setPrefix(f.prefix)}>
                        <TableCell className="align-top"><Folder className="h-4 w-4 mt-0.5" /></TableCell>
                        <TableCell className="font-medium">
                          <span className="inline-block align-top whitespace-normal break-words break-anywhere pr-2">{name}</span>
                        </TableCell>
                        {/* Empty cells on xl to keep columns aligned; no dashes */}
                        <TableCell className="hidden xl:table-cell text-right"></TableCell>
                        <TableCell className="hidden xl:table-cell text-right"></TableCell>
                        <TableCell className="hidden xl:table-cell"></TableCell>
                        {/* Kebab placeholder on <xl at far right */}
                        <TableCell className="xl:hidden text-right w-[36px]"></TableCell>
                      </TableRow>
                    )
                  })}
                  {filteredFiles.map((fi) => {
                    const name = fi.key.replace(prefix, "")
                    const isSelected = selected.has(fi.key)
                    const Icon = getFileIconComponent(name)
                    return (
                      <TableRow
                        key={fi.key}
                        className={`cursor-pointer ${isSelected ? "bg-accent/70" : "hover:bg-accent"}`}
                        onClick={(e) => toggleSelection(fi.key, e.ctrlKey || e.metaKey)}
                      >
                        <TableCell className="align-top"><Icon className="h-4 w-4 mt-0.5" /></TableCell>
                        <TableCell className="font-medium">
                          <span className="inline-block align-top whitespace-normal break-words break-anywhere pr-2" title={name}>{name}</span>
                        </TableCell>
                        <TableCell className="hidden xl:table-cell text-right">{(fi.size / 1024).toFixed(1)} KB</TableCell>
                        <TableCell className="hidden xl:table-cell text-right">{new Date(fi.lastModified).toLocaleString()}</TableCell>
                        <TableCell className="hidden xl:table-cell text-right space-x-1 whitespace-nowrap w-[132px] xl:w-[156px]">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              downloadFile(fi.key)
                            }}
                            title="Download"
                          >
                            <DownloadIcon className="h-4 w-4" />
                          </Button>
                          {isPublicBucket && (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  copyPublicLink(fi.key)
                                }}
                                title="Copy public link"
                              >
                                <LinkIcon className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  openPublicLink(fi.key)
                                }}
                                title="Open in new tab"
                              >
                                <EyeIcon className="h-4 w-4" />
                              </Button>
                            </>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async (e) => {
                              e.stopPropagation()
                              await deleteFile(fi.key)
                              setSelected((prev) => {
                                if (!prev.has(fi.key)) return prev
                                const next = new Set(prev)
                                next.delete(fi.key)
                                queueMicrotask(() => onSelectionUpdate?.({ keys: Array.from(next), multi: lastMultiRef.current }))
                                return next
                              })
                            }}
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                        {/* Mobile actions via dropdown */}
                        <TableCell className="xl:hidden text-right w-[36px]">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e)=>e.stopPropagation()} aria-label="Actions">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-36">
                              <DropdownMenuItem onClick={() => downloadFile(fi.key)}>Download</DropdownMenuItem>
                              {isPublicBucket && (
                                <>
                                  <DropdownMenuItem onClick={() => copyPublicLink(fi.key)}>Copy link</DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => openPublicLink(fi.key)}>Open in new tab</DropdownMenuItem>
                                </>
                              )}
                              <DropdownMenuItem className="text-destructive" onClick={() => deleteFile(fi.key)}>Delete</DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            ) : (
              <div className="grid [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] md:[grid-template-columns:repeat(auto-fit,minmax(240px,1fr))] gap-3 sm:gap-4">
                {filteredFolders.map((f) => {
                  const name = f.prefix.replace(prefix, "").replace(/\/$/, "")
                  return (
                    <div key={f.prefix} className="p-3 rounded-md border hover:bg-accent cursor-pointer min-w-0" onClick={() => setPrefix(f.prefix)}>
                      <div className="flex items-start gap-2 min-w-0">
                        <Folder className="h-6 w-6" />
                        <div className="text-sm font-medium whitespace-normal break-words break-anywhere line-clamp-2" title={name}>{name}</div>
                      </div>
                    </div>
                  )
                })}
                {filteredFiles.map((fi) => {
                  const name = fi.key.replace(prefix, "")
                  const isSelected = selected.has(fi.key)
                  const Icon = getFileIconComponent(name)
                  return (
                    <div
                      key={fi.key}
                      className={`p-3 rounded-md border cursor-pointer min-w-0 ${isSelected ? "bg-accent/70 border-primary" : "hover:bg-accent"}`}
                      onClick={(e) => toggleSelection(fi.key, (e as any).ctrlKey || (e as any).metaKey)}
                    >
                      <div className="flex h-full flex-col min-w-0">
                        <div className="flex items-start gap-2 min-w-0">
                          <Icon className="h-6 w-6" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start gap-2">
                              <div className="text-sm font-medium whitespace-normal break-words break-anywhere line-clamp-2" title={name}>{name}</div>
                              {/* Mobile kebab */}
                              <div className="ml-auto md:hidden">
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e)=>e.stopPropagation()} aria-label="Actions">
                                      <MoreVertical className="h-4 w-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-36">
                                    <DropdownMenuItem onClick={() => downloadFile(fi.key)}>Download</DropdownMenuItem>
                                    {isPublicBucket && (
                                      <>
                                        <DropdownMenuItem onClick={() => copyPublicLink(fi.key)}>Copy link</DropdownMenuItem>
                                        <DropdownMenuItem onClick={() => openPublicLink(fi.key)}>Open in new tab</DropdownMenuItem>
                                      </>
                                    )}
                                    <DropdownMenuItem className="text-destructive" onClick={() => deleteFile(fi.key)}>Delete</DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>
                            </div>
                            <div className="text-xs text-muted-foreground">{(fi.size / 1024).toFixed(1)} KB</div>
                          </div>
                        </div>
                        {/* Desktop actions row pinned at bottom */}
                        <div className="mt-3 md:mt-4 hidden md:flex items-center gap-1 pt-2 border-t border-border/50">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              downloadFile(fi.key)
                            }}
                            title="Download"
                          >
                            <DownloadIcon className="h-4 w-4" />
                          </Button>
                          {isPublicBucket && (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  copyPublicLink(fi.key)
                                }}
                                title="Copy public link"
                              >
                                <LinkIcon className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  openPublicLink(fi.key)
                                }}
                                title="Open in new tab"
                              >
                                <EyeIcon className="h-4 w-4" />
                              </Button>
                            </>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async (e) => {
                              e.stopPropagation()
                              await deleteFile(fi.key)
                              setSelected((prev) => {
                                if (!prev.has(fi.key)) return prev
                                const next = new Set(prev)
                                next.delete(fi.key)
                                queueMicrotask(() => onSelectionUpdate?.({ keys: Array.from(next), multi: lastMultiRef.current }))
                                return next
                              })
                            }}
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
})
