import { expect, test, rectOf, expectNear, waitForScrollSettled, openTimeline, holdThumbnails, lightbox, slides, segmentBar, activeSlideIndex, openGallery, expectActiveSlideCentered, scrollTrackToSlide, expectActiveSlide, expectBarFixed, galleryTopMargin, galleryBottomZone, svgImage, longCaption, openSyntheticGallery, syntheticWide, closeButton, syntheticMedia, previousArrow, nextArrow } from "./helpers";

test.describe("Galerie mobil (Hochformat)", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("Maße: Slide höchstens 85 vw breit und so breit wie das Medium, 10 px Lücke, Nachbar guckt herein, Bildunterschrift linksbündig", async ({ page }) => {
        await openGallery(page, ["image", "image", "image"]);

        const rects = await slides(page).evaluateAll((items) => items.map((item) => item.getBoundingClientRect()).map(({ left, right, width }) => ({ left, right, width })));

        expect(rects[0].width, "Slide-Breite").toBeLessThanOrEqual(390 * 0.85 + 1);
        expectNear(rects[0].width, (await rectOf(slides(page).first().locator(".lightbox-media img"))).width, 1, "Slide so breit wie das Medium");
        expectNear((rects[0].left + rects[0].right) / 2, 195, 2, "aktive Slide mittig");
        expectNear(rects[1].left - rects[0].right, 10, 0.5, "Lücke");
        expect(rects[1].left, "Nachbar beginnt im Viewport").toBeLessThan(390);
        expect(rects[1].right, "Nachbar reicht über den Viewport hinaus").toBeGreaterThan(390);

        const captionAlign = await page.locator(".lightbox-item").first().evaluate((item) => getComputedStyle(item.querySelector(".lightbox-caption")!).textAlign);

        expect(captionAlign).toBe("left");
    });

    test("scrollTo auf dem Track aktiviert die nächste Slide, die Segmentleiste folgt", async ({ page }) => {
        await openGallery(page, ["image", "image", "image"]);
        await expectActiveSlide(page, 0);

        await scrollTrackToSlide(page, 1);
        await expectActiveSlide(page, 1);

        await scrollTrackToSlide(page, 2);
        await expectActiveSlide(page, 2);

        await scrollTrackToSlide(page, 0);
        await expectActiveSlide(page, 0);
    });

    test("Antippen des Nachbarn am Rand aktiviert ihn", async ({ page }) => {
        await openGallery(page, ["image", "image", "image"]);

        const neighbor = await rectOf(slides(page).nth(1).locator(".lightbox-media"));

        await page.mouse.click(390 - 6, neighbor.top + 20);
        await expectActiveSlide(page, 1);
        await expectActiveSlideCentered(page);
    });

    test("Segmentleiste: 22 × 4 px, 3 px Lücke, aria-hidden, nur ab zwei Slides", async ({ page }) => {
        await openGallery(page, ["image", "image", "image"]);

        await expect(segmentBar(page)).toBeVisible();
        await expect(segmentBar(page)).toHaveAttribute("aria-hidden", "true");

        const bar = await page.locator(".lightbox-segment").evaluateAll((items) => ({
            sizes: items.map((item) => `${item.getBoundingClientRect().width}x${item.getBoundingClientRect().height}`),
            gaps: items.slice(1).map((item, index) => item.getBoundingClientRect().left - items[index].getBoundingClientRect().right),
            colors: items.map((item) => getComputedStyle(item).backgroundColor)
        }));

        expect(bar.sizes).toEqual(["22x4", "22x4", "22x4"]);
        expect(bar.gaps).toEqual([3, 3]);
        expect(bar.colors).toEqual(["rgb(0, 0, 0)", "rgba(255, 255, 255, 0.45)", "rgba(255, 255, 255, 0.45)"]);

        await expectBarFixed(page, 390, 844);
    });

    test("Eine einzelne Slide zeigt keine Segmentleiste", async ({ page }) => {
        await openGallery(page, ["image"]);

        await expect(slides(page)).toHaveCount(1);
        await expect(segmentBar(page)).toBeHidden();
    });

    test("Seiten-Slide: iframe so breit wie die Slide, vertikales Scrollen wechselt die Slide nicht", async ({ page }) => {
        await openGallery(page, ["pageWithIframe", "image"]);

        const widths = await page.evaluate(() => ({
            slide: document.querySelector(".lightbox-item.is-page")!.getBoundingClientRect().width,
            iframe: document.querySelector(".lightbox-item.is-page iframe")!.getBoundingClientRect().width
        }));

        expectNear(widths.slide, 390 * 0.96, 1, "Seiten-Slide 96 vw");
        expectNear(widths.iframe, widths.slide, 0.5, "iframe-Breite = Slide-Breite");

        const trackLeftBefore = await page.evaluate(() => document.getElementById("lightbox-track")!.scrollLeft);

        const barBefore = await rectOf(segmentBar(page));

        await page.mouse.move(195, 400);
        await page.mouse.wheel(0, 500);
        await expect.poll(() => page.evaluate(() => document.getElementById("lightbox")!.scrollTop), { message: "Lightbox scrollt vertikal" }).toBeGreaterThan(0);

        expect(await rectOf(segmentBar(page)), "Leiste bleibt beim Scrollen der Seiten-Slide stehen").toEqual(barBefore);

        expect(await page.evaluate(() => document.getElementById("lightbox-track")!.scrollLeft), "Track scrollt nicht seitwärts").toBe(trackLeftBefore);
        expect(await activeSlideIndex(page)).toBe(0);
    });

    for (const width of [360, 393]) {
        test(`Seiten-Slide bei ${width} px: iframe so breit wie die Slide, kein Überlauf, Slide mittig`, async ({ page }) => {
            await page.setViewportSize({ width, height: 844 });
            await openGallery(page, ["image", "pageWithIframe", "image"]);
            await scrollTrackToSlide(page, 1);
            await expectActiveSlide(page, 1);
            await expectActiveSlideCentered(page);

            const measured = await page.evaluate(() => {
                const slide = document.querySelector(".lightbox-item.is-page")!;
                const content = slide.querySelector(".lightbox-content")!;

                return {
                    slide: slide.getBoundingClientRect().width,
                    iframe: slide.querySelector("iframe")!.getBoundingClientRect().width,
                    overflowSlide: slide.scrollWidth - slide.clientWidth,
                    overflowContent: content.scrollWidth - content.clientWidth
                };
            });

            expectNear(measured.slide, Math.min(width * 0.96, 720), 1, "Slide-Breite");
            expectNear(measured.iframe, measured.slide, 0.5, "iframe-Breite = Slide-Breite");
            expect(measured.overflowSlide, "kein horizontaler Überlauf in der Slide").toBeLessThanOrEqual(0);
            expect(measured.overflowContent, "kein horizontaler Überlauf im Inhalt").toBeLessThanOrEqual(0);
        });
    }

    test("Hintergrund-Tap schließt, Zurück-Eintrag bleibt nicht stehen", async ({ page }) => {
        await page.goto("/?previous");
        await openGallery(page, ["image", "image"]);
        await page.goto("/");
        await openGallery(page, ["image", "image"]);

        await page.mouse.click(5, 5);
        await expect(lightbox(page)).toBeHidden();
        expect(await page.evaluate(() => history.state), "kein Lightbox-Zustand mehr aktuell").toBeNull();
    });
});

