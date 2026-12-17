import { request } from "@playwright/test";
import { expect, test } from "./helpers";

test.describe("Hintergrundbild", () => {
    test("ein sichtbares Bild, src aus dem Pool (ohne Pool das Fallback), kein #bg-b", async ({ page }) => {
        await page.goto("/");

        const background = page.locator("#bg");
        const pool: string[] = JSON.parse((await background.getAttribute("data-pool"))!);

        expect(pool.length, "Pool mit mindestens einem Eintrag").toBeGreaterThan(0);
        expect(pool).toContain(await background.getAttribute("src"));
        await expect.poll(() => background.evaluate((image: HTMLImageElement) => image.naturalWidth), { message: "Bild geladen" }).toBeGreaterThan(0);
        expect(await background.evaluate((element) => getComputedStyle(element).opacity)).toBe("1");
        await expect(page.locator("#bg-b")).toHaveCount(0);
    });

    test("das Skript wählt aus dem Pool, wenn dieser mehrere Bilder enthält", async ({ page }) => {
        const pool = ["og.webp", "poster-desktop.webp", "poster-mobile.webp"].map((name) => `/wp-content/themes/V29/assets/images/${name}`);

        await page.route("/", async (route) => {
            // route.fetch läuft über Node und vertraut dem lokalen DDEV-Zertifikat nicht.
            const client = await request.newContext({ ignoreHTTPSErrors: true });
            const response = await client.get(route.request().url());
            const html = (await response.text()).replace(/data-pool="[^"]*"/, `data-pool="${JSON.stringify(pool).replaceAll('"', "&quot;")}"`);

            await client.dispose();
            await route.fulfill({ contentType: "text/html", body: html });
        });
        await page.goto("/");

        expect(pool).toContain(await page.locator("#bg").getAttribute("src"));
    });
});
