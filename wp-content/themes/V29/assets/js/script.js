// ------------------------------
// Basis-Elemente
// ------------------------------
const timelineSection = document.querySelector(".timeline-section");
const timelineContainer = document.querySelector(".timeline-container");
const timelineBand = document.querySelector(".timeline-band");
const timelineHeader = document.querySelector(".timeline-header");
const todayLine = document.querySelector(".today-line");

const startButton = document.getElementById("timeline-start");
const todayButton = document.getElementById("timeline-today");
const previousMonthButton = document.getElementById("timeline-previous");
const nextMonthButton = document.getElementById("timeline-next");

// Lightbox
const lightbox = document.getElementById("lightbox");
const track = document.getElementById("lightbox-track");

let mediaList = [];
let activeIndex = 0;

// Monatsdefinition pro Jahr (aus PHP, siehe window.V29Timeline)
const monthsPerYear = (window.V29Timeline && window.V29Timeline.monthsPerYear) || {};

// ------------------------------
// Lightbox-Funktionen
// ------------------------------
function loadEmbed(item) {
    item.querySelectorAll("iframe[data-src]").forEach((frame) => {
        frame.src = frame.dataset.src;
        frame.removeAttribute("data-src");
    });
}

function updateActiveMedia() {
    const items = document.querySelectorAll(".lightbox-item");

    items.forEach((item, i) => {
        item.classList.toggle("is-active", i === activeIndex);
        if (Math.abs(i - activeIndex) <= 1) loadEmbed(item);

        const video = item.querySelector("video");

        if (video) {
            if (i === activeIndex) {
                video.play().catch(() => {});
            } else {
                video.pause();
                video.currentTime = 0;
            }
        }
    });
}

function buildPageSlide(media) {
    const page = document.createElement("div");
    page.className = "lightbox-content";

    // The parsed template content is inert, so iframes only start loading once their src is restored.
    const template = document.createElement("template");
    template.innerHTML = media.html;
    template.content.querySelectorAll("iframe[src]").forEach((frame) => {
        frame.dataset.src = frame.getAttribute("src");
        frame.removeAttribute("src");
        frame.title ||= media.title;
    });
    page.appendChild(template.content);

    return page;
}

function renderCarousel() {
    track.innerHTML = "";

    mediaList.forEach((media, i) => {
        const item = document.createElement("div");
        item.className = "lightbox-item";

        if (media.format === "page") {
            item.classList.add("is-page");
            item.appendChild(buildPageSlide(media));
            item.addEventListener("click", (e) => {
                e.stopPropagation();

                if (i !== activeIndex) {
                    activeIndex = i;
                    centerActive();
                    updateActiveMedia();
                }
            });
            track.appendChild(item);
            return;
        }

        // 👉 NEU: Wrapper für Hintergrund
        const mediaWrapper = document.createElement("div");
        mediaWrapper.className = "lightbox-media";

        let el;

        if (media.format === "video") {
            el = document.createElement("video");
            el.src = media.src;
            el.loop = true;
            el.muted = true;
            el.playsInline = true;

            if (i === activeIndex) {
                el.autoplay = true;
            }
        } else {
            el = document.createElement("img");
            el.src = media.src;
        }

        el.addEventListener(media.format === "video" ? "loadedmetadata" : "load", () => {
            if (i === activeIndex) centerActive("instant");
        });

        // 👉 optional: white-image Klasse aus data übernehmen
        if (media.white === true) {
            el.classList.add("white-image");
        }

        const caption = document.createElement("div");
        caption.className = "lightbox-caption";
        caption.textContent = media.caption || "";

        // 👉 wichtig: Bild INS WRAPPER
        mediaWrapper.appendChild(el);

        item.appendChild(mediaWrapper);
        item.appendChild(caption);

        item.addEventListener("click", (e) => {
            e.stopPropagation();

            if (i === activeIndex) {
                closeLightbox();
            } else {
                activeIndex = i;
                centerActive();
                updateActiveMedia();
            }
        });

        track.appendChild(item);
    });

    requestAnimationFrame(() => {
        centerActive("instant");
        updateActiveMedia();
    });
}

