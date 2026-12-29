// The part of the Deno and Edge Runtime API the functions use, so tsc can check
// them without Deno.
declare namespace Deno {
  const env: { get(name: string): string | undefined }
  function serve(
    handler: (request: Request) => Response | Promise<Response>
  ): unknown
}

declare namespace EdgeRuntime {
  function waitUntil(promise: Promise<unknown>): void
}
