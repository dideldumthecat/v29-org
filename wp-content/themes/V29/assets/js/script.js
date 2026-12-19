// ------------------------------
// Basis-Elemente
// ------------------------------
const timelineSection = document.querySelector(".timeline-section");
const timelineContainer = document.querySelector(".timeline-container");
const timelineBand = document.querySelector(".timeline-band");
const timelineHeader = document.querySelector(".timeline-header");
const timelineTitles = document.querySelector(".timeline-titles");
const todayLine = document.querySelector(".today-line");

const startButton = document.getElementById("timeline-start");
const todayButton = document.getElementById("timeline-today");
const previousMonthButton = document.getElementById("timeline-previous");
const nextMonthButton = document.getElementById("timeline-next");

// Lightbox
const lightbox = document.getElementById("lightbox");
const track = document.getElementById("lightbox-track");
const segments = document.getElementById("lightbox-segments");
const closeButton = document.getElementById("lightbox-close");
const arrows = document.getElementById("lightbox-arrows");
const previousSlideButton = document.getElementById("lightbox-previous");
const nextSlideButton = document.getElementById("lightbox-next");

const cloneIcon = (name) => document.getElementById("icon-" + name).content.firstElementChild.cloneNode(true);

let mediaList = [];
let activeIndex = 0;

// Monatsdefinition pro Jahr (aus PHP, als JSON in #v29-timeline-config)
const timelineConfig = JSON.parse(document.getElementById("v29-timeline-config")?.textContent || "{}");
const monthsPerYear = timelineConfig.monthsPerYear || {};

// Keep identical to the mobile @media conditions in style.css.
const mobileQuery = window.matchMedia("(max-width: 800px), (orientation: landscape) and (max-height: 500px)");
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

function getSmoothBehavior() {
    return reducedMotionQuery.matches ? "auto" : "smooth";
}

// ------------------------------
// Lightbox-Funktionen
// ------------------------------
// The visual state follows the scroll while it runs; it drives the captions and the segment bar.
function showActive(index) {
    segments.querySelectorAll(".lightbox-segment").forEach((segment, i) => segment.classList.toggle("is-active", i === index));
    track.querySelectorAll(".lightbox-item").forEach((item, i) => item.classList.toggle("is-active", i === index));
    previousSlideButton.style.visibility = index > 0 ? "" : "hidden";
    nextSlideButton.style.visibility = index < mediaList.length - 1 ? "" : "hidden";
}

function goToSlide(index) {
    activeIndex = index;
    centerActive();
    updateActiveMedia();
}