function centerActive(behavior = "smooth") {
    const items = document.querySelectorAll(".lightbox-item");
    const activeItem = items[activeIndex];

    requestAnimationFrame(() => {
        activeItem.scrollIntoView({
            behavior,
            inline: "center"
        });
        lightbox.scrollTo({ top: 0, behavior: "smooth" });
    });
}

function openLightbox(mediaData) {
    mediaList = mediaData;
    activeIndex = 0;

    renderCarousel();

    lightbox.style.display = "flex";
    lightbox.scrollTop = 0;
    document.body.classList.add("lightbox-open");
}

function closeLightbox() {
    lightbox.style.display = "none";
    document.body.classList.remove("lightbox-open");
}

document.querySelectorAll(".thumbnail").forEach((el) => {
    el.addEventListener("click", (e) => {
        e.stopPropagation();

        const media = JSON.parse(el.dataset.media);
        openLightbox(media);
    });
});

lightbox.addEventListener("click", closeLightbox);

// ------------------------------
// Hilfsfunktionen
// ------------------------------
function getMonthWidth() {
    return parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--month-width"));
}

function getLabelWidth() {
    const labelEl = document.querySelector(".row-title");
    return labelEl ? labelEl.getBoundingClientRect().width : 170;
}

function getTodayPosition() {
    const today = new Date();
    const startYear = (window.V29Timeline && window.V29Timeline.startYear) || today.getFullYear();

    let monthsSinceStart = 0;

    for (let year = startYear; year < today.getFullYear(); year++) {
        monthsSinceStart += monthsPerYear[year] || 12;
    }

    monthsSinceStart += today.getMonth();

    return getLabelWidth() + monthsSinceStart * getMonthWidth() + getMonthWidth() / 2;
}

function scrollTimelineTo(positionX, positionY = timelineSection.offsetTop) {
    timelineContainer.scrollTo({ left: positionX, behavior: "smooth" });
    window.scrollTo({ top: positionY, behavior: "smooth" });
    updateTodayLine();
}

// ------------------------------
// Today-Line aktualisieren
// ------------------------------
function updateTodayLine() {
    const position = getTodayPosition();
    todayLine.style.left = position - timelineContainer.scrollLeft + "px";
}

timelineContainer.addEventListener("scroll", updateTodayLine);

// ------------------------------
// Breite der Titelspalte: längster Zeilentitel
// ------------------------------
// .timeline bemisst die Spalte per max-content; die Kopfzeile ist ein eigenes Grid und übernimmt das Maß über --label-width.
new ResizeObserver(() => {
    timelineSection.style.setProperty("--label-width", getLabelWidth() + "px");
    updateTodayLine();
}).observe(document.querySelector(".row-title"));

// ------------------------------
// Kopfzeilen mit der Timeline mitführen
// ------------------------------
function updateTimelineHeader() {
    timelineHeader.scrollLeft = timelineContainer.scrollLeft;
}

timelineContainer.addEventListener("scroll", updateTimelineHeader);
window.addEventListener("resize", updateTimelineHeader);

// ------------------------------
// Gestapelte Zeilentitel unter der Kopfzeile
// ------------------------------
// Eine Zeile ist gestapelt, sobald ihre Oberkante die Grenze Bandhöhe + Index × Balkenhöhe passiert hat.
// Bei jedem Scroll (höchstens einmal pro Frame) werden alle Zeilen neu bewertet.
// Das Band haftet (Milchglas, .is-stuck), sobald die Oberkante der Timeline-Section über dem Viewport liegt.
// Hat die Unterkante des Zeilencontainers die Unterkante des vollen Stapels erreicht, wird der Stapel ausgeblendet.
const rowTitles = [...document.querySelectorAll(".row-title")];
const stackBars = [...document.querySelectorAll(".timeline-stack__bar")];
const timelineStack = document.querySelector(".timeline-stack");

