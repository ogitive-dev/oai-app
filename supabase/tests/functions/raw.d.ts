// Vite's `?raw` imports, used by the tests.
declare module "*?raw" {
  const content: string
  export default content
}

declare module "*.sql?raw" {
  const text: string
  export default text
}
