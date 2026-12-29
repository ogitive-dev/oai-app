#!/usr/bin/env node
// Writes the Worker name and the domain of config/instance.ts into
// apps/web/wrangler.jsonc, which cannot import them. The build refuses to go on
// while the two differ (apps/web/build/instance.ts).
import { readFileSync, writeFileSync } from "node:fs"
import { wranglerFor } from "../apps/web/build/instance.ts"
import { INSTANCE } from "../config/instance.ts"

const file = new URL("../apps/web/wrangler.jsonc", import.meta.url)
writeFileSync(file, wranglerFor(readFileSync(file, "utf8"), INSTANCE))
