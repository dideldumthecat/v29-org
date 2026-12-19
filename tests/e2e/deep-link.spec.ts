import { execFileSync } from "node:child_process";
import { type Page } from "@playwright/test";
import { expect, test, openTimeline, scrollLeftOf, waitForScrollSettled, lightbox, slides, expectNear } from "./helpers";

const itemButtons = (page: Page) => page.locator(".thumbnail-button[data-slug]");

// Ein Item aus der Mitte der Timeline (oder das mit dem Index), damit es weder am Rand liegt noch zufällig schon bei der Heute-Linie.
async function pickSlug(page: Page, index?: number) {
    await openTimeline(page);

    // Fixtures anderer Tests (v29-test-…) existieren nur kurz und kommen nicht in Frage.
    const slugs = (await itemButtons(page).evaluateAll((buttons) => buttons.map((button) => (button as HTMLElement).dataset.slug!))).filter((slug) => !slug.startsWith("v29-test-"));

    expect(slugs.length, "Items mit Galerie vorhanden").toBeGreaterThan(2);

    return slugs[index ?? Math.floor(slugs.length / 2)];
}

const buttonOf = (page: Page, slug: string) => page.locator(`.thumbnail-button[data-slug="${slug}"]`);

// Abstand der Item-Mitte zur Mitte des Containers; am Anfang oder Ende des Scrollbereichs kann ein Item nicht zentriert liegen.
async function expectCentered(page: Page, slug: string) {
    await waitForScrollSettled(page);

    const { offset, clamped } = await page.evaluate((slug) => {
        const scroller = document.querySelector(".timeline-container")!;
        const button = document.querySelector(`.thumbnail-button[data-slug="${slug}"]`)!.getBoundingClientRect();
        const box = scroller.getBoundingClientRect();

        return {
            offset: (button.left + button.right) / 2 - (box.left + box.right) / 2,
            clamped: scroller.scrollLeft <= 1 || scroller.scrollLeft >= scroller.scrollWidth - scroller.clientWidth - 1
        };
    }, slug);

    if (!clamped) expectNear(offset, 0, 2, "Item mittig in der Timeline");
}

// Die Slides der geöffneten Galerie stammen aus dem data-media des Thumbnails.
async function expectGalleryOf(page: Page, slug: string) {
    const media = await buttonOf(page, slug).locator(".thumbnail").evaluate((thumbnail) => JSON.parse((thumbnail as HTMLElement).dataset.media!));

    await expect(lightbox(page)).toBeVisible();
    await expect(slides(page)).toHaveCount(media.length);
}

const wp = (...args: string[]) => execFileSync("ddev", ["wp", ...args], { encoding: "utf8" }).trim().split("\n").pop()!;

// Legt einen Beitrag ohne den Eintrag in der Änderungsübersicht an, die stündlich per Mail geht.
const createPost = (fields: string) => wp("eval", `remove_action('transition_post_status', 'v29_log_content_change'); echo wp_insert_post([${fields}]);`);

// Fixtures mit Galerie (ein Bild) in der ersten Zeile; ihre Titel beginnen mit v29-test, ihre Slugs mit v29-test-.
const quietly = (php: string) => wp("eval", `remove_action('transition_post_status', 'v29_log_content_change'); ${php}`);

const createGalleryItem = (title: string) =>
    Number(
        quietly(
            `$row = get_terms(['taxonomy' => 'v29_row', 'hide_empty' => false, 'fields' => 'ids', 'number' => 1])[0];
            $image = get_posts(['post_type' => 'attachment', 'post_mime_type' => 'image', 'numberposts' => 1, 'fields' => 'ids'])[0];
            $item = wp_insert_post(['post_type' => 'v29_timeline_item', 'post_status' => 'publish', 'post_title' => '${title}']);
            wp_set_object_terms($item, [$row], 'v29_row');
            update_field('field_v29_item_type', 'media', $item);
            update_field('field_v29_start_date', date('Ymd'), $item);
            update_field('field_v29_gallery', [['field_v29_gallery_slide_type' => 'media', 'field_v29_gallery_file' => $image]], $item);
            echo $item;`
        )
    );

// Speichert das Item, wie es der Editor tut: mit demselben oder einem neuen Titel.
const saveItem = (id: number, title: string) => quietly(`wp_update_post(['ID' => ${id}, 'post_title' => '${title}']);`);

