// The files an installed app needs, as the manifest and index.html name them.

// @vitest-environment node
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { MANIFEST } from "./pwa.ts"

const read = (path: string) => readFileSync(new URL(path, import.meta.url))

/** Width and height from the header of a PNG. */
function pngSize(name: string) {
  const png = read(`../../../public/${name}`)
  expect(png.subarray(1, 4).toString()).toBe("PNG")
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`
}

describe("PWA", () => {
  it.each(MANIFEST.icons)("$src is a PNG of $sizes", ({ src, sizes }) => {
    expect(pngSize(src.slice(1))).toBe(sizes)
  })

  it("has the icons Chrome needs to install the app", () => {
    const plain = MANIFEST.icons.filter((icon) => !icon.purpose)
    expect(plain.map((icon) => icon.sizes)).toEqual(["192x192", "512x512"])
    expect(MANIFEST.icons.map((icon) => icon.purpose)).toContain("maskable")
  })

  it("gives iOS its icon, standalone mode and the safe areas", () => {
    const html = read("../index.html").toString()
    expect(html).toContain("viewport-fit=cover")
    expect(html).toContain(
      'rel="apple-touch-icon" href="/apple-touch-icon.png"'
    )
    expect(html).toContain('name="apple-mobile-web-app-capable"')
    expect(pngSize("apple-touch-icon.png")).toBe("180x180")
  })
})