let bandHeight = 0;
let barHeight = 0;
let stackUpdateQueued = false;

function readStackGeometry() {
    const style = getComputedStyle(timelineSection);

    bandHeight = parseFloat(style.getPropertyValue("--band-height"));
    barHeight = parseFloat(style.getPropertyValue("--bar-height"));
}

function getStackBoundary(index) {
    return bandHeight + index * barHeight;
}

function updateStack() {
    const rects = rowTitles.map((title) => title.getBoundingClientRect());
    const timelineStuck = timelineSection.getBoundingClientRect().top < 0;
    const timelineEnded = timelineContainer.getBoundingClientRect().bottom < getStackBoundary(rowTitles.length);
    const stacked = rects.map((rect, index) => rect.top < getStackBoundary(index));
    const stackedCount = stacked.filter(Boolean).length;

    // Rows stack in order, so the lowest stacked row (index stackedCount - 1) is the current one while more than 1px
    // of it is visible below its slot. Its bar then only titles that rest; CSS derives the glass height from
    // --collapsed-count, the number of full-width bars.
    const lowestIndex = stackedCount - 1;
    const currentIndex = lowestIndex >= 0 && rects[lowestIndex].bottom - getStackBoundary(lowestIndex + 1) > 1 ? lowestIndex : -1;

    stackBars.forEach((bar, index) => {
        bar.hidden = !stacked[index];
        bar.classList.toggle("is-current", index === currentIndex);
    });
    rowTitles.forEach((title, index) => title.classList.toggle("is-current", index === currentIndex));

    timelineBand.classList.toggle("is-stuck", timelineStuck);
    timelineStack.hidden = timelineEnded;
    timelineSection.style.setProperty("--collapsed-count", timelineEnded ? 0 : stackedCount - (currentIndex >= 0 ? 1 : 0));
}

function requestStackUpdate() {
    if (stackUpdateQueued) return;

    stackUpdateQueued = true;
    requestAnimationFrame(() => {
        stackUpdateQueued = false;
        updateStack();
    });
}

function refreshStack() {
    readStackGeometry();
    updateStack();
}

window.addEventListener("scroll", requestStackUpdate, { passive: true });
window.addEventListener("resize", refreshStack);
window.addEventListener("load", refreshStack);
refreshStack();

stackBars.forEach((bar, index) => {
    bar.addEventListener("click", () => {
        const top = window.scrollY + rowTitles[index].getBoundingClientRect().top - getStackBoundary(index);

        window.scrollTo({ top: Math.floor(top), behavior: "smooth" });
    });
});

// ------------------------------
// Link-Pfeil: Milestone-Text auf die längste Zeile schrumpfen
// ------------------------------
// Ein umbrochener Textblock ist so breit wie der verfügbare Platz; gemessen
// wird deshalb jede Zeile der Textknoten einzeln, damit der Pfeil direkt
// rechts neben der längsten Zeile sitzt.
function fitTextToLongestLine(textElement) {
    textElement.style.width = "";

    const left = textElement.getBoundingClientRect().left;
    const range = document.createRange();
    const walker = document.createTreeWalker(textElement, NodeFilter.SHOW_TEXT);
    let longestLine = 0;

    while (walker.nextNode()) {
        range.selectNodeContents(walker.currentNode);
        for (const rect of range.getClientRects()) {
            longestLine = Math.max(longestLine, rect.right - left);
        }
    }

    if (longestLine) {
        textElement.style.width = Math.ceil(longestLine) + "px";
    }
}

const milestoneTextObserver = new ResizeObserver((entries) => {
    entries.forEach((entry) => fitTextToLongestLine(entry.target.querySelector(".cell-text")));
});

document.querySelectorAll("a.cell.milestone").forEach((cell) => milestoneTextObserver.observe(cell));