// The settled state (activeIndex) changes once the snap has come to rest; it drives what must not start mid-swipe.
function updateActiveMedia() {
    document.querySelectorAll(".lightbox-item").forEach((item, i) => {
        const video = item.querySelector("video");

        if (video) {
            if (i === activeIndex) {
                video.preload = "auto";
                if (!reducedMotionQuery.matches) video.play().catch(() => {});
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
    page.innerHTML = media.html;

    return page;
}

// A wrapped button text is as wide as the space available; the box shrinks to its longest line, so the arrow sits right
// next to it. Measured per line of the text nodes, like the milestone texts.
function fitButtonToLongestLine(button) {
    button.style.width = "";

    const style = getComputedStyle(button);
    const contentLeft = button.getBoundingClientRect().left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
    const range = document.createRange();
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
    let longestLine = 0;

    while (walker.nextNode()) {
        range.selectNodeContents(walker.currentNode);
        for (const rect of range.getClientRects()) {
            longestLine = Math.max(longestLine, rect.right - contentLeft);
        }
    }

    if (!longestLine) return;

    const arrow = getComputedStyle(button, "::after");
    const arrowWidth = arrow.content === "none" ? 0 : parseFloat(arrow.width) + parseFloat(style.columnGap);
    const frame = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);

    // The extra pixel keeps a single line from wrapping because of sub-pixel rounding.
    button.style.width = Math.ceil(longestLine + arrowWidth + frame) + 1 + "px";
}

const buttonSelector = ".v29-button, .wp-block-button__link";
const buttonWidths = new WeakMap();

const buttonObserver = new ResizeObserver((entries) => {
    entries.forEach(({ target, contentBoxSize }) => {
        const width = contentBoxSize[0].inlineSize;

        if (buttonWidths.get(target) === width) return;

        buttonWidths.set(target, width);
        target.querySelectorAll(buttonSelector).forEach(fitButtonToLongestLine);
    });
});

function renderCarousel() {
    buttonObserver.disconnect();
    track.innerHTML = "";
    segments.replaceChildren(
        ...mediaList.map(() => Object.assign(document.createElement("span"), { className: "lightbox-segment" }))
    );
    segments.hidden = mediaList.length < 2;
    arrows.hidden = mediaList.length < 2;
    segments.style.setProperty("--segment-count", mediaList.length);

    mediaList.forEach((media, i) => {
        const item = document.createElement("div");
        item.className = "lightbox-item";

        if (media.format === "page") {
            item.classList.add("is-page");
            item.appendChild(buildPageSlide(media));
            item.addEventListener("click", (e) => {
                e.stopPropagation();

                if (i !== activeIndex) goToSlide(i);
            });
            track.appendChild(item);
            buttonObserver.observe(item.firstElementChild);
            return;
        }

        // 👉 NEU: Wrapper für Hintergrund
        const mediaWrapper = document.createElement("div");
        mediaWrapper.className = "lightbox-media";

        let el;

        if (media.format === "video") {
            el = document.createElement("video");
            el.preload = i === activeIndex ? "auto" : "metadata";
            el.src = `${media.src}#t=0.1`;
            el.loop = true;
            el.muted = true;
            el.playsInline = true;

            if (reducedMotionQuery.matches) {
                el.controls = true;
            } else if (i === activeIndex) {
                el.autoplay = true;
            }
        } else {
            el = document.createElement("img");
            el.src = media.src;
            mediaWrapper.classList.add("is-zoomable");

            const zoomHint = document.createElement("span");
            zoomHint.className = "lightbox-zoom-hint";
            zoomHint.appendChild(cloneIcon("magnifying-glass-plus"));
            mediaWrapper.appendChild(zoomHint);
        }

        // With known dimensions the slide has its final size before the file loads, so nothing moves afterwards.
        if (media.width && media.height) {
            item.style.setProperty("--item-width", `min(${media.width}px, 60vw)`);
            item.style.setProperty("--ratio", media.width / media.height);
            item.style.setProperty("--natural-width", `${media.width}px`);
            el.style.aspectRatio = `${media.width} / ${media.height}`;
        } else {
            el.addEventListener(media.format === "video" ? "loadedmetadata" : "load", () => {
                if (i === activeIndex) centerActive("instant");
            });
        }

        // 👉 optional: white-image Klasse aus data übernehmen
        if (media.white === true) {
            el.classList.add("white-image");
        }

        const caption = document.createElement("div");
        caption.className = "lightbox-caption";
        caption.innerHTML = media.caption || "";
        item.classList.toggle("has-caption", caption.textContent.trim() !== "");

        // 👉 wichtig: Bild INS WRAPPER
        mediaWrapper.appendChild(el);

        item.appendChild(mediaWrapper);
        item.appendChild(caption);

        item.addEventListener("click", (e) => {
            e.stopPropagation();

            // A link in the active caption opens normally; in any other slide the tap only brings that slide to the center.
            const captionLink = e.target.closest(".lightbox-caption a");

            if (captionLink && i === activeIndex) return;
            if (captionLink) e.preventDefault();

            if (i !== activeIndex) {
                goToSlide(i);
            } else if (media.format !== "video" && e.target.closest(".lightbox-media")) {
                openZoomViewer(media, el);
            }
        });

        track.appendChild(item);
        buttonObserver.observe(caption);
    });

    requestAnimationFrame(() => {
        centerActive("instant");
        showActive(activeIndex);
        updateActiveMedia();
    });
}

function centerActive(behavior = getSmoothBehavior()) {
    const items = document.querySelectorAll(".lightbox-item");
    const activeItem = items[activeIndex];

    requestAnimationFrame(() => {
        activeItem.scrollIntoView({
            behavior,
            inline: "center"
        });
        lightbox.scrollTo({ top: 0, behavior: getSmoothBehavior() });
    });
}

const isLightboxOpen = () => lightbox.style.display === "flex";

// The scrollbar sits inside the lightbox, but its controls are fixed to the viewport and move in by its width. Hidden, the
// lightbox has no box, so the width is 0.
new ResizeObserver(() => {
    document.documentElement.style.setProperty("--lightbox-scrollbar-width", `${lightbox.offsetWidth - lightbox.clientWidth}px`);
}).observe(lightbox);

window.addEventListener("resize", () => {
    if (!isLightboxOpen()) return;

    centerActive("instant");
});

// Everything on the page except the lightbox, its controls and the zoom viewer is inert while the lightbox is open, so
// focus and Tab stay in the gallery.
function setPageInert(inert) {
    document.querySelectorAll("body > :not(#lightbox, #lightbox-segments, #lightbox-close, #lightbox-arrows, .pswp)").forEach((element) => {
        element.inert = inert;
    });
}

// The element that opened the lightbox gets the focus back when it closes.
let lightboxOpener = null;

function openLightbox(mediaData, url, opener = document.activeElement) {
    mediaList = mediaData;
    activeIndex = 0;

    renderCarousel();

    // The history entry lets the back gesture close the lightbox instead of leaving the page.
    if (!isLightboxOpen()) {
        lightboxOpener = opener;
        history.pushState({ v29Lightbox: true }, "", url);
    }

    lightbox.style.display = "flex";
    closeButton.hidden = false;
    lightbox.scrollTop = 0;
    document.body.classList.add("lightbox-open");
    setPageInert(true);
    lightbox.focus({ preventScroll: true });
}

function hideLightbox() {
    zoomViewer?.destroy();
    lightbox.style.display = "none";
    segments.hidden = true;
    arrows.hidden = true;
    closeButton.hidden = true;
    document.body.classList.remove("lightbox-open");
    setPageInert(false);
    lightboxOpener?.focus({ preventScroll: true });
    lightboxOpener = null;
}

// While the lightbox's own history entry is current, closing steps back out of it and popstate hides the lightbox,
// so a close by tap or Escape leaves no entry behind.
function closeLightbox() {
    if (!isLightboxOpen()) return;

    history.state?.v29Lightbox ? history.back() : hideLightbox();
}

// The zoom viewer (PhotoSwipe) has its own history entry on top of the lightbox's, so back closes only the viewer.
// A forward step onto the entry of a closed viewer steps back out again.
window.addEventListener("popstate", () => {
    if (history.state?.v29Zoom) {
        if (!zoomViewer) history.back();
    } else if (history.state?.v29Lightbox) {
        zoomViewer?.close();
    } else if (isLightboxOpen()) {
        hideLightbox();
    }
});

document.addEventListener("keydown", (event) => {
    if (zoomViewer) return;

    if (event.key === "Escape") closeLightbox();

    if (!isLightboxOpen() || event.target instanceof HTMLVideoElement) return;

    if (event.key === "ArrowLeft" && activeIndex > 0) goToSlide(activeIndex - 1);
    if (event.key === "ArrowRight" && activeIndex < mediaList.length - 1) goToSlide(activeIndex + 1);
});

closeButton.addEventListener("click", closeLightbox);
previousSlideButton.addEventListener("click", () => activeIndex > 0 && goToSlide(activeIndex - 1));
nextSlideButton.addEventListener("click", () => activeIndex < mediaList.length - 1 && goToSlide(activeIndex + 1));

// A click with mouse or finger (detail > 0) moves the focus to the lightbox; otherwise a key pressed afterwards would show
// the focus ring on the button. Tab then continues with the next control after the lightbox.
for (const button of [previousSlideButton, nextSlideButton]) {
    button.addEventListener("click", (event) => event.detail > 0 && lightbox.focus({ preventScroll: true }));
}

// ------------------------------
// Zoom viewer
// ------------------------------
const photoSwipeUrl = "/wp-content/themes/V29/assets/vendor/photoswipe/";
const photoSwipeQuery = "?v=" + timelineConfig.photoSwipeVersion;

let zoomViewer = null;
let photoSwipePromise;

// The first call loads script and stylesheet; later calls reuse them.
function loadPhotoSwipe() {
    photoSwipePromise ||= Promise.all([
        import(photoSwipeUrl + "photoswipe.esm.min.js" + photoSwipeQuery),
        new Promise((resolve, reject) => {
            const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: photoSwipeUrl + "photoswipe.css" + photoSwipeQuery });
            link.onload = resolve;
            link.onerror = reject;
            document.head.appendChild(link);
        })
    ]).then(([module]) => module.default, (error) => {
        photoSwipePromise = null;
        throw error;
    });

    return photoSwipePromise;
}

let zoomViewerLoading = false;

// Zoom levels the buttons step through. 1 is one image pixel per CSS pixel; the viewer reports its levels in the same unit.
const zoomSteps = [1, 2, 4];

// The fitted level followed by the steps above it.
const zoomLevelsFrom = (fitted) => [fitted, ...zoomSteps.filter((step) => step > fitted)];

// The next level in a direction (1 or -1) among the fitted level and the steps above it, or undefined at the end.
// The margin keeps a level that only rounds to a step from counting as lying beside it.
function adjacentZoomLevel(slide, direction) {
    const levels = zoomLevelsFrom(slide.zoomLevels.initial);
    const current = slide.currZoomLevel;

    return direction > 0 ? levels.find((level) => level > current + 0.005) : levels.findLast((level) => level < current - 0.005);
}

// Zoom out and in buttons around a percentage button that returns to the fitted level, in the viewer's top bar, with a
// divider before the close button. A visually hidden live region announces the level, since the button's label changes with it.
function registerZoomControls(viewer) {
    let zoomOut;
    let zoomIn;
    let display;
    let status;

    const update = () => {
        const slide = viewer.currSlide;

        if (!slide || !display || !status) return;

        const focused = document.activeElement;
        const percent = Math.round(slide.currZoomLevel * 100) + " %";

        display.textContent = percent;
        zoomOut.disabled = !adjacentZoomLevel(slide, -1);
        display.disabled = zoomOut.disabled;
        zoomIn.disabled = !adjacentZoomLevel(slide, 1);
        display.setAttribute("aria-label", `Zoom ${percent}, ${display.disabled ? "eingepasst" : "einpassen"}`);
        status.textContent = `Zoom ${percent}`;

        // A disabled button drops the focus; it moves to the opposite button so keyboard use can go on.
        if (focused === zoomIn && zoomIn.disabled) zoomOut.focus();
        else if ((focused === zoomOut || focused === display) && display.disabled) zoomIn.focus();
    };

    const step = (direction) => {
        const slide = viewer.currSlide;
        const level = adjacentZoomLevel(slide, direction);

        if (level) slide.zoomTo(level, viewer.getViewportCenterPoint(), viewer.options.zoomAnimationDuration);
    };

    viewer.on("uiRegister", () => {
        viewer.ui.registerElement({
            name: "zoom-out",
            order: 11,
            isButton: true,
            ariaLabel: "Verkleinern",
            onInit(button) {
                zoomOut = button;
                button.replaceChildren(cloneIcon("minus"));
            },
            onClick: () => step(-1)
        });
        viewer.ui.registerElement({
            name: "zoom-display",
            className: "pswp__zoom-display",
            order: 12,
            isButton: true,
            title: "Einpassen",
            onInit(button) {
                display = button;
            },
            onClick() {
                const slide = viewer.currSlide;

                slide.zoomTo(slide.zoomLevels.initial, viewer.getViewportCenterPoint(), viewer.options.zoomAnimationDuration);
            }
        });
        viewer.ui.registerElement({
            name: "zoom-in",
            order: 13,
            isButton: true,
            ariaLabel: "Vergrößern",
            onInit(button) {
                zoomIn = button;
                button.replaceChildren(cloneIcon("plus"));
            },
            onClick: () => step(1)
        });
        viewer.ui.registerElement({ name: "zoom-divider", order: 14 });
        viewer.ui.registerElement({
            name: "zoom-status",
            className: "pswp__zoom-status sr-only",
            order: 15,
            onInit(element) {
                status = element;
                element.setAttribute("aria-live", "polite");
                viewer.on("zoomPanUpdate", update);
                update();
            }
        });
    });
}

async function openZoomViewer(media, image) {
    const width = media.width || image.naturalWidth;
    const height = media.height || image.naturalHeight;

    if (zoomViewer || zoomViewerLoading || !width || !height) return;

    zoomViewerLoading = true;

    try {
        const PhotoSwipe = await loadPhotoSwipe();

        if (!isLightboxOpen()) return;

        history.pushState({ v29Lightbox: true, v29Zoom: true }, "");

        zoomViewer = new PhotoSwipe({
            dataSource: [{ src: media.src, width, height }],
            bgOpacity: 1,
            initialZoomLevel: "fit",
            // The level a click on the fitted image zooms to; without a step above the fitted level it equals it, and clicking does nothing.
            secondaryZoomLevel: (zoomLevel) => zoomLevelsFrom(zoomLevel.initial)[1] ?? zoomLevel.initial,
            maxZoomLevel: 4,
            pinchToClose: false,
            closeOnVerticalDrag: false,
            wheelToZoom: true,
            imageClickAction: "zoom",
            zoom: false,
            bgClickAction: "close",
            // A touch tap never reaches bgClickAction; it arrives here whether it lands on the image or beside it.
            tapAction(point, event) {
                if (!event.target.classList.contains("pswp__img")) this.close();
            },
            showHideAnimationType: reducedMotionQuery.matches ? "none" : "fade",
            closeTitle: "Schließen",
            errorMsg: "Das Bild konnte nicht geladen werden"
        });
        // Closing by the button, Escape or the background steps back out of the viewer's entry, like closeLightbox does for the lightbox's.
        zoomViewer.on("close", () => {
            if (history.state?.v29Zoom) history.back();
        });
        zoomViewer.on("destroy", () => {
            zoomViewer = null;
        });
        registerZoomControls(zoomViewer);
        zoomViewer.init();
        // The viewer's own close icon gives way to ours; pswp__icn keeps its position.
        const icon = cloneIcon("x");

        icon.classList.add("pswp__icn");
        zoomViewer.element.querySelector(".pswp__button--close").replaceChildren(icon);
    } catch (error) {
        console.error(error);
    } finally {
        zoomViewerLoading = false;
    }
}

// A reload keeps the entry's state although the lightbox is gone.
if (history.state?.v29Lightbox) history.replaceState(null, "");

function nearestSlideIndex() {
    const trackRect = track.getBoundingClientRect();
    const center = trackRect.left + trackRect.width / 2;
    const distances = [...track.children].map((item) => {
        const rect = item.getBoundingClientRect();

        return Math.abs(rect.left + rect.width / 2 - center);
    });

    return distances.indexOf(Math.min(...distances));
}

// While the track scrolls, the slide closest to the center is shown as active once per frame. A swipe settles on a
// slide when the scroll events stop for 100 ms; that slide becomes the settled one. The pause keeps a running
// programmatic scroll, whose target is already settled, from being overruled.
let scrollFrame = 0;
let settleTimer;

track.addEventListener("scroll", () => {
    scrollFrame ||= requestAnimationFrame(() => {
        scrollFrame = 0;
        if (isLightboxOpen()) showActive(nearestSlideIndex());
    });

    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
        if (!isLightboxOpen()) return;

        const nearest = nearestSlideIndex();

        if (nearest !== activeIndex) {
            activeIndex = nearest;
            updateActiveMedia();
            lightbox.scrollTo({ top: 0, behavior: getSmoothBehavior() });
        }
    }, 100);
});

