import { expect, test as base, type Locator, type Page, type Route } from "@playwright/test";

export { expect };

// Bricht Video-Requests aus den Uploads ab; mit test.use({ blockVideos: false }) laden sie.
export const test = base.extend<{ blockVideos: boolean }>({
    blockVideos: [true, { option: true }],
    page: async ({ page, blockVideos }, use) => {
        if (blockVideos) await page.route(/\/wp-content\/uploads\/.*\.(mp4|mov|webm)(\?|$)/i, (route) => route.abort());

        await use(page);
    }
});

export const band = (page: Page) => page.locator(".timeline-band");
export const controls = (page: Page) => page.locator(".timeline-controls");
export const section = (page: Page) => page.locator(".timeline-section");
export const container = (page: Page) => page.locator(".timeline-container");

// Rechnet einen CSS-Längenausdruck (z. B. "var(--band-height)") im Kontext des Elements in Pixel um.
export function lengthOf(locator: Locator, expression: string): Promise<number> {
    return locator.evaluate((element, expression) => {
        const probe = document.createElement("div");

        probe.style.cssText = `position: absolute; visibility: hidden; width: ${expression}`;
        element.appendChild(probe);

        const width = probe.getBoundingClientRect().width;

        probe.remove();

        return width;
    }, expression);
}

export function rectOf(locator: Locator) {
    return locator.evaluate((element) => {
        const { top, bottom, left, right, width, height } = element.getBoundingClientRect();

        return { top, bottom, left, right, width, height };
    });
}

export function expectNear(actual: number, expected: number, tolerance: number, label: string) {
    expect(Math.abs(actual - expected), `${label}: ${actual} statt ${expected} (±${tolerance})`).toBeLessThanOrEqual(tolerance);
}

export const scrollPositionOf = (page: Page) =>
    page.evaluate(() =>
        [window.scrollY, document.querySelector(".timeline-container")!.scrollLeft, document.getElementById("lightbox")!.scrollTop, document.getElementById("lightbox-track")!.scrollLeft]
            .map(Math.round)
            .join(",")
    );

// Wartet, bis die Scrollposition über mehrere Abfragen unverändert bleibt. Scroll-Snapping verschiebt sie nach dem scrollTo noch.
export async function waitForScrollSettled(page: Page) {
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

export async function scrollPageTo(page: Page, top: number) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), top);
    await waitForScrollSettled(page);
}

export async function scrollContainerTo(page: Page, left: number) {
    await container(page).evaluate((element, left) => element.scrollTo({ left, behavior: "instant" }), left);
    await waitForScrollSettled(page);
}

export async function openTimeline(page: Page) {
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    // script.js springt nach dem load-Event zur Heute-Linie.
    await expect.poll(() => scrollLeftOf(page), { message: "Sprung zur Heute-Linie" }).toBeGreaterThan(0);
    await waitForScrollSettled(page);
}

// Scrollt so, dass die Oberkante von .timeline-section `offset` Pixel über der Viewport-Oberkante liegt.
export async function scrollToSectionOffset(page: Page, offset: number) {
    const sectionTop = await page.evaluate(() => document.querySelector(".timeline-section")!.getBoundingClientRect().top + window.scrollY);

    await scrollPageTo(page, sectionTop + offset);
}

// Abstand der Oberkante des Zeilentitels zur Oberkante der Section – unabhängig von der Scrollposition.
export function titleOffsetInSection(page: Page, rowIndex: number) {
    return page.evaluate((rowIndex) => {
        const title = document.querySelectorAll(".row-title")[rowIndex].getBoundingClientRect();

        return title.top - document.querySelector(".timeline-section")!.getBoundingClientRect().top;
    }, rowIndex);
}

// Scrollt so, dass die Oberkante des Zeilentitels `top` Pixel unter der Viewport-Oberkante liegt.
export async function scrollTitleTo(page: Page, rowIndex: number, top: number) {
    await scrollToSectionOffset(page, (await titleOffsetInSection(page, rowIndex)) - top);
}

// Eine Zeile aus der Mitte, damit darüber und darunter genug Seite zum Scrollen bleibt.
export async function middleRowIndex(page: Page) {
    return Math.floor((await page.locator(".row-title").count()) / 2);
}

export const scrollLeftOf = (page: Page) => container(page).evaluate((element) => element.scrollLeft);

export function expectScrollLeftNear(page: Page, expected: number, tolerance: number, label: string) {
    return expect
        .poll(async () => Math.abs((await scrollLeftOf(page)) - expected), { message: `${label}: erwartet ${expected} (±${tolerance})` })
        .toBeLessThanOrEqual(tolerance);
}