test.describe("Galerie mobil: leere Fläche über dem Medium", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("Tippen über dem Medium, innerhalb der Slide-Spalte, schließt wie das Glas", async ({ page }) => {
        await openGallery(page, ["image", "image"]);

        await page.mouse.click(195, 10);
        await expect(lightbox(page)).toBeHidden();
    });
});

test.describe("Galerie mobil (Querformat)", () => {
    test.use({ viewport: { width: 844, height: 390 } });

    test("Mobile Galerie greift: Slide höchstens 94 vw, Snap pro Slide", async ({ page }) => {
        await openGallery(page, ["image", "image", "image"]);

        expect((await rectOf(slides(page).first())).width, "Slide-Breite").toBeLessThanOrEqual(844 * 0.94 + 1);
        expect(await page.locator("#lightbox-track").evaluate((track) => getComputedStyle(track).scrollSnapType)).toBe("x mandatory");

        await scrollTrackToSlide(page, 1);
        await expectActiveSlide(page, 1);
    });
});

// Querformat: die Beschriftung steht rechts neben dem Medium, senkrecht mittig zu ihm. Das Medium bekommt die volle Höhe
// zwischen Rand oben und Segmentleistenzone, der Block aus beidem steht mittig.
test.describe("Galerie mobil (Querformat): Medium und Beschriftung", () => {
    test.use({ viewport: { width: 844, height: 390 } });

    const availableHeight = 390 - galleryTopMargin - galleryBottomZone;

    test("Medium samt Beschriftung steht mittig zwischen Rand und Segmentleiste, nichts läuft darunter", async ({ page }) => {
        await openGallery(page, ["image", "image", "image"]);

        const slideCount = await slides(page).count();

        for (let index = 0; index < slideCount; index++) {
            await scrollTrackToSlide(page, index);
            await expectActiveSlide(page, index);

            await expect(async () => {
                const barRect = await rectOf(segmentBar(page));
                const imageRect = await rectOf(slides(page).nth(index).locator(".lightbox-media img"));
                const captionRect = await rectOf(slides(page).nth(index).locator(".lightbox-caption"));
                const blockBottom = Math.max(imageRect.bottom, captionRect.bottom);

                expect(imageRect.height, `Slide ${index}: Medium sichtbar`).toBeGreaterThan(100);
                expect(imageRect.top, `Slide ${index}: Medium unterhalb des Rands`).toBeGreaterThanOrEqual(galleryTopMargin - 0.5);
                expect(blockBottom, `Slide ${index}: Beschriftung über der Segmentleiste`).toBeLessThanOrEqual(barRect.top);
                expectNear(imageRect.top - galleryTopMargin, 390 - galleryBottomZone - blockBottom, 2, `Slide ${index}: oben und unten gleich viel Luft`);
            }).toPass();
        }
    });

    test("Ein 16:9-Bild ist mindestens 300 px hoch, die Beschriftungsspalte mindestens 12 em breit, der Block mittig", async ({ page }) => {
        await openSyntheticGallery(page);

        await expect(async () => {
            const slide = slides(page).first();
            const image = await rectOf(slide.locator(".lightbox-media img"));
            const caption = await rectOf(slide.locator(".lightbox-caption"));
            const slideRect = await rectOf(slide);
            const closeBottom = (await rectOf(closeButton(page))).bottom;

            expect(image.height, "Bildhöhe").toBeGreaterThanOrEqual(300);
            expect(caption.width, "Beschriftungsspalte mindestens 12 em").toBeGreaterThanOrEqual(12 * 16 - 0.5);
            expect(caption.left, "Beschriftung rechts vom Bild").toBeGreaterThanOrEqual(image.right);
            expectNear(caption.top, Math.max(image.top, closeBottom + 8), 1, "Beschriftung oben bündig mit dem Bild, höchstens 8 px unter dem X");
            expectNear(image.top - galleryTopMargin, 390 - galleryBottomZone - image.bottom, 2, "Bild senkrecht mittig");
            expectNear((image.left + caption.right) / 2, 844 / 2, 2, "Block waagerecht mittig");
            expect(slideRect.width, "Block höchstens 94 vw").toBeLessThanOrEqual(844 * 0.94 + 1);
        }).toPass();
    });

    test("Ein Bild mit Platz bekommt die volle Höhe, die Beschriftungsspalte ist 14 em breit", async ({ page }) => {
        await openSyntheticGallery(page, [{ format: "image", src: svgImage(1200, 900, "#33c"), width: 1200, height: 900, caption: "Vier zu drei" }]);

        await expect(async () => {
            const slide = slides(page).first();
            const image = await rectOf(slide.locator(".lightbox-media img"));
            const caption = await rectOf(slide.locator(".lightbox-caption"));

            expectNear(image.height, availableHeight, 1, "volle verfügbare Höhe");
            expectNear(image.width, (availableHeight * 4) / 3, 1, "Breite aus dem Seitenverhältnis");
            expectNear(caption.width, 14 * 16, 1, "Beschriftungsspalte 14 em");
        }).toPass();
    });

    test("Ein 300 px breites Bild wird nicht vergrößert, der Block steht mittig", async ({ page }) => {
        await openSyntheticGallery(page, [{ format: "image", src: svgImage(300, 169, "#3c3"), width: 300, height: 169, caption: "Klein" }, syntheticWide]);

        await expect(async () => {
            const slide = slides(page).first();
            const image = await rectOf(slide.locator(".lightbox-media img"));
            const caption = await rectOf(slide.locator(".lightbox-caption"));
            const blockTop = Math.min(image.top, caption.top);
            const blockBottom = Math.max(image.bottom, caption.bottom);

            expect(image.width, "Bildbreite höchstens 300").toBeLessThanOrEqual(300.5);
            expect(caption.left, "Beschriftung rechts vom Bild").toBeGreaterThanOrEqual(image.right);
            expectNear(blockTop - galleryTopMargin, 390 - galleryBottomZone - blockBottom, 2, "Block senkrecht mittig");
            expectNear((image.left + caption.right) / 2, 844 / 2, 2, "Block waagerecht mittig");
        }).toPass();
    });

    test("Höhenänderung bei geöffneter Lightbox: das Medium wird höher, der Block bleibt senkrecht mittig", async ({ page }) => {
        await page.setViewportSize({ width: 844, height: 340 });
        await openSyntheticGallery(page, [{ format: "image", src: svgImage(1200, 900, "#33c"), width: 1200, height: 900, caption: "Vier zu drei" }]);

        const imageHeight = async () => (await rectOf(slides(page).first().locator(".lightbox-media img"))).height;

        expectNear(await imageHeight(), 340 - galleryTopMargin - galleryBottomZone, 1, "volle Höhe bei 340");

        await page.setViewportSize({ width: 844, height: 390 });

        await expect(async () => {
            const image = await rectOf(slides(page).first().locator(".lightbox-media img"));
            const caption = await rectOf(slides(page).first().locator(".lightbox-caption"));

            expectNear(image.height, availableHeight, 1, "volle Höhe bei 390");
            expectNear(image.top - galleryTopMargin, 390 - galleryBottomZone - Math.max(image.bottom, caption.bottom), 2, "Block senkrecht mittig");
        }).toPass();
    });

    // Die Symbolleisten von iOS Safari lassen sich in Desktop-Engines nicht nachstellen, dort sind svh und dvh gleich. Der
    // Unterschied wird deshalb am Quelltext festgehalten: Galerie dvh, Spurhöhe der Timeline svh.
    test("Einheiten: Galerie in dvh, Spurhöhe der Timeline in svh", async ({ page }) => {
        await openTimeline(page);

        const css = await page.evaluate(async () => (await fetch((document.querySelector('link[href*="assets/css/style.css"]') as HTMLLinkElement).href)).text());

        expect(css).toMatch(/--available-height: calc\(100dvh /);
        expect(css).toMatch(/--row-height: max\(160px, calc\(100svh /);
        expect(css, "keine svh-Höhe in der Galerie").not.toMatch(/--available-height: calc\(100svh/);
    });

    test("Lange Beschriftung (~140 Zeichen): das Bild behält seine Höhe, die Spalte läuft nicht in die Segmentleiste", async ({ page }) => {
        await openSyntheticGallery(page, [
            { format: "image", src: svgImage(1200, 900, "#33c"), width: 1200, height: 900, caption: longCaption },
            { format: "image", src: svgImage(1200, 900, "#c33"), width: 1200, height: 900, caption: longCaption.repeat(4) }
        ]);

        for (const index of [0, 1]) {
            await scrollTrackToSlide(page, index);
            await expectActiveSlide(page, index);

            await expect(async () => {
                const slide = slides(page).nth(index);
                const image = await rectOf(slide.locator(".lightbox-media img"));
                const caption = await rectOf(slide.locator(".lightbox-caption"));
                const bar = await rectOf(segmentBar(page));

                expectNear(image.height, availableHeight, 1, `Slide ${index}: Bild behält die volle Höhe`);
                expect(caption.left, `Slide ${index}: Beschriftung rechts vom Bild`).toBeGreaterThanOrEqual(image.right);
                expect(caption.top, `Slide ${index}: Beschriftung unterhalb des Rands`).toBeGreaterThanOrEqual(galleryTopMargin - 0.5);
                expect(caption.bottom, `Slide ${index}: Beschriftung über der Segmentleiste`).toBeLessThanOrEqual(bar.top);
            }).toPass();
        }

        // Die Spalte der sehr langen Beschriftung scrollt, statt zu wachsen.
        const scrolls = await slides(page).nth(1).locator(".lightbox-caption").evaluate((element) => element.scrollHeight > element.clientHeight);

        expect(scrolls, "überlange Beschriftung scrollt in der Spalte").toBe(true);
    });
});

// Hochformat: die Beschriftung steht unter dem Medium und beginnt an dessen linker Kante; der Block steht senkrecht mittig.
test.describe("Galerie mobil (Hochformat): Medium und Beschriftung", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("Beschriftung unter dem Medium, linksbündig mit ihm, der Block senkrecht und waagerecht mittig", async ({ page }) => {
        await openSyntheticGallery(page, [syntheticWide, { format: "image", src: svgImage(1600, 900, "#33c"), width: 1600, height: 900, caption: "Zweites" }]);

        await expect(async () => {
            const slide = slides(page).first();
            const image = await rectOf(slide.locator(".lightbox-media img"));
            const caption = await rectOf(slide.locator(".lightbox-caption"));

            expect(caption.top, "Beschriftung unter dem Bild").toBeGreaterThanOrEqual(image.bottom);
            expectNear(caption.left, image.left, 1, "linke Kante der Beschriftung");
            expectNear(image.width, 390 * 0.85, 1, "Bild 85 vw breit");
            expectNear(caption.top - image.bottom, 10, 0.5, "10 px Abstand zwischen Bild und Beschriftung");
            expectNear(image.top - galleryTopMargin, 844 - galleryBottomZone - image.bottom, 2, "Bild senkrecht mittig");
            expectNear(image.left + image.width / 2, 195, 2, "Bild waagerecht mittig");
        }).toPass();
    });

    test("Ein 300 px breites Bild wird nicht vergrößert, das Medium steht mittig", async ({ page }) => {
        await openSyntheticGallery(page, [{ format: "image", src: svgImage(300, 169, "#3c3"), width: 300, height: 169, caption: "Klein" }, syntheticWide]);

        await expect(async () => {
            const slide = slides(page).first();
            const image = await rectOf(slide.locator(".lightbox-media img"));
            const caption = await rectOf(slide.locator(".lightbox-caption"));

            expect(image.width, "Bildbreite höchstens 300").toBeLessThanOrEqual(300.5);
            expectNear(image.left + image.width / 2, 195, 2, "Bild waagerecht mittig");
            expectNear(caption.left, image.left, 1, "linke Kante der Beschriftung");
            expectNear(image.top - galleryTopMargin, 844 - galleryBottomZone - image.bottom, 2, "Bild senkrecht mittig");
        }).toPass();
    });

    test("Beschriftung beginnt am Medium und ist so breit wie dieses, mindestens min(85 vw, 22 em); das Medium höchstens 85 vw", async ({ page }) => {
        await openSyntheticGallery(page);

        for (let index = 0; index < 3; index++) {
            await scrollTrackToSlide(page, index);
            await expectActiveSlide(page, index);

            await expect(async () => {
                const slide = slides(page).nth(index);
                const image = await rectOf(slide.locator(".lightbox-media img"));
                const caption = await rectOf(slide.locator(".lightbox-caption"));
                const fontSize = await slide.locator(".lightbox-caption").evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
                const minimumWidth = Math.min(390 * 0.85, 22 * fontSize);

                expectNear(caption.left, image.left, 2, `Slide ${index}: linke Kante der Beschriftung`);
                expectNear(caption.width, Math.max(image.width, minimumWidth), 2, `Slide ${index}: Breite der Beschriftung`);
                expect(image.width, `Slide ${index}: höchstens 85 vw`).toBeLessThanOrEqual(390 * 0.85 + 1);
            }).toPass();
        }
    });

    test("Lange Beschriftung zu einem Hochformat-Bild: das Bild behält mindestens die halbe verfügbare Höhe", async ({ page }) => {
        await openSyntheticGallery(page, [{ format: "image", src: svgImage(1920, 2560, "#33c"), width: 1920, height: 2560, caption: longCaption }]);

        await expect(async () => {
            const image = await rectOf(slides(page).first().locator(".lightbox-media img"));
            const caption = await rectOf(slides(page).first().locator(".lightbox-caption"));

            expect(image.height, "Bild mindestens halbe verfügbare Höhe").toBeGreaterThanOrEqual((844 - galleryTopMargin - galleryBottomZone) / 2);
            expectNear(caption.left, image.left, 2, "linke Kante der Beschriftung");
            expect(caption.bottom, "Beschriftung über der Segmentleiste-Zone").toBeLessThanOrEqual(844 - galleryBottomZone + 0.5);
        }).toPass();
    });

    test("Sehr hohes Bild mit langer Beschriftung: Bild und Beschriftung zusammen passen über die Segmentleiste-Zone", async ({ page }) => {
        await openSyntheticGallery(page, [{ format: "image", src: svgImage(500, 2000, "#33c"), width: 500, height: 2000, caption: longCaption }]);

        await expect(async () => {
            const image = await rectOf(slides(page).first().locator(".lightbox-media img"));
            const caption = await rectOf(slides(page).first().locator(".lightbox-caption"));

            expect(image.top, "Bild unterhalb des Rands").toBeGreaterThanOrEqual(galleryTopMargin - 0.5);
            expect(caption.bottom, "Beschriftung über der Segmentleiste-Zone").toBeLessThanOrEqual(844 - galleryBottomZone + 0.5);
        }).toPass();
    });
});

for (const [name, viewport] of [
    ["Querformat 844 × 390", { width: 844, height: 390 }],
    ["Hochformat 390 × 844", { width: 390, height: 844 }]
] as const) {
    test.describe(`Galerie mobil: Beschriftungen (${name})`, () => {
        test.use({ viewport });

        test("Beschriftungen inaktiver Slides sind unsichtbar, nur die aktive zeigt ihre", async ({ page }) => {
            await openSyntheticGallery(page);

            for (const active of [0, 1, 2]) {
                await scrollTrackToSlide(page, active);
                await expectActiveSlide(page, active);

                for (let index = 0; index < 3; index++) {
                    const caption = slides(page).nth(index).locator(".lightbox-caption");

                    if (index === active) await expect(caption).toBeVisible();
                    else await expect(caption).toBeHidden();
                }
            }
        });

        test("Die Beschriftung blendet den Platz nur aus: Maße der Slides und Beschriftungen bleiben beim Wechsel", async ({ page }) => {
            await openSyntheticGallery(page);

            const layout = () => slides(page).evaluateAll((items) => items.map((item) => [item.getBoundingClientRect().height, item.querySelector(".lightbox-caption")!.getBoundingClientRect().height]));
            const before = await layout();

            await scrollTrackToSlide(page, 1);
            await expectActiveSlide(page, 1);
            expect(await layout()).toEqual(before);
        });

        test("Während des Scrollens, vor dem Einrasten, zeigt die Slide über der Mitte schon ihre Beschriftung und die Segmentleiste folgt", async ({ page }) => {
            await openSyntheticGallery(page);
            await waitForScrollSettled(page);

            // Ein Schritt knapp über die Mitte zwischen Slide 0 und 1. Der Timer des Einrastens ist stillgelegt, sodass die
            // verweilte Slide (activeIndex) unabhängig von der Last noch die erste ist.
            const state = await page.evaluate(async () => {
                const realSetTimeout = window.setTimeout;

                window.setTimeout = (() => 0) as unknown as typeof window.setTimeout;

                const items = [...document.querySelectorAll(".lightbox-item")];
                const trackRect = track.getBoundingClientRect();
                const centerOf = (item: Element) => item.getBoundingClientRect().left + item.getBoundingClientRect().width / 2;
                const toCenter = centerOf(items[1]) - (trackRect.left + trackRect.width / 2);

                track.scrollBy({ left: toCenter * 0.6, behavior: "instant" });
                await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

                window.setTimeout = realSetTimeout;
                track.dispatchEvent(new Event("scroll"));

                return {
                    settledIndex: activeIndex,
                    visualIndex: items.findIndex((item) => item.classList.contains("is-active")),
                    segmentIndex: [...document.querySelectorAll(".lightbox-segment")].findIndex((segment) => segment.classList.contains("is-active")),
                    captionVisibility: getComputedStyle(items[1].querySelector(".lightbox-caption")!).visibility,
                    previousCaptionVisibility: getComputedStyle(items[0].querySelector(".lightbox-caption")!).visibility
                };
            });

            expect(state.settledIndex, "verweilte Slide noch die erste").toBe(0);
            expect(state.visualIndex, "sichtbar aktive Slide wechselt schon").toBe(1);
            expect(state.segmentIndex, "Segmentleiste folgt schon").toBe(1);
            expect(state.captionVisibility, "Beschriftung der überquerenden Slide sichtbar").toBe("visible");
            expect(state.previousCaptionVisibility, "Beschriftung der verlassenen Slide verborgen").toBe("hidden");

            await expect.poll(() => page.evaluate(() => activeIndex), { message: "verweilte Slide folgt nach dem Einrasten" }).toBe(1);
        });
    });
}

test.describe("Galerie Desktop", () => {
    test("Layout bleibt: Track ohne eigenes Scrollen, 60 px Lücke; Segmentleiste folgt dem Antippen", async ({ page }) => {
        await openGallery(page, ["image", "image", "image"]);

        const track = await page.locator("#lightbox-track").evaluate((element) => {
            const style = getComputedStyle(element);

            return { overflowX: style.overflowX, gap: style.columnGap, snap: style.scrollSnapType };
        });

        expect(track).toEqual({ overflowX: "hidden", gap: "60px", snap: "none" });
        await expect(segmentBar(page)).toBeVisible();
        await expectActiveSlide(page, 0);
        await expectBarFixed(page, 1440, 900);
        await expectActiveSlide(page, 0);

        const neighbor = await rectOf(slides(page).nth(1).locator(".lightbox-media"));

        // Der Nachbar ist breiter als der Rest des Viewports, also wird sein sichtbarer Anfang getippt.
        await page.mouse.click(neighbor.left + 20, neighbor.top + 20);
        await expectActiveSlide(page, 1);
        await expectActiveSlideCentered(page);
    });
});

// Die Medien-Slide (Medium + Bildunterschrift) liegt senkrecht mittig in ihrer Fläche (mobil zwischen Rand oben und
// Segmentleistenzone unten, am Desktop im Viewport), die Seiten-Slide oben mit 8 vh.
for (const [name, viewport, areaTop, areaBottomInset, blockEnd] of [
    ["mobil", { width: 390, height: 844 }, galleryTopMargin, galleryBottomZone, ".lightbox-media"],
    ["Desktop", { width: 1440, height: 900 }, 0, 0, ".lightbox-caption"]
] as const) {
    test.describe(`Galerie: senkrechte Ausrichtung (${name})`, () => {
        test.use({ viewport });

        test("Medien-Slide mittig, Seiten-Slide oben, Wechsel aus gescrollter Seite zurück nach oben", async ({ page }) => {
            await openGallery(page, ["image", "pageWithIframe"]);
            await expectActiveSlide(page, 0);

            const mediaBlock = () =>
                slides(page).nth(0).evaluate((item, blockEnd) => ({
                    top: item.querySelector(".lightbox-media")!.getBoundingClientRect().top,
                    bottom: item.querySelector(blockEnd)!.getBoundingClientRect().bottom
                }), blockEnd);

            await expect(async () => {
                const block = await mediaBlock();

                expectNear(block.top - areaTop, viewport.height - areaBottomInset - block.bottom, 2, "Platz über und unter Medium + Bildunterschrift");
            }).toPass();

            await scrollTrackToSlide(page, 1);
            await expectActiveSlide(page, 1);

            await expect(async () => {
                expectNear((await rectOf(slides(page).nth(1))).top, viewport.height * 0.08, 1, "Seiten-Slide oben bei 8 vh");
            }).toPass();

            await page.mouse.move(viewport.width / 2, viewport.height / 2);
            await page.mouse.wheel(0, 400);
            await expect.poll(() => page.evaluate(() => document.getElementById("lightbox")!.scrollTop)).toBeGreaterThan(0);

            await scrollTrackToSlide(page, 0);
            await expectActiveSlide(page, 0);
            await expect.poll(() => page.evaluate(() => document.getElementById("lightbox")!.scrollTop), { message: "Lightbox springt zur Medien-Slide nach oben" }).toBe(0);
            await expect(async () => {
                const block = await mediaBlock();

                expectNear(block.top - areaTop, viewport.height - areaBottomInset - block.bottom, 2, "Medien-Slide wieder mittig");
            }).toPass();
        });
    });

    test.describe(`Galerie: feste Größe vor dem Laden (${name})`, () => {
        test.use({ viewport });

        test("Slides haben ihre Größe bei gehaltener Anfrage, das Freigeben ändert weder Größe noch scrollLeft", async ({ page }) => {
            const release = await holdThumbnails(page);

            await page.waitForFunction(() => typeof (window as any).openLightbox === "function");
            await page.evaluate(() => {
                const images = [...document.querySelectorAll<HTMLElement>(".thumbnail")]
                    .map((thumbnail) => JSON.parse(thumbnail.dataset.media!)[0])
                    .filter((media) => media.format === "image" && media.width && media.height);

                (window as any).openLightbox(images.slice(0, 3));
            });
            await expect(lightbox(page)).toBeVisible();

            const imagesPending = () => page.locator(".lightbox-media img").evaluateAll((images) => images.some((image) => !(image as HTMLImageElement).complete));

            expect(await imagesPending(), "Bilder sind noch nicht geladen").toBe(true);
            await expectActiveSlideCentered(page);

            const measure = () =>
                page.evaluate(() => ({
                    scrollLeft: document.getElementById("lightbox-track")!.scrollLeft,
                    slides: [...document.querySelectorAll(".lightbox-item")].map((item) => {
                        const image = item.querySelector("img")!.getBoundingClientRect();
                        const slide = item.getBoundingClientRect();

                        return [slide.left, slide.width, slide.height, image.width, image.height];
                    })
                }));
            const before = await measure();

            expect(before.slides.every(([, , , imageWidth, imageHeight]) => imageWidth > 100 && imageHeight > 100), "Bildboxen haben schon Größe").toBe(true);

            await release();
            await expect.poll(imagesPending, { message: "Bilder laden nach der Freigabe" }).toBe(false);
            await waitForScrollSettled(page);

            expect(await measure(), "Größe und Scrollposition unverändert nach dem Laden").toEqual(before);
        });
    });
}

test.describe("Galerie mobil (Querformat): Beschriftung oben", () => {
    test.use({ viewport: { width: 844, height: 390 } });

    const veryLongCaption = `${longCaption} ${longCaption} ${longCaption} ${longCaption} ${longCaption}`;

    test("Breites Medium (16:9): die Beschriftung beginnt 8 px unter dem X, überschneidet es nicht und endet nicht unter dem Medium; sie scrollt", async ({ page }) => {
        await openSyntheticGallery(page, [{ ...syntheticWide, caption: veryLongCaption }]);

        const image = await rectOf(slides(page).first().locator(".lightbox-media img"));
        const captionLocator = slides(page).first().locator(".lightbox-caption");
        const caption = await rectOf(captionLocator);
        const close = await rectOf(closeButton(page));

        expect(image.top, "Medium reicht höher als die X-Unterkante + 8 px").toBeLessThan(close.bottom + 8);
        expectNear(caption.top - close.bottom, 8, 0.5, "8 px unter der X-Unterkante");
        expect(caption.top >= close.bottom || caption.right <= close.left || caption.left >= close.right, "Bounding-Boxen von Beschriftung und X überschneiden sich nicht").toBe(true);
        expect(caption.bottom, "Beschriftung nicht unter dem Medium").toBeLessThanOrEqual(image.bottom + 0.5);
        expectNear(caption.bottom, image.bottom, 0.5, "lange Beschriftung füllt bis zur Medium-Unterkante");
        expect(await captionLocator.evaluate((element) => element.scrollHeight > element.clientHeight), "längerer Text scrollt").toBe(true);
    });

    test("Block endet links vom X (4:3-Medium mit langer Beschriftung): kein Versatz, die Beschriftung bleibt oben bündig mit dem Medium", async ({ page }) => {
        await openSyntheticGallery(page, [{ format: "image", src: svgImage(1200, 900, "#33c"), width: 1200, height: 900, caption: veryLongCaption }]);

        const image = await rectOf(slides(page).first().locator(".lightbox-media img"));
        const captionLocator = slides(page).first().locator(".lightbox-caption");
        const caption = await rectOf(captionLocator);
        const close = await rectOf(closeButton(page));

        expect(caption.right, "Beschriftung endet links vom X").toBeLessThan(close.left);
        expect(image.top, "Medium beginnt höher als die X-Unterkante + 8 px").toBeLessThan(close.bottom + 8);
        expectNear(caption.top, image.top, 0.5, "Oberkante der Beschriftung = Oberkante des Mediums");
        expectNear(caption.bottom, image.bottom, 0.5, "lange Beschriftung füllt bis zur Medium-Unterkante");
    });

    test("Medium mit Oberkante unter X-Unterkante + 8 px: die Beschriftung bleibt oben bündig mit dem Medium", async ({ page }) => {
        await openSyntheticGallery(page, [{ format: "image", src: svgImage(300, 169, "#3c3"), width: 300, height: 169, caption: veryLongCaption }]);

        const image = await rectOf(slides(page).first().locator(".lightbox-media img"));
        const captionLocator = slides(page).first().locator(".lightbox-caption");
        const caption = await rectOf(captionLocator);
        const close = await rectOf(closeButton(page));

        expect(image.top, "Medium beginnt tiefer als die X-Unterkante + 8 px").toBeGreaterThan(close.bottom + 8);
        expectNear(caption.top, image.top, 0.5, "Oberkante der Beschriftung = Oberkante des Mediums");
        expect(caption.height, "Beschriftung höchstens so hoch wie das Medium").toBeLessThanOrEqual(image.height + 0.5);
        expect(await captionLocator.evaluate((element) => element.scrollHeight > element.clientHeight), "längerer Text scrollt").toBe(true);
    });
});

test.describe("Galerie mobil (Hochformat): Medienmitte", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("Alle Medien teilen dieselbe senkrechte Mitte, unabhängig von Beschriftung und Seitenverhältnis", async ({ page }) => {
        await openSyntheticGallery(page, [
            { ...syntheticWide, caption: longCaption },
            { ...syntheticWide, caption: "Kurz" },
            { ...syntheticWide, caption: "" },
            { format: "image", src: svgImage(900, 1200, "#33c"), width: 900, height: 1200, caption: "Hoch" },
            { format: "image", src: svgImage(600, 2000, "#3c3"), width: 600, height: 2000, caption: longCaption }
        ]);

        const expectedMiddle = (galleryTopMargin + 844 - galleryBottomZone) / 2;
        const middles = await slides(page).evaluateAll((items) => items.map((item) => {
            const media = item.querySelector(".lightbox-media")!.getBoundingClientRect();

            return media.top + media.height / 2;
        }));

        middles.forEach((middle, index) => expectNear(middle, expectedMiddle, 1, `Slide ${index}: Mitte des Mediums`));
    });

    test("Lange Beschriftung nutzt den Platz unter dem Medium, scrollt darin und endet über der Segmentleiste", async ({ page }) => {
        await openSyntheticGallery(page, [{ ...syntheticWide, caption: `${longCaption} ${longCaption} ${longCaption} ${longCaption} ${longCaption} ${longCaption}` }]);

        const captionLocator = slides(page).first().locator(".lightbox-caption");
        const caption = await rectOf(captionLocator);
        const image = await rectOf(slides(page).first().locator(".lightbox-media img"));

        expectNear(caption.top - image.bottom, 10, 0.5, "10 px Abstand zum Medium");
        expect(caption.bottom, "Beschriftung endet innerhalb von --available-height").toBeLessThanOrEqual(844 - galleryBottomZone + 0.5);
        expect(await captionLocator.evaluate((element) => element.scrollHeight > element.clientHeight), "längerer Text scrollt").toBe(true);
    });
});

test.describe("Galerie mobil (Querformat): Slide ohne Beschriftung", () => {
    test.use({ viewport: { width: 844, height: 390 } });

    test("Das Medium ohne Beschriftung steht horizontal mittig, ohne Beschriftungsspalte, mit 10 px Lücke zu den Nachbarn; mit Beschriftung ist der Block mittig", async ({ page }) => {
        await openSyntheticGallery(page, [
            { ...syntheticWide, caption: "Mit" },
            { ...syntheticWide, caption: "   " },
            { ...syntheticWide, caption: "Auch mit" }
        ]);

        await expect(slides(page).nth(0)).toHaveClass(/has-caption/);
        await expect(slides(page).nth(1)).not.toHaveClass(/has-caption/);

        await scrollTrackToSlide(page, 1);
        await expectActiveSlide(page, 1);

        await expect(async () => {
            const slide = await rectOf(slides(page).nth(1));
            const image = await rectOf(slides(page).nth(1).locator(".lightbox-media img"));
            const previous = await rectOf(slides(page).nth(0));
            const next = await rectOf(slides(page).nth(2));

            expectNear(image.left + image.width / 2, 844 / 2, 1, "Medium horizontal mittig");
            expectNear(slide.width, image.width, 0.5, "Slide so breit wie das Medium");
            expectNear(slide.left - previous.right, 10, 0.5, "Lücke zum Vorgänger");
            expectNear(next.left - slide.right, 10, 0.5, "Lücke zum Nachfolger");
        }).toPass();

        await scrollTrackToSlide(page, 0);
        await expectActiveSlide(page, 0);

        await expect(async () => {
            const image = await rectOf(slides(page).nth(0).locator(".lightbox-media img"));
            const caption = await rectOf(slides(page).nth(0).locator(".lightbox-caption"));

            expectNear((image.left + caption.right) / 2, 844 / 2, 1, "Block aus Medium und Beschriftung mittig");
        }).toPass();
    });

    test("Ohne Beschriftung darf das Medium die volle Höhe und bis zu 94 vw Breite nutzen", async ({ page }) => {
        await openSyntheticGallery(page, [{ ...syntheticWide, caption: "" }, syntheticWide]);

        const image = await rectOf(slides(page).first().locator(".lightbox-media img"));
        const withCaption = await rectOf(slides(page).nth(1).locator(".lightbox-media img"));

        expect(image.width, "nicht schmaler als mit Beschriftung").toBeGreaterThanOrEqual(withCaption.width - 0.5);
        expect(image.width, "höchstens 94 vw").toBeLessThanOrEqual(844 * 0.94 + 0.5);
    });
});

const mobileViewports = [
    ["375×667 Hochformat", { width: 375, height: 667 }],
    ["390×844 Hochformat", { width: 390, height: 844 }],
    ["844×390 Querformat", { width: 844, height: 390 }]
] as const;

for (const [name, viewport] of [["Desktop 1440×900", { width: 1440, height: 900 }], ...mobileViewports] as const) {
    const isMobile = viewport.width < 1000;

    test.describe(`Galerie: Pfeile als Glas-Kästen (${name})`, () => {
        test.use({ viewport });

        test(isMobile
            ? "Mobil: Kästen in der Segmentzeile, bündig am Rand und am unteren Viewport-Rand, 44 px breit, Oberkante 16 px über der Leistenmitte, Icon mittig zur Leiste, Touch-Ziel = Kasten (mind. 44 px hoch), Glas-Hintergrund, Icon 20 px"
            : "Kästen am Viewport-Rand, vertikal mittig, so hoch wie die Row-Header, mit Glas-Hintergrund, Icon 32 px", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(3));
            await scrollTrackToSlide(page, 1);
            await expectActiveSlide(page, 1);

            const rowHeight = await page.evaluate(() => {
                const probe = Object.assign(document.createElement("div"), { style: "position:absolute;height:var(--row-height)" });
                document.body.appendChild(probe);
                const height = probe.getBoundingClientRect().height;
                probe.remove();

                return height;
            });
            const glass = await page.evaluate(() => {
                const style = getComputedStyle(document.querySelector(".row-title__glass")!, "::before");

                return { backgroundColor: style.backgroundColor, backdropFilter: style.backdropFilter };
            });
            const bar = await rectOf(segmentBar(page));
            const expectedMiddle = isMobile ? (bar.top + bar.bottom) / 2 : viewport.height / 2;

            for (const [arrow, side] of [[previousArrow(page), "previous"], [nextArrow(page), "next"]] as const) {
                const box = await rectOf(arrow);
                const icon = await rectOf(arrow.locator("svg"));
                const style = await arrow.evaluate((element) => {
                    const { backgroundColor, backdropFilter, borderRadius } = getComputedStyle(element);

                    return { backgroundColor, backdropFilter, borderRadius };
                });

                expectNear(box.height, isMobile ? viewport.height - (expectedMiddle - 16) : rowHeight, 0.5, `${side}: Höhe`);
                expectNear(box.width, isMobile ? 44 : 56, 0.5, `${side}: Breite`);
                expectNear(icon.width, isMobile ? 20 : 32, 0.5, `${side}: Icon`);
                if (isMobile) {
                    expectNear(box.top, expectedMiddle - 16, 1, `${side}: Oberkante 16 px über der Leistenmitte`);
                    expectNear(box.bottom, viewport.height, 0.5, `${side}: Unterkante = Viewport-Unterkante`);
                    expectNear((icon.top + icon.bottom) / 2, expectedMiddle, 1, `${side}: Icon vertikal mittig zur Segmentleiste`);
                } else {
                    expectNear((box.top + box.bottom) / 2, expectedMiddle, 1, `${side}: vertikal mittig`);
                }
                expectNear(side === "previous" ? box.left : viewport.width - box.right, 0, 0.5, `${side}: bündig am Viewport-Rand`);
                expect(icon.left, `${side}: Icon im Viewport`).toBeGreaterThanOrEqual(0);
                expect(icon.right, `${side}: Icon im Viewport`).toBeLessThanOrEqual(viewport.width);
                expectNear((icon.left + icon.right) / 2, (box.left + box.right) / 2, 0.5, `${side}: Icon mittig im Kasten (ohne Einschnitt)`);
                expect(style.backgroundColor, `${side}: Glas-Hintergrund`).toBe(glass.backgroundColor);
                expect(style.backdropFilter, `${side}: Glas-Unschärfe`).toBe(glass.backdropFilter);
                expect(style.backdropFilter, `${side}: Unschärfe gesetzt`).not.toBe("none");
                expect(style.borderRadius, `${side}: keine Rundung`).toBe("0px");

                if (isMobile) {
                    const centerX = box.left + box.width / 2;
                    const hit = (y: number) => arrow.evaluate((element, [x, hitY]) => document.elementFromPoint(x, hitY) === element, [centerX, y]);

                    expect(box.height, `${side}: Kasten niedriger als 44 px, die Erweiterung hebt das Touch-Ziel an`).toBeLessThan(44);
                    expect(await hit(box.bottom - 1), `${side}: Touch-Ziel reicht bis zum unteren Rand`).toBe(true);
                    expect(await hit(box.top - 1), `${side}: Touch-Ziel reicht über den Kasten hinaus nach oben`).toBe(true);
                    expect(await hit(box.bottom - 44 - 1), `${side}: Touch-Ziel endet bei 44 px`).toBe(false);
                }
            }
        });
    });
}

