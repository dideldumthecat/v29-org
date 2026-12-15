import { defineConfig, devices } from "@playwright/test";

const viewport = { width: 1440, height: 900 };

export default defineConfig({
    testDir: "tests/e2e",
    fullyParallel: true,
    workers: 2,
    use: {
        baseURL: "https://v29.ddev.site",
        viewport,
        reducedMotion: "reduce",
    },
    projects: [
        { name: "chromium", use: { ...devices["Desktop Chrome"], viewport } },
        { name: "firefox", use: { ...devices["Desktop Firefox"], viewport } },
        { name: "webkit", use: { ...devices["Desktop Safari"], viewport } },
    ],
});
