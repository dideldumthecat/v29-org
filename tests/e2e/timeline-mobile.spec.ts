import { type Page } from "@playwright/test";
import { expect, test, band, controls, section, container, lengthOf, rectOf, expectNear, waitForScrollSettled, scrollPageTo, scrollContainerTo, openTimeline, scrollToSectionOffset, expectScrollLeftNear, lightbox } from "./helpers";

test.describe("Mobile-Timeline", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("Maße: Monatsbreite 200, keine Titelspalte, Titelleiste 26 + Spur 240 = Zeilenbox 266", async ({ page }) => {
        await openTimeline(page);

        expect(await lengthOf(section(page), "var(--month-width)")).toBe(200);
        expect(await lengthOf(section(page), "var(--label-width)")).toBe(0);

        const titleRects = await page.locator(".row-title").evaluateAll((titles) => titles.map((title) => title.getBoundingClientRect()).map(({ top, height, left, width }) => ({ top, height, left, width })));
        const bandBottom = (await rectOf(band(page))).bottom;
        const containerRect = await rectOf(container(page));

        expectNear(titleRects[0].top, bandBottom - (await rectOf(band(page))).top + (await rectOf(section(page))).top, 1, "erste Titelleiste unter dem Band");

        titleRects.forEach((rect, index) => {
            expect(rect.height, `Titel ${index}: Zeilenbox = Leiste + Spur`).toBe(266);
            expect(rect.left, `Titel ${index}: links`).toBe(0);
            expect(rect.width, `Titel ${index}: volle Breite`).toBe(390);

            if (index) expectNear(rect.top - titleRects[index - 1].top, 266, 0.5, `Zeilenabstand ${index}`);
        });

        expect((await rectOf(page.locator(".row-title__label").first())).height, "Titelleiste 26 px hoch").toBe(26);

        // Medien füllen die 240-px-Spur direkt unter der Titelleiste.
        const mediaRect = await page.locator(".media-cell").first().evaluate((cell) => {
            const { top, height } = cell.getBoundingClientRect();
            const row = [...cell.closest(".timeline").children].indexOf(cell.closest(".timeline-row"));

            return { top, height, row };
        });
        const firstMediaTitle = titleRects[mediaRect.row];

        expect(mediaRect.height).toBe(240);
        expectNear(mediaRect.top, firstMediaTitle.top + 26, 0.5, "Medium direkt unter der Titelleiste");
        expect(containerRect.left).toBe(0);
    });

    test("Titelleisten scrollen nicht mit, Jahreszahl klebt bei x 0, Bandlinie über volle Breite", async ({ page }) => {
        await openTimeline(page);

        await scrollToSectionOffset(page, 100);
        await scrollContainerTo(page, 0);

        const titleLeftBefore = (await rectOf(page.locator(".row-title").first())).left;

        await scrollContainerTo(page, 600);

        await expect(async () => {
            expect((await rectOf(page.locator(".row-title").first())).left, "Titelleiste verschiebt sich nicht").toBe(titleLeftBefore);

            const yearLefts = await page.locator(".year:not(.year-compressed) > span").evaluateAll((spans) => spans.map((span) => span.getBoundingClientRect().left));

            expect(yearLefts.some((left) => Math.abs(left) <= 0.5), `Jahreszahl bei x 0 (gefunden: ${yearLefts.join(", ")})`).toBe(true);
        }).toPass();

        // .is-stuck kommt asynchron vom IntersectionObserver.
        await expect(band(page)).toHaveClass(/is-stuck/);
        await expect
            .poll(() => band(page).evaluate((element) => getComputedStyle(element, "::before").backgroundSize), { message: "Trennlinie über volle Breite" })
            .toMatch(/^100% 1px/);
    });

    test("Navigation: Monat vor verschiebt um 200 px, Heute-Linie mittig", async ({ page }) => {
        await openTimeline(page);

        await page.locator("#timeline-start").click();
        await expectScrollLeftNear(page, 0, 1, "scrollLeft nach Start");
        await page.locator("#timeline-next").click();
        await expectScrollLeftNear(page, 200, 1, "scrollLeft nach einem Monat");

        await page.locator("#timeline-today").click();
        await expect
            .poll(async () => {
                const todayRect = await rectOf(page.locator(".today-line"));

                return Math.abs((todayRect.left + todayRect.right) / 2 - 195);
            })
            .toBeLessThanOrEqual(10);
    });

    test("Keine Trennlinie unter der letzten Titelleiste", async ({ page }) => {
        await openTimeline(page);

        const display = await page.locator(".row-title").last().evaluate((title) => getComputedStyle(title, "::after").display);

        expect(display).toBe("none");
    });

    test("Kein horizontaler Seitenüberlauf", async ({ page }) => {
        await openTimeline(page);

        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    });
});

