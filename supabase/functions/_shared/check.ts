/** PostgREST's code and message only: `details` can quote row data. */
export function check(
  what: string,
  error: { code?: string; message: string } | null
): void {
  if (error) {
    throw new Error(`${what} failed: ${error.code ?? ""} ${error.message}`)
  }
}
