import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: [
      "server/**/*.test.ts",
      "shared/**/*.test.ts",
    ],
    exclude: ["node_modules", "dist", "client"],
    coverage: {
      provider: "v8",
      reporter: ["text", "text-summary", "lcov"],
      reportsDirectory: "./coverage",
      include: [
        "server/**/*.ts",
        "shared/**/*.ts",
      ],
      exclude: [
        "server/index.ts",
        "server/vite.ts",
        "**/*.test.ts",
        "**/node_modules/**",
      ],
    },
    // Increase timeout for integration tests that may hit DB
    testTimeout: 15000,
    // Ensure clean module state between tests
    restoreMocks: true,
  },
  resolve: {
    alias: {
      "@shared": path.resolve(__dirname, "shared"),
    },
  },
});
