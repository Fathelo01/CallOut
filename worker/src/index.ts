import type { Env } from "./env"
import { handleApi } from "./api"
import { runFollowUps } from "./conversation"
import { handleTwilio } from "./webhooks"
import { jsonError } from "./util"

export default {
  // Only /api/* and /twilio/* reach the Worker (see run_worker_first in wrangler.toml);
  // everything else is served as static files by Cloudflare.
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url)
    try {
      if (pathname.startsWith("/twilio/")) {
        return await handleTwilio(request, pathname, env, p => ctx.waitUntil(p))
      }
      if (pathname.startsWith("/api/")) {
        return await handleApi(request, pathname, env)
      }
      return env.ASSETS.fetch(request)
    } catch (err) {
      console.error("unhandled error", err)
      return pathname.startsWith("/api/")
        ? jsonError(500, "Something went wrong")
        : new Response("Server error", { status: 500 })
    }
  },

  // Cron trigger: send 24h / 72h follow-up texts.
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    // No request here, so the public URL must come from config. Without it,
    // delivery receipts are simply not requested for follow-up texts.
    const base = (env.PUBLIC_BASE_URL ?? "").replace(/\/+$/, "")
    ctx.waitUntil(runFollowUps({ env, base }).then(n => { if (n) console.log(`sent ${n} follow-up text(s)`) }))
  },
} satisfies ExportedHandler<Env>
