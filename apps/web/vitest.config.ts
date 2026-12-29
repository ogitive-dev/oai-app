import { defineConfig, mergeConfig } from "vitest/config"
import viteConfig from "./vite.config.ts"

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      // The 5 s default times out jsdom tests when parallel agents load the host.
      testTimeout: 20_000,
      include: [
        "src/**/*.test.{ts,tsx}",
        "build/**/*.test.ts",
        "worker/**/*.test.ts",
      ],
    },
  })
)
