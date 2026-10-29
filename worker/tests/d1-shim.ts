// A tiny in-memory stand-in for Cloudflare D1, built on Node's SQLite, so the
// real Worker code (and the real migration file) can be tested without Cloudflare.
import { DatabaseSync } from "node:sqlite"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

export function createTestDb(): D1Database {
  const db = new DatabaseSync(":memory:")
  const dir = join(__dirname, "../migrations")
  for (const file of readdirSync(dir).sort()) db.exec(readFileSync(join(dir, file), "utf8"))

  const prepare = (sql: string) => {
    let params: unknown[] = []
    const stmt = {
      bind(...p: unknown[]) { params = p; return stmt },
      async first() { return (db.prepare(sql).get(...(params as never[])) as unknown) ?? null },
      async all() { return { results: db.prepare(sql).all(...(params as never[])), success: true, meta: {} } },
      async run() {
        const r = db.prepare(sql).run(...(params as never[]))
        return { success: true, results: [], meta: { changes: Number(r.changes) } }
      },
    }
    return stmt
  }
  return { prepare, exec: async (sql: string) => { db.exec(sql) } } as unknown as D1Database
}
