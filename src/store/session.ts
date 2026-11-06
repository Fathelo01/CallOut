// Who is signed in (live mode only).
import { create } from "zustand"
import type { StaffUser } from "@/lib/demo-types"
import { api, ApiError } from "@/lib/api"

interface SessionState {
  user: StaffUser | null
  status: "loading" | "authed" | "anon"
  load: () => Promise<void>
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  rename: (name: string) => Promise<void>
  expire: () => void
}

export const useSession = create<SessionState>((set) => ({
  user: null,
  status: "loading",

  async load() {
    try {
      const { user } = await api<{ user: StaffUser }>("GET", "/api/auth/me")
      set({ user, status: "authed" })
    } catch (err) {
      if (err instanceof ApiError && err.status !== 401) console.error(err)
      set({ user: null, status: "anon" })
    }
  },

  async login(email, password) {
    const { user } = await api<{ user: StaffUser }>("POST", "/api/auth/login", { email, password })
    set({ user, status: "authed" })
  },

  async logout() {
    try { await api("POST", "/api/auth/logout") } finally { set({ user: null, status: "anon" }) }
  },

  async rename(name) {
    const { user } = await api<{ user: StaffUser }>("PATCH", "/api/auth/me", { name })
    set({ user })
  },

  expire() {
    set({ user: null, status: "anon" })
  },
}))