// The history entry of the gallery carries the path of its item.
function openItemGallery(button) {
    const media = JSON.parse(button.querySelector(".thumbnail").dataset.media);

    openLightbox(media, `/${encodeURIComponent(button.dataset.slug)}/${location.search}`, button);
}

document.querySelectorAll(".thumbnail-button").forEach((button) => {
    button.addEventListener("click", (e) => {
        e.stopPropagation();
        openItemGallery(button);
    });
});

// A pinch ends in a click on whatever lies under the fingers, so a gesture with more than one pointer, or a click while
// the page is pinched in, doesn't close the lightbox.
let activePointers = 0;
let multiTouchGesture = false;

lightbox.addEventListener("pointerdown", () => {
    if (activePointers === 0) multiTouchGesture = false;
    if (++activePointers > 1) multiTouchGesture = true;
});

["pointerup", "pointercancel"].forEach((type) => {
    lightbox.addEventListener(type, () => {
        activePointers = Math.max(0, activePointers - 1);
    });
});

lightbox.addEventListener("click", () => {
    const discard = multiTouchGesture || (window.visualViewport?.scale ?? 1) > 1.01;

    if (activePointers === 0) multiTouchGesture = false;
    if (!discard) closeLightbox();
});

// ------------------------------
// Hilfsfunktionen
// ------------------------------
function getMonthWidth() {
    return parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--month-width"));
}

