import { type Page } from "@playwright/test";
import { expect, test, holdThumbnails, openTimeline, container, scrollContainerTo, scrollToSectionOffset } from "./helpers";

test.describe("Medien-Platzhalter", () => {
    const cellSizes = (page: Page) =>
        page.locator(".media-cell").evaluateAll((cells) => cells.map((cell) => `${cell.getBoundingClientRect().width}x${cell.getBoundingClientRect().height}`));

    test.describe("mit Bewegung", () => {
        test.use({ reducedMotion: "no-preference" });

        test("Platzhalter schimmert nur beim Laden, ferne bleiben statisch, Größe bleibt, danach weg", async ({ page }) => {
            const release = await holdThumbnails(page);
            const sizesBefore = await cellSizes(page);

            const shimmerOf = (selector: string) =>
                page.locator(selector).first().evaluate((element) => ({
                    background: getComputedStyle(element).backgroundColor,
                    animation: getComputedStyle(element, "::after").animationName
                }));

            expect(await shimmerOf(".media-cell.is-loading:not(.is-loaded)")).toEqual({ background: "rgba(255, 255, 255, 0.12)", animation: "media-shimmer" });
            expect(await shimmerOf(".media-cell:not(.is-loading):not(.is-loaded)"), "ferner Platzhalter ohne Animation").toEqual({ background: "rgba(255, 255, 255, 0.12)", animation: "none" });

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

test.describe("Bewegte Medien", () => {
    // Zählt play()-Aufrufe je Element und merkt sich die, bei denen das Element noch kein src hatte;
    // die Videos aus den Uploads sind gesperrt, der Aufruf geschieht trotzdem.
    const spyOnPlay = (page: Page) =>
        page.addInitScript(() => {
            const played: string[] = [];
            const play = HTMLMediaElement.prototype.play;

            const playedWithoutSource: string[] = [];

            (window as any).played = played;
            (window as any).playedWithoutSource = playedWithoutSource;
            HTMLMediaElement.prototype.play = function () {
                played.push(this.id || this.className);
                if (!this.hasAttribute("src")) playedWithoutSource.push(this.id || this.className);

                return play.call(this);
            };
        });

    const sweepTimeline = async (page: Page) => {
        const width = await container(page).evaluate((element) => element.scrollWidth);

        await scrollToSectionOffset(page, 0);

        for (let left = 0; left < width; left += 600) await scrollContainerTo(page, left);
    };

    test.describe("reduzierte Bewegung", () => {
        test.use({ reducedMotion: "reduce" });

        test("Titel-Video lädt nicht und startet nicht, das Poster bleibt", async ({ page }) => {
            await spyOnPlay(page);
            await openTimeline(page);

            const video = page.locator("#title-video");

            await expect(video).not.toHaveAttribute("src", /.+/);
            await expect(video).toHaveAttribute("poster", /poster-.*\.webp/);
            expect(await page.evaluate(() => (window as any).V29Hero.mayPlay)).toBe(false);
            expect(await page.evaluate(() => (window as any).played)).not.toContain("title-video");
        });

        test("Thumbnail-Videos laufen nicht automatisch ab", async ({ page }) => {
            await spyOnPlay(page);
            await openTimeline(page);
            await sweepTimeline(page);

            expect(await page.evaluate(() => (window as any).played)).not.toContain("thumbnail");
        });
    });

    test.describe("mit Bewegung", () => {
        test.use({ reducedMotion: "no-preference" });

        test("Titel-Video wird geladen", async ({ page }) => {
            await openTimeline(page);

            await expect(page.locator("#title-video")).toHaveAttribute("src", /^blob:/);
        });

        test("Thumbnail-Videos laufen ab, sobald sie sichtbar sind", async ({ page }) => {
            await spyOnPlay(page);
            await openTimeline(page);
            await sweepTimeline(page);

            await expect.poll(() => page.evaluate(() => (window as any).played), { message: "play() auf einem Thumbnail" }).toContain("thumbnail");
        });

        test("Kein play() auf einem Thumbnail ohne gesetztes src", async ({ page }) => {
            await spyOnPlay(page);
            await openTimeline(page);
            await sweepTimeline(page);

            await expect.poll(() => page.evaluate(() => (window as any).played), { message: "play() auf einem Thumbnail" }).toContain("thumbnail");
            expect(await page.evaluate(() => (window as any).playedWithoutSource)).not.toContain("thumbnail");
        });
    });
});

// sizes folgt der Zellbreite: die Monatsspalte ist max(170px, 100vw * 170 / 1920) breit und wächst mit dem Viewport.
test.describe("Thumbnail-Bilder: gewählte Datei", () => {
    test.use({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 2, reducedMotion: "no-preference" });

    test("bei 2560 px und DPR 2 deckt die gewählte Datei jede Zelle in Device-Pixeln", async ({ page }) => {
        await openTimeline(page);

        const width = await container(page).evaluate((element) => element.scrollWidth);

        await scrollToSectionOffset(page, 0);

        for (let left = 0; left < width; left += 400) await scrollContainerTo(page, left);

        await expect.poll(() => page.locator("img.thumbnail[srcset][src]").evaluateAll((images) => images.every((image) => (image as HTMLImageElement).complete)), { message: "Bilder geladen" }).toBe(true);

        const images = await page.locator("img.thumbnail[srcset][src]").evaluateAll((all) =>
            all.map((element) => {
                const image = element as HTMLImageElement;
                const cell = image.closest(".media-cell")!.getBoundingClientRect();
                // naturalWidth rechnet die Dichte der Auswahl heraus; die Dateibreite steht im Deskriptor des gewählten Eintrags.
                const candidates = image.srcset.split(",").map((entry) => entry.trim().split(/\s+/)).map(([url, descriptor]) => ({ url, width: parseInt(descriptor) }));
                const chosen = candidates.find(({ url }) => url === image.currentSrc)!;

                return {
                    file: image.currentSrc,
                    chosenWidth: chosen.width,
                    chosenHeight: (chosen.width * image.naturalHeight) / image.naturalWidth,
                    cellWidth: cell.width * devicePixelRatio,
                    cellHeight: cell.height * devicePixelRatio
                };
            })
        );

        expect(images.length, "geladene Thumbnail-Bilder").toBeGreaterThan(0);

        for (const image of images) {
            expect(image.chosenWidth, `${image.file} so breit wie die Zelle`).toBeGreaterThanOrEqual(image.cellWidth - 1);
            expect(image.chosenHeight, `${image.file} so hoch wie die Zelle`).toBeGreaterThanOrEqual(image.cellHeight - 1);
        }
    });
});
