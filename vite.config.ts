import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  test: {
    include: ["tests/**/*.test.ts"],
    // Only here to stop a test that hangs; the 5 s default also caught slow
    // tests on a busy machine. Speed limits are checked by the "speed" tests.
    testTimeout: 30_000,
    // `npm test` runs the tests with this tag last and one file at a time, so
    // the other tests cannot slow them down. See package.json.
    tags: [{ name: "speed", description: "Checks how long something takes." }],
  },
});
