import { useBuckets } from "../hooks/use-buckets"
import { AddBucketDialog } from "../components/layout/add-bucket-dialog"
import { Button } from "@/components/ui/button"
import { Database, Search, Grid, List, X, Download as DownloadIcon, Trash2 } from "lucide-react"
import { Input } from "@/components/ui/input"
import { useEffect, useRef, useState } from "react"
import { FileExplorer, type FileExplorerHandle } from "@/components/files/file-explorer"

export default function Dashboard() {
  const { activeBucket, buckets } = useBuckets()
  const [view, setView] = useState<"grid" | "list">(() => {
    const stored = (typeof window !== "undefined" && localStorage.getItem("file-view")) as "grid" | "list" | null
    return stored === "grid" || stored === "list" ? stored : "list"
  })
  const [searchQuery, setSearchQuery] = useState("")
  const explorerRef = useRef<FileExplorerHandle | null>(null)
  const [selection, setSelection] = useState<{ keys: string[]; multi: boolean }>({ keys: [], multi: false })

  useEffect(() => {
    try {
      localStorage.setItem("file-view", view)
    } catch {}
  }, [view])

  if (buckets.length === 0) {
    return (
      <div className="flex-1 p-8">
        <div className="max-w-2xl mx-auto text-center space-y-8">
          <div className="space-y-4">
            <div className="w-24 h-24 mx-auto bg-gradient-to-br from-primary/20 to-primary-glow/20 rounded-3xl flex items-center justify-center">
              <Database className="h-12 w-12 text-primary" />
            </div>
            <h1 className="text-3xl font-medium tracking-tight">Welcome to R2 Drive</h1>
            <p className="text-lg text-muted-foreground max-w-md mx-auto">
              Connect your Cloudflare R2 storage buckets to start managing your files.
            </p>
          </div>
          <div className="space-y-4">
            <AddBucketDialog />
            <p className="text-sm text-muted-foreground">
              Your bucket credentials are stored securely in your D1 database.
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (!activeBucket) {
    return (
      <div className="flex-1 p-8">
        <div className="max-w-md mx-auto text-center space-y-6">
          <Database className="h-16 w-16 mx-auto text-muted-foreground" />
          <div className="space-y-2">
            <h2 className="text-xl font-medium">Select a Bucket</h2>
            <p className="text-muted-foreground">
              Choose a bucket from the sidebar to start managing your files.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 p-6 md:p-8 space-y-4">

      {/* Search and View Controls */}
      <div className="flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search files and folders..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 bg-background/50 h-9"
          />
        </div>
        <div className="flex items-center gap-1 bg-muted rounded-md p-1">
          <Button
            variant={view === "grid" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setView("grid")}
            className="h-8 w-8 p-0"
          >
            <Grid className="h-4 w-4" />
          </Button>
          <Button
            variant={view === "list" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setView("list")}
            className="h-8 w-8 p-0"
          >
            <List className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Selection Ribbon (only for Ctrl/meta selection) */}
      {selection.keys.length > 0 && selection.multi && (
        <div className="rounded-full bg-muted px-3 py-1.5 flex items-center gap-3 text-sm">
          <button
            type="button"
            className="h-6 w-6 inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
            title="Clear selection"
            onClick={() => explorerRef.current?.clearSelection()}
          >
            <X className="h-4 w-4" />
          </button>
          <span className="text-foreground">{selection.keys.length} selected</span>
          <div className="h-4 w-px bg-border" />
          <button
            type="button"
            title="Download"
            className="h-6 w-6 inline-flex items-center justify-center hover:text-foreground text-muted-foreground"
            onClick={() => explorerRef.current?.downloadSelected()}
          >
            <DownloadIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Delete"
            className="h-6 w-6 inline-flex items-center justify-center hover:text-foreground text-muted-foreground"
            onClick={() => explorerRef.current?.deleteSelected()}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* File Explorer Area */}
      <div className="flex-1 min-h-[400px]">
        <FileExplorer
          ref={explorerRef}
          bucketId={activeBucket.id}
          view={view}
          search={searchQuery}
          onSelectionUpdate={setSelection}
        />
      </div>
    </div>
  )
}
