import { expect, test, type Locator, type Page } from "@playwright/test";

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

function waitForFrames(page: Page, count = 2) {
    return page.evaluate(async (count) => {
        for (let frame = 0; frame < count; frame++) {
            await new Promise((resolve) => requestAnimationFrame(resolve));
        }
    }, count);
}

async function openTimeline(page: Page) {
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    // script.js springt nach dem load-Event über zwei Frames zur Heute-Linie.
    await waitForFrames(page, 3);
}

// Scrollt so, dass die Oberkante von .timeline-section `offset` Pixel über der Viewport-Oberkante liegt.
async function scrollToSectionOffset(page: Page, offset: number) {
    await page.evaluate((offset) => {
        const sectionTop = document.querySelector(".timeline-section")!.getBoundingClientRect().top + window.scrollY;

        window.scrollTo({ top: sectionTop + offset, behavior: "instant" });
    }, offset);
    await waitForFrames(page);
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

        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await waitForFrames(page);
        await expect(band(page)).not.toHaveClass(/is-stuck/);
    });

    test("Sticky-Label: haftet unter dem Band und verschwindet mit der Zeile", async ({ page }) => {
        await openTimeline(page);

        const rowIndex = await middleRowIndex(page);
        const label = page.locator(".row-title__label").nth(rowIndex);
        const bandHeight = await lengthOf(section(page), "var(--band-height)");
        const rowHeight = await lengthOf(section(page), "var(--row-height)");

        await scrollTitleTo(page, rowIndex, bandHeight - 40);
        expectNear((await rectOf(label)).top, bandHeight, 1, "Label-Oberkante bei angeschnittener Zeile");

        await scrollTitleTo(page, rowIndex, bandHeight - 20 - rowHeight);

        const bandRect = await rectOf(band(page));
        const labelRect = await rectOf(label);

        expect(labelRect.bottom, "Label-Unterkante liegt über der Bandunterkante").toBeLessThanOrEqual(bandRect.bottom + 1);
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

        const midSectionRect = await rectOf(section(page));
        const midControlsRect = await rectOf(controls(page));

        expect(midSectionRect.bottom, "Section-Unterkante unterhalb des Viewports").toBeGreaterThan(viewportHeight);
        expectNear(midControlsRect.bottom, viewportHeight - margin, 2, "Controls-Unterkante mitten in der Timeline");

        await scrollToSectionOffset(page, sectionHeight - viewportHeight + 200);

        const sectionRect = await rectOf(section(page));
        const containerRect = await rectOf(container(page));
        const controlsRect = await rectOf(controls(page));

        expect(sectionRect.bottom, "Section-Unterkante im Viewport").toBeLessThan(viewportHeight);
        expect(controlsRect.top).toBeGreaterThanOrEqual(sectionRect.top);
        expectNear(controlsRect.bottom, sectionRect.bottom, 2, "Controls-Unterkante an Section-Unterkante");
        expectNear(controlsRect.top, containerRect.bottom + margin, 2, "Controls unter der Timeline");
        expect(controlsRect.bottom, "nicht mehr am Viewport-Rand").toBeLessThan(viewportHeight - margin - 50);

        await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
        await waitForFrames(page);

        const footerRect = await rectOf(page.locator(".site-footer"));
        const controlsAtEnd = await rectOf(controls(page));

        expect(controlsAtEnd.bottom, "Controls liegen über dem Footer").toBeLessThanOrEqual(footerRect.top + 1);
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

        await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
        await waitForFrames(page);
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await waitForFrames(page);

        expect(errors).toEqual([]);
    });
});
