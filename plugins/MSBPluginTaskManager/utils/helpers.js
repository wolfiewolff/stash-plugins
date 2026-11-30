// Generic helpers with no knowledge of Stash data: DOM, text and dates.
(() => {
  const MSB = window.MSBTaskManager;

  function debugLog(title, detail) {
    if (MSB.DEBUG) console.log(`[MSBTaskManager] ${title}`, detail);
  }

  /** DOM */

  /**
   * Create an element in one call: el("div", { class: "x", onClick }, ...children).
   * Props map to properties when the element has them, otherwise to attributes.
   */
  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null) continue;
      if (key === "class") node.className = value;
      else if (key === "style") Object.assign(node.style, value);
      else if (key === "dataset") Object.assign(node.dataset, value);
      else if (key.startsWith("on"))
        node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key in node) node[key] = value;
      else node.setAttribute(key, value);
    }
    // Skip null/false so children can be conditional: cond && el(...)
    node.append(...children.filter((child) => child != null && child !== false));
    return node;
  }

  /** Poll for an element with the class, giving up after 3 seconds or a page change */
  function waitForClass(className, callback) {
    const checkInterval = 100; // ms
    const maxRetries = 30;
    let retryCount = 0;

    const cancel = () => {
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", cancel);
      window.removeEventListener("beforeunload", cancel);
      window.removeEventListener("popstate", cancel);
    };

    const intervalId = setInterval(() => {
      if (document.getElementsByClassName(className).length > 0) {
        cancel();
        callback();
      } else if (++retryCount >= maxRetries) {
        cancel();
        console.info(`[MSBTaskManager] .${className} not found within timeout`);
      }
    }, checkInterval);

    document.addEventListener("visibilitychange", cancel);
    window.addEventListener("beforeunload", cancel);
    window.addEventListener("popstate", cancel);
  }

  /** Current page */

  const ENTITY_TYPES = { scenes: "scene", images: "image", galleries: "gallery" };

  /** The scene/image/gallery shown on a detail page, or null */
  function getPageEntity() {
    const match = window.location.pathname.match(
      /^\/(scenes|images|galleries)\/(\d+)/,
    );
    return match ? { type: ENTITY_TYPES[match[1]], id: match[2] } : null;
  }

  /**
   * What decides which cards a list page shows: the path and the query without
   * the zoom level ("z"), which only resizes the cards already on screen.
   */
  function listKey(pathname, search) {
    const params = new URLSearchParams(search);
    params.delete("z");
    params.sort();
    return `${pathname}?${params}`;
  }

  function getPerformerId() {
    return window.location.pathname.replace("/performers/", "").split("/")[0];
  }

  function getPerformerName() {
    return document.querySelector(".performer-name")?.innerText ?? "";
  }

  /** Text */

  /** Capitalise the first letter of every word, including after a hyphen (E01-E02, Co-Star) */
  function titleCase(str) {
    return str
      .toLowerCase()
      .replace(/(^|[\s-])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  /** Objects */

  function isEmpty(obj) {
    return Object.keys(obj).length === 0;
  }

  function sameSet(a, b) {
    return a.length === b.length && a.every((item) => b.includes(item));
  }

  /** Dates */

  function isDateValid(dateStr) {
    return new Date(dateStr).getFullYear() > 1970;
  }

  /** Format a YYYY-MM-DD date for display; year-only dates are returned as-is */
  function formatDate(dateStr) {
    if (!dateStr) return "";
    if (dateStr.length === 4) return dateStr;
    try {
      // Parse as local date components to avoid timezone shift
      // new Date("2025-12-07") is interpreted as UTC midnight, which displays
      // as the previous day for users west of UTC
      const [year, month, day] = dateStr.split("-").map(Number);
      return new Date(year, month - 1, day).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return dateStr;
    }
  }

  function sortByDate(items) {
    return items.sort((a, b) => new Date(a.date) - new Date(b.date));
  }

  Object.assign(MSB, {
    debugLog,
    el,
    waitForClass,
    getPageEntity,
    listKey,
    getPerformerId,
    getPerformerName,
    titleCase,
    escapeRegExp,
    isEmpty,
    sameSet,
    isDateValid,
    formatDate,
    sortByDate,
  });
})();
