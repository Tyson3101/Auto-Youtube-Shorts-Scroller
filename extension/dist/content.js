// ------------------------------
// CONSTANT SELECTORS VARIABLES
// ------------------------------
const VIDEOS_LIST_SELECTORS = [
    ".reel-video-in-sequence",
    ".reel-video-in-sequence-new",
];
const CURRENT_SHORT_SELECTOR = "ytd-reel-video-renderer";
const LIKE_BUTTON_SELECTOR = "like-button-view-model > toggle-button-view-model > button-view-model > label > button";
const DISLIKE_BUTTON_SELECTOR = "dislike-button-view-model > toggle-button-view-model > button-view-model > label > button";
const COMMENTS_SELECTORS = [
    'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"]',
    '#title-text[title="Comments"]',
];
const LIKES_COUNT_SELECTOR = "#factoids > factoid-renderer:nth-child(1) > div > span.ytwFactoidRendererValue > span";
const VIEW_COUNT_SELECTOR = "#factoids > view-count-factoid-renderer > factoid-renderer > div > span.ytwFactoidRendererValue > span";
const COMMENTS_COUNT_SELECTOR = 'reel-action-bar-view-model button[aria-label*="comment" i] + div > span';
const TITLE_TAGS_SELECTORS = [
    "#items > yt-video-title-header-view-model > h2 > span > span > a",
];
const DESCRIPTION_TAGS_SELECTORS = [
    "#formatted-snippet-text > a",
    "#title > yt-formatted-string > a",
];
const AUTHOUR_NAME_SELECTOR = "yt-reel-metapanel-view-model yt-reel-channel-bar-view-model > span > a";
const AUTHOR_SUBSCRIBE_BUTTON_SELECTOR = "yt-subscribe-button-view-model > yt-animated-action > div > div > button > div";
const AUTHOR_SUBSCRIBE_JOIN_BUTTON_SELECTOR = "yt-reel-channel-bar-view-model button-view-model > button > div";
const SPONSERED_REEL_SELECTOR = "ytd-reel-video-renderer[is-ads-overlay], ad-badge-view-model";
const NEXT_BUTTON_SELECTOR = "#navigation-button-down > ytd-button-renderer > yt-button-shape > button";
const PREVIOUS_BUTTON_SELECTOR = "#navigation-button-up > ytd-button-renderer > yt-button-shape > button";
// ------------------------------
// APP VARIABLES
// ------------------------------
let shortCutToggleKeys = [];
let shortCutInteractKeys = [];
let scrollOnCommentsCheck = false;
let scrollDirection = 1;
let amountOfPlays = 0;
let amountOfPlaysToSkip = 1;
let filterMinLength = "none";
let filterMaxLength = "none";
let filterMinViews = "none";
let filterMaxViews = "none";
let filterMinLikes = "none";
let filterMaxLikes = "none";
let filterMinComments = "none";
let filterMaxComments = "none";
let blockedCreators = [];
let whitelistedCreators = [];
let whitelistSubscriptions = false;
let blockedTags = [];
let scrollOnNoTags = false;
let additionalScrollDelay = 0;
let commentsTipShown = true;
// ------------------------------
// STATE VARIABLES
// ------------------------------
let currentShortId = null;
let previousMetaData = { creatorName: null, viewCount: "" };
let currentVideoElement = null;
let applicationIsOn = false;
let scrollTimeout;
let scrollPending = false;
const MAX_RETRIES = 15;
const RETRY_DELAY_MS = 500;
// ------------------------------
// MAIN FUNCTIONS
// ------------------------------
function startAutoScrolling() {
    if (!applicationIsOn) {
        applicationIsOn = true;
        amountOfPlays = 0;
        currentShortId = null;
        currentVideoElement = null;
    }
    checkForNewShort();
}
function stopAutoScrolling() {
    applicationIsOn = false;
    amountOfPlays = 0;
    clearTimeout(scrollTimeout);
    scrollPending = false;
    if (currentVideoElement) {
        // Adds back the loop attribute to the video element
        currentVideoElement.setAttribute("loop", "true");
        currentVideoElement.removeEventListener("ended", shortEnded);
        currentVideoElement._hasEndEvent = false;
    }
}
async function checkForNewShort() {
    if (!applicationIsOn || !isShortsPage())
        return;
    const currentShort = findShortContainer();
    if (!currentShort)
        return;
    // Checks if the current short is the same as the last one
    if (currentShort?.id != currentShortId) {
        // Prevent scrolling from previous short ending
        if (scrollTimeout)
            clearTimeout(scrollTimeout);
        // Remove event listener from the previous video element
        const previousShort = currentVideoElement;
        if (previousShort) {
            previousShort.removeEventListener("ended", shortEnded);
            previousShort._hasEndEvent = false;
        }
        // Set the new current short id and video element
        const id = parseInt(currentShort.id);
        currentShortId = id;
        currentVideoElement = null;
        scrollPending = false;
        amountOfPlays = 0;
        // Let YouTube update the reused player before checking for an ad
        await new Promise((r) => setTimeout(r, 1000));
        if (id !== currentShortId || !applicationIsOn)
            return;
        if (currentShort.querySelector(SPONSERED_REEL_SELECTOR)) {
            console.log("[Auto Youtube Shorts Scroller] Ad detected, skipping...", id);
            return scrollToNextShort(id, false);
        }
        const video = await waitForVideoElement(currentShort);
        if (id !== currentShortId || !applicationIsOn)
            return;
        currentVideoElement = video;
        if (!currentVideoElement)
            return scrollToNextShort(id, false);
        // Log the current short id
        console.log("[Auto Youtube Shorts Scroller] Current ID of Short: ", currentShortId);
        // Add event listener to the current video element
        console.log("[Auto Youtube Shorts Scroller] Adding event listener to video element...", currentVideoElement);
        currentVideoElement.addEventListener("ended", shortEnded);
        currentVideoElement._hasEndEvent = true;
        // Check if the current short has metadata, with check to see if metadata shows it's an ad.
        const metaDataInformation = await waitForAllMetadata(currentShort);
        if (id !== currentShortId || !applicationIsOn)
            return;
        if (metaDataInformation.isAd) {
            console.log("[Auto Youtube Shorts Scroller] Ad detected, scrolling to next short...");
            return scrollToNextShort(currentShortId, false);
        }
        const isValidShort = await checkShortValidity(currentShort);
        if (metaDataInformation.metaDataLoaded && !isValidShort) {
            console.log("[Auto Youtube Shorts Scroller] Short doesn't meet the filter settings, scrolling to next short...");
            return scrollToNextShort(currentShortId, true);
        }
        // if paused for some reason, try and play the video
        if (currentVideoElement.paused && applicationIsOn) {
            try {
                await currentVideoElement.play();
            }
            catch { }
        }
    }
    // Force removal of the loop attribute if it exists
    if (currentVideoElement?.hasAttribute("loop") && applicationIsOn) {
        currentVideoElement.removeAttribute("loop");
    }
}
function shortEnded(e) {
    e.preventDefault();
    if (!applicationIsOn)
        return stopAutoScrolling();
    console.log("[Auto Youtube Shorts Scroller] Short ended, scrolling to next short...");
    if (scrollPending) {
        currentVideoElement.play();
        return;
    }
    amountOfPlays++;
    // Checks amount of plays to skip the short
    if (amountOfPlays >= amountOfPlaysToSkip) {
        // If its same or exceeded the amount of plays, scroll to the next short
        amountOfPlays = 0;
        scrollToNextShort(currentShortId);
    }
    else {
        // Otherwise, play the video again
        currentVideoElement?.play();
    }
}
async function scrollToNextShort(prevShortId = null, useDelayAndCheckComments = true) {
    if (!applicationIsOn)
        return stopAutoScrolling();
    const isCommentsOpen = () => {
        const comments = [...document.querySelectorAll(COMMENTS_SELECTORS[0])];
        const commentSecondarySelector = [
            ...document.querySelectorAll(COMMENTS_SELECTORS[1]),
        ];
        if (!comments?.length && !commentSecondarySelector?.length)
            return false;
        const visibilityAttr1OfComments = comments.some((comment) => comment.getAttribute("visibility") ===
            "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED");
        const hasPanelContentVisible = comments.some((comment) => comment.querySelector("[panel-target-id='engagement-panel-comments-section'][panel-content-visible]"));
        const isInView = commentSecondarySelector.some((comment) => {
            const rect = comment.getBoundingClientRect();
            return rect.top < window.innerHeight && rect.bottom > 0;
        });
        logCommentsVisibility(visibilityAttr1OfComments, isInView, hasPanelContentVisible);
        return visibilityAttr1OfComments || isInView || hasPanelContentVisible;
    };
    // Check if comments is open, and settings are set to scroll on comments
    if (useDelayAndCheckComments) {
        if (isCommentsOpen() && !scrollOnCommentsCheck) {
            useDelayAndCheckComments = false; // If the comments are open, don't wait for the additional scroll delay when scrolling
            scrollPending = true;
            showCommentsTip(); // Show the comments tip if the comments are open, and first time having comments open
            // If the comments are open, wait till they are closed (if the setting is set to scroll on comments)
            while (applicationIsOn &&
                isCommentsOpen() && // Waits till the comments are closed
                !scrollOnCommentsCheck && // Stops if the setting is changed
                prevShortId == currentShortId // Stops if the short changes
            ) {
                await new Promise((resolve) => setTimeout(resolve, 100));
            }
        }
    }
    // Stop if turned off, or the short changed while waiting on comments
    if (!applicationIsOn)
        return;
    if (prevShortId != null && currentShortId != prevShortId)
        return;
    if (scrollTimeout)
        clearTimeout(scrollTimeout);
    scrollPending = true;
    if (additionalScrollDelay > 0 && useDelayAndCheckComments)
        // If the additional scroll delay is set, wait for it, and allow loop while delaying
        currentVideoElement?.play();
    scrollTimeout = setTimeout(async () => {
        scrollPending = false;
        if (prevShortId != null && currentShortId != prevShortId)
            return; // If the short changed, don't scroll
        // If comments open during the delay, wait for it to close
        if (useDelayAndCheckComments &&
            !scrollOnCommentsCheck &&
            isCommentsOpen())
            return scrollToNextShort(prevShortId);
        // Nothing above the first short, so set scroll direct back to down
        if (scrollDirection === -1 && currentShortId === 0) {
            showPopupAlert("You're on the first Short, so there's nothing to scroll up to.\nScroll direction has been changed to Down.", { duration: 10000 });
            // sets the scroll direction to down, and saves it to storage
            scrollDirection = 1;
            chrome.storage.local.set({ scrollDirection: "down" });
        }
        const nextShortContainer = await waitForNextShort();
        // Incase the short changed while waiting for the next short to load, don't scroll
        if (!applicationIsOn)
            return;
        if (prevShortId != null && currentShortId !== prevShortId)
            return;
        if (nextShortContainer == null && isShortsPage()) {
            sessionStorage.setItem("autoShortsReloaded", "1");
            return window.location.reload(); // If no next short is found, reload the page (Last resort)
        }
        if (!nextShortContainer)
            return;
        // If next short container is found, remove the current video element end event listener
        if (currentVideoElement) {
            currentVideoElement.removeEventListener("ended", shortEnded);
            currentVideoElement._hasEndEvent = false;
        }
        // Scrolling Logic
        // Sees if the next short container has moved enough after scrolling, if not, force scroll the container
        const startTop = nextShortContainer.getBoundingClientRect().top;
        const hasMoved = () => Math.abs(nextShortContainer.getBoundingClientRect().top - startTop) >
            50;
        const wait = () => new Promise((r) => setTimeout(r, 800));
        //  Default way of scrolling
        nextShortContainer.scrollIntoView({
            behavior: "smooth",
            block: "center",
        });
        await wait();
        // If the short still hasn't moved enough, force scroll the container
        if (!hasMoved() && applicationIsOn && currentShortId === prevShortId) {
            console.log("[Auto Youtube Shorts Scroller] Hasn't scrolled properly, trying container scroll...");
            const container = document.querySelector("#shorts-container");
            container?.scrollBy({ top: scrollDirection * container.clientHeight });
            await wait();
            if (!hasMoved() && applicationIsOn && currentShortId === prevShortId) {
                console.log("[Auto Youtube Shorts Scroller] Still stuck, replaying...");
                if (!currentVideoElement)
                    currentShortId = null;
                currentVideoElement?.addEventListener("ended", shortEnded);
                currentVideoElement?.play();
                showPopupAlert(" Stuck on short, replaying...\nIf this happens often, please report this issue on the Github page.", { duration: 10000 });
            }
        }
        checkForNewShort();
    }, 
    // Sets the additional scroll delay from settings
    useDelayAndCheckComments ? additionalScrollDelay : 0);
}
function findShortContainer(id = null) {
    let shorts = [];
    // Finds the short container by the selector (Incase of updates)
    for (let i = 0; i < VIDEOS_LIST_SELECTORS.length; i++) {
        const shortList = [
            ...document.querySelectorAll(VIDEOS_LIST_SELECTORS[i]),
        ];
        if (shortList.length > 0) {
            shorts = [...shortList];
            break;
        }
    }
    // If an id is provided, find the short with that id
    if (id != null) {
        if (shorts.length === 0)
            return document.getElementById(id); // Short container should always contain id of the short order.
        return shorts.find((s) => s.id === String(id)) ?? null;
    }
    // If no shorts are found, return the first short with the id of 0
    if (shorts.length === 0)
        return document.getElementById(currentShortId || 0);
    // If no id is provided, find the first short with the is-active attribute
    // If id is provided, return short with id index from shorts list selector
    const short = id > 1
        ? shorts[id]
        : (shorts.find((short) => 
        // Active short either has the is-active attribute or a hydrated HTML of short.
        short.querySelector("#player") ||
            short.hasAttribute("is-active") ||
            short.querySelector(CURRENT_SHORT_SELECTOR) ||
            short.querySelector("[is-active]")) ||
            shorts[0]) /*If no short found, return first short */;
    return short;
}
async function waitForNextShort(retries = 5, delay = 500) {
    if (!isShortsPage())
        return null;
    for (let i = 0; i < retries; i++) {
        // Find the next short container
        const nextShort = findShortContainer(currentShortId + scrollDirection);
        if (nextShort)
            return nextShort;
        // If none found, little slight screen shake to trigger hydration of new shorts
        window.scrollBy(0, 100);
        await new Promise((r) => setTimeout(r, delay));
        window.scrollBy(0, -100);
        await new Promise((r) => setTimeout(r, delay));
    }
    console.log("[Auto Youtube Shorts Scroller] The next short has not loaded in, reloading page...");
    return null;
}
async function checkShortValidity(currentShort) {
    const videoLength = currentVideoElement?.duration;
    const viewCount = document.querySelector(VIEW_COUNT_SELECTOR);
    const likeCount = document.querySelector(LIKES_COUNT_SELECTOR);
    const commentCount = currentShort.querySelector(COMMENTS_COUNT_SELECTOR) ??
        document.querySelector(COMMENTS_COUNT_SELECTOR);
    const TITLE_TAGS = TITLE_TAGS_SELECTORS.map((selector) => document.querySelectorAll(selector)).find((nodeList) => nodeList.length > 0) ??
        document.querySelectorAll(":not(*)");
    const DESCRIPTION_TAGS = DESCRIPTION_TAGS_SELECTORS.map((selector) => document.querySelectorAll(selector)).find((nodeList) => nodeList.length > 0) ??
        document.querySelectorAll(":not(*)");
    const tags = new Set([...TITLE_TAGS, ...DESCRIPTION_TAGS]);
    const creatorName = currentShort &&
        currentShort.querySelector(AUTHOUR_NAME_SELECTOR);
    const subscribeButton = currentShort &&
        currentShort.querySelector(AUTHOR_SUBSCRIBE_BUTTON_SELECTOR);
    const joinButton = currentShort &&
        currentShort.querySelector(AUTHOR_SUBSCRIBE_JOIN_BUTTON_SELECTOR);
    const isSubscribed = !!subscribeButton?.innerHTML.toLowerCase().includes("subscribed") ||
        !!joinButton?.innerHTML.toLowerCase().includes("join");
    console.log("[Auto Youtube Shorts Scroller] Filters:", {
        filters: [
            { videoLength, filterMinLength, filterMaxLength },
            { viewCount: viewCount?.innerText, filterMinViews, filterMaxViews },
            { likeCount: likeCount?.innerText, filterMinLikes, filterMaxLikes },
            {
                commentCount: commentCount?.innerText,
                filterMinComments,
                filterMaxComments,
            },
            { tags: [...tags].map((tag) => tag.innerText) },
            { creatorName: creatorName?.innerText },
            { blockedTags },
            { blockedCreators },
            { whitelistedCreators },
            {
                whitelistSubscriptions,
                isSubscribed: isSubscribed,
            },
            {
                isSponsered: !!currentShort.querySelector(SPONSERED_REEL_SELECTOR),
            },
        ],
    });
    if (!creatorName)
        return true; // If creator name is not found, return true to avoid false blocking
    // Ignores all checks if whitelisted creator
    if (whitelistedCreators.length > 0) {
        const creator = creatorName.innerText.trim().toLowerCase();
        if (whitelistedCreators.map((cr) => cr.toLowerCase()).includes(creator) ||
            whitelistedCreators
                .map((cr) => cr.toLowerCase())
                .includes(creator.replace("@", ""))) {
            return true;
        }
    }
    // Ignores all checks if whitelisted by subscription
    if (whitelistSubscriptions && isSubscribed) {
        return true;
    }
    if (!checkValidVideoLength(videoLength))
        return false;
    if (viewCount && !checkValidViewCount(viewCount))
        return false;
    if (likeCount && !checkValidLikeCount(likeCount))
        return false;
    if (commentCount && !checkValidCommentCount(commentCount))
        return false;
    if (!checkValidTags(tags))
        return false;
    if (!checkValidCreator(creatorName))
        return false;
    function checkValidVideoLength(videoLength) {
        if (filterMinLength !== "none" && videoLength < parseInt(filterMinLength))
            return false;
        if (filterMaxLength !== "none" && videoLength > parseInt(filterMaxLength))
            return false;
        return true;
    }
    function checkValidViewCount(viewCount) {
        const viewCountText = viewCount.innerText
            .trim()
            .toLowerCase()
            .replaceAll(",", "");
        const filterMinViewsParsed = parseTextToNumber(filterMinViews);
        const filterMaxViewsParsed = parseTextToNumber(filterMaxViews);
        if (filterMinViews !== "none" &&
            parseTextToNumber(viewCountText) < filterMinViewsParsed)
            return false;
        if (filterMaxViews !== "none" &&
            parseTextToNumber(viewCountText) > filterMaxViewsParsed)
            return false;
        return true;
    }
    function checkValidLikeCount(likeCount) {
        const likeNum = parseTextToNumber(likeCount.innerText);
        const filterMinLikesParsed = parseTextToNumber(filterMinLikes);
        const filterMaxLikesParsed = parseTextToNumber(filterMaxLikes);
        if (filterMinLikes !== "none" && likeNum < filterMinLikesParsed)
            return false;
        if (filterMaxLikes !== "none" && likeNum > filterMaxLikesParsed)
            return false;
        return true;
    }
    function checkValidCommentCount(commentCount) {
        const commentNum = parseTextToNumber(commentCount.innerText);
        const filterMinCommentsParsed = parseTextToNumber(filterMinComments);
        const filterMaxCommentsParsed = parseTextToNumber(filterMaxComments);
        if (filterMinComments !== "none" && commentNum < filterMinCommentsParsed)
            return false;
        if (filterMaxComments !== "none" && commentNum > filterMaxCommentsParsed)
            return false;
        return true;
    }
    function checkValidTags(tags) {
        if (tags.size === 0 && scrollOnNoTags)
            return false;
        for (const el of tags) {
            const tag = el.innerText?.toLowerCase();
            if (!tag)
                continue;
            if (blockedTags.map((bTag) => bTag.toLowerCase()).includes(tag) ||
                blockedTags
                    .map((bTag) => bTag.toLowerCase())
                    .includes(tag.replace("#", "")))
                return false;
        }
        return true;
    }
    function checkValidCreator(creatorName) {
        const creator = creatorName.innerText.trim().toLowerCase();
        if (blockedCreators.map((cr) => cr.toLowerCase()).includes(creator) ||
            blockedCreators
                .map((cr) => cr.toLowerCase())
                .includes(creator.replace("@", "")))
            return false;
        return true;
    }
    // If all checks pass, return true
    return true;
}
function checkIfShortIsSponsered(currentShort) { }
async function waitForVideoElement(currentShort) {
    let tries = 0;
    let video = currentShort.querySelector("video");
    while (!video && currentShort.querySelector("ytd-reel-video-renderer")) {
        if (tries > MAX_RETRIES) {
            console.log("[Auto Youtube Shorts Scroller] Video element not found");
            return null;
        }
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        video = currentShort.querySelector("video");
        tries++;
    }
    return video;
}
async function waitForAllMetadata(currentShort) {
    let tries = 0;
    while (tries < MAX_RETRIES) {
        // Ad check first — return immediately if detected, no need to wait for metadata
        if (currentShort.querySelector(SPONSERED_REEL_SELECTOR)) {
            return { isAd: true, metaDataLoaded: false };
        }
        const creatorEl = currentShort.querySelector(AUTHOUR_NAME_SELECTOR);
        const viewsEl = document.querySelector(VIEW_COUNT_SELECTOR);
        const data = {
            creatorName: creatorEl?.textContent?.trim() || "",
            viewCount: viewsEl?.textContent?.trim() || "",
        };
        const hasAllElements = creatorEl && viewsEl;
        const hasValidText = data.creatorName.length > 0 && data.viewCount.length > 0;
        const isDifferentFromPrevious = !previousMetaData ||
            data.creatorName !== previousMetaData.creatorName ||
            data.viewCount !== previousMetaData.viewCount;
        if (hasAllElements &&
            hasValidText &&
            (currentShort.querySelector(COMMENTS_COUNT_SELECTOR) ||
                document.querySelector(COMMENTS_COUNT_SELECTOR) ||
                tries >= 4) &&
            (isDifferentFromPrevious || tries >= 4)) {
            previousMetaData = {
                creatorName: data.creatorName,
                viewCount: data.viewCount,
            };
            return { isAd: false, metaDataLoaded: true };
        }
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        tries++;
    }
    console.log("[Auto Youtube Shorts Scroller] Metadata failed to hydrate properly, some filters may not work for this short.");
    return { isAd: false, metaDataLoaded: false };
}
// --
// POPUP ALERT
function showCommentsTip() {
    if (commentsTipShown)
        return;
    commentsTipShown = true;
    chrome.storage.local.set({ commentsTipShown: true });
    showPopupAlert("Waiting while comments are open.\nClose them to scroll, or turn on Scroll on Comments in settings.\n(This message only shows once)", { duration: 15000, closable: true });
}
// Made with AI
function showPopupAlert(message, { duration = 10000, closable = true } = {}) {
    document.querySelector("#auto-shorts-popup")?.remove();
    const popup = document.createElement("div");
    popup.id = "auto-shorts-popup";
    popup.setAttribute("role", "status");
    Object.assign(popup.style, {
        position: "fixed",
        bottom: "clamp(12px, 3vw, 24px)",
        right: "clamp(12px, 3vw, 24px)",
        boxSizing: "border-box",
        width: "min(340px, calc(100vw - 24px))",
        maxHeight: "calc(100vh - 24px)",
        overflowY: "auto",
        display: "flex",
        alignItems: "flex-start",
        gap: "10px",
        padding: "12px 14px",
        background: "rgba(24, 24, 24, 0.95)",
        color: "#fff",
        font: "500 14px/1.45 Roboto, Arial, sans-serif",
        borderLeft: "4px solid #ff0033",
        borderRadius: "10px",
        boxShadow: "0 8px 24px rgba(0, 0, 0, 0.35)",
        zIndex: "9999",
        pointerEvents: closable ? "auto" : "none",
    });
    const text = document.createElement("div");
    text.textContent = message;
    Object.assign(text.style, { flex: "1", whiteSpace: "pre-line" });
    const title = document.createElement("div");
    title.textContent = "Auto Youtube Shorts Scroller";
    Object.assign(title.style, {
        marginBottom: "4px",
        color: "#aaa",
        fontSize: "11px",
    });
    text.prepend(title);
    popup.appendChild(text);
    const hidden = { opacity: 0, transform: "translateY(12px)" };
    const shown = { opacity: 1, transform: "translateY(0)" };
    let timer;
    let countdownTimer;
    const close = () => {
        clearTimeout(timer);
        clearInterval(countdownTimer);
        popup.animate([shown, hidden], {
            duration: 200,
            easing: "ease-in",
            fill: "forwards",
        }).onfinish = () => popup.remove();
    };
    if (closable) {
        let secondsLeft = Math.ceil(duration / 1000);
        const countdown = document.createElement("div");
        countdown.setAttribute("aria-hidden", "true"); // don't read out every second
        countdown.textContent = `Closing in ${secondsLeft}s`;
        Object.assign(countdown.style, {
            marginTop: "6px",
            color: "#aaa",
            fontSize: "12px",
        });
        text.appendChild(countdown);
        countdownTimer = setInterval(() => {
            secondsLeft = Math.max(secondsLeft - 1, 0);
            countdown.textContent = `Closing in ${secondsLeft}s`;
        }, 1000);
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "×";
        button.setAttribute("aria-label", "Close");
        Object.assign(button.style, {
            background: "none",
            border: "none",
            color: "#aaa",
            font: "400 22px/1 Arial, sans-serif",
            padding: "0 2px",
            cursor: "pointer",
        });
        button.addEventListener("click", close);
        popup.appendChild(button);
    }
    document.body.appendChild(popup);
    popup.animate([hidden, shown], { duration: 200, easing: "ease-out" });
    timer = setTimeout(close, duration);
}
// --
// ------------------------------
// INITIATION AND SETTINGS FETCH
// ------------------------------
(function initiate() {
    chrome.storage.local.get(["applicationIsOn"], (result) => {
        if (result["applicationIsOn"] == null)
            return startAutoScrolling();
        if (result["applicationIsOn"])
            startAutoScrolling();
    });
    checkForNewShort();
    checkApplicationState();
    setInterval(checkForNewShort, RETRY_DELAY_MS);
    // If the page was reloaded due to the next short not loading, show a popup alert
    if (sessionStorage.getItem("autoShortsReloaded")) {
        sessionStorage.removeItem("autoShortsReloaded");
        showPopupAlert("Reloaded the page because the next Short didn't load.\nIf this happens often, please report it on GitHub.");
    }
    function checkApplicationState() {
        chrome.storage.local.get(["applicationIsOn"], (result) => {
            if (applicationIsOn && result["applicationIsOn"] === false) {
                stopAutoScrolling();
            }
            else if (result["applicationIsOn"] === true) {
                startAutoScrolling();
            }
        });
    }
    (function onApplicationChange() {
        chrome.storage.local.onChanged.addListener((changes) => {
            if (changes["applicationIsOn"]?.newValue) {
                startAutoScrolling();
            }
            else if (changes["applicationIsOn"]?.newValue === false) {
                stopAutoScrolling();
            }
        });
    })();
    (function getAllSettings() {
        chrome.storage.local.get([
            "shortCutKeys",
            "shortCutInteractKeys",
            "scrollDirection",
            "amountOfPlaysToSkip",
            "filterByMinLength",
            "filterByMaxLength",
            "filterByMinViews",
            "filterByMaxViews",
            "filterByMinLikes",
            "filterByMaxLikes",
            "filterByMinComments",
            "filterByMaxComments",
            "filteredAuthors",
            "filteredTags",
            "scrollOnComments",
            "scrollOnNoTags",
            "whitelistedAuthors",
            "whitelistSubscriptions",
            "additionalScrollDelay",
            "commentsTipShown",
        ], (result) => {
            console.log("[Auto Youtube Shorts Scroller]", {
                AutoYTScrollerSettings: result,
            });
            if (result["shortCutKeys"])
                shortCutToggleKeys = [...result["shortCutKeys"]];
            if (result["shortCutInteractKeys"])
                shortCutInteractKeys = [...result["shortCutInteractKeys"]];
            if (result["scrollDirection"]) {
                if (result["scrollDirection"] === "up")
                    scrollDirection = -1;
                else
                    scrollDirection = 1;
            }
            if (result["amountOfPlaysToSkip"])
                amountOfPlaysToSkip = result["amountOfPlaysToSkip"];
            if (result["scrollOnComments"])
                scrollOnCommentsCheck = result["scrollOnComments"];
            if (result["filterByMinLength"])
                filterMinLength = result["filterByMinLength"];
            if (result["filterByMaxLength"])
                filterMaxLength = result["filterByMaxLength"];
            if (result["filterByMinViews"])
                filterMinViews = result["filterByMinViews"];
            if (result["filterByMaxViews"])
                filterMaxViews = result["filterByMaxViews"];
            if (result["filterByMinLikes"])
                filterMinLikes = result["filterByMinLikes"];
            if (result["filterByMaxLikes"])
                filterMaxLikes = result["filterByMaxLikes"];
            if (result["filterByMinComments"])
                filterMinComments = result["filterByMinComments"];
            if (result["filterByMaxComments"])
                filterMaxComments = result["filterByMaxComments"];
            if (result["filteredAuthors"])
                blockedCreators = [...result["filteredAuthors"]];
            if (result["filteredTags"])
                blockedTags = [...result["filteredTags"]];
            if (result["whitelistedAuthors"])
                whitelistedCreators = [...result["whitelistedAuthors"]];
            if (result["whitelistSubscriptions"])
                whitelistSubscriptions = result["whitelistSubscriptions"];
            if (result["scrollOnNoTags"])
                scrollOnNoTags = result["scrollOnNoTags"];
            if (result["additionalScrollDelay"])
                additionalScrollDelay = result["additionalScrollDelay"];
            commentsTipShown = !!result["commentsTipShown"];
            shortCutListener();
        });
        chrome.storage.onChanged.addListener(async (result) => {
            let newShortCutKeys = result["shortCutKeys"]?.newValue;
            if (newShortCutKeys != undefined) {
                shortCutToggleKeys = [...newShortCutKeys];
            }
            let newShortCutInteractKeys = result["shortCutInteractKeys"]?.newValue;
            if (newShortCutInteractKeys != undefined) {
                shortCutInteractKeys = [...newShortCutInteractKeys];
            }
            let newScrollDirection = result["scrollDirection"]?.newValue;
            if (newScrollDirection != undefined) {
                if (newScrollDirection === "up")
                    scrollDirection = -1;
                else
                    scrollDirection = 1;
            }
            let newAmountOfPlaysToSkip = result["amountOfPlaysToSkip"]?.newValue;
            if (newAmountOfPlaysToSkip) {
                amountOfPlaysToSkip = newAmountOfPlaysToSkip;
            }
            let newScrollOnComments = result["scrollOnComments"]?.newValue;
            if (newScrollOnComments !== undefined) {
                scrollOnCommentsCheck = newScrollOnComments;
            }
            let newFilterMinLength = result["filterByMinLength"]?.newValue;
            if (newFilterMinLength != undefined) {
                filterMinLength = newFilterMinLength;
            }
            let newFilterMaxLength = result["filterByMaxLength"]?.newValue;
            if (newFilterMaxLength != undefined) {
                filterMaxLength = newFilterMaxLength;
            }
            let newFilterMinViews = result["filterByMinViews"]?.newValue;
            if (newFilterMinViews != undefined) {
                filterMinViews = newFilterMinViews;
            }
            let newFilterMaxViews = result["filterByMaxViews"]?.newValue;
            if (newFilterMaxViews != undefined) {
                filterMaxViews = newFilterMaxViews;
            }
            let newFilterMinLikes = result["filterByMinLikes"]?.newValue;
            if (newFilterMinLikes != undefined) {
                filterMinLikes = newFilterMinLikes;
            }
            let newFilterMaxLikes = result["filterByMaxLikes"]?.newValue;
            if (newFilterMaxLikes != undefined) {
                filterMaxLikes = newFilterMaxLikes;
            }
            let newFilterMinComments = result["filterByMinComments"]?.newValue;
            if (newFilterMinComments != undefined) {
                filterMinComments = newFilterMinComments;
            }
            let newFilterMaxComments = result["filterByMaxComments"]?.newValue;
            if (newFilterMaxComments != undefined) {
                filterMaxComments = newFilterMaxComments;
            }
            let newBlockedCreators = result["filteredAuthors"]?.newValue;
            if (newBlockedCreators != undefined) {
                blockedCreators = [...newBlockedCreators];
            }
            let newBlockedTags = result["filteredTags"]?.newValue;
            if (newBlockedTags != undefined) {
                blockedTags = [...result["filteredTags"]?.newValue];
            }
            let newWhiteListedCreators = result["whitelistedAuthors"]?.newValue;
            if (newWhiteListedCreators != undefined) {
                whitelistedCreators = [...newWhiteListedCreators];
            }
            let newWhitelistSubscriptions = result["whitelistSubscriptions"]?.newValue;
            if (newWhitelistSubscriptions !== undefined) {
                whitelistSubscriptions = newWhitelistSubscriptions;
            }
            let newScrollOnNoTags = result["scrollOnNoTags"]?.newValue;
            if (newScrollOnNoTags !== undefined) {
                scrollOnNoTags = newScrollOnNoTags;
            }
            let newAdditionalScrollDelay = result["additionalScrollDelay"]?.newValue;
            if (newAdditionalScrollDelay !== undefined) {
                additionalScrollDelay = newAdditionalScrollDelay;
            }
            const filtersChanged = Object.keys(result).some((key) => key.startsWith("filter") ||
                key.startsWith("whitelist") ||
                key === "scrollOnNoTags");
            if (!filtersChanged || !applicationIsOn)
                return;
            const short = findShortContainer(currentShortId);
            if (short && !(await checkShortValidity(short))) {
                scrollToNextShort(currentShortId);
            }
        });
    })();
})();
function shortCutListener() {
    let pressedKeys = [];
    let timer;
    const matches = (keys) => pressedKeys.length === keys.length &&
        keys.every((k, i) => pressedKeys[i] === k);
    document.addEventListener("keydown", (e) => {
        const t = e.target;
        if (!e.key || t.isContentEditable || t.matches("input, textarea"))
            return;
        pressedKeys.push(e.key.toLowerCase());
        clearTimeout(timer);
        timer = setTimeout(() => {
            if (matches(shortCutToggleKeys)) {
                const turnOn = !applicationIsOn;
                turnOn ? startAutoScrolling() : stopAutoScrolling();
                chrome.storage.local.set({ applicationIsOn: turnOn });
            }
            else if (matches(shortCutInteractKeys)) {
                const short = findShortContainer();
                const like = short?.querySelector(LIKE_BUTTON_SELECTOR);
                let dislike = short?.querySelector(DISLIKE_BUTTON_SELECTOR);
                if (dislike === null) {
                    dislike = short?.querySelector('reel-action-bar-view-model > [data-ryd-role="dislike"] button');
                }
                const rated = like?.getAttribute("aria-pressed") === "true" ||
                    dislike?.getAttribute("aria-pressed") === "true";
                (rated ? dislike : like)?.click();
            }
            pressedKeys = [];
        }, 700);
    });
}
function isShortsPage() {
    let containsShortElements = false;
    if (!window.location.href.toLowerCase().includes("short"))
        return false;
    const doesPageHaveAShort = document.querySelector(VIDEOS_LIST_SELECTORS.join(","));
    if (doesPageHaveAShort)
        containsShortElements = true;
    return containsShortElements;
}
function parseTextToNumber(text) {
    text = text.trim().toLowerCase();
    if (text.endsWith("k")) {
        return parseFloat(text) * 1_000;
    }
    if (text.endsWith("m")) {
        return parseFloat(text) * 1_000_000;
    }
    if (text.endsWith("b")) {
        return parseFloat(text) * 1_000_000_000;
    }
    return parseInt(text.replace(/,/g, "")) || 0; // Handle normal numbers like "933"
}
let lastCommentsVisibilityState = "";
const logCommentsVisibility = (visibilityAttr1OfComments, isInView, hasPanelContentVisible) => {
    const state = JSON.stringify({
        visibilityAttr1OfComments,
        isInView,
        hasPanelContentVisible,
    });
    // Don't log if nothing changed
    if (state === lastCommentsVisibilityState)
        return;
    lastCommentsVisibilityState = state;
    console.log("[Auto Youtube Shorts Scroller] Comments visibility check:", {
        visibilityAttr1OfComments,
        isInView,
        hasPanelContentVisible,
    });
};
