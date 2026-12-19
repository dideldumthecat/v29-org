import { type Page } from "@playwright/test";
import { expect, test, rectOf, expectNear, openTimeline, lightbox, slides, activeSlideIndex, openGallery, expectActiveSlideCentered, expectActiveSlide, scrollTrackToSlide, openSyntheticGallery, viewer, closeButton, previousArrow, nextArrow, syntheticMedia, historyState, openViewer, svgImage, syntheticWide, zoomOutButton, zoomInButton, zoomDisplay } from "./helpers";

declare const zoomViewer: any;

async function swipe(page: Page, xDistance: number, yDistance: number, from = { x: 195, y: 300 }) {
    const client = await page.context().newCDPSession(page);

    await client.send("Input.synthesizeScrollGesture", { ...from, xDistance, yDistance, gestureSourceType: "touch", speed: 1200 });
}

test.describe("Galerie mobil: Wischen mit dem Finger", () => {
    test.skip(({ browserName }) => browserName !== "chromium", "Touch-Gesten per CDP nur in Chromium");
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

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
        await openGallery(page, ["page", "image"]);

        await swipe(page, 0, -400);
        await expect.poll(() => page.evaluate(() => document.getElementById("lightbox")!.scrollTop), { message: "Lightbox scrollt vertikal" }).toBeGreaterThan(0);

        expect(await activeSlideIndex(page)).toBe(0);
        await expectActiveSlideCentered(page);
    });
});

// Tablets zeigen das Desktop-Layout, aber der Track scrollt und rastet per Finger. hasTouch genügt, damit (pointer: coarse)
// in Chromium, Firefox und WebKit greift; isMobile ist nicht nötig.
for (const [name, viewport] of [
    ["Hochformat", { width: 820, height: 1180 }],
    ["Querformat", { width: 1180, height: 820 }]
] as const) {
    test.describe(`Galerie Tablet ${name}: Wischen mit dem Finger`, () => {
        test.use({ viewport, hasTouch: true });

        const middle = { x: viewport.width / 2, y: viewport.height / 2 };
        const trackStyle = (page: Page) => page.locator("#lightbox-track").evaluate((element) => ({ overflowX: getComputedStyle(element).overflowX, gap: getComputedStyle(element).columnGap, coarse: matchMedia("(pointer: coarse)").matches, mobileLayout: matchMedia("(max-width: 800px), (orientation: landscape) and (max-height: 500px)").matches }));
        const slidePitch = async (page: Page) => (await rectOf(slides(page).nth(1))).left - (await rectOf(slides(page).nth(0))).left;

        test("Desktop-Layout mit scrollbarem Track: pointer coarse greift, Maße bleiben", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(3));

            expect(await trackStyle(page)).toEqual({ overflowX: "auto", gap: "60px", coarse: true, mobileLayout: false });
        });

        test("Erste und letzte Slide rasten mittig ein", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(3));
            await expectActiveSlideCentered(page);

            await scrollTrackToSlide(page, 2);
            await expectActiveSlide(page, 2);
            await expectActiveSlideCentered(page);
        });

        test.describe("Gesten", () => {
            test.skip(({ browserName }) => browserName !== "chromium", "Touch-Gesten per CDP nur in Chromium");

            test("Horizontaler Wisch wechselt die Slide, die Slide rastet mittig ein", async ({ page }) => {
                await openSyntheticGallery(page, syntheticMedia(3));
                const distance = (await slidePitch(page)) * 0.8;

                await swipe(page, -distance, 0, middle);
                await expectActiveSlide(page, 1);
                await expectActiveSlideCentered(page);

                await swipe(page, distance, 0, middle);
                await expectActiveSlide(page, 0);
                await expectActiveSlideCentered(page);
            });

            test("Wisch über das aktive Bild öffnet weder den Viewer noch schließt er die Galerie", async ({ page }) => {
                await openSyntheticGallery(page, syntheticMedia(3));

                await swipe(page, -(await slidePitch(page)) * 0.8, 0, middle);
                await expectActiveSlide(page, 1);
                await expect(viewer(page)).toHaveCount(0);
                await expect(lightbox(page)).toBeVisible();
            });

            test("Vertikaler Wisch auf einer Seiten-Slide scrollt die Lightbox, ohne die Slide zu wechseln", async ({ page }) => {
                await openGallery(page, ["page", "image"]);

                await swipe(page, 0, -400, middle);
                await expect.poll(() => page.evaluate(() => document.getElementById("lightbox")!.scrollTop), { message: "Lightbox scrollt vertikal" }).toBeGreaterThan(0);

                expect(await activeSlideIndex(page)).toBe(0);
                await expectActiveSlideCentered(page);
            });
        });

        test("Tap auf die Nachbar-Slide navigiert, Tap auf das aktive Bild öffnet den Viewer, Tap auf das Glas schließt", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(3));

            const neighbor = await rectOf(slides(page).nth(1).locator(".lightbox-media"));

            await page.touchscreen.tap(neighbor.left + 4, neighbor.top + 4);
            await expectActiveSlide(page, 1);
            await expectActiveSlideCentered(page);
            await expect(viewer(page)).toHaveCount(0);

            await page.locator(".lightbox-item.is-active .lightbox-media img").tap();
            await expect(viewer(page)).toBeVisible();
            await viewer(page).tap({ position: { x: 5, y: viewport.height - 5 } });
            await expect(viewer(page)).toHaveCount(0);

            await page.touchscreen.tap(5, viewport.height - 5);
            await expect(lightbox(page)).toBeHidden();
        });
    });
}

