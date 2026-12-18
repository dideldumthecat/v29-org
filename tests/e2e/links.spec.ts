import { execFileSync } from "node:child_process";
import { request } from "@playwright/test";
import { expect, test } from "./helpers";

test.describe("Links im ausgelieferten HTML", () => {
    let anchors: string[];

    test.beforeAll(async () => {
        const client = await request.newContext({ ignoreHTTPSErrors: true, baseURL: "https://v29.ddev.site" });

        anchors = (await (await client.get("/")).text()).match(/<a\b[^>]*>/gi) ?? [];
        await client.dispose();
    });

    test("kein Link trägt rel doppelt oder noreferrer", () => {
        expect(anchors.length).toBeGreaterThan(0);
        expect(anchors.filter((anchor) => (anchor.match(/\brel=/g) ?? []).length > 1)).toEqual([]);
        expect(anchors.filter((anchor) => /noreferrer/i.test(anchor))).toEqual([]);
    });

    test("Externe http(s)-Links öffnen im neuen Tab mit rel=noopener, mailto, tel und Anker nicht", () => {
        const external = anchors.filter((anchor) => /\bhref="https?:\/\//i.test(anchor));
        const other = anchors.filter((anchor) => /\bhref="(mailto:|tel:|#)/i.test(anchor));

        expect(external.length).toBeGreaterThan(0);
        expect(other.length).toBeGreaterThan(0);
        expect(external.filter((anchor) => !/\btarget="_blank"/.test(anchor) || !/\brel="[^"]*\bnoopener\b/.test(anchor))).toEqual([]);
        expect(other.filter((anchor) => /\btarget=/.test(anchor))).toEqual([]);
    });

    // Der Host der eigenen Site gilt mit und ohne www sowie mit beiden Schemata als intern; die Funktion läuft in DDEV.
    test("Links auf die eigene Domain bleiben im selben Tab und bekommen kein rel", () => {
        const output = execFileSync(
            "ddev",
            [
                "wp",
                "eval",
                `$host = wp_parse_url( home_url(), PHP_URL_HOST );
                $other = str_starts_with( $host, 'www.' ) ? substr( $host, 4 ) : 'www.' . $host;
                echo v29_force_link_targets(
                    '<a href="' . home_url( '/seite' ) . '" target="_blank" rel="noreferrer noopener">a</a>'
                    . '<a href="http://' . $other . '/seite">b</a>'
                    . '<a href="https://' . $other . '/seite">c</a>'
                    . '<a href="https://example.org/">d</a>'
                );`
            ],
            { encoding: "utf8" }
        );
        const [own, ownHttp, ownOther, external] = output.match(/<a\b[^>]*>/g)!;

        for (const anchor of [own, ownHttp, ownOther]) {
            expect(anchor).not.toMatch(/\btarget=/);
            expect(anchor).not.toMatch(/\brel=/);
        }

        expect(external).toMatch(/\btarget="_blank"/);
        expect(external).toMatch(/\brel="noopener"/);
    });
});
