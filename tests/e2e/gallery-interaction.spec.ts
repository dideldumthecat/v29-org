import { type Page } from "@playwright/test";
import { expect, test, rectOf, expectNear, openTimeline, lightbox, slides, activeSlideIndex, openGallery, expectActiveSlideCentered, expectActiveSlide, openSyntheticGallery, viewer, closeButton, previousArrow, nextArrow, syntheticMedia, historyState, openViewer, svgImage, syntheticWide, zoomOutButton, zoomInButton, zoomDisplay } from "./helpers";

declare const zoomViewer: any;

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

            // Der Nachbar guckt nur am Rand herein, seine Mitte liegt außerhalb des Viewports. Die Pfeil-Kästen decken mobil
            // seine Mitte ab, deshalb wird an seiner Oberkante getippt.
            await slides(page).nth(1).locator(".lightbox-media").click({ position: { x: 4, y: 4 } });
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

        test("X: nur bei offener Galerie sichtbar, Touch-Ziel 44 px hoch, oben rechts; der Viewer-X bleibt unverändert oben rechts", async ({ page }) => {
            await openTimeline(page);
            await expect(closeButton(page)).toBeHidden();

            await openSyntheticGallery(page, syntheticMedia(2));
            await expect(closeButton(page)).toBeVisible();

            const rect = await rectOf(closeButton(page));

            expect(rect.width).toBeGreaterThanOrEqual(44);
            expect(rect.top).toBeLessThan(20);
            expect(viewport.width - rect.right).toBeLessThan(20);
            for (const offset of [-21, 21]) {
                expect(await closeButton(page).evaluate((element, y) => document.elementFromPoint(element.getBoundingClientRect().left + 22, y) === element, rect.top + rect.height / 2 + offset), `Touch-Ziel 44 px hoch (${offset})`).toBe(true);
            }
            expect(await closeButton(page).evaluate((element) => Number(getComputedStyle(element).zIndex))).toBeGreaterThan(await lightbox(page).evaluate((element) => Number(getComputedStyle(element).zIndex)));

            await openViewer(page);
            const viewerRect = await rectOf(page.locator(".pswp__button--close"));

            expectNear(viewerRect.width, 44, 1, "X des Viewers: Breite");
            expectNear(viewerRect.height, 44, 1, "X des Viewers: Höhe");
            expectNear(viewerRect.top, 8, 1, "X des Viewers: oben");
            expectNear(viewport.width - viewerRect.right, 8, 1, "X des Viewers: rechts");
        });

        test("Pfeile: an den Enden ausgeblendet, navigieren, bei nur einem Slide nicht vorhanden", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(3));

            await expect(previousArrow(page)).toBeHidden();
            await expect(nextArrow(page)).toBeVisible();

            const rect = await rectOf(nextArrow(page));

            expect(rect.width).toBeGreaterThanOrEqual(44);
            for (const y of [rect.bottom - 1, rect.bottom - 43]) {
                expect(await nextArrow(page).evaluate((element, hitY) => document.elementFromPoint(element.getBoundingClientRect().left + 22, hitY) === element, y), `Touch-Ziel 44 px hoch (${y})`).toBe(true);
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

        test("Der Viewer hat keinen PhotoSwipe-Zoom-Button, das Schließen-Icon ist das X", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            await expect(page.locator(".pswp__button--zoom")).toHaveCount(0);
            expect((await page.locator(".pswp__button--close svg").evaluate((icon) => icon.outerHTML)).replace(" pswp__icn", "")).toBe(
                await page.locator("#icon-x").evaluate((template) => (template as HTMLTemplateElement).content.firstElementChild!.outerHTML)
            );
        });

        test("Zoomleiste: Startanzeige ist die eingepasste Stufe, − ist dort disabled", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            await expect(zoomDisplay(page)).toHaveText(fittedLabel(viewport, 1600, 900));
            await expect(zoomOutButton(page)).toBeDisabled();
            await expect(zoomInButton(page)).toBeEnabled();
            await expect(zoomOutButton(page)).toHaveAttribute("aria-label", "Verkleinern");
            await expect(zoomInButton(page)).toHaveAttribute("aria-label", "Vergrößern");
            await expect(page.locator(".pswp__zoom-status")).toHaveAttribute("aria-live", "polite");
            await expect(page.locator(".pswp__zoom-status")).toHaveText(`Zoom ${fittedLabel(viewport, 1600, 900)}`);
        });

        test("Zoomleiste: Die Prozentanzeige ist ein Button „Einpassen“, auf der eingepassten Stufe disabled", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            const fitted = fittedLabel(viewport, 1600, 900);

            await expect(zoomDisplay(page)).toHaveJSProperty("tagName", "BUTTON");
            await expect(zoomDisplay(page)).toHaveAttribute("title", "Einpassen");
            await expect(zoomDisplay(page)).toBeDisabled();
            await expect(zoomDisplay(page)).toHaveAttribute("aria-label", `Zoom ${fitted}, eingepasst`);

            await zoomInButton(page).click();
            await expect(zoomDisplay(page)).toBeEnabled();
            await expect(zoomDisplay(page)).toHaveAttribute("aria-label", "Zoom 100 %, einpassen");
            await expect(page.locator(".pswp__zoom-status")).toHaveText("Zoom 100 %");
        });

        test("Zoomleiste: Klick auf die Prozentzahl von 200 % führt zurück auf eingepasst", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            for (const label of ["100 %", "200 %"]) {
                await zoomInButton(page).click();
                await expect(zoomDisplay(page)).toHaveText(label);
            }

            await zoomDisplay(page).click();
            await expect(zoomDisplay(page)).toHaveText(fittedLabel(viewport, 1600, 900));
            await expect(zoomDisplay(page)).toBeDisabled();
            await expect(zoomOutButton(page)).toBeDisabled();
            await expect(viewer(page)).toBeVisible();
        });

        test("Zoomleiste: Per Tastatur wandert der Fokus nach dem Einpassen auf +", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            await page.evaluate(() => zoomViewer.currSlide.zoomTo(2, zoomViewer.getViewportCenterPoint(), 0));
            await expect(zoomDisplay(page)).toHaveText("200 %");

            await zoomDisplay(page).focus();
            await page.keyboard.press("Enter");

            await expect(zoomDisplay(page)).toHaveText(fittedLabel(viewport, 1600, 900));
            await expect(zoomDisplay(page)).toBeDisabled();
            await expect(zoomInButton(page)).toBeFocused();
        });

        test("Cursor auf dem Bild: eingepasst zoom-in, gezoomt zoom-out, beim Halten grabbing", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            const cursor = () => page.locator("img.pswp__img").evaluate((image) => getComputedStyle(image).cursor);

            expect(await cursor()).toBe("zoom-in");

            await zoomInButton(page).click();
            await expect(zoomDisplay(page)).toHaveText("100 %");
            expect(await cursor()).toBe("zoom-out");

            await page.mouse.move(viewport.width / 2, viewport.height / 2);
            await page.mouse.down();
            expect(await cursor()).toBe("grabbing");
            // Loslassen ohne Ziehen ist ein Klick auf das gezoomte Bild und zoomt heraus.
            await page.mouse.up();
            await expect(zoomDisplay(page)).toHaveText(fittedLabel(viewport, 1600, 900));
            expect(await cursor()).toBe("zoom-in");
        });

        test("Zoomleiste: + läuft eingepasst → 100 → 200 → 400 und ist dann disabled, − läuft zurück bis eingepasst", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            const fitted = fittedLabel(viewport, 1600, 900);

            for (const label of ["100 %", "200 %", "400 %"]) {
                await zoomInButton(page).click();
                await expect(zoomDisplay(page)).toHaveText(label);
            }

            await expect(zoomInButton(page)).toBeDisabled();
            await expect(zoomOutButton(page)).toBeEnabled();

            for (const label of ["200 %", "100 %", fitted]) {
                await zoomOutButton(page).click();
                await expect(zoomDisplay(page)).toHaveText(label);
            }

            await expect(zoomOutButton(page)).toBeDisabled();
            await expect(zoomInButton(page)).toBeEnabled();
            await expect(viewer(page)).toBeVisible();
        });

        test("Zoomleiste: Ein kleines Bild überspringt Stufen, − ist von Anfang an disabled", async ({ page }) => {
            await openSyntheticGallery(page, [{ ...syntheticWide, src: svgImage(300, 200, "#c33"), width: 300, height: 200 }]);
            await openViewer(page);

            await expect(zoomDisplay(page)).toHaveText("100 %");
            await expect(zoomOutButton(page)).toBeDisabled();

            for (const label of ["200 %", "400 %"]) {
                await zoomInButton(page).click();
                await expect(zoomDisplay(page)).toHaveText(label);
            }

            await expect(zoomInButton(page)).toBeDisabled();

            for (const label of ["200 %", "100 %"]) {
                await zoomOutButton(page).click();
                await expect(zoomDisplay(page)).toHaveText(label);
            }

            await expect(zoomOutButton(page)).toBeDisabled();
        });

        test("Kleines Bild: Klick eingepasst zoomt auf 200 %, erneuter Klick zurück auf eingepasst; Cursor zoom-in bzw. zoom-out", async ({ page }) => {
            await openSyntheticGallery(page, [{ ...syntheticWide, src: svgImage(300, 200, "#c33"), width: 300, height: 200 }]);
            await openViewer(page);

            const image = page.locator("img.pswp__img");
            const cursor = () => image.evaluate((element) => getComputedStyle(element).cursor);

            await expect(zoomDisplay(page)).toHaveText("100 %");
            expect(await cursor()).toBe("zoom-in");

            await image.click();
            await expect(zoomDisplay(page)).toHaveText("200 %");
            expect(await cursor()).toBe("zoom-out");

            await image.click();
            await expect(zoomDisplay(page)).toHaveText("100 %");
            expect(await cursor()).toBe("zoom-in");
        });

        test("Zoomleiste: Die Anzeige folgt Bild-Klick-Zoom und Mausrad", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            await page.locator("img.pswp__img").click();
            await expect(zoomDisplay(page)).toHaveText("100 %");

            await page.locator("img.pswp__img").click();
            await expect(zoomDisplay(page)).toHaveText(fittedLabel(viewport, 1600, 900));

            await wheelIn(page, viewport);
            await expect(zoomDisplay(page)).toHaveText(`${await renderedZoomPercent(page)} %`);
        });

        test("Zoomleiste: Zwischen zwei Stufen springen + und − zur nächsten Stufe ihrer Richtung", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            await page.locator("img.pswp__img").click();
            await expect(zoomDisplay(page)).toHaveText("100 %");
            await wheelIn(page, viewport);
            await expect.poll(() => renderedZoomPercent(page), { message: "Mausrad lässt den Zoom zwischen 100 und 200 %" }).toBeGreaterThan(101);
            expect(await renderedZoomPercent(page)).toBeLessThan(199);

            await zoomInButton(page).click();
            await expect(zoomDisplay(page)).toHaveText("200 %");

            await wheelIn(page, viewport);
            await expect.poll(() => renderedZoomPercent(page), { message: "Mausrad zoomt über 200 %" }).toBeGreaterThan(201);
            await expect(zoomInButton(page)).toBeEnabled();

            await zoomOutButton(page).click();
            await expect(zoomDisplay(page)).toHaveText("200 %");

            await wheelOut(page, viewport);
            await expect.poll(() => renderedZoomPercent(page), { message: "Mausrad zoomt unter 200 %" }).toBeLessThan(199);
            expect(await renderedZoomPercent(page)).toBeGreaterThan(101);

            await zoomOutButton(page).click();
            await expect(zoomDisplay(page)).toHaveText("100 %");
        });

        test("Zoomleiste: Per Tastatur wandert der Fokus auf den anderen Button, wenn + bzw. − disabled wird", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            await zoomInButton(page).focus();

            for (const label of ["100 %", "200 %", "400 %"]) {
                await page.keyboard.press("Enter");
                await expect(zoomDisplay(page)).toHaveText(label);
            }

            await expect(zoomInButton(page)).toBeDisabled();
            await expect(zoomOutButton(page)).toBeFocused();

            for (const label of ["200 %", "100 %", fittedLabel(viewport, 1600, 900)]) {
                await page.keyboard.press("Enter");
                await expect(zoomDisplay(page)).toHaveText(label);
            }

            await expect(zoomOutButton(page)).toBeDisabled();
            await expect(zoomInButton(page)).toBeFocused();
        });

        test("Zoomleiste: Lag der Fokus nicht auf dem Button, der disabled wird, bleibt er dort", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            await page.evaluate(() => zoomViewer.currSlide.zoomTo(4, zoomViewer.getViewportCenterPoint(), 0));
            await expect(zoomDisplay(page)).toHaveText("400 %");
            await expect(zoomInButton(page)).toBeDisabled();
            await expect(zoomOutButton(page)).not.toBeFocused();
        });

        test("Zoomleiste: Alle Buttons gleich hoch und mit gleicher Oberkante, Anzeige und Trenner liegen links vom Schließen-Button", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            const closeRect = await rectOf(page.locator(".pswp__button--close"));
            const out = await rectOf(zoomOutButton(page));
            const display = await rectOf(zoomDisplay(page));
            const into = await rectOf(zoomInButton(page));
            const divider = await rectOf(page.locator(".pswp__zoom-divider"));

            for (const [name, rect] of [["−", out], ["Anzeige", display], ["+", into]] as const) {
                expectNear(rect.height, closeRect.height, 0.5, `Höhe ${name}`);
                expectNear(rect.top, closeRect.top, 0.5, `Oberkante ${name}`);
            }

            expect(out.right).toBeLessThanOrEqual(display.left + 0.5);
            expect(display.right).toBeLessThanOrEqual(into.left + 0.5);
            expect(into.right).toBeLessThanOrEqual(divider.left + 0.5);
            expect(divider.right).toBeLessThanOrEqual(closeRect.left + 0.5);
            expect(divider.width).toBeGreaterThan(0);
            expect(divider.height).toBeGreaterThan(0);
        });

        test("Klick auf den Hintergrund schließt nur den Viewer, danach schließt Zurück die Galerie", async ({ page }) => {
            await page.goto("/?previous");
            await page.goto("/");
            await openSyntheticGallery(page, syntheticMedia(2));
            await openViewer(page);

            // Ein Klick neben dem Bild; die Ecke liegt außerhalb des Bildes, das im Querformat nur die Mitte füllt.
            await viewer(page).click({ position: { x: 5, y: viewport.height - 5 } });
            await expect(viewer(page)).toHaveCount(0);
            await expect(lightbox(page)).toBeVisible();
            await expect.poll(() => historyState(page), { message: "Zoom-Eintrag ist weg" }).toEqual({ v29Lightbox: true });

            await page.goBack();
            await expect(lightbox(page)).toBeHidden();
            await expect.poll(() => historyState(page)).toBeNull();
            expect(page.url()).not.toContain("?previous");

            await page.goBack();
            expect(page.url()).toContain("?previous");
        });

        test("Klick auf das Bild schließt den Viewer nicht", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(1));
            await openViewer(page);

            await page.locator("img.pswp__img").click();
            await expect(viewer(page)).toBeVisible();
        });
    });
}