for (const [name, viewport] of mobileViewports) {
    test.describe(`Galerie mobil: Segmentleiste zwischen den Pfeilen (${name})`, () => {
        test.use({ viewport });

        for (const count of [6, 10, 20]) {
            test(`${count} Segmente: mittig, im Viewport, höchstens 22 px, 8 px Luft zu den Pfeilen, mindestens 8 px zwischen Medium bzw. Beschriftung und Pfeil-Touch-Ziel`, async ({ page }) => {
                await openSyntheticGallery(page, syntheticMedia(count).map((media) => ({ ...media, caption: longCaption })));
                await scrollTrackToSlide(page, 1);
                await expectActiveSlide(page, 1);

                const segmentRects = await page.locator(".lightbox-segment").evaluateAll((items) => items.map((item) => item.getBoundingClientRect()).map(({ left, right, top, width }) => ({ left, right, top, width })));
                const first = segmentRects[0];
                const last = segmentRects[segmentRects.length - 1];

                expectNear((first.left + last.right) / 2, viewport.width / 2, 1, "Leiste mittig");
                const previousBox = await rectOf(previousArrow(page));
                const nextBox = await rectOf(nextArrow(page));

                expect(first.left - previousBox.right, "8 px Luft zum vorderen Pfeil").toBeGreaterThanOrEqual(8 - 0.5);
                expect(nextBox.left - last.right, "8 px Luft zum hinteren Pfeil").toBeGreaterThanOrEqual(8 - 0.5);
                expect(first.width, "Segmentbreite höchstens 22 px").toBeLessThanOrEqual(22 + 0.01);
                expect(first.width, "Segmentbreite mindestens 4 px").toBeGreaterThanOrEqual(4 - 0.01);
                if (count === 6) expectNear(first.width, 22, 0.01, "bei 6 Segmenten bleibt es bei 22 px");
                if (count === 20 && viewport.width < 500) expect(first.width, "bei 20 Segmenten im Hochformat schmaler als 22 px").toBeLessThan(22);

                const slide = slides(page).nth(1);
                const image = await rectOf(slide.locator(".lightbox-media img"));
                const caption = await rectOf(slide.locator(".lightbox-caption"));

                const touchTargetTop = Math.min(previousBox.top, viewport.height - 44);

                expect(touchTargetTop - Math.max(image.bottom, caption.bottom), "Abstand Pfeil-Touch-Ziel zu Medium und Beschriftung").toBeGreaterThanOrEqual(8 - 0.5);
            });
        }
    });
}