// On mobile the titles are full-width bars above the lanes, so there is no title column.
function getLabelWidth() {
    return mobileQuery.matches ? 0 : timelineTitles.getBoundingClientRect().width;
}

function getTodayPosition() {
    const today = new Date();
    const startYear = timelineConfig.startYear || today.getFullYear();

    let monthsSinceStart = 0;

    for (let year = startYear; year < today.getFullYear(); year++) {
        monthsSinceStart += monthsPerYear[year] || 12;
    }

    monthsSinceStart += today.getMonth();

    return getLabelWidth() + monthsSinceStart * getMonthWidth() + getMonthWidth() / 2;
}

function scrollTimelineTo(positionX, positionY = timelineSection.offsetTop) {
    timelineContainer.scrollTo({ left: positionX, behavior: getSmoothBehavior() });
    window.scrollTo({ top: positionY, behavior: getSmoothBehavior() });
    updateTodayLine();
}

// ------------------------------
// Today-Line aktualisieren
// ------------------------------
// todayPosition is measured on load and on resize; a scroll event only subtracts scrollLeft from it.
// The line sits at left: 0 and moves by transform.
let todayPosition = 0;

function refreshTodayPosition() {
    todayPosition = getTodayPosition();
    updateTodayLine();
}

function updateTodayLine(scrollLeft = timelineContainer.scrollLeft) {
    todayLine.style.transform = `translateX(${todayPosition - scrollLeft}px)`;
}

