import { expect, test, type Locator, type Page, type Route } from "@playwright/test";

const band = (page: Page) => page.locator(".timeline-band");
const controls = (page: Page) => page.locator(".timeline-controls");
const section = (page: Page) => page.locator(".timeline-section");
const container = (page: Page) => page.locator(".timeline-container");

// Rechnet einen CSS-Längenausdruck (z. B. "var(--band-height)") im Kontext des Elements in Pixel um.
function lengthOf(locator: Locator, expression: string): Promise<number> {
    return locator.evaluate((element, expression) => {
        const probe = document.createElement("div");

        probe.style.cssText = `position: absolute; visibility: hidden; width: ${expression}`;
        element.appendChild(probe);

        const width = probe.getBoundingClientRect().width;

        probe.remove();

        return width;
    }, expression);
}

function rectOf(locator: Locator) {
    return locator.evaluate((element) => {
        const { top, bottom, left, right, width, height } = element.getBoundingClientRect();

        return { top, bottom, left, right, width, height };
    });
}

function expectNear(actual: number, expected: number, tolerance: number, label: string) {
    expect(Math.abs(actual - expected), `${label}: ${actual} statt ${expected} (±${tolerance})`).toBeLessThanOrEqual(tolerance);
}

const scrollPositionOf = (page: Page) =>
    page.evaluate(() =>
        [window.scrollY, document.querySelector(".timeline-container")!.scrollLeft, document.getElementById("lightbox")!.scrollTop, document.getElementById("lightbox-track")!.scrollLeft]
            .map(Math.round)
            .join(",")
    );

// Wartet, bis die Scrollposition über mehrere Abfragen unverändert bleibt. Scroll-Snapping verschiebt sie nach dem scrollTo noch.
async function waitForScrollSettled(page: Page) {
    let previous = "";
    let unchangedReads = 0;

    await expect
        .poll(
            async () => {
                const current = await scrollPositionOf(page);

                unchangedReads = current === previous ? unchangedReads + 1 : 0;
                previous = current;

                return unchangedReads;
            },
            { message: "Scrollposition kommt zur Ruhe", intervals: [50] }
        )
        .toBeGreaterThanOrEqual(3);
}

async function scrollPageTo(page: Page, top: number) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), top);
    await waitForScrollSettled(page);
}

async function scrollContainerTo(page: Page, left: number) {
    await container(page).evaluate((element, left) => element.scrollTo({ left, behavior: "instant" }), left);
    await waitForScrollSettled(page);
}

async function openTimeline(page: Page) {
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    // script.js springt nach dem load-Event zur Heute-Linie.
    await expect.poll(() => scrollLeftOf(page), { message: "Sprung zur Heute-Linie" }).toBeGreaterThan(0);
    await waitForScrollSettled(page);
}

// Scrollt so, dass die Oberkante von .timeline-section `offset` Pixel über der Viewport-Oberkante liegt.
async function scrollToSectionOffset(page: Page, offset: number) {
    const sectionTop = await page.evaluate(() => document.querySelector(".timeline-section")!.getBoundingClientRect().top + window.scrollY);

    await scrollPageTo(page, sectionTop + offset);
}

// Abstand der Oberkante des Zeilentitels zur Oberkante der Section – unabhängig von der Scrollposition.
function titleOffsetInSection(page: Page, rowIndex: number) {
    return page.evaluate((rowIndex) => {
        const title = document.querySelectorAll(".row-title")[rowIndex].getBoundingClientRect();

        return title.top - document.querySelector(".timeline-section")!.getBoundingClientRect().top;
    }, rowIndex);
}

// Scrollt so, dass die Oberkante des Zeilentitels `top` Pixel unter der Viewport-Oberkante liegt.
async function scrollTitleTo(page: Page, rowIndex: number, top: number) {
    await scrollToSectionOffset(page, (await titleOffsetInSection(page, rowIndex)) - top);
}

// Eine Zeile aus der Mitte, damit darüber und darunter genug Seite zum Scrollen bleibt.
async function middleRowIndex(page: Page) {
    return Math.floor((await page.locator(".row-title").count()) / 2);
}

const scrollLeftOf = (page: Page) => container(page).evaluate((element) => element.scrollLeft);

