import { type Page } from "@playwright/test";
import { expect, test, rectOf, expectNear, openTimeline, lightbox, slides, activeSlideIndex, openGallery, expectActiveSlideCentered, expectActiveSlide, openSyntheticGallery, viewer, closeButton, previousArrow, nextArrow, syntheticMedia, historyState, openViewer } from "./helpers";

test.describe("Galerie mobil: Wischen mit dem Finger", () => {
    test.skip(({ browserName }) => browserName !== "chromium", "Touch-Gesten per CDP nur in Chromium");
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    async function swipe(page: Page, xDistance: number, yDistance: number) {
        const client = await page.context().newCDPSession(page);

        await client.send("Input.synthesizeScrollGesture", { x: 195, y: 300, xDistance, yDistance, gestureSourceType: "touch", speed: 1200 });
    }

    test("Horizontaler Wisch wechselt die Slide, die Slide rastet mittig ein", async ({ page }) => {
        await openGallery(page, ["image", "image", "image"]);

        await swipe(page, -200, 0);
        await expectActiveSlide(page, 1);
        await expectActiveSlideCentered(page);

        await swipe(page, 200, 0);
        await expectActiveSlide(page, 0);
        await expectActiveSlideCentered(page);
    });

    test("Vertikaler Wisch auf einer Seiten-Slide scrollt die Lightbox, ohne die Slide zu wechseln", async ({ page }) => {
        await openGallery(page, ["pageWithIframe", "image"]);

        await swipe(page, 0, -400);
        await expect.poll(() => page.evaluate(() => document.getElementById("lightbox")!.scrollTop), { message: "Lightbox scrollt vertikal" }).toBeGreaterThan(0);

        expect(await activeSlideIndex(page)).toBe(0);
        await expectActiveSlideCentered(page);
    });
});

test.describe("Galerie: Verlauf (Zurück-Geste, Tap, Escape, Neuladen)", () => {
    async function openFromThumbnail(page: Page) {
        await openTimeline(page);
        await page.locator(".thumbnail").first().evaluate((element) => (element as HTMLElement).click());
        await expect(lightbox(page)).toBeVisible();
        expect(await page.evaluate(() => history.state?.v29Lightbox), "Lightbox legt einen Verlaufseintrag an").toBe(true);
    }

    test("Zurück schließt die Lightbox und bleibt auf der Seite", async ({ page }) => {
        await page.goto("/");
        const url = page.url();

        await openFromThumbnail(page);
        await page.goBack();

        await expect(lightbox(page)).toBeHidden();
        await expect(page.locator("body")).not.toHaveClass(/lightbox-open/);
        expect(page.url()).toBe(url);
    });

    for (const [name, close] of [
        ["Tap auf das Glas", (page: Page) => page.mouse.click(5, 5)],
        ["Escape", (page: Page) => page.keyboard.press("Escape")]
    ] as const) {
        test(`${name} schließt ohne zurückbleibenden Eintrag, ein späteres Zurück öffnet nichts`, async ({ page }) => {
            await page.goto("/?previous");
            await page.goto("/");
            await openFromThumbnail(page);

            await close(page);
            await expect(lightbox(page)).toBeHidden();
            await expect.poll(() => page.evaluate(() => history.state), { message: "aktueller Eintrag ohne Lightbox-Zustand" }).toBeNull();

            await page.goBack();
            expect(page.url(), "Zurück führt zur vorherigen Seite, nicht in einen Restposten").toContain("?previous");

            await page.goForward();
            await expect(lightbox(page)).toBeHidden();
            await expect(page.locator("body")).not.toHaveClass(/lightbox-open/);
        });
    }

    test("Neuladen bei geöffneter Lightbox ergibt eine intakte Seite", async ({ page }) => {
        const errors: string[] = [];

        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto("/");
        await openFromThumbnail(page);

        await page.reload();
        await openTimeline(page);

        await expect(lightbox(page)).toBeHidden();
        await expect(page.locator("body")).not.toHaveClass(/lightbox-open/);
        expect(await page.evaluate(() => history.state), "Zustand der Lightbox ist entfernt").toBeNull();

        await page.locator(".thumbnail").first().evaluate((element) => (element as HTMLElement).click());
        await expect(lightbox(page)).toBeVisible();
        expect(errors).toEqual([]);
    });
});