document.fonts.ready.then(() => {
    document.querySelectorAll("a.cell.milestone .cell-text").forEach(fitTextToLongestLine);
});

// ------------------------------
// Buttons: Start, Heute
// ------------------------------
startButton.addEventListener("click", () => scrollTimelineTo(0));

todayButton.addEventListener("click", () => scrollTimelineTo(getTodayPosition() - timelineContainer.clientWidth / 2));

// ------------------------------
// Buttons: Monat zurück / vor
// ------------------------------
// Die Monatsspalten sind gleich breit; bei scrollLeft = n * Monatsbreite liegt die Spalte n genau an der Titelspalte an, unabhängig von deren Breite.
// Schnelle Folgeklicks gehen vom noch laufenden Ziel aus, nicht von der Zwischenposition der Animation.
let monthScrollTarget = null;
let monthScrollTimer;

function scrollTimelineByMonth(direction) {
    const monthWidth = getMonthWidth();
    const position = (monthScrollTarget ?? timelineContainer.scrollLeft) / monthWidth;
    const month = direction > 0 ? Math.floor(position + 0.01) + 1 : Math.ceil(position - 0.01) - 1;

    monthScrollTarget = month * monthWidth;
    clearTimeout(monthScrollTimer);
    monthScrollTimer = setTimeout(() => (monthScrollTarget = null), 700);
    timelineContainer.scrollTo({ left: monthScrollTarget, behavior: "smooth" });
}

function updateMonthButtons() {
    const maxScrollLeft = timelineContainer.scrollWidth - timelineContainer.clientWidth;
    previousMonthButton.disabled = timelineContainer.scrollLeft <= 1;
    nextMonthButton.disabled = timelineContainer.scrollLeft >= maxScrollLeft - 1;
}

previousMonthButton.addEventListener("click", () => scrollTimelineByMonth(-1));
nextMonthButton.addEventListener("click", () => scrollTimelineByMonth(1));
timelineContainer.addEventListener("scroll", updateMonthButtons);
window.addEventListener("resize", updateMonthButtons);

// ------------------------------
// Today-Line beim Laden
// ------------------------------
document.addEventListener("DOMContentLoaded", () => {
    updateTodayLine();
    updateTimelineHeader();
    updateMonthButtons();
});

// ------------------------------
// Beim Laden automatisch zu Today-Line
// ------------------------------
window.addEventListener("load", () => {
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {

            window.scrollTo({ top: 0, behavior: "auto" });

            const todayPosition = getTodayPosition();

            timelineContainer.scrollLeft =
                todayPosition - timelineContainer.clientWidth / 2;

            updateTodayLine();

        });
    });
});

// ------------------------------
// Row highlight
// ------------------------------
document.querySelectorAll(".row-title").forEach((title) => {
    title.addEventListener("click", () => {
        const cells = [];
        let next = title.nextElementSibling;

        while (next && !next.classList.contains("row-title")) {
            cells.push(next);
            next = next.nextElementSibling;
        }

        cells.forEach((cell) => cell.classList.toggle("row-highlight"));
        title.classList.toggle("row-highlight");
    });
});

// ------------------------------
// Impressum
// ------------------------------
const impressumOverlay = document.getElementById("impressum-overlay");
const impressumClose = document.getElementById("impressum-close");
const impressumLink = document.getElementById("impressum-link");

impressumLink.addEventListener("click", (e) => {
    e.preventDefault();
    impressumOverlay.style.display = "flex";
    document.body.classList.add("impressum-open");
});

impressumClose.addEventListener("click", () => {
    impressumOverlay.style.display = "none";
    document.body.classList.remove("impressum-open");
});


// ------------------------------
// Background
// ------------------------------

const bgImages = [
    { x: 0, src: "/wp-content/themes/V29/assets/images/bg_a.webp" },
    { x: 2000, src: "/wp-content/themes/V29/assets/images/bg_b.webp" },
    { x: 4000, src: "/wp-content/themes/V29/assets/images/bg_c.webp" }
];

