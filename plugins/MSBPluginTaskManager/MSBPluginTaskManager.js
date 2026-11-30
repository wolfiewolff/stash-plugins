// Entry point: decide which feature applies to the current page.
// The feature modules live in utils/ and share the window.MSBTaskManager namespace.
(() => {
  const MSB = window.MSBTaskManager;

  // A path can match several patterns, e.g. /performers/1/scenes gets both the
  // performer page features and the scene toolbar.
  const PAGE_PATTERNS = [
    {
      type: "gallery",
      pattern:
        /^\/(galleries|(performers|studios|tags)\/\d+\/galleries|scenes\/\d+)$/,
    },
    {
      type: "scene",
      pattern:
        /^\/(scenes|(performers|studios|tags|groups)\/\d+\/scenes|(groups|galleries)\/\d+)$/,
    },
    { type: "image", pattern: /\/(images)/ },
    { type: "performer", pattern: /\/(performers)(?:\/\d+\/)/ },
  ];

  let currentList = null;

  function setupPage() {
    const path = window.location.pathname;
    // Staged edits belong to the cards on screen. A zoom change keeps those cards
    // (and their edited text), so only drop the edits when the list itself changes.
    const list = MSB.listKey(path, window.location.search);
    if (list !== currentList) MSB.clearPendingChanges();
    currentList = list;

    for (const { type, pattern } of PAGE_PATTERNS) {
      if (!pattern.test(path)) continue;
      if (type === "performer") {
        MSB.setupPerformerPage();
      } else {
        MSB.setupToolbar(type);
        // The gallery detail "sync" button has no handler yet:
        // if (type === "gallery") MSB.setupGalleryToolbar();
      }
    }
  }

  PluginApi.Event.addEventListener("stash:location", setupPage);
  // Stash has already announced the page this script loads on (a hard reload,
  // e.g. after Save), so set that one up now instead of waiting for the next event
  setupPage();
  MSB.loadUserSettings();
})();
