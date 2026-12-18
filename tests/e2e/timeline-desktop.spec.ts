import { expect, test, band, controls, section, container, lengthOf, rectOf, expectNear, scrollPageTo, openTimeline, scrollToSectionOffset, scrollTitleTo, middleRowIndex, expectScrollLeftNear, scrollPositionOf, lightbox } from "./helpers";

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

    test("Glas am Band: vor dem Haften transparent, ab dem ersten Pixel des Haftens sichtbar, ohne .is-stuck", async ({ page }) => {
        await openTimeline(page);
        test.skip(!(await page.evaluate(() => CSS.supports("animation-timeline: view()") && CSS.supports("timeline-scope: --a"))), "Ohne Scroll-Animationen setzt script.js .is-stuck");

        const glassOpacity = () => band(page).evaluate((element) => Number(getComputedStyle(element, "::before").opacity));

        await scrollToSectionOffset(page, -20);
        await expect.poll(glassOpacity, { message: "20 px vor dem Haften transparent" }).toBe(0);

        await scrollToSectionOffset(page, 5);
        await expect(band(page)).toHaveClass(/is-stuck/);
        await band(page).evaluate((element) => element.classList.remove("is-stuck"));
        await expect.poll(glassOpacity, { message: "5 px nach dem Haften sichtbar, auch ohne Klasse" }).toBe(1);
        expectNear((await rectOf(band(page))).top, 0, 0.5, "Band haftet");

        await scrollToSectionOffset(page, -20);
        await expect.poll(glassOpacity, { message: "wieder transparent beim Zurückscrollen" }).toBe(0);
    });

    test("Icons: alle SVGs aria-hidden, Buttons mit Icon haben ein aria-label", async ({ page }) => {
        await openTimeline(page);

        const result = await page.evaluate(() => ({
            count: document.querySelectorAll("svg.icon").length,
            notHidden: [...document.querySelectorAll("svg")].filter((svg) => svg.getAttribute("aria-hidden") !== "true").length,
            buttonsWithoutLabel: [...document.querySelectorAll("button:has(svg)")].filter((button) => !button.getAttribute("aria-label")).length,
            controlsText: document.querySelector(".timeline-controls")!.textContent!.replace(/\s+/g, " ").trim()
        }));

        expect(result.count).toBeGreaterThan(0);
        expect(result.notHidden).toBe(0);
        expect(result.buttonsWithoutLabel).toBe(0);
        expect(result.controlsText).toBe("Start Heute");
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

    test("Klick auf einen Zeilentitel verändert nichts", async ({ page }) => {
        await openTimeline(page);

        // Ohne den asynchronen Ladezustand der Medien: is-loading/is-loaded an der Zelle und das von script.js gesetzte src.
        const snapshot = () =>
            page.evaluate(() => {
                const clone = document.querySelector(".timeline-container")!.cloneNode(true) as HTMLElement;

                clone.querySelectorAll(".media-cell").forEach((cell) => cell.classList.remove("is-loading", "is-loaded"));
                clone.querySelectorAll(".thumbnail").forEach((thumbnail) => thumbnail.removeAttribute("src"));

                return clone.outerHTML;
            });
        const before = await snapshot();
        const scrollBefore = await scrollPositionOf(page);
        const hashBefore = await page.evaluate(() => location.hash);

        await page.locator(".row-title__label").first().click();

        expect(await snapshot()).toBe(before);
        expect(await scrollPositionOf(page), "Scrollposition").toBe(scrollBefore);
        expect(await page.evaluate(() => location.hash), "location.hash").toBe(hashBefore);
        await expect(lightbox(page), "Lightbox bleibt geschlossen").toBeHidden();
        await expect(page.locator("body")).not.toHaveClass(/lightbox-open/);
        await expect(page.locator("#lightbox-close")).toHaveAttribute("hidden", "");
    });
});

test.describe("Desktop-Timeline", () => {
    test.use({ blockVideos: false });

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

    test("Footer: Anschrift links in der Linkzeile, Links rechtsbündig daneben", async ({ page }) => {
        await page.goto("/");

        const address = page.locator(".site-footer__address");
        const instagram = page.locator(".site-footer__social a");
        const imprint = page.locator(".site-footer__legal a[data-legal]");

        await expect(address).toContainText("Dieskaustraße 101");
        await expect(address.locator("a")).toHaveAttribute("href", "mailto:mail@v29.org");
        expect(await address.evaluate((element) => getComputedStyle(element).fontStyle)).toBe("normal");

        const addressRect = await rectOf(address);
        const instagramRect = await rectOf(instagram);
        const imprintRect = await rectOf(imprint);
        const linksRect = await rectOf(page.locator(".site-footer__links"));

        expect(addressRect.top, "Anschrift beginnt vor Ende der Link-Zeile").toBeLessThan(instagramRect.bottom);
        expect(addressRect.bottom, "Anschrift endet nach Beginn der Link-Zeile").toBeGreaterThan(instagramRect.top);
        expect(addressRect.right, "Anschrift links vor Instagram").toBeLessThan(instagramRect.left);
        expectNear(addressRect.left, linksRect.left, 1, "Anschrift linksbündig");
        expectNear(imprintRect.right, linksRect.right, 1, "Links rechtsbündig");
        expectNear(await address.evaluate((element) => parseFloat(getComputedStyle(element).fontSize)), 0.875 * (await page.locator(".site-footer").evaluate((element) => parseFloat(getComputedStyle(element).fontSize))), 0.1, "Schriftgröße 0.875em");
    });

    test("Footer mobil: Anschrift oberhalb der Links, Links untereinander", async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 800 });
        await page.goto("/");

        const addressRect = await rectOf(page.locator(".site-footer__address"));
        const instagramRect = await rectOf(page.locator(".site-footer__social a"));
        const contactRect = await rectOf(page.locator(".site-footer__legal li:first-child a"));
        const imprintRect = await rectOf(page.locator(".site-footer__legal a[data-legal]"));
        const linksRect = await rectOf(page.locator(".site-footer__links"));

        expect(addressRect.bottom, "Anschrift über Instagram").toBeLessThanOrEqual(instagramRect.top);
        expect(instagramRect.bottom, "Instagram über Kontakt").toBeLessThanOrEqual(contactRect.top);
        expect(contactRect.bottom, "Kontakt über Impressum").toBeLessThanOrEqual(imprintRect.top);
        expectNear(addressRect.left, linksRect.left, 1, "Anschrift linksbündig");
        expectNear(instagramRect.right, linksRect.right, 1, "Instagram rechtsbündig");
        expectNear(contactRect.right, linksRect.right, 1, "Kontakt rechtsbündig");
        expectNear(imprintRect.right, linksRect.right, 1, "Impressum rechtsbündig");
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    });
});