const slugOf = (id: number) => wp("post", "get", String(id), "--field=post_name");
const deletePosts = (...ids: number[]) => wp("post", "delete", ...ids.map(String), "--force");

const pathOf = (page: Page) => new URL(page.url()).pathname;
const searchOf = (page: Page) => new URL(page.url()).search;

test.describe("Klick auf ein Thumbnail", () => {
    test("setzt den Item-Pfad, Zurück schließt die Galerie und führt auf /", async ({ page }) => {
        const slug = await pickSlug(page);

        await buttonOf(page, slug).click();
        await expectGalleryOf(page, slug);
        expect(pathOf(page)).toBe(`/${slug}/`);

        await page.goBack();
        await expect(lightbox(page)).toBeHidden();
        expect(pathOf(page)).toBe("/");
    });

    test("behält die Query-Parameter im Item-Pfad und beim Schließen", async ({ page }) => {
        const slug = await pickSlug(page);

        await page.goto("/?utm_source=ig&fbclid=x");
        await expect.poll(() => scrollLeftOf(page), { message: "Sprung zur Heute-Linie" }).toBeGreaterThan(0);
        await buttonOf(page, slug).click();
        await expect(lightbox(page)).toBeVisible();
        expect(pathOf(page)).toBe(`/${slug}/`);
        expect(searchOf(page)).toBe("?utm_source=ig&fbclid=x");

        await page.keyboard.press("Escape");
        await expect(lightbox(page)).toBeHidden();
        expect(pathOf(page)).toBe("/");
        expect(searchOf(page)).toBe("?utm_source=ig&fbclid=x");
    });

    test("Der Impressum-Link setzt den Pfad, Schließen führt auf /", async ({ page }) => {
        await openTimeline(page);
        await page.locator('[data-legal="impressum"]').click();
        await expect(lightbox(page)).toBeVisible();
        expect(pathOf(page)).toBe("/impressum/");
        expect(new URL(page.url()).hash).toBe("");

        await page.keyboard.press("Escape");
        await expect(lightbox(page)).toBeHidden();
        expect(pathOf(page)).toBe("/");
    });
});

for (const [name, viewport] of [
    ["Desktop", { width: 1440, height: 900 }],
    ["mobil", { width: 390, height: 844 }]
] as const) {
    test.describe(`Aufruf über den Item-Pfad (${name})`, () => {
        test.use({ viewport });

        for (const withSlash of [true, false]) {
            test(`${withSlash ? "mit" : "ohne"} Slash: Status 200, richtige Galerie, Item zentriert und im Viewport`, async ({ page }) => {
                const slug = await pickSlug(page);
                const response = await page.goto(withSlash ? `/${slug}/` : `/${slug}`);

                // Ohne Slash leitet WordPress auf die kanonische Form um; die Antwort der Seite ist dann 200.
                expect(response!.status()).toBe(200);
                await expectGalleryOf(page, slug);
                expect(pathOf(page), "Eintrag der Galerie trägt den Item-Pfad").toBe(`/${slug}/`);
                expect(await page.evaluate(() => history.state?.v29Lightbox)).toBe(true);
                // Die Position gehört dem Item; das Heute-Scrolling überschreibt sie nicht.
                await expectCentered(page, slug);

                await page.keyboard.press("Escape");
                await expect(lightbox(page)).toBeHidden();
                await expect(buttonOf(page, slug)).toBeInViewport();
                await expectCentered(page, slug);
            });
        }

        test("mit Parametern aus Shortenern und In-App-Browsern: Galerie öffnet, Parameter bleiben nach dem Schließen", async ({ page }) => {
            const slug = await pickSlug(page);

            await page.goto(`/${slug}/?utm_source=ig&fbclid=x`);
            await expectGalleryOf(page, slug);
            expect(searchOf(page)).toBe("?utm_source=ig&fbclid=x");

            await page.keyboard.press("Escape");
            await expect(lightbox(page)).toBeHidden();
            expect(pathOf(page)).toBe("/");
            expect(searchOf(page)).toBe("?utm_source=ig&fbclid=x");
        });

        test("Schließen: URL /, Fokus auf dem Thumbnail-Button, Item sichtbar, auch nach Zurück", async ({ page }) => {
            const slug = await pickSlug(page);

            await page.goto(`/${slug}/`);
            await expectGalleryOf(page, slug);
            await page.locator("#lightbox-close").click();
            await expect(lightbox(page)).toBeHidden();
            expect(pathOf(page)).toBe("/");
            await expect(buttonOf(page, slug)).toBeFocused();
            await expect(buttonOf(page, slug)).toBeInViewport();
            await expect(buttonOf(page, slug).locator(".thumbnail"), "Lazy Loading greift für das angesteuerte Item").toHaveAttribute("src", /.+/);

            await page.goto(`/${slug}/`);
            await expectGalleryOf(page, slug);
            await page.goBack();
            await expect(lightbox(page)).toBeHidden();
            expect(pathOf(page)).toBe("/");
            await expect(buttonOf(page, slug)).toBeFocused();
        });
    });
}

