import { LogOut, Database, Lock, Globe } from "lucide-react"
import { useAuth } from "../../hooks/use-auth"
import { useBuckets } from "../../hooks/use-buckets"
import { AddBucketDialog } from "./add-bucket-dialog"
import { SettingsDialog } from "./settings-dialog"
 
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
 

export function AppSidebar() {
  const { logout } = useAuth()
  const { buckets, activeBucket, setActiveBucket } = useBuckets()
  
  const { state } = useSidebar()
  const collapsed = state === "collapsed"
 

  return (
    <Sidebar className="sidebar-premium">
      <SidebarHeader>
        <div className="flex items-center gap-2 px-4 py-2">
          <img src="/r2-ico.svg" alt="R2" className="h-8 w-8 rounded-md" />
          {!collapsed && (
            <span className="font-semibold text-foreground">R2 Drive</span>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <div className="px-4 mb-4 space-y-3">
            <AddBucketDialog />
            <SidebarGroupLabel className="text-xs font-medium tracking-wide">Storage Buckets</SidebarGroupLabel>
          </div>
          <SidebarGroupContent>
            <SidebarMenu>
              {buckets.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                  {!collapsed && (
                    <>
                      <Database className="h-8 w-8 mx-auto mb-2 opacity-50" />
                      <p>No buckets added yet</p>
                      <p className="text-xs mt-1">Add your first bucket to get started</p>
                    </>
                  )}
                </div>
              ) : (
                buckets.map((bucket) => (
                  <SidebarMenuItem key={bucket.id}>
                    <SidebarMenuButton
                      onClick={() => setActiveBucket(bucket)}
                      isActive={activeBucket?.id === bucket.id}
                      className="w-full justify-start"
                    >
                      {bucket.visibility === "public" ? (
                        <Globe className="h-4 w-4" />
                      ) : (
                        <Lock className="h-4 w-4" />
                      )}
                      {!collapsed && <span className="truncate">{bucket.label || bucket.name}</span>}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        
      </SidebarContent>

      <SidebarFooter>
        <div className="px-2">
          <SidebarMenu>
            <SidebarMenuItem>
              <SettingsDialog />
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={logout} className="justify-start">
                <LogOut className="h-4 w-4" />
                {!collapsed && <span>Log Out</span>}
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}