// Hält die Thumbnail-Anfragen an wp-content/uploads zurück, bis der Test sie freigibt. Das Hintergrundbild darf durch,
// denn das load-Event, auf das script.js mit dem Nachladen wartet, wartet auf dieses Bild.
export async function holdThumbnails(page: Page) {
    const held: Route[] = [];

    await page.route(/\/wp-content\/uploads\//, async (route) => {
        const url = route.request().url();

        if (await page.evaluate((url) => document.getElementById("bg")?.src === url, url)) return route.continue();

        held.push(route);
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect.poll(() => held.length, { message: "Thumbnail-Anfragen kommen an" }).toBeGreaterThan(0);

    return () => Promise.all(held.map((route) => route.continue().catch(() => {})));
}

// ---------------------------------------------------------------------------------------------------------
// Galerie
// ---------------------------------------------------------------------------------------------------------
export const lightbox = (page: Page) => page.locator("#lightbox");
export const slides = (page: Page) => page.locator(".lightbox-item");
export const segmentBar = (page: Page) => page.locator("#lightbox-segments");

declare const activeIndex: number;
declare const track: HTMLElement;

export const activeSlideIndex = (page: Page) => slides(page).evaluateAll((items) => items.findIndex((item) => item.classList.contains("is-active")));
export const activeSegmentIndex = (page: Page) => page.locator(".lightbox-segment").evaluateAll((items) => items.findIndex((item) => item.classList.contains("is-active")));

export type SlideKind = "image" | "pageWithIframe";

// Öffnet die Galerie mit Bildern aus den vorhandenen Thumbnails und, wenn gewünscht, einer Seiten-Slide mit iframe.
export async function openGallery(page: Page, kinds: SlideKind[]) {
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
export const waitForGalleryFrames = (page: Page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));

// Die aktive Slide liegt in der Mitte des Tracks, sobald das Zentrieren (und das Laden der Bilder) durch ist.
export function expectActiveSlideCentered(page: Page) {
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
export async function scrollTrackToSlide(page: Page, index: number) {
    await page.evaluate((index) => {
        const track = document.getElementById("lightbox-track")!;
        const rect = track.children[index].getBoundingClientRect();
        const trackRect = track.getBoundingClientRect();

        track.scrollTo({ left: track.scrollLeft + rect.left + rect.width / 2 - (trackRect.left + trackRect.width / 2), behavior: "instant" });
    }, index);
}

export async function expectActiveSlide(page: Page, index: number) {
    await expect.poll(() => activeSlideIndex(page), { message: "aktive Slide" }).toBe(index);
    await expect.poll(() => activeSegmentIndex(page), { message: "aktives Segment folgt" }).toBe(index);
    await expect.poll(() => page.evaluate(() => activeIndex), { message: "verweilte Slide folgt nach dem Einrasten" }).toBe(index);
}

// Die Leiste klebt 1.5 rem über dem unteren Viewport-Rand, mittig, über der Lightbox, und bleibt bei Slide-Wechseln stehen.
export async function expectBarFixed(page: Page, viewportWidth: number, viewportHeight: number) {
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

// Eine Medien-Slide nutzt die Höhe zwischen 12 px Rand oben und der Zeile aus Segmentleiste und Pfeilen unten: die
// Pfeil-Kästen reichen 44 px hoch (24 px Abstand der Leiste + 2 px bis zu ihrer Mitte + 16 px = 42 px, per Touch-Ziel
// auf 44 px angehoben), darüber 8 px Luft.
export const galleryTopMargin = 12;
export const galleryBottomZone = 44 + 8;

export const svgImage = (width: number, height: number, color: string) =>
    "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/></svg>`);

export const longCaption = "4.7.2025: Die Gruppe V29 ist eine Initiative von aktuell neun Architekt*innen aus Praxis und Lehre, die sich interdisziplinär kontinuierlich erweitert.";

// Öffnet die Galerie mit Medien bekannter Maße: standardmäßig breit, sehr schmal (unter der Mindestbreite der Beschriftung) und im Hochformat.
export async function openSyntheticGallery(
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

export const syntheticWide = { format: "image", src: svgImage(1600, 900, "#c33"), width: 1600, height: 900, caption: "Hausversammlung im Hof, Sommer 2023." };

// ---------------------------------------------------------------------------------------------------------
// Galerie: Zoom-Viewer, Schließen-Button, Pfeile
// ---------------------------------------------------------------------------------------------------------
export const viewer = (page: Page) => page.locator(".pswp");
export const zoomOutButton = (page: Page) => page.locator(".pswp__button--zoom-out");
export const zoomInButton = (page: Page) => page.locator(".pswp__button--zoom-in");
export const zoomDisplay = (page: Page) => page.locator(".pswp__zoom-display");
export const closeButton = (page: Page) => page.locator("#lightbox-close");
export const previousArrow = (page: Page) => page.locator("#lightbox-previous");
export const nextArrow = (page: Page) => page.locator("#lightbox-next");
export const syntheticMedia = (count: number) => Array.from({ length: count }, (_, index) => ({ ...syntheticWide, src: svgImage(1600 + index, 900, "#c33"), caption: `Bild ${index + 1}` }));
export const historyState = (page: Page) => page.evaluate(() => history.state);

export async function openViewer(page: Page) {
    await page.locator(".lightbox-item.is-active .lightbox-media img").click();
    await expect(viewer(page)).toBeVisible();
    await expect(page.locator("img.pswp__img")).toBeVisible();
}