for (const [name, viewport] of [["Desktop 1440×900", { width: 1440, height: 900 }], ...mobileViewports] as const) {
    test.describe(`Galerie: Schließen-Button als Glas-Kasten (${name})`, () => {
        test.use({ viewport });

        test("X bündig in der Ecke oben rechts, sichtbar 44×44 px, Touch-Ziel = Kasten, eckig, Icon 20 px mit 12 px Abstand oben und rechts, Glas wie die Pfeile; Zoom-Hinweis mit Glas", async ({ page }) => {
            await openSyntheticGallery(page, syntheticMedia(2));

            const close = await rectOf(closeButton(page));
            const icon = await rectOf(closeButton(page).locator("svg"));
            const glassOf = (locator: ReturnType<typeof closeButton>) => locator.evaluate((element) => {
                const { backgroundColor, backdropFilter, borderRadius } = getComputedStyle(element);

                return { backgroundColor, backdropFilter, borderRadius };
            });
            const closeStyle = await glassOf(closeButton(page));
            const arrowStyle = await glassOf(nextArrow(page));
            const hint = await slides(page).first().locator(".lightbox-zoom-hint").evaluate((element) => {
                const { backgroundColor, backdropFilter, borderRadius, width, height } = getComputedStyle(element);

                return { backgroundColor, backdropFilter, borderRadius, width: parseFloat(width), height: parseFloat(height), iconWidth: element.querySelector("svg")!.getBoundingClientRect().width };
            });

            expectNear(close.width, 44, 0.5, "Breite");
            expectNear(close.height, 44, 0.5, "Höhe");
            expectNear(close.top, 0, 0.5, "bündig am oberen Viewport-Rand");
            expectNear(icon.top, 12, 0.5, "Icon 12 px vom oberen Rand");
            expectNear(viewport.width - close.right, 0, 0.5, "bündig am rechten Viewport-Rand");
            expectNear(icon.width, 20, 0.5, "Icon");
            expectNear(viewport.width - icon.right, 12, 0.5, "Icon 12 px vom rechten Viewport-Rand");
            expectNear(icon.left + icon.width / 2, close.left + close.width / 2, 0.5, "Icon waagerecht mittig im Kasten");
            expectNear(icon.top + icon.height / 2, close.top + close.height / 2, 0.5, "Icon senkrecht mittig im Kasten");
            expect(await closeButton(page).evaluate((element) => {
                const { right, width, paddingRight } = getComputedStyle(element);

                return { right, width, paddingRight };
            }), "kein Bezug auf safe-area-inset-right").toEqual({ right: "0px", width: "44px", paddingRight: "0px" });
            expect(closeStyle.borderRadius, "X ohne Rundung").toBe("0px");
            expect(closeStyle.backgroundColor, "Glas-Hintergrund wie die Pfeile").toBe(arrowStyle.backgroundColor);
            expect(closeStyle.backdropFilter, "Glas-Unschärfe wie die Pfeile").toBe(arrowStyle.backdropFilter);
            expect(closeStyle.backdropFilter, "Unschärfe gesetzt").not.toBe("none");

            const centerX = close.left + close.width / 2;
            const centerY = close.top + close.height / 2;
            const hit = (y: number) => closeButton(page).evaluate((element, [x, hitY]) => document.elementFromPoint(x, hitY) === element, [centerX, y]);

            expect(await hit(centerY - 21), "Touch-Ziel reicht 21 px nach oben").toBe(true);
            expect(await hit(centerY + 21), "Touch-Ziel reicht 21 px nach unten").toBe(true);
            expect(await hit(centerY + 23), "Touch-Ziel endet mit dem Kasten bei 44 px").toBe(false);

            expectNear(hint.width, 32, 0.5, "Zoom-Hinweis Breite");
            expectNear(hint.height, 32, 0.5, "Zoom-Hinweis Höhe");
            expectNear(hint.iconWidth, 20, 0.5, "Zoom-Hinweis Icon");
            expect(hint.borderRadius, "Zoom-Hinweis ohne Rundung").toBe("0px");
            expect(hint.backgroundColor, "Zoom-Hinweis: Glas-Hintergrund wie die Pfeile").toBe(arrowStyle.backgroundColor);
            expect(hint.backdropFilter, "Zoom-Hinweis: Glas-Unschärfe wie die Pfeile").toBe(arrowStyle.backdropFilter);
            expect(hint.backdropFilter, "Zoom-Hinweis: Unschärfe gesetzt").not.toBe("none");
        });
    });
}

