import { Toaster } from "@/components/ui/toaster"
import { Toaster as Sonner } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { ThemeToggle } from "./components/layout/theme-toggle"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom"
import { ThemeProvider } from "./hooks/use-theme"
import { AuthProvider, useAuth } from "./hooks/use-auth"
import { BucketProvider, useBuckets } from "./hooks/use-buckets"
import { AppSidebar } from "./components/layout/app-sidebar"
import Login from "./pages/Login"
import Dashboard from "./pages/Dashboard"
import NotFound from "./pages/NotFound"
import { useEffect, useState } from "react"

const queryClient = new QueryClient()

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth()
  
  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    )
  }
  
  if (!user) {
    return <Navigate to="/login" replace />
  }
  
  return <>{children}</>
}

function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const { activeBucket } = useBuckets()
  // Sidebar default and persistence
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem("sidebar")
      if (stored === "collapsed") return false
      return true // default expand
    } catch {
      return true
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem("sidebar", sidebarOpen ? "expand" : "collapsed")
    } catch {}
  }, [sidebarOpen])
  return (
    <SidebarProvider open={sidebarOpen} onOpenChange={setSidebarOpen} defaultOpen={true}>
      <div className="min-h-screen flex w-full bg-gradient-subtle">
        <AppSidebar />
        <main className="flex-1 flex flex-col overflow-hidden">
          <header className="border-b border-border/50 bg-background/80 backdrop-blur-sm">
            <div className="flex items-center gap-2 px-3 sm:px-4 py-2.5">
              {/* Mobile sidebar toggle */}
              <SidebarTrigger className="md:hidden" />
              {/* Desktop sidebar toggle */}
              <SidebarTrigger className="hidden md:inline-flex" />
              {/* App title and active bucket */}
              <div className="ml-1 flex items-center gap-3 truncate">
                <span className="text-sm sm:text-base font-medium">R2 Drive</span>
                {activeBucket && (
                  <span className="text-xs sm:text-sm text-muted-foreground truncate">{activeBucket.label || activeBucket.name}</span>
                )}
              </div>
              <div className="ml-auto flex items-center gap-2">
                <ThemeToggle />
                <Avatar className="h-8 w-8">
                  <AvatarFallback className="text-xs">
                    {user?.key?.charAt(0)?.toUpperCase()}
                  </AvatarFallback>
                </Avatar>
              </div>
            </div>
          </header>
          <div className="flex-1 overflow-auto">
            {children}
          </div>
        </main>
      </div>
    </SidebarProvider>
  )
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <AuthProvider>
        <BucketProvider>
          <TooltipProvider>
            <Toaster />
            <Sonner />
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route 
                  path="/" 
                  element={
                    <ProtectedRoute>
                      <AppLayout>
                        <Dashboard />
                      </AppLayout>
                    </ProtectedRoute>
                  } 
                />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </BrowserRouter>
          </TooltipProvider>
        </BucketProvider>
      </AuthProvider>
    </ThemeProvider>
  </QueryClientProvider>
)

export default App