test.describe("Galerie Desktop ohne Touch: Track bleibt ohne Scroll", () => {
    test("overflow-x ist hidden, die Maße bleiben", async ({ page }) => {
        await openSyntheticGallery(page, syntheticMedia(3));

        const style = await page.locator("#lightbox-track").evaluate((element) => ({ overflowX: getComputedStyle(element).overflowX, gap: getComputedStyle(element).columnGap, coarse: matchMedia("(pointer: coarse)").matches }));

        expect(style).toEqual({ overflowX: "hidden", gap: "60px", coarse: false });
    });
});

test.describe("Galerie: Links in der Caption", () => {
    const linkCaption = '<p>Text <a href="https://example.org/" target="_blank" rel="noopener noreferrer">Link</a></p>';
    const media = () => [{ ...syntheticWide, caption: linkCaption }, { ...syntheticWide, src: svgImage(1601, 900, "#3c3"), caption: linkCaption }];

    test.beforeEach(async ({ page }) => {
        await page.context().route("https://example.org/**", (route) => route.fulfill({ body: "ok", contentType: "text/html" }));
    });

    test("Link in der aktiven Caption öffnet einen neuen Tab, Lightbox und Slide bleiben", async ({ page }) => {
        await openSyntheticGallery(page, media());

        const link = slides(page).nth(0).locator(".lightbox-caption a");
        await expect(link).toHaveAttribute("target", "_blank");

        const [popup] = await Promise.all([page.waitForEvent("popup"), link.click()]);

        expect(popup.url()).toContain("example.org");
        await expect(lightbox(page)).toBeVisible();
        await expectActiveSlide(page, 0);
        await expect(viewer(page)).toHaveCount(0);
    });

    test("Link mit v29-button ist ein Outline-Button mit Pfeil und öffnet wie ein normaler Link", async ({ page }) => {
        const caption = '<p><a class="v29-button" href="https://example.org/" target="_blank" rel="noopener noreferrer">Spenden</a></p>';
        await openSyntheticGallery(page, [{ ...syntheticWide, caption }, { ...syntheticWide, src: svgImage(1601, 900, "#3c3"), caption }]);

        const button = slides(page).nth(0).locator(".lightbox-caption a.v29-button");
        const style = await button.evaluate((element) => {
            const computed = getComputedStyle(element);
            const arrow = getComputedStyle(element, "::after");

            return {
                borderWidth: computed.borderTopWidth,
                borderStyle: computed.borderTopStyle,
                background: computed.backgroundColor,
                decoration: computed.textDecorationLine,
                display: computed.display,
                arrowContent: arrow.content,
                arrowMask: arrow.maskImage
            };
        });

        expect(style).toMatchObject({ borderStyle: "solid", background: "rgba(0, 0, 0, 0)", decoration: "none", display: "flex", arrowContent: '""' });
        expect(parseFloat(style.borderWidth)).toBeGreaterThanOrEqual(1);
        expect(style.arrowMask).toContain("arrow-up-right-bold.svg");

        await button.hover();
        expect(await button.evaluate((element) => getComputedStyle(element).backgroundColor), "invertiert beim Hover").toBe("rgb(255, 255, 255)");

        const [popup] = await Promise.all([page.waitForEvent("popup"), button.click()]);

        expect(popup.url()).toContain("example.org");
        await expect(lightbox(page)).toBeVisible();
        await expectActiveSlide(page, 0);
    });

    for (const [name, viewport, wraps] of [
        ["mobil Hochformat", { width: 390, height: 844 }, true],
        ["mobil Querformat", { width: 844, height: 390 }, true],
        ["Desktop", { width: 1440, height: 900 }, false]
    ] as const) {
        test(`Button ${name}: Box schrumpft auf den Text, Pfeil rechts daneben auf Höhe der ersten Zeile`, async ({ page }) => {
            await page.setViewportSize(viewport);

            const caption = '<p><a class="v29-button" href="https://example.org/" target="_blank" rel="noopener noreferrer">Jetzt Stamm-Patenschaft übernehmen</a></p>';
            await openSyntheticGallery(page, [{ ...syntheticWide, caption }]);

            const captionBox = await rectOf(page.locator(".lightbox-item.is-active .lightbox-caption"));
            const button = page.locator(".lightbox-item.is-active .lightbox-caption a.v29-button");
            const geometry = await button.evaluate((element) => {
                const style = getComputedStyle(element);
                const arrowStyle = getComputedStyle(element, "::after");
                const box = element.getBoundingClientRect();
                const range = document.createRange();
                range.selectNodeContents(element);
                const lines = [...range.getClientRects()];
                const arrowWidth = parseFloat(arrowStyle.width);
                const arrowLeft = box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight) - arrowWidth;
                const arrowTop = box.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop) + parseFloat(arrowStyle.marginTop);

                return {
                    box: { left: box.left, right: box.right, width: box.width },
                    lineCount: lines.length,
                    widestLineRight: Math.max(...lines.map((line) => line.right)),
                    firstLine: { top: lines[0].top, bottom: lines[0].bottom },
                    arrow: { left: arrowLeft, top: arrowTop, bottom: arrowTop + parseFloat(arrowStyle.height) },
                    justifyContent: style.justifyContent
                };
            });

            expect(geometry.lineCount > 1, wraps ? "Text bricht um" : "Text bleibt einzeilig").toBe(wraps);
            expect(geometry.box.width, "Button nicht breiter als die Caption").toBeLessThanOrEqual(captionBox.width);
            expectNear((geometry.box.left + geometry.box.right) / 2, captionBox.left + captionBox.width / 2, 1, "Button mittig in der Caption");

            if (wraps) expect(geometry.box.width, "Box schmaler als die Caption").toBeLessThan(captionBox.width - 8);

            expect(geometry.arrow.left, "Pfeil rechts neben der breitesten Zeile").toBeGreaterThanOrEqual(geometry.widestLineRight - 0.5);
            expect(geometry.arrow.top, "Pfeil beginnt in der ersten Zeile").toBeGreaterThanOrEqual(geometry.firstLine.top - 2);
            expect(geometry.arrow.top, "Pfeil steht nicht auf einer eigenen Zeile").toBeLessThan(geometry.firstLine.bottom);
            expect(geometry.arrow.bottom, "Pfeil endet nicht unterhalb der ersten Zeile").toBeLessThanOrEqual(geometry.firstLine.bottom + 2);
            expect(geometry.box.right - geometry.arrow.left, "Pfeil sitzt am rechten Rand der Box").toBeLessThan(40);
        });
    }

    test("Buttons-Block in einer Seiten-Slide steht zentriert, auch bei rechter Ausrichtung, und schrumpft auf den Text", async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });

        const html =
            '<div class="wp-block-buttons is-content-justification-right"><div class="wp-block-button"><a class="wp-block-button__link wp-element-button" href="https://example.org/" target="_blank" rel="noopener noreferrer">Jetzt Stamm-Patenschaft übernehmen</a></div></div>';
        await openSyntheticGallery(page, [{ format: "page", html, title: "Seite" } as any, syntheticWide]);

        const content = await rectOf(page.locator(".lightbox-item.is-active .lightbox-content"));
        const button = page.locator(".lightbox-item.is-active .wp-block-button__link");
        const geometry = await button.evaluate((element) => {
            const style = getComputedStyle(element);
            const box = element.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(element);
            const lines = [...range.getClientRects()];

            return {
                left: box.left,
                right: box.right,
                lineCount: lines.length,
                widestLineRight: Math.max(...lines.map((line) => line.right)),
                arrowLeft: box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight) - parseFloat(getComputedStyle(element, "::after").width),
                border: style.borderTopWidth,
                background: style.backgroundColor,
                radius: style.borderTopLeftRadius,
                inlineWidth: element.style.width
            };
        });

        expectNear((geometry.left + geometry.right) / 2, content.left + content.width / 2, 1, "Button mittig im Seiteninhalt");
        expect(geometry.lineCount, "Text bricht um").toBeGreaterThan(1);
        expect(geometry.inlineWidth, "Shrink-Wrap hat die Breite gesetzt").not.toBe("");
        expect(geometry.right - geometry.left, "Box schmaler als der Seiteninhalt").toBeLessThan(content.width - 40);
        expect(geometry.arrowLeft, "Pfeil rechts neben der breitesten Zeile").toBeGreaterThanOrEqual(geometry.widestLineRight - 0.5);
        expect(geometry).toMatchObject({ background: "rgba(0, 0, 0, 0)", radius: "0px" });
    });

    test("Button als erstes oder letztes Element einer Seiten-Slide hat keinen äußeren Abstand, wie ein Absatz", async ({ page }) => {
        const buttons = '<div class="wp-block-buttons"><div class="wp-block-button"><a class="wp-block-button__link" href="https://example.org/" target="_blank">Spenden</a></div></div>';
        const inline = '<p><a class="v29-button" href="https://example.org/" target="_blank">Spenden</a></p>';
        const gaps = async (html: string) => {
            await openSyntheticGallery(page, [{ format: "page", html, title: "Seite" } as any, syntheticWide]);

            return page.locator(".lightbox-item.is-active .lightbox-content").evaluate((content) => {
                const box = content.getBoundingClientRect();
                const first = content.firstElementChild!.getBoundingClientRect();
                const last = content.lastElementChild!.getBoundingClientRect();

                return { top: first.top - box.top, bottom: box.bottom - last.bottom };
            });
        };

        const paragraphs = await gaps("<p>Text</p><p>Text</p>");

        for (const [name, html] of [["Buttons-Block", `${buttons}<p>Text</p>${buttons}`], ["Absatz mit v29-button", `${inline}<p>Text</p>${inline}`]] as const) {
            const measured = await gaps(html);

            expectNear(measured.top, paragraphs.top, 1, `${name}: Abstand oben`);
            expectNear(measured.bottom, paragraphs.bottom, 1, `${name}: Abstand unten`);
        }
    });

    test("Button als letztes Element der Caption hat keinen unteren Abstand", async ({ page }) => {
        const caption = '<p><a class="v29-button" href="https://example.org/" target="_blank">Spenden</a></p>';
        await openSyntheticGallery(page, [{ ...syntheticWide, caption }]);

        const margins = await page.locator(".lightbox-item.is-active .lightbox-caption a.v29-button").evaluate((element) => {
            const style = getComputedStyle(element);

            return { top: style.marginTop, bottom: style.marginBottom };
        });

        expect(margins).toEqual({ top: "0px", bottom: "0px" });
    });

    test("Link in der Caption einer anderen Slide wechselt nur die Slide", async ({ page }) => {
        await openSyntheticGallery(page, media());

        const popups: unknown[] = [];
        page.on("popup", (popup) => popups.push(popup));

        await slides(page).nth(1).locator(".lightbox-caption a").dispatchEvent("click");

        await expectActiveSlide(page, 1);
        await expect(lightbox(page)).toBeVisible();
        expect(popups).toHaveLength(0);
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

        test("X: nur bei offener Galerie sichtbar, kleiner Kreis mit 44-px-Touch-Ziel, oben rechts; der Viewer-X bleibt unverändert oben rechts", async ({ page }) => {
            await openTimeline(page);
            await expect(closeButton(page)).toBeHidden();

            await openSyntheticGallery(page, syntheticMedia(2));
            await expect(closeButton(page)).toBeVisible();

            const rect = await rectOf(closeButton(page));

            expectNear(rect.width, viewport.width < 1000 ? 36 : 28, 0.5, "sichtbarer Kreis");
            expect(rect.top).toBeLessThan(20);
            expect(viewport.width < 1000 ? rect.left : viewport.width - rect.right, "Abstand zum Rand: mobil links, Desktop rechts").toBeLessThan(20);
            for (const offset of [-21, 21]) {
                expect(await closeButton(page).evaluate((element, y) => document.elementFromPoint(element.getBoundingClientRect().left + element.getBoundingClientRect().width / 2, y) === element, rect.top + rect.height / 2 + offset), `Touch-Ziel 44 px hoch (${offset})`).toBe(true);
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

test.describe("Galerie Desktop: Fokusring der Pfeile", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    const focusState = (page: Page) =>
        page.evaluate(() => {
            const element = document.activeElement as HTMLElement;

            return {
                id: element.id,
                insideLightbox: element.closest("#lightbox") !== null,
                focusVisible: element.matches(":focus-visible"),
                outlineStyle: getComputedStyle(element).outlineStyle
            };
        });

    test("Nach Mausklick liegt der Fokus in der Lightbox ohne Ring; Pfeiltasten blättern, Tab geht zum nächsten Bedienelement der Galerie, Esc schließt", async ({ page }) => {
        test.skip(test.info().project.name === "webkit", "Tab fokussiert in WebKit keine Buttons");

        await openSyntheticGallery(page, syntheticMedia(5));

        await nextArrow(page).click();
        await expectActiveSlide(page, 1);
        expect(await focusState(page)).toMatchObject({ id: "lightbox", insideLightbox: true, focusVisible: false, outlineStyle: "none" });
        expect(await nextArrow(page).evaluate((element) => getComputedStyle(element).outlineStyle), "kein Ring am Pfeil").toBe("none");

        await page.keyboard.press("ArrowRight");
        await expectActiveSlide(page, 2);
        expect(await focusState(page)).toMatchObject({ id: "lightbox", outlineStyle: "none" });

        await nextArrow(page).click();
        await expectActiveSlide(page, 3);
        await previousArrow(page).click();
        await expectActiveSlide(page, 2);
        expect(await focusState(page)).toMatchObject({ id: "lightbox", insideLightbox: true, focusVisible: false, outlineStyle: "none" });

        await page.keyboard.press("Tab");
        expect(await focusState(page), "Tab landet in der Galerie, nicht in der Timeline").toMatchObject({ id: "lightbox-close", focusVisible: true });
        await page.keyboard.press("Tab");
        expect(await focusState(page)).toMatchObject({ id: "lightbox-previous", focusVisible: true, outlineStyle: "solid" });
        await page.keyboard.press("Tab");
        expect(await focusState(page)).toMatchObject({ id: "lightbox-next", focusVisible: true, outlineStyle: "solid" });

        await page.keyboard.press("Enter");
        await expectActiveSlide(page, 3);
        expect(await focusState(page), "Tastenbedienung behält Fokus und Ring").toMatchObject({ id: "lightbox-next", focusVisible: true, outlineStyle: "solid" });

        await page.keyboard.press("Escape");
        await expect(lightbox(page)).toBeHidden();
    });

    test("Mausklick auf den Pfeil, dann Esc schließt die Galerie", async ({ page }) => {
        await openSyntheticGallery(page, syntheticMedia(3));

        await nextArrow(page).click();
        await page.keyboard.press("Escape");
        await expect(lightbox(page)).toBeHidden();
    });
});

test.describe("Galerie Desktop: Fokus bleibt in der Galerie (inert)", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    const pageFocusables = "main a[href], main button, footer a[href], footer button";
    const galleryParts = "#lightbox, #lightbox-segments, #lightbox-close, #lightbox-arrows";

    const focusedPart = (page: Page) =>
        page.evaluate((galleryParts) => {
            const element = document.activeElement as HTMLElement;

            return element === document.body ? "body" : element.closest(galleryParts) ? element.id || "gallery" : `outside: ${element.tagName} ${element.className}`;
        }, galleryParts);

    test("Bei offener Galerie sind Seitenbereiche inert, Tab und Shift+Tab bleiben in der Galerie; nach dem Schließen ist alles wieder fokussierbar", async ({ page }) => {
        await openTimeline(page);
        expect(await page.locator(pageFocusables).count(), "es gibt Timeline-Elemente, die sonst fokussierbar wären").toBeGreaterThan(0);

        await openSyntheticGallery(page, syntheticMedia(4));

        const inertState = await page.evaluate((galleryParts) => [...document.body.children].map((element) => ({ name: element.id || element.tagName.toLowerCase(), inert: (element as HTMLElement).inert, gallery: element.matches(galleryParts) })), galleryParts);

        for (const child of inertState) expect(child.inert, `${child.name}: inert genau dann, wenn nicht Teil der Galerie`).toBe(!child.gallery);

        const visited = new Set<string>();

        await nextArrow(page).click();
        await expectActiveSlide(page, 1);

        // Tab fokussiert in WebKit keine Buttons; die Inert-Prüfungen davor und danach laufen in allen Browsern.
        for (const key of test.info().project.name === "webkit" ? [] : ["Tab", "Tab", "Tab", "Tab", "Tab", "Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab"]) {
            await page.keyboard.press(key);
            const part = await focusedPart(page);

            expect(part, `Fokus nach ${key}`).not.toMatch(/^outside/);
            visited.add(part);
        }

        if (test.info().project.name !== "webkit") for (const id of ["lightbox-close", "lightbox-previous", "lightbox-next"]) expect(visited, `${id} per Tab erreichbar`).toContain(id);

        const focusable = await page.evaluate((selector) => {
            const element = document.querySelector(selector) as HTMLElement;

            element.focus();

            return document.activeElement === element;
        }, pageFocusables);

        expect(focusable, "Timeline-Element nimmt bei offener Galerie keinen Fokus").toBe(false);

        await page.keyboard.press("Escape");
        await expect(lightbox(page)).toBeHidden();
        expect(await page.locator("[inert]").count(), "kein inert mehr").toBe(0);

        const focusableAgain = await page.evaluate((selector) => {
            const element = document.querySelector(selector) as HTMLElement;

            element.focus();

            return document.activeElement === element;
        }, pageFocusables);

        expect(focusableAgain, "Timeline-Element nach dem Schließen wieder fokussierbar").toBe(true);
    });

    test("Der Zoom-Viewer öffnet und lässt sich bei inerter Seite bedienen", async ({ page }) => {
        await openSyntheticGallery(page, syntheticMedia(2));
        await openViewer(page);

        expect(await viewer(page).evaluate((element) => (element as HTMLElement).inert), "Viewer nicht inert").toBe(false);
        await zoomInButton(page).click();
        await expect(zoomDisplay(page)).not.toHaveText("");
        await page.keyboard.press("Tab");
        expect(await page.evaluate(() => (document.activeElement as HTMLElement).closest("main, footer")), "Tab im Viewer landet nicht in der Seite").toBeNull();
    });
});

test.describe("Galerie Desktop: Fokus beim Öffnen und Schließen", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    const legalLink = (page: Page) => page.locator('a[data-legal="impressum"]');
    const scrollY = (page: Page) => page.evaluate(() => scrollY);
    const focusState = (page: Page) =>
        page.evaluate(() => {
            const element = document.activeElement as HTMLElement;

            return { id: element.id, tag: element.tagName, legal: element.dataset.legal ?? "", focusVisible: element.matches(":focus-visible"), outlineStyle: getComputedStyle(element).outlineStyle };
        });

    test("Impressum-Link per Tastatur: Enter öffnet mit Fokus im Container, Esc gibt den Fokus an den Link zurück, ohne Scrollsprung", async ({ page }) => {
        await openTimeline(page);
        await legalLink(page).scrollIntoViewIfNeeded();

        const before = await scrollY(page);

        await legalLink(page).focus();
        await page.keyboard.press("Enter");
        await expect(lightbox(page)).toBeVisible();
        expect(await focusState(page)).toMatchObject({ id: "lightbox", outlineStyle: "none" });

        await page.keyboard.press("Escape");
        await expect(lightbox(page)).toBeHidden();
        expect(await focusState(page), "Fokus wieder auf dem Link, per Tastatur mit Ring").toMatchObject({ tag: "A", legal: "impressum", focusVisible: true });
        expect(await scrollY(page), "kein Scrollsprung").toBe(before);
    });

    test("Impressum-Link per Mausklick: Fokus im Container, Schließen per X gibt ihn dem Link zurück, ohne Ring und ohne Scrollsprung", async ({ page }) => {
        await openTimeline(page);
        await legalLink(page).scrollIntoViewIfNeeded();

        const before = await scrollY(page);

        await legalLink(page).click();
        await expect(lightbox(page)).toBeVisible();
        expect(await focusState(page)).toMatchObject({ id: "lightbox", outlineStyle: "none" });

        await closeButton(page).click();
        await expect(lightbox(page)).toBeHidden();
        expect(await focusState(page)).toMatchObject({ tag: "A", legal: "impressum", focusVisible: false, outlineStyle: "none" });
        expect(await scrollY(page), "kein Scrollsprung").toBe(before);
    });

    test("Klick auf den Hintergrund schließt und gibt den Fokus ebenfalls zurück", async ({ page }) => {
        await openTimeline(page);
        await legalLink(page).scrollIntoViewIfNeeded();
        await legalLink(page).click();
        await expect(lightbox(page)).toBeVisible();

        await page.mouse.click(5, 450);
        await expect(lightbox(page)).toBeHidden();
        expect(await focusState(page)).toMatchObject({ tag: "A", legal: "impressum" });
    });

    test("Thumbnail per Mausklick: Fokus im Container, beim Schließen kehrt er zum Thumbnail-Button zurück", async ({ page }) => {
        await openTimeline(page);

        await page.locator(".thumbnail").first().evaluate((element) => (element as HTMLElement).click());
        await expect(lightbox(page)).toBeVisible();
        expect(await focusState(page)).toMatchObject({ id: "lightbox" });

        await page.keyboard.press("Escape");
        await expect(lightbox(page)).toBeHidden();
        expect(await focusState(page)).toMatchObject({ tag: "BUTTON" });
        expect(await page.evaluate(() => document.activeElement!.classList.contains("thumbnail-button"))).toBe(true);
    });

    test("Thumbnail ist ein benannter Button, das Medium darin ist für Hilfstechnik verborgen", async ({ page }) => {
        await openTimeline(page);

        const buttons = page.locator(".thumbnail-button");

        await expect(buttons.first()).toHaveAccessibleName(/^Galerie öffnen: \S/);
        expect(await buttons.evaluateAll((all) => all.every((button) => button.getAttribute("type") === "button"))).toBe(true);
        expect(
            await buttons.evaluateAll((all) =>
                all.every((button) => {
                    const medium = button.querySelector(".thumbnail")!;

                    return medium.tagName === "VIDEO" ? medium.getAttribute("aria-hidden") === "true" : medium.getAttribute("alt") === "";
                })
            )
        ).toBe(true);
    });

    test("Thumbnail per Tastatur: Enter öffnet die Galerie, Esc gibt den Fokus mit sichtbarem Ring zurück", async ({ page }) => {
        test.skip(test.info().project.name === "webkit", "Tab fokussiert in WebKit keine Buttons");

        await openTimeline(page);

        const button = page.locator(".thumbnail-button").first();

        await button.focus();
        await page.keyboard.press("Enter");
        await expect(lightbox(page)).toBeVisible();
        expect(await focusState(page)).toMatchObject({ id: "lightbox" });

        await page.keyboard.press("Escape");
        await expect(lightbox(page)).toBeHidden();
        expect(await focusState(page)).toMatchObject({ tag: "BUTTON", focusVisible: true, outlineStyle: "solid" });
    });
});

test.describe("Galerie: Videos und Bewegung", () => {
    const video = { format: "video", src: "/wp-content/uploads/unavailable.mp4", width: 1280, height: 720, caption: "Video" };
    const spyOnPlay = (page: Page) =>
        page.addInitScript(() => {
            const played: string[] = [];
            const play = HTMLMediaElement.prototype.play;

            (window as any).played = played;
            HTMLMediaElement.prototype.play = function () {
                played.push(this.tagName);

                return play.call(this);
            };
        });

    test.describe("reduzierte Bewegung", () => {
        test.use({ reducedMotion: "reduce" });

        test("Video startet nicht von selbst und hat die nativen Bedienelemente", async ({ page }) => {
            await spyOnPlay(page);
            await openSyntheticGallery(page, [video, video]);

            const videos = page.locator(".lightbox-media video");

            await expect(videos).toHaveCount(2);
            expect(await videos.evaluateAll((all) => all.map((element) => (element as HTMLVideoElement).controls))).toEqual([true, true]);
            expect(await videos.evaluateAll((all) => all.map((element) => (element as HTMLVideoElement).autoplay))).toEqual([false, false]);
            expect(await page.evaluate(() => (window as any).played)).toEqual([]);
        });

        test("Pfeiltasten im Video gehören dem Video, Esc schließt die Galerie", async ({ page }) => {
            await openSyntheticGallery(page, [video, syntheticWide]);

            await page.locator(".lightbox-media video").first().focus();
            expect(await page.evaluate(() => document.activeElement!.tagName), "Video hat den Fokus").toBe("VIDEO");

            await page.keyboard.press("ArrowRight");
            await page.waitForTimeout(300);
            expect(await activeSlideIndex(page), "Pfeiltaste blättert nicht").toBe(0);

            await page.keyboard.press("Escape");
            await expect(lightbox(page)).toBeHidden();
        });
    });

    for (const reducedMotion of ["reduce", "no-preference"] as const) {
        test.describe(`Preload (${reducedMotion})`, () => {
            test.use({ reducedMotion });

            const preloads = (page: Page) => page.locator(".lightbox-media video").evaluateAll((all) => all.map((element) => (element as HTMLVideoElement).preload));

            test("Nur das aktive Video lädt voll, alle Quellen enden auf #t=0.1; nach dem Wechsel lädt das neue aktive voll", async ({ page }) => {
                await openSyntheticGallery(page, [video, video, video]);

                expect(await preloads(page)).toEqual(["auto", "metadata", "metadata"]);
                expect(await page.locator(".lightbox-media video").evaluateAll((all) => all.map((element) => element.getAttribute("src")))).toEqual(Array(3).fill(`${video.src}#t=0.1`));

                await nextArrow(page).click();
                await expectActiveSlide(page, 1);
                expect(await preloads(page)).toEqual(["auto", "auto", "metadata"]);
            });
        });
    }

    test.describe("mit Bewegung", () => {
        test.use({ reducedMotion: "no-preference" });

        test("Das aktive Video spielt von selbst, ohne Bedienelemente", async ({ page }) => {
            await spyOnPlay(page);
            await openSyntheticGallery(page, [video, video]);

            const videos = page.locator(".lightbox-media video");

            expect(await videos.evaluateAll((all) => all.map((element) => (element as HTMLVideoElement).controls))).toEqual([false, false]);
            expect(await videos.evaluateAll((all) => all.map((element) => (element as HTMLVideoElement).autoplay))).toEqual([true, false]);
            await expect.poll(() => page.evaluate(() => (window as any).played), { message: "play() für das aktive Video" }).toContain("VIDEO");
        });
    });
});