window.addEventListener("resize", refreshTodayPosition);

// ------------------------------
// Breite der Titelspalte: längster Zeilentitel
// ------------------------------
// .timeline-titles bemisst die Spalte per max-content; Zeilen-Grid und Kopfzeile übernehmen das Maß über --label-width.
function updateLabelWidth() {
    timelineSection.style.setProperty("--label-width", getLabelWidth() + "px");
    refreshTodayPosition();
}

new ResizeObserver(updateLabelWidth).observe(timelineTitles);
mobileQuery.addEventListener("change", updateLabelWidth);

// ------------------------------
// Kopfzeilen mit der Timeline mitführen
// ------------------------------
function updateTimelineHeader(scrollLeft = timelineContainer.scrollLeft) {
    timelineHeader.scrollLeft = scrollLeft;
}

window.addEventListener("resize", () => updateTimelineHeader());

// ------------------------------
// Milchglas am Band, solange es haftet
// ------------------------------
// Beobachtet wird eine Linie am oberen Viewport-Rand: Sie schneidet die Timeline-Section, sobald deren Oberkante darüber liegt.
new IntersectionObserver(([entry]) => timelineBand.classList.toggle("is-stuck", entry.isIntersecting), {
    rootMargin: "0px 0px -100% 0px"
}).observe(timelineSection);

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
    timelineContainer.scrollTo({ left: monthScrollTarget, behavior: getSmoothBehavior() });
}

