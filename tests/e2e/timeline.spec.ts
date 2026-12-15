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

    test("Titelspalte: nur die letzte Titelzeile hat keine Trennlinie darunter", async ({ page }) => {
        await openTimeline(page);

        const separators = await page.locator(".row-title").evaluateAll((titles) =>
            titles.map((title) => {
                const { display, height } = getComputedStyle(title, "::after");

                return display !== "none" && parseFloat(height) === 1;
            })
        );

        expect(separators.length, "mehrere Titelzeilen").toBeGreaterThan(1);
        expect(separators.slice(0, -1).every(Boolean), "Trennlinie unter allen außer der letzten").toBe(true);
        expect(separators.at(-1), "keine Trennlinie unter der letzten").toBe(false);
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

// ---------------------------------------------------------------------------------------------------------
// Galerie
// ---------------------------------------------------------------------------------------------------------
const lightbox = (page: Page) => page.locator("#lightbox");
const slides = (page: Page) => page.locator(".lightbox-item");
const segmentBar = (page: Page) => page.locator("#lightbox-segments");

declare const activeIndex: number;
declare const track: HTMLElement;

const activeSlideIndex = (page: Page) => slides(page).evaluateAll((items) => items.findIndex((item) => item.classList.contains("is-active")));
const activeSegmentIndex = (page: Page) => page.locator(".lightbox-segment").evaluateAll((items) => items.findIndex((item) => item.classList.contains("is-active")));

type SlideKind = "image" | "pageWithIframe";

// Öffnet die Galerie mit Bildern aus den vorhandenen Thumbnails und, wenn gewünscht, einer Seiten-Slide mit iframe.
async function openGallery(page: Page, kinds: SlideKind[]) {
    await openTimeline(page);
    await page.evaluate((kinds) => {
        const images = [...document.querySelectorAll<HTMLElement>(".thumbnail")]
            .map((thumbnail) => JSON.parse(thumbnail.dataset.media!)[0])
            .filter((media) => media.format === "image");
        let imageIndex = 0;
        const pageSlide = {
            format: "page",
            title: "Testseite",
            html: `<h2>Testseite</h2>${"<p>Absatz mit etwas Text, damit die Seite höher als der Viewport wird.</p>".repeat(25)}<iframe src="about:blank" title="Formular"></iframe>`
        };

        (window as any).openLightbox(kinds.map((kind) => (kind === "image" ? images[imageIndex++] : pageSlide)));
    }, kinds);
    await expect(lightbox(page)).toBeVisible();
    // Ein fertig geladenes Bild zentriert die aktive Slide neu und würde ein früheres scrollTo überholen.
    await expect
        .poll(() => page.locator(".lightbox-media img").evaluateAll((images) => images.every((image) => (image as HTMLImageElement).complete)), { message: "Bilder geladen" })
        .toBe(true);
    await waitForGalleryFrames(page);
    await expectActiveSlideCentered(page);
}

// Das erste Zentrieren der Galerie läuft in einem verschachtelten requestAnimationFrame und würde ein früheres scrollTo überholen.
const waitForGalleryFrames = (page: Page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));

// Die aktive Slide liegt in der Mitte des Tracks, sobald das Zentrieren (und das Laden der Bilder) durch ist.
function expectActiveSlideCentered(page: Page) {
    return expect
        .poll(
            async () => {
                const index = await activeSlideIndex(page);
                const slideRect = await rectOf(slides(page).nth(index));
                const trackRect = await rectOf(page.locator("#lightbox-track"));

                return Math.abs((slideRect.left + slideRect.right) / 2 - (trackRect.left + trackRect.right) / 2);
            },
            { message: "aktive Slide mittig" }
        )
        .toBeLessThanOrEqual(2);
}

// Setzt den Track so, dass Slide `index` mittig liegt, wie ein ausgelaufener Wisch. Absolut statt scrollBy: Ein
// relatives Scrollen hält scroll-snap-stop: always an der ersten Slide auf dem Weg an.
async function scrollTrackToSlide(page: Page, index: number) {
    await page.evaluate((index) => {
        const track = document.getElementById("lightbox-track")!;
        const rect = track.children[index].getBoundingClientRect();
        const trackRect = track.getBoundingClientRect();

        track.scrollTo({ left: track.scrollLeft + rect.left + rect.width / 2 - (trackRect.left + trackRect.width / 2), behavior: "instant" });
    }, index);
}

async function expectActiveSlide(page: Page, index: number) {
    await expect.poll(() => activeSlideIndex(page), { message: "aktive Slide" }).toBe(index);
    await expect.poll(() => activeSegmentIndex(page), { message: "aktives Segment folgt" }).toBe(index);
    await expect.poll(() => page.evaluate(() => activeIndex), { message: "verweilte Slide folgt nach dem Einrasten" }).toBe(index);
}

// Die Leiste klebt 1.5 rem über dem unteren Viewport-Rand, mittig, über der Lightbox, und bleibt bei Slide-Wechseln stehen.
async function expectBarFixed(page: Page, viewportWidth: number, viewportHeight: number) {
    const bar = () => rectOf(segmentBar(page));
    const segmentExtent = () =>
        page.locator(".lightbox-segment").evaluateAll((items) => ({ left: items[0].getBoundingClientRect().left, right: items[items.length - 1].getBoundingClientRect().right }));
    const initial = await bar();
    const extent = await segmentExtent();

    expectNear(initial.bottom, viewportHeight - (await lengthOf(section(page), "1.5rem")), 1, "Unterkante 1.5rem über dem Rand");
    expectNear((extent.left + extent.right) / 2, viewportWidth / 2, 0.5, "Segmente mittig");

    const style = await segmentBar(page).evaluate((element) => ({
        position: getComputedStyle(element).position,
        zIndex: Number(getComputedStyle(element).zIndex),
        lightboxZIndex: Number(getComputedStyle(document.getElementById("lightbox")!).zIndex)
    }));

    expect(style.position).toBe("fixed");
    expect(style.zIndex, "Leiste liegt über der Lightbox").toBeGreaterThan(style.lightboxZIndex);

    const slideCount = await slides(page).count();

    for (const index of [1, slideCount - 1, 0]) {
        await scrollTrackToSlide(page, index);
        await expectActiveSlide(page, index);
        expect(await bar(), `Leiste unverändert bei Slide ${index}`).toEqual(initial);
    }
}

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

// Eine Medien-Slide nutzt die Höhe zwischen 12 px Rand oben und der Zone der Segmentleiste unten (24 + 4 + 12 px).
const galleryTopMargin = 12;
const galleryBottomZone = 24 + 4 + 12;

const svgImage = (width: number, height: number, color: string) =>
    "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/></svg>`);

const longCaption = "4.7.2025: Die Gruppe V29 ist eine Initiative von aktuell neun Architekt*innen aus Praxis und Lehre, die sich interdisziplinär kontinuierlich erweitert.";

// Öffnet die Galerie mit Medien bekannter Maße: standardmäßig breit, sehr schmal (unter der Mindestbreite der Beschriftung) und im Hochformat.
async function openSyntheticGallery(
    page: Page,
    media = [
        { format: "image", src: svgImage(1600, 900, "#c33"), width: 1600, height: 900, caption: "Hausversammlung im Hof, Sommer 2023, mit Blick auf die Baustelle." },
        { format: "image", src: svgImage(600, 2000, "#3c3"), width: 600, height: 2000, caption: "Kurz" },
        { format: "image", src: svgImage(900, 1200, "#33c"), width: 900, height: 1200, caption: "Hochformat mit einer Beschriftung, die umbricht." }
    ]
) {
    await openTimeline(page);
    await page.evaluate((media) => (window as any).openLightbox(media), media);
    await expect(lightbox(page)).toBeVisible();
    await expect
        .poll(() => page.locator(".lightbox-media img").evaluateAll((images) => images.every((image) => (image as HTMLImageElement).complete)), { message: "Bilder geladen" })
        .toBe(true);
    await waitForGalleryFrames(page);
    await expectActiveSlideCentered(page);
}

const syntheticWide = { format: "image", src: svgImage(1600, 900, "#c33"), width: 1600, height: 900, caption: "Hausversammlung im Hof, Sommer 2023." };

// Querformat: die Beschriftung steht rechts neben dem Medium, bündig mit dessen Oberkante. Das Medium bekommt die volle Höhe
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
            expectNear(caption.top, image.top, 1, "Beschriftung bündig mit der Oberkante des Bildes");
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

// ---------------------------------------------------------------------------------------------------------
// Impressum und weitere Rechtstexte als Seiten-Slide
// ---------------------------------------------------------------------------------------------------------
for (const [name, viewport] of [
    ["mobil", { width: 390, height: 844 }],
    ["Desktop", { width: 1440, height: 900 }]
] as const) {
    test.describe(`Rechtstexte als Seiten-Slide (${name})`, () => {
        test.use({ viewport });

        const legalLinks = (page: Page) => page.locator("[data-legal]");

        // Die Texte kommen aus <template>-Elementen im Seiten-HTML, der Test vergleicht den Slide-Inhalt damit.
        const templateText = (page: Page, legalName: string) => page.locator(`#legal-${legalName}`).evaluate((template) => (template as HTMLTemplateElement).content.textContent);

        async function expectLegalSlideOpen(page: Page, legalName: string) {
            await expect(lightbox(page)).toBeVisible();
            await expect(slides(page)).toHaveCount(1);
            await expect(slides(page).first()).toHaveClass(/is-page/);
            await expect(segmentBar(page)).toBeHidden();
            expect(await page.locator(".lightbox-content").textContent(), "Inhalt des Slides").toBe(await templateText(page, legalName));
            expect(new URL(page.url()).hash).toBe(`#${legalName}`);
        }

        test("Footer-Link öffnet den Text als einzelne Seiten-Slide ohne Segmentleiste", async ({ page }) => {
            await openTimeline(page);

            const names = await legalLinks(page).evaluateAll((links) => links.map((link) => (link as HTMLElement).dataset.legal!));

            expect(names, "Impressum-Link vorhanden").toContain("impressum");

            for (const legalName of names) {
                await page.locator(`[data-legal="${legalName}"]`).click();
                await expectLegalSlideOpen(page, legalName);

                const slideRect = await rectOf(slides(page).first());

                expectNear(slideRect.top, viewport.height * 0.08, 1, "Seiten-Slide oben bei 8 vh");
                expect(slideRect.width, "Slide-Breite wie bei Seiten-Slides").toBeGreaterThan(300);

                await page.keyboard.press("Escape");
                await expect(lightbox(page)).toBeHidden();
            }
        });

        test("Aufruf mit #impressum öffnet die Slide direkt nach dem Laden", async ({ page }) => {
            await page.goto("/#impressum");
            await expectLegalSlideOpen(page, "impressum");
            expect(await page.evaluate(() => history.state?.v29Lightbox)).toBe(true);
        });

        test("Unbekannter Hash öffnet nichts und bleibt in der URL", async ({ page }) => {
            const errors: string[] = [];

            page.on("pageerror", (error) => errors.push(error.message));
            await page.goto("/#unbekannt");
            await expect.poll(() => scrollLeftOf(page), { message: "Sprung zur Heute-Linie" }).toBeGreaterThan(0);
            await page.evaluate(() => window.dispatchEvent(new HashChangeEvent("hashchange")));

            await expect(lightbox(page)).toBeHidden();
            expect(new URL(page.url()).hash).toBe("#unbekannt");
            expect(errors).toEqual([]);
        });

        test("Zurück schließt die Slide und bleibt auf der Seite, auch nach direktem Aufruf", async ({ page }) => {
            await page.goto("/");
            await openTimeline(page);
            await legalLinks(page).first().click();
            await expect(lightbox(page)).toBeVisible();

            await page.goBack();
            await expect(lightbox(page)).toBeHidden();
            expect(new URL(page.url()).hash, "Hash ist weg").toBe("");
            expect(new URL(page.url()).pathname).toBe("/");

            // Von "/" zu "/#impressum" ist ein Sprung innerhalb des Dokuments: kein load, nur hashchange.
            await page.goto("/#impressum");
            await expect(lightbox(page)).toBeVisible();
            await page.goBack();
            await expect(lightbox(page)).toBeHidden();
            expect(new URL(page.url()).hash, "Hash ist weg").toBe("");
            expect(new URL(page.url()).pathname).toBe("/");
        });

        for (const [closeName, close] of [
            ["Tap auf das Glas", (page: Page) => page.mouse.click(5, 5)],
            ["Escape", (page: Page) => page.keyboard.press("Escape")]
        ] as const) {
            for (const entry of ["Footer-Link", "direkter Aufruf"] as const) {
                test(`${closeName} nach ${entry}: Hash weg, kein zurückbleibender Eintrag`, async ({ page }) => {
                    await page.goto("/?previous");
                    await page.goto(entry === "direkter Aufruf" ? "/#impressum" : "/");

                    if (entry === "Footer-Link") {
                        await openTimeline(page);
                        await legalLinks(page).first().click();
                    }

                    await expect(lightbox(page)).toBeVisible();

                    await close(page);
                    await expect(lightbox(page)).toBeHidden();
                    await expect.poll(() => page.evaluate(() => location.hash), { message: "Hash entfernt" }).toBe("");
                    expect(await page.evaluate(() => history.state), "aktueller Eintrag ohne Lightbox-Zustand").toBeNull();

                    await page.goBack();
                    expect(page.url(), "Zurück führt zur vorherigen Seite, nicht in einen Restposten").toContain("?previous");
                });
            }
        }

        test("Das Vollbild-Overlay ist vollständig entfernt", async ({ page }) => {
            await openTimeline(page);

            expect(await page.locator(".impressum-overlay, .impressum-content, .impressum-close, #impressum-link").count()).toBe(0);

            await legalLinks(page).first().click();
            await expect(lightbox(page)).toBeVisible();
            await expect(page.locator("body")).not.toHaveClass(/impressum-open/);
            await expect(page.locator("body")).toHaveClass(/lightbox-open/);
        });
    });
}

test.describe("Impressum ohne JavaScript", () => {
    test.describe("ohne JavaScript", () => {
        test.use({ javaScriptEnabled: false });

        test("Footer-Link springt zum Abschnitt #impressum, der Text ist sichtbar", async ({ page, browserName }) => {
            test.skip(browserName !== "chromium", "Nur Chromium");

            await page.goto("/");
            await page.getByRole("link", { name: "Impressum & Datenschutz" }).click();

            const section = page.locator("section#impressum");

            expect(new URL(page.url()).hash).toBe("#impressum");
            await expect(section).toBeVisible();
            await expect(section).toBeInViewport();
            await expect(section.locator("h1, h2, h3").first()).toBeVisible();
            expect(await section.innerText()).toContain((await page.locator("#legal-impressum").evaluate((template) => (template as HTMLTemplateElement).content.querySelector("h1, h2, h3")!.textContent))!.trim());
        });
    });

    test("mit JavaScript erscheint der noscript-Inhalt nicht, das Impressum öffnet als Page-Slide", async ({ page, browserName }) => {
        test.skip(browserName !== "chromium", "Nur Chromium");

        await openTimeline(page);
        await expect(page.locator("section#impressum")).toHaveCount(0);
        await page.locator('[data-legal="impressum"]').click();
        await expect(lightbox(page)).toBeVisible();
        await expect(slides(page).first()).toHaveClass(/is-page/);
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

// Die Monatsnamen kleben wie die Jahreszahlen am linken Rand der Zeitleiste (hinter der Titelspalte), bis ihre Spalte vorbei ist.
for (const [name, viewport] of [
    ["Desktop 1440 × 900", { width: 1440, height: 900 }],
    ["Hochformat 390 × 844", { width: 390, height: 844 }],
    ["Querformat 844 × 390", { width: 844, height: 390 }]
] as const) {
    test.describe(`Monatsnamen kleben (${name})`, () => {
        test.use({ viewport });

        test("Teilweise ausgeblendeter Monat klebt am linken Rand, der nächste steht am Spaltenanfang, nach einem Monat übernimmt er", async ({ page }) => {
            await openTimeline(page);

            const monthWidth = await lengthOf(section(page), "var(--month-width)");
            const labelWidth = await lengthOf(section(page), "var(--label-width)");
            // Zwei aufeinanderfolgende Monatsspalten aus der Mitte der Timeline.
            const pair = await page.locator(".header > span").evaluateAll((spans, monthWidth) => {
                const lefts = spans.map((span) => (span.parentElement as HTMLElement).offsetLeft);
                const candidates = lefts.map((left, index) => index).filter((index) => lefts[index + 1] - lefts[index] === monthWidth);

                return { index: candidates[Math.floor(candidates.length / 2)], left: lefts[candidates[Math.floor(candidates.length / 2)]] };
            }, monthWidth);
            const spanLeft = (index: number) => page.locator(".header > span").nth(index).evaluate((span) => span.getBoundingClientRect().left);
            const spanRight = (index: number) => page.locator(".header > span").nth(index).evaluate((span) => span.getBoundingClientRect().right);
            const headerLeft = (await rectOf(page.locator(".timeline-header"))).left;
            const areaLeft = headerLeft + labelWidth;

            // Der Monat ist zur Hälfte nach links aus der Timeline-Fläche geschoben.
            await scrollContainerTo(page, pair.left - labelWidth + monthWidth / 2);

            await expect(async () => {
                expectNear(await spanLeft(pair.index), areaLeft, 0.5, "Monatsname klebt am linken Rand der Fläche");
                expectNear(await spanLeft(pair.index + 1), areaLeft + monthWidth / 2, 0.5, "nächster Monat am Spaltenanfang");
            }).toPass();

            await scrollContainerTo(page, pair.left - labelWidth + monthWidth);

            await expect(async () => {
                expect(await spanRight(pair.index), "Name des vorigen Monats ist hinausgeschoben").toBeLessThanOrEqual(areaLeft + 0.5);
                expectNear(await spanLeft(pair.index + 1), areaLeft, 0.5, "nächster Monat übernimmt am linken Rand");
            }).toPass();
        });

        test("Monate und Jahre kleben unabhängig voneinander in ihrer Zeile", async ({ page }) => {
            await openTimeline(page);

            const monthWidth = await lengthOf(section(page), "var(--month-width)");
            const labelWidth = await lengthOf(section(page), "var(--label-width)");
            const areaLeft = (await rectOf(page.locator(".timeline-header"))).left + labelWidth;

            // Eine halbe Monatsbreite hinter dem Spaltenanfang eines Jahres: Jahr und Monat kleben, in ihren Zeilen unterschiedlich.
            const yearStart = await page.locator(".year:not(.year-compressed)").nth(1).evaluate((year) => (year as HTMLElement).offsetLeft);

            await scrollContainerTo(page, yearStart - labelWidth + monthWidth / 2);

            await expect(async () => {
                const yearRect = await rectOf(page.locator(".year:not(.year-compressed) > span").nth(1));
                const monthRects = await page.locator(".header > span").evaluateAll((spans) => spans.map((span) => span.getBoundingClientRect()).map(({ left, top }) => ({ left, top })));

                expectNear(yearRect.left, areaLeft, 0.5, "Jahr klebt");
                expect(monthRects.some(({ left }) => Math.abs(left - areaLeft) <= 0.5), "ein Monat klebt").toBe(true);
                expect(Math.min(...monthRects.map(({ top }) => top)), "Monate liegen unter den Jahren").toBeGreaterThan(yearRect.top);
            }).toPass();
        });
    });
}

// Periode und Meilenstein-Balken: Die Periode endet 1 px vor ihrer Spalte, so wie die Zeilen 1 px Abstand haben.
// Textblöcke sind höchstens 3 (Desktop) bzw. 2 (mobil) Monatsbreiten breit, schmalere Zellen umbrechen früher.
for (const [name, viewport] of [
    ["Desktop 1440 × 900", { width: 1440, height: 900 }],
    ["Hochformat 390 × 844", { width: 390, height: 844 }],
    ["Querformat 844 × 390", { width: 844, height: 390 }]
] as const) {
    test.describe(`Perioden und Textbreite (${name})`, () => {
        test.use({ viewport });

        test("Periode vor einem Meilenstein: 1 px Lücke zwischen Box und Balken, Raster unverändert", async ({ page }) => {
            await openTimeline(page);

            const pairs = await page.evaluate(() => {
                const cells = [...document.querySelectorAll<HTMLElement>(".cell.period, .cell.milestone")];
                const barWidth = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--milestone-bar-width"));

                return cells
                    .filter((cell) => cell.classList.contains("period"))
                    .flatMap((period) => {
                        const periodRect = period.getBoundingClientRect();
                        const milestone = cells.find(
                            (cell) =>
                                cell.classList.contains("milestone") &&
                                cell.style.gridRow === period.style.gridRow &&
                                Math.abs(cell.getBoundingClientRect().left - periodRect.right) <= 1.5
                        );

                        if (!milestone) return [];

                        const bar = getComputedStyle(milestone, "::before");
                        const milestoneRect = milestone.getBoundingClientRect();

                        return [{ gap: milestoneRect.left - periodRect.right, barLeft: milestoneRect.left + parseFloat(bar.left), barWidth: parseFloat(bar.width), expectedBarWidth: barWidth, periodMargin: getComputedStyle(period).marginInlineEnd }];
                    });
            });

            expect(pairs.length, "Periode direkt vor einem Meilenstein vorhanden").toBeGreaterThan(0);

            for (const pair of pairs) {
                expectNear(pair.gap, 1, 0.1, "Lücke zwischen Periode und Balken");
                expect(pair.periodMargin).toBe("1px");
                expect(pair.barWidth, "Balkenbreite unverändert").toBe(pair.expectedBarWidth);
            }
        });

        test("Jede Periode endet 1 px vor ihrer Rasterfläche, auch zwischen zwei Perioden", async ({ page }) => {
            await openTimeline(page);

            const margins = await page.locator(".cell.period").evaluateAll((periods) => periods.map((period) => getComputedStyle(period).marginInlineEnd));

            expect(margins.length).toBeGreaterThan(0);
            expect(new Set(margins)).toEqual(new Set(["1px"]));
        });

        test("Kein Text-Block ist breiter als 3 Monate (mobil 2), bei verlinkten Meilensteinen sitzt der Pfeil direkt an der längsten Zeile", async ({ page }) => {
            await openTimeline(page);

            const limit = (viewport.width < 1000 ? 2 : 3) * (await lengthOf(section(page), "var(--month-width)"));

            const blocks = await page.evaluate(() =>
                [...document.querySelectorAll<HTMLElement>(".cell.milestone, .cell.period")].flatMap((cell) => {
                    const blocks = cell.querySelector(".cell-text") ? [cell.querySelector<HTMLElement>(".cell-text")!] : ([...cell.children] as HTMLElement[]);

                    return blocks.map((block) => ({ text: block.textContent!.trim().slice(0, 30), width: block.getBoundingClientRect().width }));
                })
            );

            expect(blocks.length).toBeGreaterThan(10);
            // Mindestens ein Block nutzt die Grenze aus, sonst prüfte der Test nichts.
            expect(Math.max(...blocks.map((block) => block.width)), "ein Block erreicht die Grenze").toBeGreaterThan(limit - 1);

            for (const block of blocks) {
                expect(block.width, `Textblock „${block.text}“ höchstens ${limit} px`).toBeLessThanOrEqual(limit + 0.5);
            }

            const arrows = await page.evaluate(() =>
                [...document.querySelectorAll<HTMLElement>("a.cell.milestone")].map((cell) => {
                    const text = cell.querySelector(".cell-text")!;
                    const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
                    const range = document.createRange();
                    let longestRight = -Infinity;

                    while (walker.nextNode()) {
                        range.selectNodeContents(walker.currentNode);
                        for (const rect of range.getClientRects()) longestRight = Math.max(longestRight, rect.right);
                    }

                    return { text: text.textContent!.trim().slice(0, 30), gap: cell.querySelector(".cell-arrow")!.getBoundingClientRect().left - longestRight, lines: new Set([...text.querySelectorAll("p")].map((p) => p.getBoundingClientRect().height)).size };
                })
            );

            expect(arrows.length, "verlinkter Meilenstein vorhanden").toBeGreaterThan(0);

            for (const arrow of arrows) {
                // 5 px Abstand (margin-left) plus bis zu 1 px Rundung der auf ganze Pixel aufgerundeten Breite.
                expect(arrow.gap, `Pfeil neben der längsten Zeile von „${arrow.text}“`).toBeGreaterThanOrEqual(4.5);
                expect(arrow.gap, `Pfeil neben der längsten Zeile von „${arrow.text}“`).toBeLessThanOrEqual(6.5);
            }
        });
    });
}
