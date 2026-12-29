// CORS of oai-chat (docs/api-contract.md §2). The function
// owns it: a gateway that adds its own headers or answers preflights itself
// would bypass this list (the deploy script checks the server for that).
import { INSTANCE } from "../_shared/config/instance.ts"

/** The app in production and the Vite dev server. */
const ALLOWED_ORIGINS = [`https://${INSTANCE.domain}`, "http://localhost:5173"]

const PREFLIGHT_HEADERS = {
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Max-Age": "86400",
}

/**
 * Answers preflights and lets allowed origins read every response, errors and
 * streams included. An unknown origin gets no `Access-Control-Allow-Origin`,
 * and its preflight is refused.
 */
export function withCors(handle: (request: Request) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get("Origin")
    const allowed = origin !== null && ALLOWED_ORIGINS.includes(origin)
    const response =
      request.method === "OPTIONS"
        ? new Response(null, {
            status: allowed ? 204 : 403,
            headers: allowed ? PREFLIGHT_HEADERS : undefined,
          })
        : await handle(request)
    if (allowed) response.headers.set("Access-Control-Allow-Origin", origin)
    response.headers.append("Vary", "Origin")
    return response
  }
}