const rowSnapTop = async (page: Page, rowIndex: number) =>
    (await page.evaluate((rowIndex) => document.querySelectorAll(".row-title")[rowIndex].getBoundingClientRect().top + window.scrollY, rowIndex)) -
    (await lengthOf(section(page), "var(--band-height)"));

for (const [name, viewport] of [
    ["Hochformat 390 × 844", { width: 390, height: 844 }],
    ["Querformat 844 × 390", { width: 844, height: 390 }]
] as const) {
    test.describe(`Zeilen-Einrasten (${name})`, () => {
        test.use({ viewport });

        test("Mobiles Layout greift: keine Titelspalte, Monatsbreite 200, volle Titelleisten", async ({ page }) => {
            await openTimeline(page);

            expect(await lengthOf(section(page), "var(--month-width)")).toBe(200);
            expect(await lengthOf(section(page), "var(--label-width)")).toBe(0);
            expect((await rectOf(page.locator(".row-title").first())).width).toBe(viewport.width);
        });

        test("Titeltext liegt über dem Glas und ist sichtbar", async ({ page }) => {
            await openTimeline(page);

            const rowCount = await page.locator(".row-title").count();

            for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
                await scrollPageTo(page, await rowSnapTop(page, rowIndex));

                // Das oberste Element in der Textmitte muss das Label sein, nicht das Glas darüber.
                await expect(async () => {
                    const topmost = await page.locator(".row-title__label").nth(rowIndex).evaluate((label) => {
                        const range = document.createRange();

                        range.selectNodeContents(label);

                        const { left, top, width, height } = range.getBoundingClientRect();
                        const element = document.elementFromPoint(left + width / 2, top + height / 2);

                        return element?.closest(".row-title__label") === label;
                    });

                    expect(topmost, `Titel ${rowIndex} wird vom Glas überdeckt`).toBe(true);

                    const labelRect = await rectOf(page.locator(".row-title__label").nth(rowIndex));
                    const barRect = await rectOf(page.locator(".row-title").nth(rowIndex));

                    // Auch an einer Stelle der Leiste ohne Text greift das Label, nicht Glas oder Spur.
                    const barCenterHit = await page.evaluate(
                        ({ x, y }) => document.elementFromPoint(x, y)?.closest(".row-title__label") !== null,
                        { x: viewport.width / 2, y: barRect.top + 13 }
                    );

                    expect(barCenterHit, `Titel ${rowIndex}: Leistenmitte trifft das Label`).toBe(true);
                    expect(labelRect.top, `Titel ${rowIndex} liegt in der Titelleiste (oben)`).toBeGreaterThanOrEqual(barRect.top - 0.5);
                    expect(labelRect.bottom, `Titel ${rowIndex} liegt in der Titelleiste (unten)`).toBeLessThanOrEqual(barRect.bottom + 0.5);
                }).toPass();
            }
        });

        test("Titelleiste klebt unter dem Band, solange ihre Zeile teilweise sichtbar ist", async ({ page }) => {
            await openTimeline(page);
            // Das Einrasten würde die halb ausgeschobene Position sofort korrigieren.
            await page.addStyleTag({ content: "html { scroll-snap-type: none !important; }" });

            const bandHeight = await lengthOf(section(page), "var(--band-height)");
            const rowPitch = (await lengthOf(section(page), "var(--title-bar-height)")) + (await lengthOf(section(page), "var(--row-height)"));
            const rowIndex = 2;

            await scrollPageTo(page, (await rowSnapTop(page, rowIndex)) + rowPitch / 2);

            await expect(async () => {
                const rowRect = await rectOf(page.locator(".row-title").nth(rowIndex));
                const labelRect = await rectOf(page.locator(".row-title__label").nth(rowIndex));
                const previousLabelRect = await rectOf(page.locator(".row-title__label").nth(rowIndex - 1));

                expect(rowRect.top, "Zeile ist halb oben ausgeschoben").toBeLessThan(bandHeight - rowPitch / 4);
                expectNear(labelRect.top, bandHeight, 1, "Leiste klebt unter dem Band");
                expect(previousLabelRect.bottom, "Leiste der Vorgängerzeile ist ausgeschoben").toBeLessThanOrEqual(bandHeight + 1);

                const topmostIsLabel = await page.evaluate(
                    ({ x, y }) => document.elementFromPoint(x, y)?.closest(".row-title__label") !== null,
                    { x: viewport.width / 2, y: labelRect.top + labelRect.height / 2 }
                );

                expect(topmostIsLabel, "Label ist an der geklebten Stelle sichtbar").toBe(true);
            }).toPass();
        });

        test("Medien in der Spur bleiben antippbar, auch direkt unter der Titelleiste", async ({ page }) => {
            await openTimeline(page);

            const cell = page.locator(".media-cell").first();
            const rowIndex = await cell.evaluate((element) => [...element.closest(".timeline")!.children].indexOf(element.closest(".timeline-row")!));

            await scrollPageTo(page, await rowSnapTop(page, rowIndex));
            await cell.evaluate((element) => {
                const scroller = element.closest(".timeline-container")!;

                scroller.scrollLeft = (element as HTMLElement).offsetLeft - (scroller.clientWidth - (element as HTMLElement).offsetWidth) / 2;
            });
            await waitForScrollSettled(page);

            await cell.click({ position: { x: 20, y: 8 } });
            await expect(page.locator("#lightbox")).toBeVisible();
        });

        test("Zeile rastet mit ihrer Titelleiste unter dem Band ein", async ({ page }) => {
            await openTimeline(page);

            const bandHeight = await lengthOf(section(page), "var(--band-height)");
            // Proximity: ein Stück oberhalb der Zeile loslassen, innerhalb eines Drittels des Viewports.
            const nearby = viewport.height / 8;

            for (const rowIndex of [0, 2, 4]) {
                await scrollPageTo(page, (await rowSnapTop(page, rowIndex)) + nearby);

                await expect(async () => {
                    expectNear((await rectOf(page.locator(".row-title").nth(rowIndex))).top, bandHeight, 1, `Titelleiste ${rowIndex} unter dem Band`);
                    await expect(band(page)).toHaveClass(/is-stuck/);
                }).toPass();
            }
        });

        test("Hero und Footer scrollen frei", async ({ page }) => {
            await openTimeline(page);

            const heroPosition = Math.min(40, (await rowSnapTop(page, 0)) / 4);

            await scrollPageTo(page, heroPosition);
            expect(await page.evaluate(() => window.scrollY), "Hero: keine Anziehung der ersten Zeile").toBe(heroPosition);

            const maximum = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);

            await scrollPageTo(page, maximum);
            expectNear(await page.evaluate(() => window.scrollY), maximum, 1, "Footer: Seitenende erreichbar");
        });

        test("Start und Heute landen auf der ersten Zeile, ohne dass das Einrasten dagegen arbeitet", async ({ page }) => {
            await openTimeline(page);

            const firstRowTop = await rowSnapTop(page, 0);

            for (const button of ["#timeline-start", "#timeline-today"]) {
                await scrollPageTo(page, (await rowSnapTop(page, 4)) + viewport.height / 8);
                await page.locator(button).evaluate((element) => (element as HTMLButtonElement).click());
                await waitForScrollSettled(page);

                expectNear(await page.evaluate(() => window.scrollY), firstRowTop, 1, `scrollY nach ${button}`);
            }
        });
    });
}

