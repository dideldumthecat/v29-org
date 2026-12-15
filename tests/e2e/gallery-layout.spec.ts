import { expect, test, rectOf, expectNear, waitForScrollSettled, openTimeline, holdThumbnails, lightbox, slides, segmentBar, activeSlideIndex, openGallery, expectActiveSlideCentered, scrollTrackToSlide, expectActiveSlide, expectBarFixed, galleryTopMargin, galleryBottomZone, svgImage, longCaption, openSyntheticGallery, syntheticWide, closeButton } from "./helpers";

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

    test("Seiten-Slide: iframe in voller Inhaltsbreite, vertikales Scrollen wechselt die Slide nicht", async ({ page }) => {
        await openGallery(page, ["pageWithIframe", "image"]);

        const widths = await page.evaluate(() => {
            const content = document.querySelector(".lightbox-item.is-page .lightbox-content")!;
            const style = getComputedStyle(content);

            return {
                slide: document.querySelector(".lightbox-item.is-page")!.getBoundingClientRect().width,
                contentBox: content.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
                iframe: content.querySelector("iframe")!.getBoundingClientRect().width
            };
        });

        expectNear(widths.slide, 390 * 0.85, 1, "Seiten-Slide wie Medien-Slide");
        expectNear(widths.iframe, widths.contentBox, 0.5, "iframe-Breite = Inhaltsbreite");

        const trackLeftBefore = await page.evaluate(() => document.getElementById("lightbox-track")!.scrollLeft);

        const barBefore = await rectOf(segmentBar(page));

        await page.mouse.move(195, 400);
        await page.mouse.wheel(0, 500);
        await expect.poll(() => page.evaluate(() => document.getElementById("lightbox")!.scrollTop), { message: "Lightbox scrollt vertikal" }).toBeGreaterThan(0);

        expect(await rectOf(segmentBar(page)), "Leiste bleibt beim Scrollen der Seiten-Slide stehen").toEqual(barBefore);

        expect(await page.evaluate(() => document.getElementById("lightbox-track")!.scrollLeft), "Track scrollt nicht seitwärts").toBe(trackLeftBefore);
        expect(await activeSlideIndex(page)).toBe(0);
    });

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

    test("Ein 16:9-Bild ist mindestens 320 px hoch, die Beschriftungsspalte mindestens 12 em breit, der Block mittig", async ({ page }) => {
        await openSyntheticGallery(page);

        await expect(async () => {
            const slide = slides(page).first();
            const image = await rectOf(slide.locator(".lightbox-media img"));
            const caption = await rectOf(slide.locator(".lightbox-caption"));
            const slideRect = await rectOf(slide);
            const blockTop = Math.min(image.top, caption.top);
            const blockBottom = Math.max(image.bottom, caption.bottom);

            expect(image.height, "Bildhöhe").toBeGreaterThanOrEqual(320);
            expect(caption.width, "Beschriftungsspalte mindestens 12 em").toBeGreaterThanOrEqual(12 * 16 - 0.5);
            expect(caption.left, "Beschriftung rechts vom Bild").toBeGreaterThanOrEqual(image.right);
            expectNear((caption.top + caption.bottom) / 2, (image.top + image.bottom) / 2, 1, "Beschriftung senkrecht mittig zum Bild");
            expectNear(blockTop - galleryTopMargin, 390 - galleryBottomZone - blockBottom, 2, "Block senkrecht mittig");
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
            expectNear(image.top - galleryTopMargin, 844 - galleryBottomZone - caption.bottom, 2, "Block senkrecht mittig");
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
            expectNear(image.top - galleryTopMargin, 844 - galleryBottomZone - caption.bottom, 2, "Block senkrecht mittig");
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
for (const [name, viewport, areaTop, areaBottomInset] of [
    ["mobil", { width: 390, height: 844 }, galleryTopMargin, galleryBottomZone],
    ["Desktop", { width: 1440, height: 900 }, 0, 0]
] as const) {
    test.describe(`Galerie: senkrechte Ausrichtung (${name})`, () => {
        test.use({ viewport });

        test("Medien-Slide mittig, Seiten-Slide oben, Wechsel aus gescrollter Seite zurück nach oben", async ({ page }) => {
            await openGallery(page, ["image", "pageWithIframe"]);
            await expectActiveSlide(page, 0);

            const mediaBlock = () =>
                slides(page).nth(0).evaluate((item) => ({
                    top: item.querySelector(".lightbox-media")!.getBoundingClientRect().top,
                    bottom: item.querySelector(".lightbox-caption")!.getBoundingClientRect().bottom
                }));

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

test.describe("Galerie mobil (Querformat): Beschriftung und X", () => {
    test.use({ viewport: { width: 844, height: 390 } });

    test("Eine lange Beschriftung ist senkrecht zentriert und überlappt das X nicht", async ({ page }) => {
        await openSyntheticGallery(page, [{ ...syntheticWide, caption: `${longCaption} ${longCaption} ${longCaption} ${longCaption} ${longCaption}` }]);

        const caption = await rectOf(slides(page).first().locator(".lightbox-caption"));
        const close = await rectOf(closeButton(page));

        expect(caption.top, "Beschriftung unter dem X").toBeGreaterThanOrEqual(44 - 0.5);
        expect(caption.bottom, "Beschriftung hält Abstand zum unteren Rand").toBeLessThanOrEqual(390 - 44 + 0.5);
        expect(caption.right <= close.left || caption.top >= close.bottom, "Beschriftung und X überlappen nicht").toBe(true);
    });
});
