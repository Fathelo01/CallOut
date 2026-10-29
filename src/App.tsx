import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ThemeProvider } from "next-themes"
import { Toaster } from "@/components/ui/toaster"
import { Toaster as Sonner } from "@/components/ui/sonner"
import Index from "@/pages/Index"
import Login from "@/pages/Login"
import Dashboard from "@/pages/Dashboard"
import MissedCalls from "@/pages/MissedCalls"
import Conversations from "@/pages/Conversations"
import ConversationsList from "@/pages/ConversationsList"
import Appointments from "@/pages/Appointments"
import Reports from "@/pages/Reports"
import Settings from "@/pages/Settings"
import NotFound from "@/pages/NotFound"
import { AppLayout } from "@/components/AppLayout"
import { IS_LIVE } from "@/lib/mode"
import "@/App.css"

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            {/* Live: the app starts at sign-in. Demo: marketing landing page. */}
            <Route path="/" element={IS_LIVE ? <Navigate to="/dashboard" replace /> : <Index />} />
            {IS_LIVE && <Route path="/login" element={<Login />} />}

            {/* Everything below needs a signed-in user in live mode (AppLayout enforces it). */}
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/missed-calls" element={<MissedCalls />} />
              <Route path="/conversations" element={<ConversationsList />} />
              <Route path="/conversations/:leadId" element={<Conversations />} />
              <Route path="/appointments" element={<Appointments />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/settings" element={<Settings />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>

          <Toaster />
          <Sonner />
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  )
}

export default App
