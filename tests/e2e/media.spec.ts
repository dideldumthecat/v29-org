import { type Page } from "@playwright/test";
import { expect, test, holdThumbnails } from "./helpers";

test.describe("Medien-Platzhalter", () => {
    const cellSizes = (page: Page) =>
        page.locator(".media-cell").evaluateAll((cells) => cells.map((cell) => `${cell.getBoundingClientRect().width}x${cell.getBoundingClientRect().height}`));

    test.describe("mit Bewegung", () => {
        test.use({ reducedMotion: "no-preference" });

        test("Platzhalter mit Schimmer bis zum Laden, Größe bleibt, danach weg", async ({ page }) => {
            const release = await holdThumbnails(page);
            const sizesBefore = await cellSizes(page);

            const cell = page.locator(".media-cell:not(.is-loaded)").first();
            const placeholder = await cell.evaluate((element) => ({
                background: getComputedStyle(element).backgroundColor,
                animation: getComputedStyle(element, "::after").animationName
            }));

            expect(placeholder).toEqual({ background: "rgba(255, 255, 255, 0.12)", animation: "media-shimmer" });

            await release();
            await expect.poll(() => page.locator(".media-cell.is-loaded").count(), { message: "Zellen nach dem Laden" }).toBeGreaterThan(0);

            const loaded = await page.locator(".media-cell.is-loaded").first().evaluate((element) => ({
                background: getComputedStyle(element).backgroundColor,
                shimmer: getComputedStyle(element, "::after").content
            }));

            expect(loaded.background).not.toBe("rgba(255, 255, 255, 0.12)");
            expect(loaded.shimmer).toBe("none");
            expect(await cellSizes(page), "Zellgrößen ändern sich beim Laden nicht").toEqual(sizesBefore);
        });
    });

    test("Reduzierte Bewegung: Platzhalter ohne Schimmer", async ({ page }) => {
        await holdThumbnails(page);

        const placeholder = await page.locator(".media-cell:not(.is-loaded)").first().evaluate((element) => ({
            background: getComputedStyle(element).backgroundColor,
            shimmerDisplay: getComputedStyle(element, "::after").display
        }));

        expect(placeholder).toEqual({ background: "rgba(255, 255, 255, 0.12)", shimmerDisplay: "none" });
    });
});