function updateControlButtons(scrollLeft = timelineContainer.scrollLeft) {
    const maxScrollLeft = timelineContainer.scrollWidth - timelineContainer.clientWidth;
    startButton.disabled = previousMonthButton.disabled = scrollLeft <= 1;
    nextMonthButton.disabled = scrollLeft >= maxScrollLeft - 1;
}

previousMonthButton.addEventListener("click", () => scrollTimelineByMonth(-1));
nextMonthButton.addEventListener("click", () => scrollTimelineByMonth(1));
window.addEventListener("resize", () => updateControlButtons());

// ------------------------------
// Today-Line beim Laden
// ------------------------------
document.addEventListener("DOMContentLoaded", () => {
    refreshTodayPosition();
    updateTimelineHeader();
    updateControlButtons();
});

// ------------------------------
// Beim Laden: zum Deep-Link-Item oder zur Today-Line
// ------------------------------
// The server names the deep link in the config when it has resolved the request as one: an item ("/soli-staemme/")
// or a legal text ("/impressum/").
const deepLink = timelineConfig.deepLink;

function findDeepLinkButton() {
    return deepLink?.type === "item" ? document.querySelector(`.thumbnail-button[data-slug="${CSS.escape(deepLink.slug)}"]`) : null;
}

// One run after the load event, when the layout has settled: the timeline is centered on the item of a deep link or on
// the today line, then the gallery or legal text of the deep link opens. The lazy loading of the thumbnails waits for it (timelinePositioned).
const timelinePositioned = new Promise((resolve) => {
    window.addEventListener("load", () => {
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                const deepLinkButton = findDeepLinkButton();

                refreshTodayPosition();

                if (deepLinkButton) {
                    deepLinkButton.scrollIntoView({ behavior: "instant", block: "center", inline: "center" });
                } else {
                    window.scrollTo({ top: 0, behavior: "auto" });
                    timelineContainer.scrollLeft = todayPosition - timelineContainer.clientWidth / 2;
                }

                updateTodayLine();

                if (deepLink) {
                    // The entry of the page loses the path; the entry that the lightbox pushes carries it.
                    history.replaceState(null, "", "/" + location.search);
                    deepLink.type === "legal" ? openLegal(deepLink.name) : deepLinkButton && openItemGallery(deepLinkButton);
                }

                resolve();
            });
        });
    });
});

