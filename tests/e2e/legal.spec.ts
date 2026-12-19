import { type Page } from "@playwright/test";
import { expect, test, section, rectOf, expectNear, openTimeline, scrollLeftOf, lightbox, slides, segmentBar } from "./helpers";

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
            expect(new URL(page.url()).pathname, "Eintrag der Slide trägt den Pfad").toBe(`/${legalName}/`);
            expect(new URL(page.url()).hash).toBe("");
        }

        test("Footer-Link öffnet den Text als einzelne Seiten-Slide ohne Segmentleiste", async ({ page }) => {
            await openTimeline(page);

            const names = await legalLinks(page).evaluateAll((links) => links.map((link) => (link as HTMLElement).dataset.legal!));

            expect(names, "Impressum-Link vorhanden").toContain("impressum");

            for (const legalName of names) {
                await expect(page.locator(`[data-legal="${legalName}"]`), "echter Link auf den Pfad").toHaveAttribute("href", `/${legalName}/`);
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

        test("Alter Link mit #impressum öffnet die Slide und führt beim Schließen auf /", async ({ page }) => {
            await page.goto("/?utm_source=ig#impressum");
            await expectLegalSlideOpen(page, "impressum");
            expect(new URL(page.url()).search).toBe("?utm_source=ig");

            await page.keyboard.press("Escape");
            await expect(lightbox(page)).toBeHidden();
            expect(new URL(page.url()).pathname).toBe("/");
            expect(new URL(page.url()).search).toBe("?utm_source=ig");
            expect(new URL(page.url()).hash).toBe("");
        });

        for (const path of ["/impressum/", "/impressum"]) {
            test(`Aufruf über ${path}: Status 200, öffnet die Slide, Schließen und Zurück führen auf /`, async ({ page }) => {
                const response = await page.goto(`${path}?utm_source=ig`);

                // Ohne Slash leitet WordPress auf die kanonische Form um; die Antwort der Seite ist dann 200.
                expect(response!.status()).toBe(200);
                await expectLegalSlideOpen(page, "impressum");
                expect(new URL(page.url()).search, "Query-Parameter bleiben").toBe("?utm_source=ig");
                expect(await page.evaluate(() => history.state?.v29Lightbox)).toBe(true);

                await page.keyboard.press("Escape");
                await expect(lightbox(page)).toBeHidden();
                expect(new URL(page.url()).pathname).toBe("/");
                expect(new URL(page.url()).search).toBe("?utm_source=ig");

                await page.goto("/impressum/");
                await expectLegalSlideOpen(page, "impressum");
                await page.goBack();
                await expect(lightbox(page)).toBeHidden();
                expect(new URL(page.url()).pathname).toBe("/");
            });
        }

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

        // Ohne JavaScript steht der Text im noscript-Abschnitt am Seitenende; die Antwort für /impressum/ springt per
        // <noscript><meta http-equiv="refresh"> im Head dorthin.
        test("Footer-Link und direkter Aufruf von /impressum/ landen am Abschnitt #impressum im Viewport", async ({ page, browserName }) => {
            test.skip(browserName !== "chromium", "Nur Chromium");

            await page.goto("/");
            await page.getByRole("link", { name: "Impressum & Datenschutz" }).click();

            const section = page.locator("section#impressum");

            await expect(section).toBeInViewport();
            expect(new URL(page.url()).pathname).toBe("/impressum/");
            expect(new URL(page.url()).hash).toBe("#impressum");

            await page.goto("/impressum/");
            await expect(section).toBeInViewport();
            expect(new URL(page.url()).hash).toBe("#impressum");
            await expect(section).toBeVisible();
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
