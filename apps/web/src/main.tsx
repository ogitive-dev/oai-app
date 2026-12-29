import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import App from "./App.tsx"
import type { ChatClientConfig } from "./chat/stream.ts"
import {
  createOaiClient,
  readSupabaseConfig,
  type OaiClient,
} from "./lib/supabase.ts"
import "./index.css"

/** The two ways to the server: supabase-js and the stream of oai-chat. */
async function createBackend(): Promise<{
  client: OaiClient | null
  chat: ChatClientConfig | null
}> {
  // `VITE_MOCK_API=1 pnpm dev` works without a backend. The `DEV` check keeps
  // the mock and its accounts out of every build.
  if (import.meta.env.DEV && import.meta.env.VITE_MOCK_API === "1") {
    const { createMockSupabaseFetch, MOCK_SUPABASE_CONFIG } =
      await import("./mocks/supabase.ts")
    const fetch = createMockSupabaseFetch({
      storage: localStorage,
      // Slow enough to watch an answer arrive and to stop it.
      chatDelayMs: 150,
    })
    const { url: supabaseUrl, anonKey } = MOCK_SUPABASE_CONFIG
    return {
      client: createOaiClient(MOCK_SUPABASE_CONFIG, fetch),
      chat: { supabaseUrl, anonKey, fetch },
    }
  }
  const config = readSupabaseConfig(import.meta.env)
  return {
    client: config && createOaiClient(config),
    chat: config && { supabaseUrl: config.url, anonKey: config.anonKey },
  }
}

void createBackend().then(({ client, chat }) => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App client={client} chat={chat} />
    </StrictMode>
  )
})
