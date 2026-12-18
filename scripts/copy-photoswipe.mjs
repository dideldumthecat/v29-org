import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = join(root, "node_modules/photoswipe");
const target = join(root, "wp-content/themes/V29/assets/vendor/photoswipe");

mkdirSync(target, { recursive: true });
for (const file of ["dist/photoswipe.esm.min.js", "dist/photoswipe.css", "LICENSE"]) {
    copyFileSync(join(source, file), join(target, file.split("/").pop()));
}
