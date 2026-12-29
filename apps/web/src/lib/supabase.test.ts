import { describe, expect, it } from "vitest"
import { createOaiClient, readSupabaseConfig } from "./supabase.ts"

const env = {
  VITE_SUPABASE_URL: "https://supabase.example.test/",
  VITE_SUPABASE_ANON_KEY: "anon",
  VITE_DB_SCHEMA: "oai",
}

describe("readSupabaseConfig", () => {
  it("reads the three build variables", () => {
    expect(readSupabaseConfig(env)).toEqual({
      url: "https://supabase.example.test",
      anonKey: "anon",
      schema: "oai",
    })
  })

  it.each(Object.keys(env))("is null without %s", (name) => {
    expect(readSupabaseConfig({ ...env, [name]: undefined })).toBeNull()
    expect(readSupabaseConfig({ ...env, [name]: " " })).toBeNull()
  })

  it("is null for an address without http", () => {
    const url = "supabase.example.test"
    expect(readSupabaseConfig({ ...env, VITE_SUPABASE_URL: url })).toBeNull()
  })
})

describe("createOaiClient", () => {
  it("returns null instead of throwing for a broken address", () => {
    const config = { url: "http://[", anonKey: "anon", schema: "oai" }
    expect(createOaiClient(config)).toBeNull()
  })
})