const bgA = document.getElementById("bg-a");
const bgB = document.getElementById("bg-b");

let backgroundsLoaded = false;

function updateBackground() {
    if (!backgroundsLoaded) return;

    const scrollX = timelineContainer.scrollLeft;

    // Index berechnen
    let index = 0;
    for (let i = 0; i < bgImages.length - 1; i++) {
        if (scrollX >= bgImages[i].x && scrollX <= bgImages[i + 1].x) {
            index = i;
            break;
        }
    }

    const current = bgImages[index];
    const next = bgImages[index + 1] || bgImages[0]; // Tile: nächstes ist erstes, falls am Ende

    const range = next.x - current.x || 1;
    let t = (scrollX - current.x) / range;
    t = Math.max(0, Math.min(1, t));

    const eased = t * t * (3 - 2 * t);

    // Direkt setzen, keine dataset-Prüfung
    bgA.src = current.src;
    bgB.src = next.src;

    // Tile Crossfade
    bgA.style.opacity = 1 - eased;
    bgB.style.opacity = eased;
}

// Scroll-Listener
timelineContainer.addEventListener("scroll", updateBackground);



// ------------------------------
// Titel-Video
// ------------------------------

const titleVideo = document.getElementById("title-video");

function playTitleVideo() {
    if (window.V29Hero.mayPlay) titleVideo.play().catch(() => {});
}

let resizeTimeout;

window.addEventListener("resize", () => {
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(window.V29Hero.selectSource, 150);
});

const videoObserver = new IntersectionObserver((entries) => {
    entries[0].isIntersecting ? playTitleVideo() : titleVideo.pause();
}, { threshold: 0 });

videoObserver.observe(titleVideo);

document.addEventListener("visibilitychange", () => {
    document.hidden ? titleVideo.pause() : playTitleVideo();
});

// ------------------------------
// Nachladen nach dem Hero-Video
// ------------------------------
// bg_b und bg_c werden vorgeladen, erst dann überblendet updateBackground.
// Thumbnails tragen ihre Quelle in data-src: thumbnailLoader weist sie zu,
// sobald ein Thumbnail in die Nähe des sichtbaren Timeline-Ausschnitts kommt;
// thumbnailPlayer spielt die Thumbnail-Videos nur, solange sie sichtbar sind.
// Beobachtet wird erst, nachdem das Laden die Timeline auf "Heute" gescrollt hat.
let deferredMediaStarted = false;

const timelinePositioned = new Promise((resolve) => {
    window.addEventListener("load", () => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
});

const thumbnailLoader = new IntersectionObserver((entries) => {
    entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) return;

        target.src = target.dataset.src;
        thumbnailLoader.unobserve(target);
    });
}, { root: timelineContainer, rootMargin: "0px 150% 0px 150%" });

const thumbnailPlayer = new IntersectionObserver((entries) => {
    entries.forEach(({ target, isIntersecting }) => {
        isIntersecting ? target.play().catch(() => {}) : target.pause();
    });
});

function loadDeferredMedia() {
    if (deferredMediaStarted) return;
    deferredMediaStarted = true;

    Promise.all(
        bgImages.slice(1).map(({ src }) => new Promise((resolve) => {
            const image = new Image();
            image.onload = resolve;
            image.src = src;
        }))
    ).then(() => {
        backgroundsLoaded = true;
        updateBackground();
    });

    timelinePositioned.then(() => {
        document.querySelectorAll(".thumbnail[data-src]").forEach((thumbnail) => {
            thumbnailLoader.observe(thumbnail);
            if (thumbnail.tagName === "VIDEO") thumbnailPlayer.observe(thumbnail);
        });
    });
}

window.V29Hero.firstLoad.then(loadDeferredMedia);

document.addEventListener("DOMContentLoaded", () => setTimeout(loadDeferredMedia, 60000));