function expectScrollLeftNear(page: Page, expected: number, tolerance: number, label: string) {
    return expect
        .poll(async () => Math.abs((await scrollLeftOf(page)) - expected), { message: `${label}: erwartet ${expected} (±${tolerance})` })
        .toBeLessThanOrEqual(tolerance);
}

test.describe("Desktop-Timeline", () => {
    test("Ausgangsansicht: Band lose, Controls zentriert am unteren Rand", async ({ page }) => {
        await openTimeline(page);

        await expect(band(page)).not.toHaveClass(/is-stuck/);
        await expect(controls(page)).toBeVisible();

        const controlsRect = await rectOf(controls(page));
        const sectionRect = await rectOf(section(page));
        const viewportHeight = await page.evaluate(() => window.innerHeight);
        const margin = await lengthOf(section(page), "1.5rem");

        expectNear((controlsRect.left + controlsRect.right) / 2, (sectionRect.left + sectionRect.right) / 2, 2, "Controls mittig");
        expectNear(controlsRect.bottom, viewportHeight - margin, 2, "Controls-Unterkante");
    });

    test("Titelspalte: Titel fluchten mit ihrer Zeile, Breite = --label-width", async ({ page }) => {
        await openTimeline(page);

        const result = await page.evaluate(() => {
            const titles = document.querySelectorAll(".row-title");
            const rows = document.querySelectorAll(".timeline-row");
            const mismatches: string[] = [];
            let compared = 0;

            titles.forEach((title, index) => {
                const titleRect = title.getBoundingClientRect();

                rows[index].querySelectorAll(":scope > .cell").forEach((cell) => {
                    const cellRect = cell.getBoundingClientRect();

                    compared++;

                    if (Math.abs(cellRect.top - titleRect.top) > 1 || Math.abs(cellRect.bottom - titleRect.bottom) > 1) {
                        mismatches.push(
                            `Zeile ${index}: Titel ${titleRect.top}–${titleRect.bottom}, Zelle ${cellRect.top}–${cellRect.bottom}`
                        );
                    }
                });
            });

            return { titleCount: titles.length, rowCount: rows.length, compared, mismatches };
        });

        expect(result.titleCount).toBe(result.rowCount);
        expect(result.compared).toBeGreaterThan(0);
        expect(result.mismatches).toEqual([]);

        const titlesWidth = (await rectOf(page.locator(".timeline-titles"))).width;

        expectNear(titlesWidth, await lengthOf(section(page), "var(--label-width)"), 1, "Breite .timeline-titles");
    });

    test("Band klebt beim Scrollen und löst sich beim Zurückscrollen", async ({ page }) => {
        await openTimeline(page);

        await scrollToSectionOffset(page, 100);
        await expect(band(page)).toHaveClass(/is-stuck/);
        expectNear((await rectOf(band(page))).top, 0, 1, "Band-Oberkante");

        await scrollPageTo(page, 0);
        await expect(band(page)).not.toHaveClass(/is-stuck/);
    });

    test("Sticky-Label: haftet unter dem Band und verschwindet mit der Zeile", async ({ page }) => {
        await openTimeline(page);

        const rowIndex = await middleRowIndex(page);
        const label = page.locator(".row-title__label").nth(rowIndex);
        const bandHeight = await lengthOf(section(page), "var(--band-height)");
        const rowHeight = await lengthOf(section(page), "var(--row-height)");

        await scrollTitleTo(page, rowIndex, bandHeight - 40);
        await expect(async () => {
            expectNear((await rectOf(label)).top, bandHeight, 1, "Label-Oberkante bei angeschnittener Zeile");
        }).toPass();

        await scrollTitleTo(page, rowIndex, bandHeight - 20 - rowHeight);
        await expect(async () => {
            const bandRect = await rectOf(band(page));
            const labelRect = await rectOf(label);

            expect(labelRect.bottom, "Label-Unterkante liegt über der Bandunterkante").toBeLessThanOrEqual(bandRect.bottom + 1);
        }).toPass();
    });

    test("Titel-Glas: Streifen setzt an der Bandunterkante an", async ({ page }) => {
        // ::before ist nicht per getBoundingClientRect messbar. Geprüft werden stattdessen die Eigenschaften, die seine
        // Position bestimmen (sticky, top, Höhe, negativer Rand, Clip am Container), und dass der Container das Band schneidet.
        await openTimeline(page);

        const rowIndex = await middleRowIndex(page);
        const glass = page.locator(".row-title__glass").nth(rowIndex);
        const bandHeight = await lengthOf(section(page), "var(--band-height)");
        const rowHeight = await lengthOf(section(page), "var(--row-height)");

        await scrollTitleTo(page, rowIndex, bandHeight - 40);

        const strip = await glass.evaluate((element) => {
            const style = getComputedStyle(element, "::before");

            return {
                position: style.position,
                top: parseFloat(style.top),
                height: parseFloat(style.height),
                marginBottom: parseFloat(style.marginBottom),
                containerOverflowX: getComputedStyle(element).overflowX,
                containerOverflowY: getComputedStyle(element).overflowY
            };
        });
        const glassRect = await rectOf(glass);
        const bandBottom = (await rectOf(band(page))).bottom;

        expect(strip.position).toBe("sticky");
        expectNear(strip.top, bandHeight, 1, "Sticky-Offset des Streifens");
        expectNear(strip.height, rowHeight, 1, "Streifenhöhe");
        expectNear(strip.marginBottom, -rowHeight, 1, "Negativer Rand des Streifens");
        expect([strip.containerOverflowX, strip.containerOverflowY]).toEqual(["clip", "clip"]);
        expect(glassRect.top, "Glas-Container beginnt über der Bandunterkante").toBeLessThan(bandBottom);
        expect(glassRect.bottom, "Glas-Container reicht unter die Bandunterkante").toBeGreaterThan(bandBottom);
    });

    test("Controls: kleben am Viewport-Rand, lösen sich am Ende und bleiben außerhalb des Footers", async ({ page }) => {
        await openTimeline(page);

        const sectionHeight = (await rectOf(section(page))).height;
        const viewportHeight = await page.evaluate(() => window.innerHeight);
        const margin = await lengthOf(section(page), "1.5rem");

        // Halber Überstand der Section über den Viewport: Section-Unterkante noch unterhalb, Band bereits geklebt.
        await scrollToSectionOffset(page, (sectionHeight - viewportHeight) / 2);

        await expect(async () => {
            const midSectionRect = await rectOf(section(page));
            const midControlsRect = await rectOf(controls(page));

            expect(midSectionRect.bottom, "Section-Unterkante unterhalb des Viewports").toBeGreaterThan(viewportHeight);
            expectNear(midControlsRect.bottom, viewportHeight - margin, 2, "Controls-Unterkante mitten in der Timeline");
        }).toPass();

        await scrollToSectionOffset(page, sectionHeight - viewportHeight + 200);

        await expect(async () => {
            const sectionRect = await rectOf(section(page));
            const containerRect = await rectOf(container(page));
            const controlsRect = await rectOf(controls(page));

            expect(sectionRect.bottom, "Section-Unterkante im Viewport").toBeLessThan(viewportHeight);
            expect(controlsRect.top).toBeGreaterThanOrEqual(sectionRect.top);
            expectNear(controlsRect.bottom, sectionRect.bottom, 2, "Controls-Unterkante an Section-Unterkante");
            expectNear(controlsRect.top, containerRect.bottom + margin, 2, "Controls unter der Timeline");
            expect(controlsRect.bottom, "nicht mehr am Viewport-Rand").toBeLessThan(viewportHeight - margin - 50);
        }).toPass();

        await scrollPageTo(page, await page.evaluate(() => document.documentElement.scrollHeight));

        await expect(async () => {
            const footerRect = await rectOf(page.locator(".site-footer"));
            const controlsAtEnd = await rectOf(controls(page));

            expect(controlsAtEnd.bottom, "Controls liegen über dem Footer").toBeLessThanOrEqual(footerRect.top + 1);
        }).toPass();
    });

    test("Navigation: Start, Heute, Monat zurück und vor", async ({ page }) => {
        await openTimeline(page);

        const monthWidth = await lengthOf(section(page), "var(--month-width)");

        await page.locator("#timeline-start").click();
        await expectScrollLeftNear(page, 0, 1, "scrollLeft nach Start");

        await page.locator("#timeline-today").click();

        await expect
            .poll(
                async () => {
                    const todayRect = await rectOf(page.locator(".today-line"));
                    const containerRect = await rectOf(container(page));

                    return Math.abs((todayRect.left + todayRect.right) / 2 - (containerRect.left + containerRect.right) / 2);
                },
                { message: "Heute-Linie mittig" }
            )
            .toBeLessThanOrEqual(monthWidth);

        await page.locator("#timeline-start").click();
        await expectScrollLeftNear(page, 0, 1, "scrollLeft nach Start");

        for (const [button, expected] of [
            ["#timeline-next", 1],
            ["#timeline-next", 2],
            ["#timeline-previous", 1]
        ] as const) {
            await page.locator(button).click();
            await expectScrollLeftNear(page, expected * monthWidth, 1, `scrollLeft nach ${button}`);
        }
    });

    test("Button-Zustände: Start und ‹ am Anfang, › am Ende deaktiviert, Fokusrahmen nur per Tastatur", async ({ page }) => {
        await openTimeline(page);

        const disabledStates = () =>
            page.evaluate(() => ["previous", "start", "today", "next"].map((name) => (document.getElementById(`timeline-${name}`) as HTMLButtonElement).disabled));

        expect(await disabledStates(), "Mitte").toEqual([false, false, false, false]);

        await page.locator("#timeline-start").click();
        await expect.poll(disabledStates, { message: "Anfang" }).toEqual([true, true, false, false]);

        const disabledStyle = await page.locator("#timeline-start").evaluate((element) => {
            const { backgroundColor, color } = getComputedStyle(element);

            return { backgroundColor, color, opacity: getComputedStyle(element).opacity };
        });

        expect(disabledStyle).toEqual({ backgroundColor: "rgba(255, 255, 255, 0.75)", color: "rgba(0, 0, 0, 0.35)", opacity: "1" });

        await container(page).evaluate((element) => element.scrollTo({ left: element.scrollWidth, behavior: "instant" }));
        await expect.poll(disabledStates, { message: "Ende" }).toEqual([false, false, false, true]);

        const outlineAfterClick = await page.locator("#timeline-today").evaluate((element) => {
            (element as HTMLElement).click();
            return getComputedStyle(element).outlineStyle;
        });

        expect(outlineAfterClick, "kein Fokusrahmen nach Klick").toBe("none");

        // WebKit überspringt Buttons beim Tabben (Safari-Voreinstellung), der Tastaturfokus ist dort nicht prüfbar.
        test.skip(test.info().project.name === "webkit", "Tab fokussiert in WebKit keine Buttons");

        await page.locator("#timeline-start").focus();
        await page.keyboard.press("Tab");

        const focusStyle = await page.locator("#timeline-today").evaluate((element) => {
            const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(element);

            return { outlineStyle, outlineWidth, outlineOffset };
        });

        expect(focusStyle).toEqual({ outlineStyle: "solid", outlineWidth: "2px", outlineOffset: "-4px" });
    });

    test("Konsole: keine Fehler beim Laden und Scrollen", async ({ page }) => {
        const errors: string[] = [];

        page.on("console", (message) => {
            if (message.type() === "error") errors.push(`console: ${message.text()}`);
        });
        page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));

        await openTimeline(page);

        const sectionHeight = (await rectOf(section(page))).height;

        for (const offset of [0, 100, sectionHeight / 2, sectionHeight]) {
            await scrollToSectionOffset(page, offset);
        }

        await scrollPageTo(page, await page.evaluate(() => document.documentElement.scrollHeight));
        await scrollPageTo(page, 0);

        expect(errors).toEqual([]);
    });
});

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

// Hält die Anfragen an wp-content/uploads zurück, bis der Test sie freigibt.
async function holdThumbnails(page: Page) {
    const held: Route[] = [];

    await page.route(/\/wp-content\/uploads\//, (route) => {
        held.push(route);
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect.poll(() => held.length, { message: "Thumbnail-Anfragen kommen an" }).toBeGreaterThan(0);

    return () => Promise.all(held.map((route) => route.continue().catch(() => {})));
}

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