test.describe("Alles andere bleibt wie bisher", () => {
    let textSlug: string | undefined;

    test.beforeAll(() => {
        try {
            textSlug = execFileSync("ddev", ["wp", "post", "list", "--post_type=v29_timeline_item", "--post_status=publish", "--meta_key=item_type", "--meta_value=text", "--field=post_name"], { encoding: "utf8" })
                .split("\n")
                .find((slug) => /[a-z]/.test(slug));
        } catch {
            textSlug = undefined;
        }
    });

    test("Unbekannter Pfad ist eine 404 ohne Galerie", async ({ page }) => {
        for (const path of ["/gibt-es-nicht/", "/gibt-es-nicht"]) {
            const response = await page.goto(path);

            expect(response!.status(), path).toBe(404);
            expect(pathOf(page)).toBe(path);
            await expect(lightbox(page)).toBeHidden();
        }
    });

    // Seiten sind für Besucher nur Slides; ein Item gewinnt gegen eine Seite mit demselben Slug.
    test("Eine Seite mit dem Slug eines Items: Der Pfad öffnet die Galerie des Items", async ({ page }) => {
        // Ein eigenes Item: Mit einer veröffentlichten Seite gleichen Namens leitet WordPress auch /x/<slug>/ auf die Seite um.
        const slug = await pickSlug(page, 1);
        let pageId: string | undefined;

        try {
            pageId = createPost(`'post_type' => 'page', 'post_status' => 'publish', 'post_title' => 'Deep-Link-Test', 'post_name' => '${slug}'`);
        } catch {
            test.skip(true, "Testseite per ddev wp nicht anlegbar");
        }

        try {
            expect(wp("post", "get", pageId!, "--field=post_name"), "Seite trägt den Item-Slug").toBe(slug);
            expect((await page.goto(`/${slug}/`))!.status()).toBe(200);
            await expectGalleryOf(page, slug);
            await expect(page.locator("body")).not.toHaveClass(new RegExp(`page-id-${pageId}\\b`));
        } finally {
            wp("post", "delete", pageId!, "--force");
        }
    });

    // Seiten dienen nur als eingebettete Slides und dürfen privat sein; ein Entwurf wird nicht eingebettet.
    test("Eine private Seite erscheint als Page-Slide, ihre eigene URL ist ausgeloggt 404, ein Entwurf erscheint nicht", async ({ page }) => {
        let fixture: { item: number; itemSlug: string; privatePage: number; privateSlug: string; draftPage: number } | undefined;

        try {
            fixture = JSON.parse(
                wp(
                    "eval",
                    `remove_action('transition_post_status', 'v29_log_content_change');
                    $row = get_terms(['taxonomy' => 'v29_row', 'hide_empty' => false, 'fields' => 'ids', 'number' => 1])[0];
                    $image = get_posts(['post_type' => 'attachment', 'post_mime_type' => 'image', 'numberposts' => 1, 'fields' => 'ids'])[0];
                    $private = wp_insert_post(['post_type' => 'page', 'post_status' => 'private', 'post_title' => 'v29-test Privat', 'post_content' => '<p>PRIVATE-SLIDE-TEXT</p>']);
                    $draft = wp_insert_post(['post_type' => 'page', 'post_status' => 'draft', 'post_title' => 'v29-test Entwurf', 'post_content' => '<p>DRAFT-SLIDE-TEXT</p>']);
                    $item = wp_insert_post(['post_type' => 'v29_timeline_item', 'post_status' => 'publish', 'post_title' => 'v29-test Privat-Slide']);
                    wp_set_object_terms($item, [$row], 'v29_row');
                    update_field('field_v29_item_type', 'media', $item);
                    update_field('field_v29_start_date', date('Ymd'), $item);
                    update_field('field_v29_gallery', [
                        ['field_v29_gallery_slide_type' => 'media', 'field_v29_gallery_file' => $image],
                        ['field_v29_gallery_slide_type' => 'page', 'field_v29_gallery_page' => $private],
                        ['field_v29_gallery_slide_type' => 'page', 'field_v29_gallery_page' => $draft],
                    ], $item);
                    echo json_encode(['item' => $item, 'itemSlug' => get_post_field('post_name', $item), 'privatePage' => $private, 'privateSlug' => get_post_field('post_name', $private), 'draftPage' => $draft]);`
                )
            );
        } catch {
            test.skip(true, "Fixtures per ddev wp nicht anlegbar");
        }

        try {
            expect((await page.goto(`/${fixture!.itemSlug}/`))!.status()).toBe(200);
            await expect(lightbox(page)).toBeVisible();
            await expect(slides(page), "Bild und private Seite, ohne den Entwurf").toHaveCount(2);
            await expect(slides(page).nth(1)).toHaveClass(/is-page/);
            await expect(slides(page).nth(1)).toContainText("PRIVATE-SLIDE-TEXT");
            expect(await page.content()).not.toContain("DRAFT-SLIDE-TEXT");

            expect((await page.goto(`/${fixture!.privateSlug}/`))!.status(), "private Seite ausgeloggt").toBe(404);
            await expect(lightbox(page)).toBeHidden();
        } finally {
            wp("post", "delete", String(fixture!.item), String(fixture!.privatePage), String(fixture!.draftPage), "--force");
        }
    });

    test.describe("Der Slug folgt dem Titel", () => {
        test("Eine Titeländerung ändert den Slug, der alte Slug leitet per 301 auf den neuen um und die Galerie öffnet", async ({ page }) => {
            const id = createGalleryItem("v29-test Slug Alt");

            try {
                expect(slugOf(id)).toBe("v29-test-slug-alt");
                saveItem(id, "v29-test Slug Neu");
                expect(slugOf(id)).toBe("v29-test-slug-neu");

                const response = (await page.goto("/v29-test-slug-alt/?utm_source=ig&fbclid=x"))!;
                const redirect = await response.request().redirectedFrom()!.response();

                expect(redirect!.status()).toBe(301);
                expect(response.status()).toBe(200);
                await expectGalleryOf(page, "v29-test-slug-neu");
                expect(pathOf(page)).toBe("/v29-test-slug-neu/");
                expect(searchOf(page)).toBe("?utm_source=ig&fbclid=x");

                // Ohne Slash wie mit Slash.
                const bare = (await page.goto("/v29-test-slug-alt"))!;

                expect((await bare.request().redirectedFrom()!.response())!.status()).toBe(301);
                await expectGalleryOf(page, "v29-test-slug-neu");
            } finally {
                deletePosts(id);
            }
        });

        test("Der aktuelle Slug eines anderen Items hat Vorrang vor einem alten Slug", async ({ page }) => {
            const first = createGalleryItem("v29-test Vorrang Eins");
            const second = createGalleryItem("v29-test Vorrang Zwei");

            try {
                saveItem(first, "v29-test Vorrang Drei");
                saveItem(second, "v29-test Vorrang Eins");
                expect(slugOf(second), "der freie Slug geht an das zweite Item").toBe("v29-test-vorrang-eins");

                const response = (await page.goto("/v29-test-vorrang-eins/"))!;

                expect(response.request().redirectedFrom(), "keine Umleitung").toBeNull();
                await expectGalleryOf(page, "v29-test-vorrang-eins");
            } finally {
                deletePosts(first, second);
            }
        });

        test("Ein Item ohne Titeländerung behält beim erneuten Speichern seinen Slug", () => {
            const id = createGalleryItem("v29-test Slug Stabil");

            try {
                for (let save = 0; save < 3; save++) {
                    saveItem(id, "v29-test Slug Stabil");
                    expect(slugOf(id)).toBe("v29-test-slug-stabil");
                }
            } finally {
                deletePosts(id);
            }
        });

        test("Zwei gleiche Titel ergeben -2, und das bleibt beim erneuten Speichern stabil", () => {
            const first = createGalleryItem("v29-test Doppelt");
            const second = createGalleryItem("v29-test Doppelt");

            try {
                expect(slugOf(first)).toBe("v29-test-doppelt");
                expect(slugOf(second)).toBe("v29-test-doppelt-2");

                for (let save = 0; save < 3; save++) {
                    saveItem(second, "v29-test Doppelt");
                    saveItem(first, "v29-test Doppelt");
                }

                expect(slugOf(first)).toBe("v29-test-doppelt");
                expect(slugOf(second)).toBe("v29-test-doppelt-2");
            } finally {
                deletePosts(first, second);
            }
        });

        test("Der Titel Impressum ergibt impressum-2, auch nach erneutem Speichern", () => {
            const id = createGalleryItem("Impressum");

            try {
                expect(slugOf(id)).toBe("impressum-2");
                saveItem(id, "Impressum");
                expect(slugOf(id)).toBe("impressum-2");
            } finally {
                deletePosts(id);
            }
        });
    });

    for (const path of ["/", "/?utm_source=ig&fbclid=x"]) {
        test(`${path} ohne Slug: kein Deep Link, keine Lightbox, Timeline bei Heute`, async ({ page }) => {
            await page.goto(path);
            await expect.poll(() => scrollLeftOf(page), { message: "Sprung zur Heute-Linie" }).toBeGreaterThan(0);
            await waitForScrollSettled(page);

            expect(await page.evaluate(() => JSON.parse(document.getElementById("v29-timeline-config")!.textContent!).deepLink)).toBeNull();
            await expect(lightbox(page)).toBeHidden();
            expect(pathOf(page)).toBe("/");

            // Die Linie beginnt in der Mitte des Containers, so wie script.js sie dort hinscrollt.
            const todayLineLeft = await page.locator(".today-line").evaluate((line) => line.getBoundingClientRect().left);

            expectNear(todayLineLeft, page.viewportSize()!.width / 2, 2, "Heute-Linie mittig");
        });
    }

    test("Slug eines Text-Items ist eine 404 ohne Galerie", async ({ page }) => {
        test.skip(!textSlug, "Kein Text-Item per ddev wp gefunden");

        for (const path of [`/${textSlug}/`, `/${textSlug}`]) {
            const response = await page.goto(path);

            expect(response!.status(), path).toBe(404);
            await expect(lightbox(page)).toBeHidden();
        }
    });

    test("Mehrere Segmente und Item-Slug mit Seitenzahl bleiben 404", async ({ page }) => {
        const slug = await pickSlug(page);

        for (const path of [`/${slug}/2/`, `/x/${slug}/`]) {
            expect((await page.goto(path))!.status(), path).toBe(404);
        }
    });

    test("#impressum öffnet das Impressum unter dem Pfad /impressum/", async ({ page }) => {
        await page.goto("/#impressum");
        await expect(lightbox(page)).toBeVisible();
        await expect(slides(page).first()).toHaveClass(/is-page/);
        expect(pathOf(page)).toBe("/impressum/");
    });

    test("Übrige WordPress-URLs antworten unverändert", async ({ page }) => {
        expect((await page.goto("/wp-login.php"))!.status()).toBe(200);
        await expect(page.locator("#loginform")).toBeVisible();

        // fetch statt goto: Firefox lädt Feeds als Download.
        for (const [path, type] of [["/feed/", "application/rss+xml"], ["/wp-sitemap.xml", "application/xml"]]) {
            const response = await page.evaluate(async (path) => {
                const { status, headers } = await fetch(path);

                return { status, type: headers.get("content-type") };
            }, path);

            expect(response.status, path).toBe(200);
            expect(response.type, path).toContain(type);
        }
    });

    test("Der Item-Pfad hat den Start-Canonical und genau eine Canonical-Angabe", async ({ page }) => {
        const slug = await pickSlug(page);

        await page.goto(`/${slug}/`);
        await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://www.v29.org/");
    });
});
