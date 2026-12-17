import { expect, test, section, lengthOf, rectOf, expectNear, scrollContainerTo, openTimeline } from "./helpers";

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

            // Ob die Inhalte eine Periode direkt vor einem Meilenstein enthalten, ist offen: Das Paar wird eingefügt.
            await page.evaluate(() => {
                const row = document.querySelector(".cell.period")!.parentElement!;
                const cellIn = (className: string, column: string) => {
                    const cell = document.createElement("div");

                    cell.className = `cell ${className}`;
                    cell.style.cssText = `grid-row: ${(row.querySelector(".cell") as HTMLElement).style.gridRow}; grid-column: ${column}`;
                    cell.textContent = "Testzelle";
                    row.append(cell);
                };

                cellIn("period", "5 / span 2");
                cellIn("milestone", "7 / span 1");
            });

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

        test("Kein Text-Block ist breiter als 3 Monate, bei verlinkten Meilensteinen sitzt der Pfeil direkt an der längsten Zeile", async ({ page }) => {
            await openTimeline(page);

            const limit = 3 * (await lengthOf(section(page), "var(--month-width)"));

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
