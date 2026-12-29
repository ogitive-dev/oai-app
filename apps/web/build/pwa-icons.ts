// Draws the PNG icons of the app from public/oai-app-icon.svg with the browser
// of the E2E tests. Run after the SVG changes and commit the result:
// `pnpm --filter web icons`.

import { chromium } from "@playwright/test"
import { readFileSync, writeFileSync } from "node:fs"

const file = (name: string) =>
  new URL(`../../../public/${name}`, import.meta.url)

const rounded = readFileSync(file("oai-app-icon.svg"), "utf8")

/** String.replace that fails when the SVG no longer has the expected part. */
function replace(svg: string, search: string | RegExp, value: string) {
  const result = svg.replace(search, value)
  if (result === svg) throw new Error(`Not in the icon: ${search}`)
  return result
}

// iOS and Android cut their own shape: the stripes must reach every corner.
const square = replace(rounded, 'rx="228"', 'rx="0"')

// A maskable icon keeps only a circle of 80% for sure, so the face and the "AI"
// shrink into it while the stripes stay.
const maskable = replace(
  replace(
    square,
    '<g transform="translate(500 540)',
    '<g transform="translate(512 512) scale(0.76) translate(-512 -512)">$&'
  ),
  /<\/g><\/svg>\s*$/,
  "</g></g></svg>"
)

const ICONS = [
  { name: "pwa-192.png", size: 192, svg: rounded },
  { name: "pwa-512.png", size: 512, svg: rounded },
  { name: "pwa-maskable-512.png", size: 512, svg: maskable },
  { name: "apple-touch-icon.png", size: 180, svg: square },
]

const browser = await chromium.launch()
const page = await browser.newPage()
for (const { name, size, svg } of ICONS) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`
  )
  writeFileSync(file(name), await page.screenshot({ omitBackground: true }))
}
await browser.close()