for (const [name, viewport] of [["Desktop 1440×900", { width: 1440, height: 900 }], ...mobileViewports] as const) {
    test.describe(`Galerie: Zoom-Hinweis auf dem Bild (${name})`, () => {
        test.use({ viewport });

        for (const [shape, width, height] of [["Querformat", 1600, 900], ["Hochformat", 900, 1600]] as const) {
            test(`${shape}-Bild: Hinweis liegt in der Bildfläche, 8 px von der unteren rechten Ecke`, async ({ page }) => {
                await openSyntheticGallery(page, [{ format: "image", src: svgImage(width, height, "#c33"), width, height, caption: "Bild" }]);

                const image = await rectOf(slides(page).first().locator(".lightbox-media img"));
                const media = await rectOf(slides(page).first().locator(".lightbox-media"));
                const hint = await rectOf(slides(page).first().locator(".lightbox-zoom-hint"));

                expectNear(media.width, image.width, 0.5, "Medienbox so breit wie das Bild");
                expectNear(media.height, image.height, 0.5, "Medienbox so hoch wie das Bild");
                expectNear(image.right - hint.right, 8, 0.5, "8 px vom rechten Bildrand");
                expectNear(image.bottom - hint.bottom, 8, 0.5, "8 px vom unteren Bildrand");
                expect(hint.left).toBeGreaterThanOrEqual(image.left);
                expect(hint.top).toBeGreaterThanOrEqual(image.top);
            });
        }
    });
}