test.describe("Querformat: Zeilenhöhe, Controls, Safe Areas", () => {
    // Spurhöhe = Viewport − Band − Titelleiste − Controls-Bereich, mindestens 160 px.
    async function expectLaneFillsScreen(page: Page, viewportHeight: number) {
        await openTimeline(page);

        const bandHeight = await lengthOf(section(page), "var(--band-height)");
        const titleBarHeight = await lengthOf(section(page), "var(--title-bar-height)");
        const bottomOffset = await lengthOf(section(page), "var(--controls-bottom)");
        const controlsHeight = (await rectOf(controls(page))).height;
        const expectedLane = Math.max(160, viewportHeight - bandHeight - titleBarHeight - bottomOffset - controlsHeight);
        // Unter der Mindesthöhe reicht der Platz nicht, dann ragt die Spur unter die Controls.
        const laneFitsAboveControls = expectedLane > 160;

        expect(await lengthOf(section(page), "var(--row-height)"), "Spurhöhe nach Formel").toBeCloseTo(expectedLane, 0);
        expect(bottomOffset, "Controls 12 px über dem Rand").toBe(12);

        for (const rowIndex of [0, 1]) {
            await scrollPageTo(page, await rowSnapTop(page, rowIndex));

            await expect(async () => {
                const titleRect = await rectOf(page.locator(".row-title").nth(rowIndex));
                const controlsRect = await rectOf(controls(page));

                expectNear(titleRect.top, bandHeight, 1, `Titelleiste ${rowIndex} unter dem Band`);
                expectNear(titleRect.height, titleBarHeight + expectedLane, 1, `Zeilenbox ${rowIndex}`);
                expectNear(viewportHeight - controlsRect.bottom, 12, 1, "Controls-Abstand zum unteren Rand");

                if (laneFitsAboveControls) {
                    expectNear(titleRect.bottom, controlsRect.top, 1, "Zeile füllt den Bereich bis zu den Controls");
                }
            }).toPass();
        }
    }

    test.describe("844 × 390", () => {
        test.use({ viewport: { width: 844, height: 390 } });

        test("Eine Zeile füllt den Bereich unter dem Band, Controls überdecken die Spur nicht", async ({ page }) => {
            await expectLaneFillsScreen(page, 390);
        });
    });

    test.describe("Niedriger Viewport 640 × 280: Mindesthöhe 160 px", () => {
        test.use({ viewport: { width: 640, height: 280 } });

        test("Spur bleibt bei 160 px", async ({ page }) => {
            await expectLaneFillsScreen(page, 280);
            expect(await lengthOf(section(page), "var(--row-height)")).toBe(160);
        });
    });

    test.describe("Hochformat 390 × 844 unverändert", () => {
        test.use({ viewport: { width: 390, height: 844 } });

        test("Spur 240 px, Controls 1.5 rem über dem Rand", async ({ page }) => {
            await openTimeline(page);

            expect(await lengthOf(section(page), "var(--row-height)")).toBe(240);
            expect(await lengthOf(section(page), "var(--controls-bottom)")).toBe(24);
            expectNear(844 - (await rectOf(controls(page))).bottom, 24, 1, "Controls-Abstand zum unteren Rand");
        });
    });

    test.describe("Safe Areas (Notch links/rechts, Home-Indikator unten)", () => {
        test.skip(({ browserName }) => browserName !== "chromium", "Safe-Area-Emulation per CDP nur in Chromium");
        test.use({ viewport: { width: 844, height: 390 } });

        test("Titelleisten, Jahreszahl und Controls halten Abstand zu den Rändern", async ({ page }) => {
            const client = await page.context().newCDPSession(page);

            await client.send("Emulation.setSafeAreaInsetsOverride", { insets: { left: 47, right: 47, top: 0, bottom: 21 } });
            await openTimeline(page);

            await scrollToSectionOffset(page, 100);
            await scrollContainerTo(page, 600);

            await expect(async () => {
                const label = await page.locator(".row-title__label").first().evaluate((element) => {
                    const range = document.createRange();

                    range.selectNodeContents(element);

                    const { left, right } = range.getBoundingClientRect();

                    return { left, right };
                });

                expect(label.left, "Titeltext hinter dem linken Inset").toBeGreaterThanOrEqual(12 + 47 - 0.5);
                expect(label.right, "Titeltext vor dem rechten Inset").toBeLessThanOrEqual(844 - 12 - 47 + 0.5);

                const yearLefts = await page.locator(".year:not(.year-compressed) > span").evaluateAll((spans) => spans.map((span) => span.getBoundingClientRect().left));

                expect(yearLefts.some((left) => Math.abs(left - 47) <= 0.5), `Jahreszahl bei x 47 (gefunden: ${yearLefts.join(", ")})`).toBe(true);

                const monthLefts = await page.locator(".header > span").evaluateAll((spans) => spans.map((span) => span.getBoundingClientRect().left));

                expect(monthLefts.some((left) => Math.abs(left - 47) <= 0.5), `Monatsname bei x 47 (gefunden: ${monthLefts.join(", ")})`).toBe(true);
                expectNear(390 - (await rectOf(controls(page))).bottom, 12 + 21, 1, "Controls über dem Home-Indikator");
            }).toPass();
        });
    });
});