for (const [name, viewport] of [
    ["mobil Hochformat", { width: 390, height: 844 }],
    ["mobil Querformat", { width: 844, height: 390 }],
    ["Desktop", { width: 1440, height: 900 }]
] as const) {
    test.describe(`Galerie: Zoom-Viewer und Bedienelemente (${name})`, () => {
        test.use({ viewport });

        test("Tap auf das aktive Bild öffnet den Viewer und lässt die Galerie offen; Nachbar-Tap navigiert", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(3));

            // Der Nachbar guckt nur am Rand herein, seine Mitte liegt außerhalb des Viewports.
            await slides(page).nth(1).locator(".lightbox-media").click({ position: { x: 4, y: 40 } });
            await expectActiveSlide(page, 1);
            await expect(viewer(page)).toHaveCount(0);

            await openViewer(page);
            await expect(lightbox(page)).toBeVisible();
            expect(await historyState(page)).toEqual({ v29Lightbox: true, v29Zoom: true });
        });

        test("Tap auf ein aktives Video tut nichts", async ({ page }) => {
            await openSyntheticGallery(page, [{ format: "video", src: "about:blank", width: 1600, height: 900, caption: "Video" } as any, ...syntheticMedia(1)]);

            await page.locator(".lightbox-item.is-active .lightbox-media").click();
            await expect(viewer(page)).toHaveCount(0);
            await expect(lightbox(page)).toBeVisible();
        });

        for (const [closeName, close] of [
            ["X", (page: Page) => page.locator(".pswp__button--close").click()],
            ["Escape", (page: Page) => page.keyboard.press("Escape")],
            ["Zurück", (page: Page) => page.goBack()]
        ] as const) {
            test(`${closeName} schließt zuerst den Viewer, dann die Galerie, ohne Verlaufsrest`, async ({ page }) => {
                await page.goto("/?previous");
                await page.goto("/");
                await openSyntheticGallery(page, syntheticMedia(2));
                await openViewer(page);

                await close(page);
                await expect(viewer(page)).toHaveCount(0);
                await expect(lightbox(page)).toBeVisible();
                await expect.poll(() => historyState(page), { message: "Zoom-Eintrag ist weg" }).toEqual({ v29Lightbox: true });

                await closeButton(page).click();
                await expect(lightbox(page)).toBeHidden();
                await expect.poll(() => historyState(page), { message: "aktueller Eintrag ohne Lightbox-Zustand" }).toBeNull();

                await page.goBack();
                expect(page.url()).toContain("?previous");
            });
        }

        test("Escape und Pfeiltasten der Galerie greifen nicht, solange der Viewer offen ist", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(3));
            await openViewer(page);

            await page.keyboard.press("ArrowRight");
            await expect.poll(() => activeSlideIndex(page)).toBe(0);

            await page.keyboard.press("Escape");
            await expect(viewer(page)).toHaveCount(0);
            await expect(lightbox(page)).toBeVisible();

            await page.keyboard.press("ArrowRight");
            await expectActiveSlide(page, 1);
            await page.keyboard.press("ArrowLeft");
            await expectActiveSlide(page, 0);
        });

        test("X: nur bei offener Galerie sichtbar, mindestens 44 × 44 px, oben rechts über der Segmentleiste", async ({ page }) => {
            await openTimeline(page);
            await expect(closeButton(page)).toBeHidden();

            await openSyntheticGallery(page, syntheticMedia(2));
            await expect(closeButton(page)).toBeVisible();

            const rect = await rectOf(closeButton(page));

            expect(rect.width).toBeGreaterThanOrEqual(44);
            expect(rect.height).toBeGreaterThanOrEqual(44);
            expect(rect.top).toBeLessThan(20);
            expect(viewport.width - rect.right).toBeLessThan(20);
            expect(await closeButton(page).evaluate((element) => Number(getComputedStyle(element).zIndex))).toBeGreaterThan(await lightbox(page).evaluate((element) => Number(getComputedStyle(element).zIndex)));

            await openViewer(page);
            const viewerRect = await rectOf(page.locator(".pswp__button--close"));

            for (const key of ["left", "top", "width", "height"] as const) expectNear(viewerRect[key], rect[key], 1, `X des Viewers: ${key}`);
        });

        test("Pfeile: an den Enden ausgeblendet, navigieren, bei nur einem Slide nicht vorhanden", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(3));

            await expect(previousArrow(page)).toBeHidden();
            await expect(nextArrow(page)).toBeVisible();

            for (const arrow of [previousArrow(page), nextArrow(page)]) {
                const rect = await rectOf(arrow);

                if (await arrow.isVisible()) {
                    expect(rect.width).toBeGreaterThanOrEqual(44);
                    expect(rect.height).toBeGreaterThanOrEqual(44);
                }
            }

            await nextArrow(page).click();
            await expectActiveSlide(page, 1);
            await expect(previousArrow(page)).toBeVisible();
            await expect(nextArrow(page)).toBeVisible();

            await nextArrow(page).click();
            await expectActiveSlide(page, 2);
            await expect(nextArrow(page)).toBeHidden();

            await previousArrow(page).click();
            await expectActiveSlide(page, 1);

            await openTimeline(page);
            await page.evaluate((media) => (window as any).openLightbox(media), syntheticMedia(1));
            await expect(lightbox(page)).toBeVisible();
            await expect(previousArrow(page)).toBeHidden();
            await expect(nextArrow(page)).toBeHidden();
        });

        test("Lupe: nur auf dem aktiven Bild, nicht auf Nachbarn", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(2));

            const hint = (index: number) => slides(page).nth(index).locator(".lightbox-zoom-hint");

            await expect(hint(0)).toBeVisible();
            await expect(hint(1)).toBeHidden();
            expect(await hint(0).evaluate((element) => getComputedStyle(element).pointerEvents)).toBe("none");
        });

        test("Icons: alle SVGs aria-hidden, Buttons mit Icon behalten ihr aria-label", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(2));
            await openViewer(page);

            const unlabeled = await page.evaluate(() => ({
                visibleSvgs: document.querySelectorAll("svg").length,
                notHidden: [...document.querySelectorAll("svg")].filter((svg) => svg.getAttribute("aria-hidden") !== "true").length,
                buttonsWithoutLabel: [...document.querySelectorAll("button:has(svg)")].filter((button) => !button.getAttribute("aria-label")).length
            }));

            expect(unlabeled.visibleSvgs).toBeGreaterThan(0);
            expect(unlabeled.notHidden).toBe(0);
            expect(unlabeled.buttonsWithoutLabel).toBe(0);
        });

        test("Zoom-Button des Viewers zeigt Plus, im Zoom Minus", async ({ page }) => {
            test.skip(!(await page.evaluate(() => matchMedia("(pointer: fine)").matches)), "kein feiner Zeiger");

            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            const plus = page.locator(".pswp__button--zoom .icon--magnifying-glass-plus");
            const minus = page.locator(".pswp__button--zoom .icon--magnifying-glass-minus");

            await expect(plus).toBeVisible();
            await expect(minus).toBeHidden();
            await page.locator(".pswp__button--zoom").click();
            await expect(minus).toBeVisible();
            await expect(plus).toBeHidden();
        });

        test("Zoom-Button des Viewers erscheint bei feinem Zeiger", async ({ page }) => {
            test.skip(!(await page.evaluate(() => matchMedia("(pointer: fine)").matches)), "kein feiner Zeiger");

            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);
            await expect(page.locator(".pswp__button--zoom")).toBeVisible();
        });
    });
}

test.describe("Galerie: Zoom-Button auf Touch-Geräten", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("Der Zoom-Button des Viewers ist ausgeblendet", async ({ page, browserName }) => {
        test.skip(browserName === "firefox", "Firefox kennt isMobile nicht");

        await openSyntheticGallery(page, syntheticMedia(1));
        expect(await page.evaluate(() => matchMedia("(pointer: fine)").matches)).toBe(false);

        await page.locator(".lightbox-item.is-active .lightbox-media img").tap();
        await expect(viewer(page)).toBeVisible();
        await expect(page.locator(".pswp__button--zoom")).toBeHidden();
    });
});
