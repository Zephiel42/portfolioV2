import { defineConfig } from "vitest/config";

// Separate from vite.config.ts so tests don't load the React plugin / build options.
export default defineConfig({
    test: {
        environment: "node",
        include: ["src/**/*.test.ts"],
        testTimeout: 60000,
    },
});
