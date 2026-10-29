#!/usr/bin/env node
// Create (or reset the password of) a staff login.
//
//   npm run staff:create -- --email dr@practice.com --name "Dr. Vasquez" --role owner
//   npm run staff:create -- --email dr@practice.com --name "Dr. Vasquez" --role owner --remote
//
// Without --remote it writes to the local development database.
// Roles: owner | manager | receptionist. Run it again for the same email to reset a password.

import { pbkdf2Sync, randomBytes, randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import readline from "node:readline"

const args = process.argv.slice(2)
const get = (flag) => {
  const i = args.indexOf(flag)
  return i >= 0 ? args[i + 1] : undefined
}
const remote = args.includes("--remote")
const email = (get("--email") ?? "").trim().toLowerCase()
const name = (get("--name") ?? "").trim()
const role = get("--role") ?? "receptionist"

if (!/^[^\s@']+@[^\s@']+\.[^\s@']+$/.test(email) || !name || !["owner", "manager", "receptionist"].includes(role)) {
  console.error('Usage: npm run staff:create -- --email you@example.com --name "Full Name" --role owner|manager|receptionist [--remote]')
  process.exit(1)
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(s) }
    rl.question(question, (answer) => { rl.close(); process.stdout.write("\n"); resolve(answer) })
  })
}

const password = process.env.STAFF_PASSWORD ?? (await askHidden("Password (min 10 characters): "))
if (password.length < 10) {
  console.error("Password must be at least 10 characters.")
  process.exit(1)
}

// Same format the Worker verifies: pbkdf2$<iterations>$<salt>$<hash> (base64url, SHA-256).
const ITERATIONS = 100_000
const salt = randomBytes(16)
const hash = pbkdf2Sync(password, salt, ITERATIONS, 32, "sha256")
const stored = `pbkdf2$${ITERATIONS}$${salt.toString("base64url")}$${hash.toString("base64url")}`

const q = (s) => `'${s.replace(/'/g, "''")}'`
const sql =
  `INSERT INTO staff (id, email, name, role, password_hash, active, created_at) ` +
  `VALUES (${q("staff-" + randomUUID().replace(/-/g, "").slice(0, 16))}, ${q(email)}, ${q(name)}, ${q(role)}, ${q(stored)}, 1, ${Date.now()}) ` +
  `ON CONFLICT(email) DO UPDATE SET name = excluded.name, role = excluded.role, ` +
  `password_hash = excluded.password_hash, active = 1`

execFileSync("npx", ["wrangler", "d1", "execute", "callout", remote ? "--remote" : "--local", "--command", sql], {
  stdio: "inherit",
})
console.log(`\nSaved ${role} login for ${email} (${remote ? "production" : "local"} database).`)