const wheelIn = async (page: Page, viewport: { width: number; height: number }) => {
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.mouse.wheel(0, -150);
};
const wheelOut = async (page: Page, viewport: { width: number; height: number }) => {
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.mouse.wheel(0, 150);
};
// Der gerenderte Zoom in Prozent der Originalgröße (Bildbreite 1600 px).
const renderedZoomPercent = (page: Page) => page.evaluate(() => Math.round(((document.querySelector(".pswp__img") as HTMLImageElement).getBoundingClientRect().width / 1600) * 100));

// Die eingepasste Stufe ist die Größe, bei der das Bild in den Viewport passt, höchstens 100 %.
const fittedLabel = (viewport: { width: number; height: number }, width: number, height: number) => `${Math.round(Math.min(1, viewport.width / width, viewport.height / height) * 100)} %`;

test.describe("Galerie: Zoom-Viewer auf Touch-Geräten", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("Tap auf den Hintergrund schließt nur den Viewer, Tap auf das Bild nicht; Zurück schließt dann die Galerie", async ({ page, browserName }) => {
        test.skip(browserName === "firefox", "Firefox kennt isMobile nicht");

        await page.goto("/?previous");
        await page.goto("/");
        await openSyntheticGallery(page, [{ ...syntheticWide, src: svgImage(900, 1200, "#33c"), width: 900, height: 1200 }]);

        await page.locator(".lightbox-item.is-active .lightbox-media img").tap();
        await expect(viewer(page)).toBeVisible();
        await expect(page.locator("img.pswp__img")).toBeVisible();

        await page.locator("img.pswp__img").tap();
        await expect(viewer(page)).toBeVisible();
        // Taps in quick succession count as a double tap, which zooms.
        await page.waitForTimeout(500);

        await viewer(page).tap({ position: { x: 5, y: 40 } });
        await expect(viewer(page)).toHaveCount(0);
        await expect(lightbox(page)).toBeVisible();
        await expect.poll(() => historyState(page)).toEqual({ v29Lightbox: true });

        await page.goBack();
        await expect(lightbox(page)).toBeHidden();
        await page.goBack();
        expect(page.url()).toContain("?previous");
    });
});

