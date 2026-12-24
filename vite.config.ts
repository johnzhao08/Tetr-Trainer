import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  test: {
    include: ["tests/**/*.test.ts"],
    // Only here to stop a test that hangs. GitHub's machines take up to two
    // minutes for the slowest ones. Speed is checked by the "speed" tests.
    testTimeout: 300_000,
    // `npm test` runs the tests with this tag last and one file at a time, so
    // the other tests cannot slow them down. See package.json.
    tags: [{ name: "speed", description: "Checks how long something takes." }],
  },
});
