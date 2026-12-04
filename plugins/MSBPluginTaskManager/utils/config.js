// Shared namespace for the plugin. Every file adds to window.MSBTaskManager
// instead of defining globals, so names cannot collide with other plugins.
(() => {
  const MSB = (window.MSBTaskManager ??= {});

  // Verbose logging for the card scraping/processing helpers
  MSB.DEBUG = false;

  // Stash is normally served from "/", but honour a <base href> if present
  MSB.BASE_URL = document.querySelector("base")?.getAttribute("href") ?? "/";

  MSB.STASHDB_ENDPOINT = "https://stashdb.org/graphql";
  MSB.STASHDB_PERFORMER_URL = "https://stashdb.org/performers/";
  // Galleries tagged with this tag make up a performer's portfolio
  MSB.PORTFOLIO_TAG_ID = 2702;

  // Galleries stored under a folder with one of these names belong to the studio
  // of the same name: <studio>/<performer>/<gallery folder> (see cardEditor.js).
  // `pattern` splits the gallery folder name; `fields` names its groups in order
  // (a group that did not match, e.g. a missing date, is left alone).
  //   Ragalahari: <code>_<date>_<title>          (TheArmorer's album folder)
  //   Behance:    <date> <title> (<gallery id>)  (the date is optional; the id is the code)
  MSB.FOLDER_STUDIOS = [
    {
      name: "Ragalahari",
      pattern: /^([^_]+)_(\d{4}-\d{2}-\d{2})_(.+)$/,
      fields: ["code", "date", "title"],
    },
    {
      name: "Behance",
      pattern: /^(?:(\d{4}-\d{2}-\d{2}) )?(.+?) \((\d+)\)$/,
      fields: ["date", "title", "code"],
    },
  ];

  // Tags shown as icons on the performer activity cards
  MSB.ACTIVITY_TAGS = {
    foreplay: ["BlowJob", "Breast Sucking", "Pussy Licking"],
    action: [
      "Cowgirl",
      "Doggy Style",
      "Missionary",
      "Lap Dance",
      "Prone Bone",
      "Test",
    ],
  };

  // Keywords removed by the "3-remove keywords" parser; filled from the
  // plugin settings by loadUserSettings(). Kept as one array instance so
  // PARSER_FUNCTIONS below can reference it.
  const SETTINGS_KEYWORDS = [];
  MSB.SETTINGS_KEYWORDS = SETTINGS_KEYWORDS;

  // Options for the "1-Clean Title" parser (see parser.js cleanTitle)
  MSB.CLEAN_TITLE = {
    // Capitalise each word of the cleaned title
    titleCase: true,
  };

  // Website names that scrapers prepend to titles, e.g. www.site.com. Three forms:
  //   www.<name>.<any ending>
  //   <name>.com / .net / .org / .xyz / .info
  //   <name>.me / .tv / .cc / .to / .co / .in, only when it stands on its own: these endings are also ordinary
  //   words, so "Lost.in.Space" and "Trust.me.S01E02" (dots as word separators) are left alone
  MSB.WEBSITE_PATTERN =
    /\b(?:www\.[\w-]+\.(?:com|net|org|xyz|info|me|tv|cc|to|co|in)|[\w-]+\.(?:com|net|org|xyz|info)|(?<![\w.-])[\w-]+\.(?:me|tv|cc|to|co|in)(?![\w-]|\.[\w-]))\b/gi;

  MSB.STRIP_PATTERNS = [
    // Release group glued to a codec/source tag, e.g. x264-GRP (before the tag itself goes)
    /\b(?:x26[45]|hevc|avc|h\.?26[45]|web-?dl|webrip|bdrip|bluray)-[a-z0-9]+\b/gi,
    // Video file extensions left over from filenames
    /\.?\b(?:mkv|mp4|avi|wmv|mov|m4v|webm|mpg|mpeg|flv|ts)\b/gi,
    // Resolutions
    /\b(2160p|1080p|720p|480p|4k|uhd|hd)\b/gi,
    // Encoding
    /\b(hevc|h\.?264|h\.?265|x264|x265|avc)\b/gi,
    // Sources
    /\b(web|webrip|web-dl|bluray|bdrip|dvdrip|hdtv|dl)\b/gi,
    // Language
    /\b(hindi|vmx)\b/gi,
    // Adult-specific
    /\b(xxx|porn|web series|series|18plusonly)\b/gi,
    // File size patterns
    /\b\d+(?:\.\d+)?\s*(gb|mb)\b/gi,
    /\b(\(1\))\b/gi,
  ];

  // How card data is scraped from the Stash list pages.
  // `cards` selects the repeating elements; `card` describes the fields
  // read from each one (see cardEditor.js scrapeElement).
  MSB.CARD_CONFIG = {
    // A full grid card and its two sub-sections
    grid: {
      cards: { method: "querySelectorAll", selector: ".grid-card.card" },
      card: {
        section: { method: "querySelectorAll", selector: ".card-section" },
        popovers: { method: "querySelectorAll", selector: ".card-popovers" },
      },
    },
    // The .card-section part: id and type (from the link), title and date
    section: {
      cards: { method: "querySelectorAll", selector: ".card-section" },
      card: {
        // "scenes" | "images" | "galleries": decides which object a card saves to
        type: {
          method: "querySelector",
          selector: "a",
          attribute: "href",
          parser: [
            {
              Method: "UrlPattern",
              params: {
                pattern: /(scenes|images|galleries)\/(\d+)/,
                itemIndex: 1,
              },
            },
          ],
        },
        id: {
          method: "querySelector",
          selector: "a",
          attribute: "href",
          parser: [
            {
              Method: "UrlPattern",
              params: {
                pattern: /(scenes|images|galleries)\/(\d+)/,
                itemIndex: 2,
              },
            },
          ],
        },
        title: {
          method: "querySelector",
          selector: ".TruncatedText",
          attribute: "innerText",
        },
        date: {
          method: "querySelector",
          selector: "[class$='__date']",
          attribute: "innerText",
        },
      },
    },
    // The .card-popovers part: counts of linked objects
    popovers: {
      cards: { method: "querySelectorAll", selector: ".card-popovers" },
      card: {
        gallerycount: {
          method: "querySelector",
          selector: ".gallery-count",
          attribute: "innerText",
        },
        scenecount: {
          method: "querySelector",
          selector: ".scene-count",
          attribute: "innerText",
        },
      },
    },
  };

  // Options in the toolbar's parser dropdown. The key is the label shown;
  // each parser step is applied in order by parser.js applyParsers().
  MSB.PARSER_FUNCTIONS = {
    "0-None": { desc: "No Action", parser: [] },
    // Removes junk words, studio/performer names and special characters,
    // normalises "S01 E02" and moves the year to the end
    "1-Clean Title": {
      desc: "Clean Title",
      parser: [{ Method: "CleanTitle", params: {} }],
    },
    "1-Strip Keywords": {
      desc: "Remove resolution/codec/source keywords only",
      parser: [{ Method: "StripPattern", params: {} }],
    },
    // The first toolbar box is the prefix, the second the suffix (filled in by
    // cardEditor.js resolveParsers); with both empty nothing changes
    "1-Prefix/Suffix": {
      desc: "Put the first box's text in front and the second box's text at the end",
      parser: [{ Method: "PrefixSuffix", params: { prefix: "", suffix: "" } }],
    },
    "1-Tag": {
      desc: "Remove Tag",
      parser: [
        { Method: "Replace", params: { search: / *\[[^\]]*]/, replace: "" } },
      ],
    },
    "3-splChar": {
      desc: "Remove Special Characters",
      parser: [
        {
          Method: "Replace",
          params: { search: /[^a-zA-Z0-9 – + (),!.]/g, replace: " " },
        },
        { Method: "Replace", params: { search: /\s+/g, replace: " " } },
      ],
    },
    "3-remove keywords": {
      desc: "Replace Keywords",
      parser: [
        {
          Method: "ReplaceArray",
          params: { search: SETTINGS_KEYWORDS, replace: "" },
        },
      ],
    },
    "3-Split-Keep": {
      desc: "Split Keep Index",
      parser: [
        { Method: "SplitKeep", params: { delimiter: " ", itemIndex: -1 } },
      ],
    },
    "3-Split-Remove": {
      desc: "Split remove Index",
      parser: [
        { Method: "SplitRemove", params: { delimiter: " ", itemIndex: -1 } },
      ],
    },
    "5-Num Space": {
      desc: "Space between number and char",
      parser: [{ Method: "StringSpaceNum", params: {} }],
    },
    // Handled directly by cardEditor.js: the title becomes the parent folder name
    "5-ParentFolder": { desc: "Parent Folder", parser: [] },
    // Handled directly by cardEditor.js: these fill the card's code, not its title.
    // FileToCode: a gallery's folder name, a scene's or image's file name without extension
    "6-FileToCode": { desc: "File/folder name to code", parser: [] },
    // TitleToCode: the card's title as it stands (after any edits)
    "6-TitleToCode": { desc: "Title to code", parser: [] },
  };

  MSB.loadUserSettings = async function loadUserSettings() {
    const settings = await csLib.getConfiguration("MSBPluginTaskManager", {});
    const keywords = String(settings?.titleChanger_removeKeywords ?? "")
      .split(",")
      .map((keyword) => keyword.trim())
      .filter(Boolean);
    SETTINGS_KEYWORDS.splice(0, SETTINGS_KEYWORDS.length, ...keywords);
  };
})();