test.describe("Schriftgröße der Timeline-Texte (390 × 844)", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    // Headless WebKit bläht keinen Text auf wie iOS Safari. Der Test fängt Schriftgrößen aus dem Editor ab und prüft, dass
    // die Aufblähung per text-size-adjust abgeschaltet ist, soweit der Browser den Wert meldet.
    test("Alle Milestone- und Perioden-Texte haben dieselbe Schriftgröße, Textaufblähung ist aus", async ({ page, browserName }) => {
        await openTimeline(page);

        const result = await page.evaluate(() => {
            const elements = document.querySelectorAll(".cell.milestone, .cell.period, .cell.milestone p, .cell.period p, .cell-text, .cell-text p");
            const sizes = new Set([...elements].map((element) => getComputedStyle(element).fontSize));
            const rootStyle = getComputedStyle(document.documentElement);

            return {
                count: elements.length,
                sizes: [...sizes],
                textSizeAdjust: rootStyle.getPropertyValue("-webkit-text-size-adjust") || rootStyle.getPropertyValue("text-size-adjust")
            };
        });

        expect(result.count, "Texte gefunden").toBeGreaterThan(0);
        expect(result.sizes, "eine einzige Schriftgröße").toHaveLength(1);

        // Nur Chromium meldet den gesetzten Wert; Firefox (Desktop) liefert immer "auto", das Playwright-WebKit kennt die Eigenschaft nicht.
        if (browserName === "chromium") expect(result.textSizeAdjust).toBe("100%");
    });
});
