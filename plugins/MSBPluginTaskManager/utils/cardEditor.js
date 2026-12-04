// List-page toolbar: edit card titles/dates in place, stage the changes and
// save them to Stash in one go.
(() => {
  const MSB = window.MSBTaskManager;
  const {
    debugLog,
    el,
    waitForClass,
    getPageEntity,
    isEmpty,
    sameSet,
    isDateValid,
    applyParsers,
    queryStash,
    updateStash,
    MUTATIONS,
    createButtonIcon,
  } = MSB;

  const IDS = {
    renamePanel: "msb-rename-panel",
    parserPanel: "msb-parser-panel",
    findInput: "msb-replace-from",
    replaceInput: "msb-replace-to",
    parserArg1: "msb-parser-arg1",
    parserArg2: "msb-parser-arg2",
  };

  const inputValue = (id) => document.getElementById(id)?.value ?? "";

  // Parsers behind the a / A / Aa and Find date toolbar buttons (not offered in the dropdown)
  const BUTTON_PARSERS = {
    lower: [{ Method: "LowerCase", params: {} }],
    upper: [{ Method: "UpperCase", params: {} }],
    camel: [{ Method: "CamelCase", params: {} }],
    // Fills the card's date, not its title (see applyParserToCards)
    date: [{ Method: "FindDate", params: {} }],
  };

  /** Scraping: read card fields as described in CARD_CONFIG */

  function scrapeElement(config, root = document) {
    const {
      method,
      selector,
      attribute = "",
      itemIndex = null,
      parser = [],
    } = config;
    if (method === "querySelectorAll") {
      const items = root.querySelectorAll(selector);
      return itemIndex === null ? items : items[itemIndex];
    }
    const value = root.querySelector(selector)?.[attribute];
    return value ? applyParsers(value, parser) : null;
  }

  function scrapeCard(card, fields) {
    return Object.fromEntries(
      Object.entries(fields).map(([key, config]) => [
        key,
        scrapeElement(config, card),
      ]),
    );
  }

  function listCards(config) {
    return [...document.querySelectorAll(config.cards.selector)];
  }

  /**
   * Pending changes: "<type>/<id>" -> { type, id, fields }, written by the Save
   * button. The type comes from each card's own link, so a page can mix scenes,
   * galleries and images (e.g. the images of a gallery) and each saves correctly.
   */

  const pendingChanges = new Map();

  // Plural type from the card link -> the mutation that saves it
  const UPDATE_MUTATIONS = {
    scenes: "sceneUpdate",
    images: "imageUpdate",
    galleries: "galleryUpdate",
  };

  function clearPendingChanges() {
    pendingChanges.clear();
  }

  /** Record the fields of `current` that differ from the scraped `data` */
  function stageCardChanges(data, current, cardType) {
    if (!data.id) return;
    const type = data.type ?? CACHE_KEYS[cardType];
    const changes = {};
    for (const [key, value] of Object.entries(current)) {
      if (data[key] != value) changes[key] = value;
    }
    if (isEmpty(changes)) return;

    const key = `${type}/${data.id}`;
    const staged = pendingChanges.get(key);
    pendingChanges.set(key, {
      type,
      id: data.id,
      fields: { ...staged?.fields, ...changes },
    });
    debugLog("stageCardChanges", { key, changes });
  }

  /** Toolbar actions */

  function replaceCardTitles() {
    const from = inputValue(IDS.findInput);
    const to = inputValue(IDS.replaceInput);
    if (!from) return;

    const { section } = MSB.CARD_CONFIG;
    for (const card of listCards(section)) {
      const titleEl = card.querySelector(section.card.title.selector);
      if (!titleEl) continue;
      const data = scrapeCard(card, section.card);
      titleEl.innerText = titleEl.innerText.replaceAll(from, to);
      stageCardChanges(data, { title: titleEl.innerText });
    }
  }

  /**
   * Parser steps for a dropdown option, with the arguments from the two toolbar
   * inputs: prefix and suffix for Prefix/Suffix, delimiter and index for the splits.
   */
  function resolveParsers(parserKey) {
    const parsers =
      MSB.PARSER_FUNCTIONS[parserKey]?.parser ?? BUTTON_PARSERS[parserKey] ?? [];
    if (parserKey === "1-Prefix/Suffix") {
      const prefix = inputValue(IDS.parserArg1).trim();
      const suffix = inputValue(IDS.parserArg2).trim();
      return parsers.map((step) => ({
        ...step,
        params: { ...step.params, prefix, suffix },
      }));
    }
    if (parserKey !== "3-Split-Keep" && parserKey !== "3-Split-Remove") {
      return parsers;
    }
    const delimiter = inputValue(IDS.parserArg1);
    const itemIndex = inputValue(IDS.parserArg2).trim();
    return parsers.map((step) => ({
      ...step,
      params: {
        ...step.params,
        // Empty inputs keep the configured defaults
        ...(delimiter && { delimiter }),
        ...(itemIndex && { itemIndex: Number(itemIndex) }),
      },
    }));
  }

  const CACHE_KEYS = { scene: "scenes", gallery: "galleries", image: "images" };

  /**
   * Studio and performer names for a card, from the GraphQL response cache
   * filled by fetchInterceptor.js (falling back to the studio overlay on the card).
   */
  function cardContext(type, id, card) {
    const cached = MSB.stash[type]?.[id];
    const overlay = card.closest(".grid-card")?.querySelector(".studio-overlay");
    return {
      studio:
        cached?.studio?.name ??
        overlay?.querySelector("img")?.alt ??
        overlay?.innerText ??
        null,
      performers: cached?.performers?.map((p) => p.name) ?? [],
    };
  }

  /** Last part of a path, either slash */
  const baseName = (path) => path?.split(/[\\/]/).filter(Boolean).pop() ?? null;

  /** A file name without its extension ("clip.final.mp4" -> "clip.final") */
  const stripExtension = (name) => name?.replace(/\.[^.]+$/, "") || null;

  /**
   * The code a card gets from its file: a gallery's folder name (or, for a zip
   * gallery, the zip's name without extension), a scene's or image's file name
   * without extension.
   */
  async function fileCode(type, id) {
    if (type === "galleries") {
      const gallery = (await queryStash("galleryFileName", id))?.findGallery;
      const folder = baseName(gallery?.folder?.path);
      return folder ?? stripExtension(gallery?.files?.[0]?.basename);
    }
    if (type === "scenes") {
      const scene = (await queryStash("sceneFileName", id))?.findScene;
      return stripExtension(scene?.files?.[0]?.basename);
    }
    if (type === "images") {
      const image = (await queryStash("imageFileName", id))?.findImage;
      return stripExtension(image?.visual_files?.[0]?.basename);
    }
    return null;
  }

  /** Show the staged code on the card, below the title */
  function showCardCode(card, code) {
    let codeEl = card.querySelector(".msb-card-code");
    if (!codeEl) {
      codeEl = el("div", { class: "msb-card-code text-muted small" });
      card.append(codeEl);
    }
    codeEl.textContent = `Code: ${code}`;
  }

  const CODE_OPTIONS = ["6-FileToCode", "6-TitleToCode"];

  /** FileToCode / TitleToCode: stage a code for every card on the page */
  async function applyCodeToCards(parserKey, cardType) {
    const { section } = MSB.CARD_CONFIG;
    await Promise.all(
      listCards(section).map(async (card) => {
        const data = scrapeCard(card, section.card);
        if (!data.id) return;
        const type = data.type ?? CACHE_KEYS[cardType];
        const titleEl = card.querySelector(section.card.title.selector);
        const code =
          parserKey === "6-FileToCode"
            ? await fileCode(type, data.id)
            : titleEl?.innerText.trim();
        if (!code) return;
        // The card does not show the current code, so the code is always staged
        stageCardChanges(data, { code }, cardType);
        showCardCode(card, code);
      }),
    );
  }

  async function applyParserToCards(parserKey, cardType) {
    if (CODE_OPTIONS.includes(parserKey)) {
      return applyCodeToCards(parserKey, cardType);
    }
    const { section } = MSB.CARD_CONFIG;
    const parsers = resolveParsers(parserKey);

    await Promise.all(
      listCards(section).map(async (card) => {
        const titleEl = card.querySelector(section.card.title.selector);
        if (!titleEl) return;
        const dateEl = card.querySelector(section.card.date.selector);
        const data = scrapeCard(card, section.card);
        const title = data.title ?? "";

        const type = data.type ?? CACHE_KEYS[cardType];
        let text;
        if (parserKey === "5-ParentFolder") {
          text = await parentFolderName(type, data.id);
        } else {
          text = applyParsers(title, parsers, cardContext(type, data.id, card));
        }
        if (text == null) return;

        if (parserKey === "date") {
          // Only fill in dates that are missing or invalid
          if (dateEl && !isDateValid(data.date)) dateEl.innerText = text;
        } else {
          titleEl.innerText = text;
        }
        stageCardChanges(
          data,
          { title: titleEl.innerText, date: dateEl?.innerText || null },
          cardType,
        );
      }),
    );
  }

  /** Name of the folder a gallery or image sits in (null for scenes) */
  async function parentFolderName(type, id) {
    if (type === "galleries") {
      const result = await queryStash("galleryParentFolder", id);
      return result?.findGallery?.folder?.parent_folder?.basename;
    }
    if (type === "images") {
      const result = await queryStash("imageParentFolder", id);
      return result?.findImage?.visual_files?.[0]?.parent_folder?.basename;
    }
    return null;
  }

  /**
   * Write the staged changes to Stash. A change Stash refuses stays staged (so it
   * is not lost and can be saved again); returns one message per refused change.
   */
  async function saveCardChanges(cardType) {
    const staged = [...pendingChanges.entries()];
    const results = await Promise.allSettled(
      staged.map(([, { type, id, fields }]) =>
        updateStash(UPDATE_MUTATIONS[type] ?? `${cardType}Update`, {
          id: Number(id),
          ...fields,
        }),
      ),
    );
    debugLog("saveCardChanges", results);

    const errors = [];
    results.forEach((result, index) => {
      const [key] = staged[index];
      if (result.status === "fulfilled") pendingChanges.delete(key);
      else errors.push(`${key}: ${result.reason?.message ?? result.reason}`);
    });
    return errors;
  }

  /** The first few of a list of messages, for an alert */
  function someLines(lines, max = 5) {
    const more = lines.length - max;
    return [...lines.slice(0, max), ...(more > 0 ? [`... and ${more} more`] : [])].join("\n");
  }

  /** Fields of a linked scene worth copying onto its gallery */
  function diffLinkedFields(gallery, scene) {
    const changes = {};
    const title = (scene.title ?? "").replace(":", " ").trim();
    if (title && title !== gallery.title) changes.title = title;
    if (scene.date && scene.date !== gallery.date) changes.date = scene.date;

    const scenePerformers = scene.performers.map((p) => p.id);
    const galleryPerformers = gallery.performers.map((p) => p.id);
    if (scenePerformers.length && !sameSet(scenePerformers, galleryPerformers)) {
      changes.performer_ids = scenePerformers;
    }
    if (scene.studio?.id && scene.studio.id !== gallery.studio?.id) {
      changes.studio_id = scene.studio.id;
    }
    return changes;
  }

  /**
   * For every gallery card with a linked scene, copy the scene's title, date,
   * performers and studio onto the gallery.
   */
  async function copyLinkedData(cardType) {
    if (cardType !== "gallery") return;
    const { grid, section, popovers } = MSB.CARD_CONFIG;
    const errors = [];

    await Promise.all(
      listCards(grid).map(async (card) => {
        const parts = scrapeCard(card, grid.card);
        if (!parts.section?.[0] || !parts.popovers?.[0]) return;
        const linked = scrapeCard(parts.popovers[0], popovers.card);
        if (!linked.scenecount) return;

        const { id } = scrapeCard(parts.section[0], section.card);
        const gallery = (await queryStash("galleryWithScenes", id))?.findGallery;
        const scene = gallery?.scenes?.[0];
        if (!scene) return;

        const changes = diffLinkedFields(gallery, scene);
        if (isEmpty(changes)) return;
        try {
          const result = await updateStash("galleryUpdate", {
            id: Number(id),
            ...changes,
          });
          console.log(
            `[MSBTaskManager] Gallery ${id} updated from scene ${scene.id}`,
            result,
          );
        } catch (err) {
          errors.push(`gallery ${id}: ${err.message}`);
        }
      }),
    );
    if (errors.length) {
      alert(`${errors.length} galleries were not updated:\n${someLines(errors)}`);
    }
  }

  /**
   * Split a gallery path of the form .../<studio>/<performer>/<gallery folder>
   * into the performer and the fields of the folder name, read with the
   * studio's own pattern (MSB.FOLDER_STUDIOS: Ragalahari <code>_<date>_<title>,
   * Behance <date> <title> (<id>)). Returns null unless the gallery sits inside
   * a performer folder under the studio folder.
   */
  function parseStudioPath(path, studio) {
    const parts = path.split(/[\\/]/);
    const index = parts.findIndex(
      (part) => part.toLowerCase() === studio.name.toLowerCase(),
    );
    if (index < 0 || parts.length < index + 3) return null;

    const folder = parts[index + 2].replace(/\.(zip|cbz|rar)$/i, "");
    const match = folder.match(studio.pattern) ?? [];
    const info = { performer: parts[index + 1].trim() };
    studio.fields.forEach((field, i) => {
      info[field] = match[i + 1]?.trim();
    });
    return info;
  }

  /** Id of the studio/performer with this name, creating it when missing */
  async function findOrCreate(type, name) {
    const matches =
      (await queryStash(`${type}ByName`, name))?.[
        type === "studio" ? "findStudios" : "findPerformers"
      ]?.[`${type}s`] ?? [];
    // Never trust the first result blindly: the name has to match
    const found = matches.find(
      (item) => item.name.toLowerCase() === name.toLowerCase(),
    );
    if (found) return found.id;
    // Throws when Stash refuses, so nothing is reported as created that was not
    const created = await updateStash(`${type}Create`, { name });
    console.log(`[MSBTaskManager] Created ${type} "${name}"`);
    return created?.[`${type}Create`]?.id;
  }

  /**
   * For every gallery in Stash under a MSB.FOLDER_STUDIOS folder (Ragalahari,
   * Behance) that has no performer or no studio, set the studio, the performer
   * (the folder below the studio folder) and the code, date and title from the
   * gallery folder name. One question for all studios together.
   */
  async function updateFromFolder(cardType) {
    if (cardType !== "gallery") return;
    const studioNames = MSB.FOLDER_STUDIOS.map((studio) => studio.name).join(" / ");
    const galleries = [];
    for (const studio of MSB.FOLDER_STUDIOS) {
      const result = await queryStash("galleriesMissingLinks", studio.name);

      // The path filter also matches the name anywhere in the path, so keep
      // only the galleries that really are below the studio folder
      for (const gallery of result?.findGalleries?.galleries ?? []) {
        const info = parseStudioPath(
          gallery.folder?.path ?? gallery.files?.[0]?.path ?? "",
          studio,
        );
        if (info) galleries.push({ gallery, info, studioName: studio.name });
      }
    }

    if (!galleries.length) {
      alert(`No ${studioNames} galleries without performer or studio.`);
      return;
    }
    if (!confirm(`Update ${galleries.length} ${studioNames} galleries from their folder?`)) {
      return;
    }

    const studioIds = new Map();
    const performerIds = new Map();
    const errors = [];
    let updated = 0;

    // One at a time, so a new studio or performer is only created once
    for (const { gallery, info, studioName } of galleries) {
      // A gallery Stash refuses (or whose studio/performer cannot be created) is
      // counted as failed and the rest still run
      try {
        if (!studioIds.has(studioName)) {
          studioIds.set(studioName, await findOrCreate("studio", studioName));
        }
        const studioId = studioIds.get(studioName);
        if (!performerIds.has(info.performer)) {
          performerIds.set(
            info.performer,
            await findOrCreate("performer", info.performer),
          );
        }
        const performerId = performerIds.get(info.performer);
        const current = gallery.performers.map((p) => p.id);

        const changes = {};
        if (studioId && studioId !== gallery.studio?.id) changes.studio_id = studioId;
        if (performerId && !current.includes(performerId)) {
          changes.performer_ids = [...current, performerId];
        }
        for (const key of ["code", "date", "title"]) {
          if (info[key] && info[key] !== gallery[key]) changes[key] = info[key];
        }
        if (isEmpty(changes)) continue;

        await updateStash("galleryUpdate", { id: Number(gallery.id), ...changes });
        console.log(`[MSBTaskManager] Gallery ${gallery.id} updated from folder`, changes);
        updated++;
      } catch (err) {
        console.error(`[MSBTaskManager] Gallery ${gallery.id} not updated`, err);
        errors.push(`gallery ${gallery.id}: ${err.message}`);
      }
    }

    alert(
      `Updated ${updated} of ${galleries.length} ${studioNames} galleries.` +
        (errors.length ? `\n${errors.length} failed:\n${someLines(errors)}` : ""),
    );
    // With failures the page stays, so the message and the console can be read
    if (updated && !errors.length) window.location.reload();
  }

  const TOOLBAR_ACTIONS = {
    toggle: ({ show, hide }) => {
      hidePanel(hide);
      togglePanel(show);
    },
    replace: () => replaceCardTitles(),
    parser: ({ parser, cardType }) => applyParserToCards(parser, cardType),
    save: async ({ cardType }) => {
      const errors = await saveCardChanges(cardType);
      if (errors.length) {
        // No reload: the refused edits are still on the cards and still staged
        alert(
          `${errors.length} change(s) were not saved and are still staged:\n${someLines(errors)}`,
        );
        return;
      }
      window.location.reload();
    },
    reset: () => {
      clearPendingChanges();
      window.location.reload();
    },
    copyLinked: ({ cardType }) => copyLinkedData(cardType),
    updateFromFolder: ({ cardType }) => updateFromFolder(cardType),
  };

  async function handleToolbarAction(action, data = {}) {
    const handler = TOOLBAR_ACTIONS[action];
    if (handler) return handler(data);
    // Any mutation name can also be used directly as a button action
    if (action in MUTATIONS) return updateStash(action, data);
    console.log(`[MSBTaskManager] No handler for action: ${action}`);
  }

  /** Toolbar UI */

  function togglePanel(id) {
    const panel = document.getElementById(id);
    if (!panel) return;
    const show = panel.classList.contains("d-none");
    panel.classList.toggle("d-none", !show);
    panel.classList.toggle("d-flex", show);
  }

  function hidePanel(id) {
    document.getElementById(id)?.classList.replace("d-flex", "d-none");
  }

  function createToolbarButton({ id, text = "", icon = null, action, data }) {
    return el(
      "button",
      {
        id,
        type: "button",
        class: "btn btn-secondary",
        title: text,
        onClick: () =>
          handleToolbarAction(action, data).catch((err) => {
            console.error(`[MSBTaskManager] ${action} failed`, err);
            alert(`${text || action} failed: ${err.message}`);
          }),
      },
      icon ? createButtonIcon(icon) : text,
    );
  }

  function createInputControl(id, placeholder) {
    return el("input", {
      id,
      placeholder,
      class: "query-text-field bg-secondary text-white border-secondary form-control",
    });
  }

  function createParserDropdown(cardType) {
    return el(
      "select",
      {
        style: { backgroundColor: "black" },
        onChange: (event) => {
          if (event.target.value) applyParserToCards(event.target.value, cardType);
        },
      },
      ...Object.keys(MSB.PARSER_FUNCTIONS).map((key) =>
        el("option", { value: key, textContent: key }),
      ),
    );
  }

  function createRenamePanel(toolbar, cardType) {
    const panelClass = "mx-2 mb-2 d-none";
    const button = createToolbarButton;
    const saveButton = (id) =>
      button({ id, text: "Save", icon: "save", action: "save", data: { cardType } });
    const parserButton = (id, text, icon, parser) =>
      button({ id, text, icon, action: "parser", data: { parser, cardType } });

    // Panel 1: find / replace in card titles
    const renamePanel = el(
      "div",
      { id: IDS.renamePanel, class: panelClass },
      createInputControl(IDS.findInput, "Find string"),
      createInputControl(IDS.replaceInput, "Replace string"),
      button({ id: "msb-replace", text: "Replace", action: "replace" }),
      saveButton("msb-save"),
      button({ id: "msb-reset", text: "Reset", action: "reset" }),
    );

    // Panel 2: parser functions and text case
    const parserPanel = el(
      "div",
      { id: IDS.parserPanel, class: panelClass },
      createInputControl(IDS.parserArg1, "arg1"),
      createInputControl(IDS.parserArg2, "arg2"),
      createParserDropdown(cardType),
      parserButton("msb-lower", "a", "lower", "lower"),
      parserButton("msb-upper", "A", "upper", "upper"),
      parserButton("msb-camel", "Aa", "camel", "camel"),
      parserButton("msb-clean-title", "Clean title", "clean", "1-Clean Title"),
      parserButton("msb-find-date", "Find date", "calendar", "date"),
      saveButton("msb-save-2"),
    );

    // Toggle buttons: R shows the find/replace panel, R2 the parser panel
    const toggleGroup = el(
      "div",
      { id: `msb-toggle-group-${cardType}`, class: "mx-2 mb-2 d-flex" },
      button({
        id: "msb-toggle-rename",
        text: "R",
        icon: "edit",
        action: "toggle",
        data: { show: IDS.renamePanel, hide: IDS.parserPanel },
      }),
      button({
        id: "msb-toggle-parser",
        text: "R2",
        icon: "pick",
        action: "toggle",
        data: { show: IDS.parserPanel, hide: IDS.renamePanel },
      }),
      cardType === "gallery" &&
        button({
          id: "msb-copy-linked",
          text: "Copy linked scene details",
          icon: "copy",
          action: "copyLinked",
          data: { cardType },
        }),
      cardType === "gallery" &&
        button({
          id: "msb-update-from-folder",
          text: `Update ${MSB.FOLDER_STUDIOS.map((studio) => studio.name).join(" / ")} galleries from folder`,
          icon: "folder",
          action: "updateFromFolder",
          data: { cardType },
        }),
    );

    toolbar.append(renamePanel, parserPanel, toggleGroup);
  }

  /** Gallery detail page "sync" button (not wired up yet, see MSBPluginTaskManager.js) */
  function createCopyPanel(toolbar) {
    toolbar.append(
      el(
        "span",
        { id: "msb-sync-group", class: "gallery-toolbar-group" },
        el(
          "span",
          {},
          createToolbarButton({
            id: "msb-sync",
            text: "Sync details",
            icon: "sync",
            action: "sync",
            data: { entity: getPageEntity() },
          }),
        ),
      ),
    );
  }

  let toolbarWatcher = null;

  /**
   * Keep the rename panel in the page's list toolbar. Switching tabs on a
   * performer/studio/tag page leaves the previous tab's toolbar in the DOM until
   * React replaces it, so a one-off lookup would add the panel to a toolbar that
   * is about to disappear. Instead, watch the page and add the panel to
   * whichever toolbar is current.
   */
  function setupToolbar(cardType) {
    toolbarWatcher?.stop();

    const inject = () => {
      const toolbar =
        document.querySelector(".filtered-list-toolbar") ??
        document.querySelector(".btn-toolbar");
      if (!toolbar || toolbar.querySelector(`#msb-toggle-group-${cardType}`)) {
        return;
      }
      createRenamePanel(toolbar, cardType);
    };

    const observer = new MutationObserver(inject);
    observer.observe(document.body, { childList: true, subtree: true });
    // Stop watching after a while and when the page changes again
    const timeout = setTimeout(() => toolbarWatcher?.stop(), 60000);
    toolbarWatcher = {
      stop: () => {
        observer.disconnect();
        clearTimeout(timeout);
        toolbarWatcher = null;
      },
    };
    inject();
  }

  function setupGalleryToolbar() {
    waitForClass("gallery-toolbar", () => {
      const toolbar = document.querySelector(".gallery-toolbar");
      if (toolbar && !document.getElementById("msb-sync-group")) {
        createCopyPanel(toolbar);
      }
    });
  }

  Object.assign(MSB, {
    setupToolbar,
    setupGalleryToolbar,
    clearPendingChanges,
    // also used by test/msb.test.js
    resolveParsers,
    applyParserToCards,
    stageCardChanges,
    saveCardChanges,
  });
})();
