// wrangler.jsonc is the one file that repeats config/instance.ts. A deploy with a
// missing or somebody else's domain must not happen, so the build checks it.
import { readFileSync } from "node:fs"
import type { Plugin } from "vite"
import { INSTANCE } from "../../../config/instance.ts"

type Instance = { domain: string; worker: string }

const HOSTNAME = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/

/**
 * `wrangler.jsonc` with the name and the address of the instance: an own domain, or the
 * free `<worker>.<account>.workers.dev` (D-055). Both comments follow the case.
 */
export function wranglerFor(text: string, { domain, worker }: Instance) {
  if (!HOSTNAME.test(domain)) {
    throw new Error(
      `config/instance.ts: "domain" is not a host name: "${domain}"`
    )
  }
  if (!worker) throw new Error('config/instance.ts: "worker" is empty')
  const free = domain.endsWith(".workers.dev")
  // Cloudflare serves a Worker under its own name only, so any other first
  // label would be an address that CORS allows and nothing answers.
  const labels = domain.split(".")
  if (free && (labels.length !== 4 || labels[0] !== worker)) {
    throw new Error(
      `config/instance.ts: a workers.dev "domain" must be "${worker}.<account>.workers.dev", not "${domain}"`
    )
  }
  const route = free
    ? `  // No route: the app runs on the free workers.dev address.
  "routes": [],`
    : `  // The first deploy creates the DNS record and the certificate for this host.
  "routes": [{ "pattern": "${domain}", "custom_domain": true }],`
  const workersDev = free
    ? `  // Production is this workers.dev address (oai-chat CORS allows only it, no preview).
  "workers_dev": true,`
    : `  // Production is served only from the custom domain (oai-chat CORS allows it).
  "workers_dev": false,`
  return text
    .replace(/^( {2}"name": )"[^"]*"/m, `$1"${worker}"`)
    .replace(/^ {2}\/\/.*\n {2}"routes": .*$/m, route)
    .replace(/^ {2}\/\/.*\n {2}"workers_dev": .*$/m, workersDev)
}

export function instanceCheck(): Plugin {
  return {
    name: "oai-instance",
    apply: "build",
    buildStart() {
      const file = new URL("../wrangler.jsonc", import.meta.url)
      const text = readFileSync(file, "utf8")
      if (wranglerFor(text, INSTANCE) !== text) {
        this.error(
          "apps/web/wrangler.jsonc differs from config/instance.ts: run `pnpm instance`"
        )
      }
    },
  }
}
