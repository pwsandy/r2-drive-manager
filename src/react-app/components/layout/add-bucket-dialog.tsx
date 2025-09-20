import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useBuckets } from "../../hooks/use-buckets"
import { Plus } from "lucide-react"
import { toast } from "@/hooks/use-toast"
import { extractS3ErrorMessage } from "@/lib/utils"
 

export function AddBucketDialog() {
  const { addBucket } = useBuckets()
  const [open, setOpen] = useState(false)
  const [formData, setFormData] = useState({
    label: "",
    name: "",
    endpoint: "",
    accessKey: "",
    secretKey: "",
    region: "auto",
    visibility: "private" as "public" | "private",
    publicUrl: "",
  })
  

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!formData.label || !formData.name || !formData.endpoint || !formData.accessKey || !formData.secretKey) {
      toast({
        title: "Missing fields",
        description: "Please fill in all required fields.",
        variant: "destructive"
      })
      return
    }
    const result = await addBucket(formData)
    if (result.ok) {
      toast({
        title: "Bucket saved",
        description: `${formData.label} has been saved successfully.`
      })
    } else {
      const pretty = extractS3ErrorMessage(result.message)
      toast({
        title: "Failed to add bucket",
        description: pretty || result.message || "Please try again.",
        variant: "destructive"
      })
      return
    }
    
    setFormData({
      label: "",
      name: "",
      endpoint: "",
      accessKey: "",
      secretKey: "",
      region: "auto",
      visibility: "private",
      publicUrl: "",
    })
    setOpen(false)
  }

  // Server performs validation on save; no client-side check needed

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="btn-ghost-premium w-full h-8 px-2 text-xs">
          <Plus className="h-4 w-4 mr-2" />
          Add Bucket
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px] card-premium">
        <DialogHeader>
          <DialogTitle>Add R2 Bucket</DialogTitle>
          <DialogDescription>
            Connect your Cloudflare R2 storage bucket. Credentials are stored in your D1 database.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="label">Bucket Label</Label>
              <Input
                id="label"
                placeholder="My Storage Bucket"
                value={formData.label}
                onChange={(e) => { setFormData(prev => ({ ...prev, label: e.target.value })) }}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="name">Bucket Name</Label>
              <Input
                id="name"
                placeholder="my-bucket"
                value={formData.name}
                onChange={(e) => { setFormData(prev => ({ ...prev, name: e.target.value })) }}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="endpoint">Endpoint URL</Label>
              <Input
                id="endpoint"
                placeholder="https://abc123.r2.cloudflarestorage.com"
                value={formData.endpoint}
                onChange={(e) => { setFormData(prev => ({ ...prev, endpoint: e.target.value })) }}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="accessKey">Access Key ID</Label>
              <Input
                id="accessKey"
                placeholder="Your access key"
                value={formData.accessKey}
                onChange={(e) => { setFormData(prev => ({ ...prev, accessKey: e.target.value })) }}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="secretKey">Secret Access Key</Label>
              <Input
                id="secretKey"
                type="password"
                placeholder="Your secret key"
                value={formData.secretKey}
                onChange={(e) => { setFormData(prev => ({ ...prev, secretKey: e.target.value })) }}
                required
              />
            </div>
          <div className="grid gap-2">
            <Label htmlFor="region">Region</Label>
            <Input
              id="region"
              placeholder="auto"
              value={formData.region}
              onChange={(e) => { setFormData(prev => ({ ...prev, region: e.target.value })) }}
            />
          </div>
          <div className="grid gap-2">
            <Label>Visibility</Label>
            <div className="flex items-center gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="visibility"
                  value="private"
                  checked={formData.visibility === "private"}
                  onChange={() => setFormData(prev => ({ ...prev, visibility: "private" }))}
                />
                Private
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="visibility"
                  value="public"
                  checked={formData.visibility === "public"}
                  onChange={() => setFormData(prev => ({ ...prev, visibility: "public" }))}
                />
                Public
              </label>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="publicUrl">Public URL</Label>
            <Input
              id="publicUrl"
              placeholder="https://pub.example.com"
              value={formData.publicUrl}
              onChange={(e) => setFormData(prev => ({ ...prev, publicUrl: e.target.value }))}
              disabled={formData.visibility !== "public"}
            />
          </div>
            
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" className="btn-premium" onClick={() => { /* noop, handled by form */ }}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
