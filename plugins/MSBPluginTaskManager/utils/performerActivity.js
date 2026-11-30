// Performer page: visit counter, portfolio summary and the activity modal
// listing the performer's scenes and galleries by date.
(() => {
  const MSB = window.MSBTaskManager;
  const {
    el,
    waitForClass,
    getPerformerId,
    getPerformerName,
    isEmpty,
    formatDate,
    sortByDate,
    queryStash,
    updateStash,
    createButtonIcon,
  } = MSB;

  const HEART_ICON = (color) =>
    `<svg aria-hidden="true" focusable="false" data-prefix="fas" data-icon="heart" class="svg-inline--fa fa-heart fa-icon " role="img" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="${color}" d="M47.6 300.4L228.3 469.1c7.5 7 17.4 10.9 27.7 10.9s20.2-3.9 27.7-10.9L464.4 300.4c30.4-28.3 47.6-68 47.6-109.5v-5.8c0-69.9-50.5-129.5-119.4-141C347 36.5 300.6 51.4 268 84L256 96 244 84c-32.6-32.6-79-47.5-124.6-39.9C50.5 55.6 0 115.2 0 185.1v5.8c0 41.5 17.2 81.2 47.6 109.5z"></path></svg>`;

  function setupPerformerPage() {
    // Stash can keep the page's elements when going from one performer to
    // another, so what was added for the previous performer is replaced
    waitForClass("detail-container", () => {
      const existing = document.getElementById("msb-performer-extra");
      if (existing?.dataset.performer === getPerformerId()) return;
      existing?.remove();
      addPerformerButtons();
    });
    waitForClass("performer-head", () => {
      const performerId = getPerformerId();
      trackPerformerVisit(performerId).catch((err) =>
        console.error("[MSBTaskManager] Visit not recorded", err),
      );
      const existing = document.getElementById("msb-portfolio-summary");
      if (existing?.dataset.performer === performerId) return;
      existing?.remove();
      addPortfolioSummary(performerId);
    });
  }

  /** Visit tracking */

  async function trackPerformerVisit(performerId) {
    const performer = (await queryStash("performerVisitInfo", performerId))
      ?.findPerformer;
    if (!performer) return;
    const input = {};

    // Make sure the StashDB profile URL is listed when the performer has a StashDB id
    const stashId = performer.stash_ids.find(
      (s) => s.endpoint === MSB.STASHDB_ENDPOINT,
    );
    if (stashId) {
      const url = MSB.STASHDB_PERFORMER_URL + stashId.stash_id;
      if (!performer.urls.includes(url)) input.urls = [...performer.urls, url];
    }

    // Count one visit per day, using updated_at as the last-visit marker
    const visitCount = performer.custom_fields?.visit_count;
    const updatedToday =
      new Date(performer.updated_at).toDateString() ===
      new Date().toDateString();
    if (!visitCount) {
      input.custom_fields = { partial: { visit_count: 1 } };
    } else if (!updatedToday) {
      input.custom_fields = { partial: { visit_count: visitCount + 1 } };
    }

    if (!isEmpty(input)) {
      await updateStash("performerUpdate", { id: performerId, ...input });
    }
  }

  /** Portfolio summary */

  /** Heart button next to the name showing collected/total portfolio images */
  async function addPortfolioSummary(performerId) {
    const nameIcons = document.querySelector(".name-icons");
    if (!nameIcons) return;

    const result = await queryStash("portfolioGalleries", {
      performerId,
      tagId: MSB.PORTFOLIO_TAG_ID,
    });
    const galleries = result?.findGalleries?.galleries ?? [];
    if (!galleries.length) return;

    const total = galleries.reduce((sum, g) => sum + g.image_count, 0);
    const missing = (
      await queryStash(
        "unorganizedImageCount",
        galleries.map((g) => g.id),
      )
    ).findImages.count;

    // Link to the unorganized images of these galleries. Stash encodes its
    // URL filter objects with () instead of {}
    const galleryFilter = encodeURIComponent(
      JSON.stringify(galleries.map((g) => ({ id: g.id, label: g.title })))
        .replaceAll("{", "(")
        .replaceAll("}", ")"),
    );
    const href = `${MSB.BASE_URL}images?c=(%22type%22:%22galleries%22,%22value%22:${galleryFilter},%22modifier%22:%22INCLUDES%22)&c=(%22type%22:%22organized%22,%22value%22:%22false%22,%22modifier%22:%22EQUALS%22)&sortby=path`;

    // The queries took a moment: the page may show another performer by now
    if (getPerformerId() !== performerId) return;
    if (document.getElementById("msb-portfolio-summary")) return;
    nameIcons.insertAdjacentElement(
      "afterend",
      el(
        "a",
        {
          id: "msb-portfolio-summary",
          dataset: { performer: performerId },
          href,
          target: "_blank",
          rel: "noopener noreferrer",
          class: "minimal instagram btn btn-primary",
          innerHTML: HEART_ICON(missing === 0 ? "#008B02" : "#f44336"),
        },
        ` ${total - missing}/${total}`,
      ),
    );
  }

  /** Performer page buttons */

  function addPerformerButtons() {
    const detailGroup = document.querySelector(".detail-group");
    if (!detailGroup) return;
    const performerId = getPerformerId();

    // Both buttons open the same activity modal; only the title differs.
    // The performer is read when a button is clicked, not when it was made.
    const buttons = [
      { id: "msb-performer-summary", label: "Summary", icon: "person" },
      { id: "msb-performer-activities", label: "Activities", icon: "diary" },
    ].map(({ id, label, icon }) =>
      el(
        "button",
        {
          id,
          type: "button",
          class: "btn btn-secondary",
          title: label,
          onClick: () =>
            openActivityModal(getPerformerId(), `${getPerformerName()} - ${label}`),
        },
        createButtonIcon(icon),
      ),
    );

    detailGroup.append(
      el(
        "div",
        { id: "msb-performer-extra", class: "col", dataset: { performer: performerId } },
        el(
          "div",
          { class: "row row-cols-8", style: { display: "flex", float: "right" } },
          el(
            "div",
            { class: "performer-extra-details" },
            el("div", { class: "btn-group", role: "group" }, ...buttons),
          ),
        ),
      ),
    );
  }

  /** Activity modal */

  let modalRoot = null;
  let isLoading = false;

  function createModal(title) {
    closeModal();
    const filterBar = el("div", { class: "ptm-filter-bar" });
    const body = el("div", { class: "ptm-modal-body" });
    const status = el("div", { class: "ptm-status" });

    modalRoot = el(
      "div",
      {
        class: "ptm-modal-backdrop",
        onClick: (e) => {
          if (e.target === modalRoot) closeModal();
        },
      },
      el(
        "div",
        { class: "ptm-modal" },
        el(
          "div",
          { class: "ptm-modal-header" },
          el("h3", { textContent: title, title }),
          status,
          el("button", {
            class: "ptm-close-btn",
            title: "Close",
            innerHTML: "&times;",
            onClick: closeModal,
          }),
        ),
        filterBar,
        body,
      ),
    );
    modalRoot._onKeyDown = (e) => {
      if (e.key === "Escape") closeModal();
    };
    document.addEventListener("keydown", modalRoot._onKeyDown);
    document.body.append(modalRoot);
    return { filterBar, body, status };
  }

  function closeModal() {
    if (!modalRoot) return;
    document.removeEventListener("keydown", modalRoot._onKeyDown);
    modalRoot.remove();
    modalRoot = null;
  }

  function setStatus(status, message, type = "") {
    status.textContent = message;
    status.className = type ? `ptm-status ptm-status-${type}` : "ptm-status";
  }

  function placeholder(message, { error = false, spinner = false } = {}) {
    return el(
      "div",
      { class: error ? "ptm-placeholder ptm-error" : "ptm-placeholder" },
      spinner && el("div", { class: "ptm-spinner" }),
      error && el("div", { class: "ptm-error-icon", textContent: "!" }),
      el("div", { textContent: message }),
    );
  }

  /** Open the modal listing the performer's dated scenes and galleries */
  async function openActivityModal(performerId, title) {
    if (isLoading) return;
    isLoading = true;

    const { filterBar, body, status } = createModal(title);
    body.replaceChildren(
      placeholder("Loading scenes and galleries...", { spinner: true }),
    );
    setStatus(status, "Loading...", "loading");

    try {
      const [sceneResult, galleryResult] = await Promise.all([
        queryStash("performerScenes", performerId),
        queryStash("performerGalleries", performerId),
      ]);
      const galleries = galleryResult.findGalleries.galleries.map((g) =>
        toActivityItem(g, "galleries", performerId),
      );
      // A gallery stands in for the scene it is linked to
      const linkedSceneIds = new Set(galleries.map((g) => g.sceneId));
      const scenes = sceneResult.findScenes.scenes
        .filter((s) => !linkedSceneIds.has(s.id))
        .map((s) => toActivityItem(s, "scenes", performerId));

      const items = sortByDate([...scenes, ...galleries]);
      // Both filters narrow the same list: the period and the co-performer
      const filter = { from: "", to: "", withPerformerId: "" };
      const applyFilter = (changes) => {
        Object.assign(filter, changes);
        const shown = items.filter(
          (item) =>
            isInRange(item.date, filter.from, filter.to) &&
            (!filter.withPerformerId ||
              item.otherPerformers.some((p) => p.id === filter.withPerformerId)),
        );
        body.replaceChildren(renderActivityGrid(shown, items.length > 0));
        body.scrollTop = 0;
        setStatus(
          status,
          shown.length === items.length
            ? `${items.length} items`
            : `${shown.length} of ${items.length} items`,
        );
      };
      if (items.length) {
        filterBar.append(
          createPeriodBar(applyFilter),
          createPerformerFilter(items, (withPerformerId) =>
            applyFilter({ withPerformerId }),
          ),
        );
      }
      applyFilter({});
    } catch (error) {
      console.error("[MSBTaskManager] Performer activity failed:", error);
      body.replaceChildren(
        placeholder(error.message || "Failed to load performer activity", {
          error: true,
        }),
      );
      setStatus(status, error.message || "Load failed", "error");
    } finally {
      isLoading = false;
    }
  }

  /** Normalise a scene or gallery into one shape for the grid */
  function toActivityItem(item, type, performerId) {
    return {
      id: item.id,
      type,
      title: item.title,
      date: item.date,
      details: item.details,
      studio: item.studio,
      tags: item.tags ?? [],
      thumbnail: type === "scenes" ? item.paths.screenshot : item.paths.cover,
      otherPerformers: item.performers.filter((p) => p.id != performerId),
      sceneId: item.scenes?.[0]?.id ?? null,
    };
  }

  /** Period bar: [Week | Month | Year | All]  ‹  label  ›  [Today] */

  const PERIODS = [
    { id: "week", label: "Week" },
    { id: "month", label: "Month" },
    { id: "year", label: "Year" },
    { id: "all", label: "All" },
  ];

  function toIsoDate(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  /** Parse YYYY-MM-DD as a local date (new Date(string) would be UTC) */
  function parseIsoDate(dateStr) {
    const [year, month, day] = dateStr.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  /** First and last day of the period containing `anchor`; weeks run Monday-Sunday */
  function periodRange(period, anchor) {
    const d = parseIsoDate(anchor);
    const y = d.getFullYear();
    const m = d.getMonth();
    if (period === "week") {
      const start = new Date(y, m, d.getDate() - ((d.getDay() + 6) % 7));
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
      return { from: toIsoDate(start), to: toIsoDate(end) };
    }
    if (period === "month") {
      return { from: toIsoDate(new Date(y, m, 1)), to: toIsoDate(new Date(y, m + 1, 0)) };
    }
    if (period === "year") return { from: `${y}-01-01`, to: `${y}-12-31` };
    return { from: "", to: "" };
  }

  /** The anchor moved one period back (-1) or forward (1) */
  function shiftPeriod(period, anchor, direction) {
    const d = parseIsoDate(anchor);
    if (period === "week") {
      return toIsoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * direction));
    }
    if (period === "month") {
      return toIsoDate(new Date(d.getFullYear(), d.getMonth() + direction, 1));
    }
    if (period === "year") return `${d.getFullYear() + direction}-01-01`;
    return anchor;
  }

  function periodLabel(period, anchor) {
    const d = parseIsoDate(anchor);
    if (period === "week") {
      const { from, to } = periodRange(period, anchor);
      const a = parseIsoDate(from);
      const b = parseIsoDate(to);
      const day = (x) =>
        x.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
      return a.getFullYear() === b.getFullYear()
        ? `${day(a)} – ${day(b)}, ${b.getFullYear()}`
        : `${day(a)}, ${a.getFullYear()} – ${day(b)}, ${b.getFullYear()}`;
    }
    if (period === "month") {
      return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    }
    if (period === "year") return String(d.getFullYear());
    return "All time";
  }

  /** Whether a YYYY, YYYY-MM or YYYY-MM-DD date lies between two YYYY-MM-DD dates */
  function isInRange(date, from, to) {
    const day = date + "-01-01".slice(date.length - 4);
    return (!from || day >= from) && (!to || day <= to);
  }

  /**
   * The period navigator. Clicking the label opens a date picker to jump to
   * any date. `onChange` gets the { from, to } of the chosen period (empty = all).
   */
  function createPeriodBar(onChange) {
    const bar = el("div", { class: "ptm-period-bar" });
    let period = "all";
    let anchor = toIsoDate(new Date());

    function update(next) {
      ({ period = period, anchor = anchor } = next);
      render();
      onChange(periodRange(period, anchor));
    }

    function render() {
      const today = toIsoDate(new Date());
      const isAll = period === "all";
      const range = periodRange(period, anchor);
      const showsToday = isAll || (range.from <= today && today <= range.to);

      const navButton = (text, title, direction) =>
        el("button", {
          type: "button",
          class: "ptm-nav-btn",
          title,
          disabled: isAll,
          textContent: text,
          onClick: () => update({ anchor: shiftPeriod(period, anchor, direction) }),
        });
      const picker = el("input", {
        type: "date",
        class: "ptm-hidden-picker",
        tabIndex: -1,
        value: anchor,
        onChange: (e) => e.target.value && update({ anchor: e.target.value }),
      });

      bar.replaceChildren(
        el(
          "div",
          { class: "ptm-seg", role: "group" },
          ...PERIODS.map(({ id, label }) =>
            el("button", {
              type: "button",
              class: period === id ? "ptm-active" : "",
              textContent: label,
              onClick: () => update({ period: id }),
            }),
          ),
        ),
        el(
          "div",
          { class: "ptm-period-nav" },
          navButton("‹", `Previous ${period}`, -1),
          el(
            "div",
            { class: "ptm-period-label-wrap" },
            el("button", {
              type: "button",
              class: "ptm-period-label",
              title: isAll ? "" : "Jump to a date",
              disabled: isAll,
              textContent: periodLabel(period, anchor),
              onClick: () => picker.showPicker(),
            }),
            picker,
          ),
          navButton("›", `Next ${period}`, 1),
        ),
        el("button", {
          type: "button",
          class: "ptm-nav-btn",
          disabled: showsToday,
          textContent: "Today",
          onClick: () => update({ anchor: today }),
        }),
      );
    }

    render();
    return bar;
  }

  /**
   * Type-to-search picker of the performers who appear with this one in
   * `items`, with the number of items they share. `onChange` gets the chosen
   * performer id ("" = anyone).
   */
  function createPerformerFilter(items, onChange) {
    const coPerformers = new Map();
    for (const item of items) {
      for (const performer of item.otherPerformers) {
        const entry = coPerformers.get(performer.id) ?? { ...performer, count: 0 };
        entry.count++;
        coPerformers.set(performer.id, entry);
      }
    }
    const options = [...coPerformers.values()].sort((a, b) =>
      a.name.localeCompare(b.name),
    );

    let selected = null;
    let matches = options;
    let highlighted = 0;

    const list = el("div", {
      class: "ptm-combo-list",
      // Keep the focus in the input so a click on an option is not lost to blur
      onMouseDown: (e) => e.preventDefault(),
    });
    const input = el("input", {
      type: "text",
      class: "ptm-combo-input",
      placeholder: options.length ? "Appeared with…" : "No co-performers",
      disabled: !options.length,
      autocomplete: "off",
      spellcheck: false,
      onFocus: () => {
        input.select();
        open("");
      },
      onInput: () => open(input.value),
      onBlur: close,
      onKeyDown: handleKey,
    });
    const clearButton = el("button", {
      type: "button",
      class: "ptm-combo-clear",
      title: "Show everyone",
      innerHTML: "&times;",
      onMouseDown: (e) => e.preventDefault(),
      onClick: () => choose(null),
    });
    const combo = el("div", { class: "ptm-combo" }, input, clearButton, list);

    function open(query) {
      const text = query.trim().toLowerCase();
      matches = options.filter((p) => p.name.toLowerCase().includes(text));
      highlighted = 0;
      renderList();
      combo.classList.add("ptm-open");
    }

    function close() {
      combo.classList.remove("ptm-open");
      // Emptying the box clears the filter; anything else typed is discarded
      if (!input.value.trim() && selected) return choose(null);
      input.value = selected?.name ?? "";
    }

    function choose(performer) {
      const changed = performer?.id !== selected?.id;
      selected = performer;
      input.value = performer?.name ?? "";
      combo.classList.toggle("ptm-has-value", Boolean(performer));
      combo.classList.remove("ptm-open");
      if (changed) onChange(performer?.id ?? "");
    }

    function renderList() {
      if (!matches.length) {
        list.replaceChildren(
          el("div", { class: "ptm-combo-empty", textContent: "No match" }),
        );
        return;
      }
      list.replaceChildren(
        ...matches.map((performer, index) =>
          el(
            "div",
            {
              class:
                "ptm-combo-option" + (index === highlighted ? " ptm-active" : ""),
              onClick: () => {
                choose(performer);
                input.blur();
              },
            },
            performer.image_path
              ? el("img", { src: performer.image_path, alt: "", loading: "lazy" })
              : el("span", { class: "ptm-combo-avatar" }),
            el("span", { class: "ptm-combo-name", textContent: performer.name }),
            el("span", { class: "ptm-combo-count", textContent: performer.count }),
          ),
        ),
      );
    }

    function moveHighlight(step) {
      if (!matches.length) return;
      highlighted = (highlighted + step + matches.length) % matches.length;
      for (const [index, option] of [...list.children].entries()) {
        option.classList.toggle("ptm-active", index === highlighted);
      }
      list.children[highlighted].scrollIntoView({ block: "nearest" });
    }

    function handleKey(e) {
      const isOpen = combo.classList.contains("ptm-open");
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (isOpen) moveHighlight(e.key === "ArrowDown" ? 1 : -1);
        else open(input.value);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (!input.value.trim()) choose(null);
        else if (isOpen && matches[highlighted]) choose(matches[highlighted]);
        input.blur();
      } else if (e.key === "Escape" && isOpen) {
        // Close the list only, not the whole modal
        e.stopPropagation();
        input.value = selected?.name ?? "";
        combo.classList.remove("ptm-open");
      }
    }

    return combo;
  }

  /** Activity rows */

  function renderActivityGrid(items, filtered = false) {
    if (!items.length) {
      return placeholder(
        filtered
          ? "Nothing matches this period and performer."
          : "No dated scenes or galleries found for this performer.",
      );
    }
    return el(
      "div",
      { class: "ptm-results-grid" },
      ...items.map(createActivityRow),
    );
  }

  /** Thumbnail with a camera placeholder when the image is missing or fails */
  function createThumbnail(className, src, alt) {
    const thumb = el("div", { class: className });
    const showPlaceholder = () => {
      thumb.classList.add("ptm-no-image");
      thumb.replaceChildren(
        el("span", { class: "ptm-no-image-icon", textContent: "\u{1F4F7}" }),
      );
    };
    if (!src) {
      showPlaceholder();
      return thumb;
    }
    thumb.append(
      el("img", {
        src,
        alt,
        loading: "lazy",
        onLoad: (e) => e.target.classList.add("ptm-loaded"),
        onError: showPlaceholder,
      }),
    );
    return thumb;
  }

  /** Link opening a Stash page in a new tab */
  function createLink(path, props, ...children) {
    return el(
      "a",
      {
        href: `${MSB.BASE_URL}${path}`,
        target: "_blank",
        rel: "noopener noreferrer",
        ...props,
      },
      ...children,
    );
  }

  function createTagIcon(tag) {
    return createLink(
      `tags/${tag.id}`,
      { class: "ptm-tag-icon", title: tag.name },
      el("img", { src: tag.image_path, alt: tag.name, loading: "lazy" }),
    );
  }

  /** One scene/gallery: thumbnail, details and the other performers */
  function createActivityRow(item) {
    const path = `${item.type}/${item.id}`;
    const title = item.title || "(untitled)";
    const { foreplay, action } = MSB.ACTIVITY_TAGS;
    const tagIcons = [...foreplay, ...action].flatMap((name) =>
      item.tags.filter((tag) => tag.name === name).map(createTagIcon),
    );

    return el(
      "div",
      { class: "ptm-activity-entry", dataset: { id: item.id } },
      createLink(
        path,
        { class: "ptm-entry-thumb", title },
        createThumbnail("ptm-scene-thumb", item.thumbnail, title),
        el("span", {
          class: "ptm-type-badge",
          textContent: item.type === "scenes" ? "Scene" : "Gallery",
        }),
      ),
      el(
        "div",
        { class: "ptm-entry-info" },
        el(
          "div",
          { class: "ptm-entry-meta" },
          el("span", { class: "ptm-entry-date", textContent: formatDate(item.date) }),
          item.studio?.name && el("span", { textContent: item.studio.name }),
        ),
        createLink(path, { class: "ptm-entry-title", textContent: title, title }),
        item.details &&
          el("div", { class: "ptm-entry-details", textContent: item.details }),
        tagIcons.length > 0 && el("div", { class: "ptm-entry-tags" }, ...tagIcons),
      ),
      el(
        "div",
        { class: "ptm-entry-performers" },
        ...item.otherPerformers.map((p) =>
          createLink(
            `performers/${p.id}`,
            { class: "ptm-performer", title: p.name },
            createThumbnail("ptm-performer-thumb", p.image_path, p.name),
            el("span", { textContent: p.name }),
          ),
        ),
      ),
    );
  }

  Object.assign(MSB, { setupPerformerPage });
})();
