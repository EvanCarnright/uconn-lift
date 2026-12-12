import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // integration tests share one database, so run files one at a time
    fileParallelism: false,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://lift:lift@localhost:5432/lift_test",
      JWT_SECRET: "test-secret-not-used-anywhere-real",
      NODE_ENV: "test",
    },
  },
});