// ------------------------------
// Impressum und weitere Rechtstexte
// ------------------------------
function openLegal(name, opener) {
    const template = document.getElementById("legal-" + name);

    if (template) openLightbox([{ format: "page", html: template.innerHTML, title: template.dataset.title }], `/${name}/${location.search}`, opener);
}

document.querySelectorAll("[data-legal]").forEach((link) => {
    link.addEventListener("click", (event) => {
        event.preventDefault();
        openLegal(link.dataset.legal, link);
    });
});

// A link with #name opens that text after loading or when the hash changes in the loaded page. The entry itself
// loses the hash first, so the slide's own history entry is the only one that carries it and closing leads back to
// a URL without it.
function openLegalFromHash() {
    const name = location.hash.slice(1);

    if (isLightboxOpen() || !document.getElementById("legal-" + name)) return;

    history.replaceState(null, "", location.pathname + location.search);
    openLegal(name);
}

window.addEventListener("load", openLegalFromHash);
window.addEventListener("hashchange", openLegalFromHash);

// ------------------------------
// Scroll-Listener
// ------------------------------
// Ein Listener für alles, was der Timeline-Scroll nachführt: scrollLeft wird einmal gelesen, dann wird geschrieben.
function onTimelineScroll() {
    const scrollLeft = timelineContainer.scrollLeft;

    updateTodayLine(scrollLeft);
    updateTimelineHeader(scrollLeft);
    updateControlButtons(scrollLeft);
}

timelineContainer.addEventListener("scroll", onTimelineScroll, { passive: true });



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
// Thumbnails tragen ihre Quelle in data-src: thumbnailLoader weist sie zu,
// sobald ein Thumbnail in die Nähe des sichtbaren Timeline-Ausschnitts kommt;
// thumbnailPlayer spielt die Thumbnail-Videos nur, solange sie sichtbar sind.
// Beobachtet wird erst, nachdem das Laden die Timeline auf "Heute" oder das Deep-Link-Item gescrollt hat.
let deferredMediaStarted = false;

// Ends the placeholder of a media cell. An error ends it too, so the shimmer does not run forever.
document.querySelectorAll(".thumbnail").forEach((thumbnail) => {
    ["load", "loadeddata", "error"].forEach((type) => {
        thumbnail.addEventListener(type, () => thumbnail.closest(".media-cell").classList.add("is-loaded"), { once: true });
    });
});

// Both observers call this; the second call finds the src attribute and does nothing.
function loadThumbnail(target) {
    if (target.hasAttribute("src")) return;

    target.closest(".media-cell").classList.add("is-loading");
    if (target.dataset.srcset) target.srcset = target.dataset.srcset;
    target.src = target.dataset.src;
    thumbnailLoader.unobserve(target);
}

const thumbnailLoader = new IntersectionObserver((entries) => {
    entries.forEach(({ target, isIntersecting }) => {
        if (isIntersecting) loadThumbnail(target);
    });
}, { root: timelineContainer, rootMargin: "0px 150% 0px 150%" });

const thumbnailPlayer = new IntersectionObserver((entries) => {
    entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) return target.pause();

        loadThumbnail(target);
        target.play().catch(() => {});
    });
});

function loadDeferredMedia() {
    if (deferredMediaStarted) return;
    deferredMediaStarted = true;

    timelinePositioned.then(() => {
        document.querySelectorAll(".thumbnail[data-src]").forEach((thumbnail) => {
            thumbnailLoader.observe(thumbnail);
            if (thumbnail.tagName === "VIDEO" && !reducedMotionQuery.matches) thumbnailPlayer.observe(thumbnail);
        });
    });
}

window.V29Hero.firstLoad.then(loadDeferredMedia);

document.addEventListener("DOMContentLoaded", () => setTimeout(loadDeferredMedia, 60000));
