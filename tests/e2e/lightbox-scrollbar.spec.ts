import { expect, test, rectOf, openTimeline, openGallery, lightbox, closeButton, nextArrow, segmentBar } from "./helpers";

// Nur Chromium lässt sich mit ignoreDefaultArgs: ["--hide-scrollbars"] auf klassische Scrollleisten zwingen. Die Option
// wirft in Firefox und WebKit keinen Fehler, ändert dort aber nichts: Beide zeigen auf macOS Overlay-Leisten (Breite 0),
// der Test hätte nichts zu prüfen. launchOptions lassen sich nur auf Dateiebene setzen, deshalb liegt der Test in einer
// eigenen Datei.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] }, viewport: { width: 1440, height: 900 } });

test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "Klassische Scrollleisten nur in Chromium erzwingbar");
});

const scrollbarOf = (page: Parameters<typeof lightbox>[0]) =>
    lightbox(page).evaluate((element) => ({ width: element.offsetWidth - element.clientWidth, clientWidth: element.clientWidth }));

test.describe("Lightbox Desktop: klassische Scrollleiste", () => {
    test("Impressum: Schließen-Button hält Abstand zur Scrollleiste", async ({ page }) => {
        await openTimeline(page);
        await page.locator('[data-legal="impressum"]').click();
        await expect(lightbox(page)).toBeVisible();

        const { width, clientWidth } = await scrollbarOf(page);

        expect(width, "Impressum scrollt mit klassischer Scrollleiste").toBeGreaterThan(0);
        expect((await rectOf(closeButton(page))).right, "rechte Kante des Buttons, 12 px Abstand zur Leiste").toBeLessThanOrEqual(clientWidth - 12 + 0.5);

        await page.keyboard.press("Escape");
        await expect(lightbox(page)).toBeHidden();
        await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--lightbox-scrollbar-width")), { message: "geschlossen: 0" }).toBe("0px");
    });

    // Im Impressum sind Pfeil und Segmentleiste ausgeblendet; eine Galerie mit Seiten-Slide scrollt ebenfalls.
    test("Galerie mit Seiten-Slide: Pfeil und Segmentleiste bleiben links der Scrollleiste", async ({ page }) => {
        await openGallery(page, ["image", "page", "image"]);
        await expect(nextArrow(page)).toBeVisible();
        await expect(segmentBar(page)).toBeVisible();

        const { width, clientWidth } = await scrollbarOf(page);

        expect(width, "Galerie scrollt mit klassischer Scrollleiste").toBeGreaterThan(0);
        expect((await rectOf(nextArrow(page))).right, "rechte Kante des Pfeils").toBeLessThanOrEqual(clientWidth + 0.5);

        // Gemessen werden die Segmente selbst, nicht der Container, der immer die ganze Breite füllt.
        const segments = await page.locator(".lightbox-segment").evaluateAll((items) => {
            const rects = items.map((item) => item.getBoundingClientRect());

            return { left: rects[0].left, right: rects[rects.length - 1].right };
        });

        expect((segments.left + segments.right) / 2, "Mitte der Segmente über der Mitte des Inhalts").toBeCloseTo(clientWidth / 2, 0);
    });
});