test.describe("Galerie: Zoomleiste und Schließen-Button auf Touch-Geräten", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("Tap auf +, − und × löst den Hintergrund-Tap nicht zusätzlich aus", async ({ page, browserName }) => {
        test.skip(browserName === "firefox", "Firefox kennt isMobile nicht");

        await openSyntheticGallery(page, syntheticMedia(1));
        await page.locator(".lightbox-item.is-active .lightbox-media img").tap();
        await expect(viewer(page)).toBeVisible();
        await expect(page.locator("img.pswp__img")).toBeVisible();

        const fitted = fittedLabel({ width: 390, height: 844 }, 1600, 900);

        await zoomInButton(page).tap();
        await expect(zoomDisplay(page)).toHaveText("100 %");
        await expect(viewer(page)).toBeVisible();

        await zoomOutButton(page).tap();
        await expect(zoomDisplay(page)).toHaveText(fitted);
        await expect(viewer(page)).toBeVisible();
        expect(await historyState(page)).toEqual({ v29Lightbox: true, v29Zoom: true });

        await page.locator(".pswp__button--close").tap();
        await expect(viewer(page)).toHaveCount(0);
        await expect(lightbox(page)).toBeVisible();
        await expect.poll(() => historyState(page), { message: "genau ein Verlaufsschritt zurück" }).toEqual({ v29Lightbox: true });
    });
});
