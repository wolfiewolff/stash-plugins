// Title parsing engine: applies the parser steps from PARSER_FUNCTIONS to a string.
(() => {
  const MSB = window.MSBTaskManager;
  const { debugLog, titleCase, escapeRegExp } = MSB;

  const MONTHS = {
    jan: "01",
    feb: "02",
    mar: "03",
    apr: "04",
    may: "05",
    jun: "06",
    jul: "07",
    aug: "08",
    sep: "09",
    oct: "10",
    nov: "11",
    dec: "12",
  };

  /** Dates */

  // A month by name, short or long. Only real month names: "Season 2 2019" and
  // "Marie 12 2019" are not dates.
  const MONTH_NAME =
    "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
  // Nov 15, 2016 / November 15 2016 / Nov. 5 2016: groups are month, day, year
  const MONTH_DATE = `(?<![\\p{L}\\p{N}])(${MONTH_NAME})\\.?\\s+(\\d{1,2}),?\\s+((?:19|20)\\d{2})(?!\\d)`;

  // Full dates in the forms Clean Title removes from a title
  const FULL_DATE_PATTERNS = [
    // 2023-09-27, 2023.09.27, 2023 09 27, 20230927
    /(?<!\d)(?:19|20)\d{2}[-.\s]?(?:0[1-9]|1[0-2])[-.\s]?(?:0[1-9]|[12]\d|3[01])(?!\d)/g,
    new RegExp(MONTH_DATE, "giu"),
  ];
  const YEAR_PATTERN = /(?<!\d)(?:19|20)\d{2}(?!\d)/g;

  // Sanity check of the ranges, to avoid false positives
  const isMonthDay = (month, day) =>
    Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31;

  /** Find the first date in a string and return it as YYYY-MM-DD (or YYYY) */
  function extractDate(text) {
    // Month DD, YYYY  e.g. (Nov 15, 2016) or November 15, 2016
    let match = text.match(new RegExp(MONTH_DATE, "iu"));
    if (match) {
      const month = MONTHS[match[1].slice(0, 3).toLowerCase()];
      if (isMonthDay(month, match[2])) {
        return `${match[3]}-${month}-${match[2].padStart(2, "0")}`;
      }
    }

    // YYYY.MM.DD (2022.10.27), YYYYMMDD (20230927), YYYY-MM-DD (2024-09-24)
    for (const pattern of [
      /(?<!\d)(\d{4})\.(\d{2})\.(\d{2})(?!\d)/,
      /(?<!\d)(\d{4})(\d{2})(\d{2})(?!\d)/,
      /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/,
    ]) {
      match = text.match(pattern);
      if (match && isMonthDay(match[2], match[3])) {
        return `${match[1]}-${match[2]}-${match[3]}`;
      }
    }

    // Standalone year only e.g. (2025)
    match = text.match(/(?<!\d)(19|20)\d{2}(?!\d)/);
    return match ? match[0] : null;
  }

  /** Season / episode */

  const pad2 = (n) => String(Number(n)).padStart(2, "0");
  const seasonEpisode = (_, s, e) => `S${pad2(s)} E${pad2(e)}`;

  /**
   * Normalise season/episode markers to "S01 E02":
   * s1e2, S01.E02, S1 Ep 2, Season 1 Episode 2, 1x02, Season 2, Ep 3, S01E01E02
   */
  function normalizeEpisodes(text) {
    // Lookarounds instead of \b so that runs like S01E01E02 are split correctly
    return (
      text
        .replace(
          /(?<![\p{L}\p{N}])(?:s|season)\s*(\d{1,2})\s*[-._ ]?\s*(?:e|ep|episode)\s*\.?\s*(\d{1,3})(?!\d)/giu,
          seasonEpisode,
        )
        .replace(/(?<![\p{L}\p{N}])(\d{1,2})x(\d{1,3})(?![\p{L}\p{N}])/giu, seasonEpisode)
        .replace(/(?<![\p{L}\p{N}])season\s*(\d{1,2})(?!\d)/giu, (_, s) => `S${pad2(s)}`)
        .replace(/(?<![\p{L}\p{N}])s(\d{1,2})(?![\p{L}\p{N}])/giu, (_, s) => `S${pad2(s)}`)
        // An episode marker may directly follow another one's digits (E01E02)
        .replace(
          /(?<!\p{L})(?:e|ep|episode)\s*\.?\s*(\d{1,3})(?!\d)/giu,
          (_, e) => `E${pad2(e)}`,
        )
        // Two episode numbers in a row form a range: E01 E02 / E01E02 -> E01-E02
        .replace(/E(\d{2,3})\s*-?\s*E(\d{2,3})(?!\d)/g, "E$1-E$2")
    );
  }

  /** Clean title */

  /** Case-insensitive whole-phrase matcher that tolerates ". _ -" between words */
  function phrasePattern(phrase) {
    const words = String(phrase ?? "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(escapeRegExp);
    if (!words.length) return null;
    return new RegExp(
      `(?<![\\p{L}\\p{N}])${words.join("[\\s._-]*")}(?![\\p{L}\\p{N}])`,
      "giu",
    );
  }

  /**
   * Produce a consistent title: "<Title> S01 E02 (2023)".
   * `context.studio` and `context.performers` (names) are removed from the text.
   */
  function cleanTitle(input, { studio = null, performers = [] } = {}) {
    // Website names first, before dots are treated as separators
    let text = input.replace(MSB.WEBSITE_PATTERN, " ");
    // Separators: underscores, and dots that are not inside a number
    text = text.replace(/_/g, " ").replace(/(?<!\d)\.|\.(?!\d)/g, " ");

    // Pull the year out of any date form; it goes back at the end as "(YYYY)"
    const year = extractDate(text)?.slice(0, 4) ?? null;
    for (const pattern of FULL_DATE_PATTERNS) text = text.replace(pattern, " ");
    text = text.replace(YEAR_PATTERN, " ");

    // Season/episode markers are normalised, then moved to the end
    text = normalizeEpisodes(text);
    const season = text.match(/\bS\d{2}\b/)?.[0];
    const episode = text.match(/\bE\d{2,3}(?:-E\d{2,3})?\b/)?.[0];
    text = text.replace(/\bS\d{2}\b|\bE\d{2,3}(?:-E\d{2,3})?\b/g, " ");

    // Bracketed tags are junk; keep what is inside parentheses
    text = text.replace(/\[[^\]]*\]|\{[^}]*\}/g, " ").replace(/[()]/g, " ");

    // Known junk words, user keywords, studio and performer names
    for (const pattern of MSB.STRIP_PATTERNS) text = text.replace(pattern, " ");
    for (const phrase of [...MSB.SETTINGS_KEYWORDS, studio, ...performers]) {
      const pattern = phrasePattern(phrase);
      if (pattern) text = text.replace(pattern, " ");
    }

    // Special characters: keep letters, numbers, apostrophes, & and in-word hyphens
    text = text
      .replace(/[’‘`]/g, "'")
      .replace(/[^\p{L}\p{N}\s'&-]/gu, " ")
      .replace(/\s-+|-+\s|^-+|-+$/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      // Ampersands left dangling after a name was removed
      .replace(/(?:\s*&\s*){2,}/g, " & ")
      .replace(/^&\s+|\s+&$/g, "");

    // If nothing is left (the title was only junk), keep the readable original
    if (!text) {
      text = input.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
    }
    if (MSB.CLEAN_TITLE.titleCase) text = titleCase(text);

    return [text, season, episode, year && `(${year})`]
      .filter(Boolean)
      .join(" ");
  }

  /** Other steps */

  /**
   * Put `prefix` in front of a title and `suffix` at its end. One that is already
   * in the title as a whole word (any case) is moved there, not repeated:
   * "Beach Set 12" with the prefix "Set" is "Set Beach 12", and "Sunset Beach" is
   * "Set Sunset Beach". With neither, the title is returned as it is.
   */
  function prefixSuffix(text, { prefix = "", suffix = "" } = {}) {
    const front = String(prefix ?? "").trim();
    const back = String(suffix ?? "").trim();
    if (!front && !back) return text;

    let body = text;
    for (const part of [front, back]) {
      const pattern = phrasePattern(part);
      if (pattern) body = body.replace(pattern, " ");
    }
    if (body !== text) {
      // Separators left behind where the word stood: "Beach - Set" -> "Beach"
      body = body
        .replace(/\s+/g, " ")
        .replace(/( [-–—|:])(?: [-–—|:])+(?= )/g, "$1")
        .replace(/^[\s\-–—|:,_]+|[\s\-–—|:,_]+$/g, "");
    }
    return [front, body.trim(), back].filter(Boolean).join(" ");
  }

  function stripPatterns(text) {
    return MSB.STRIP_PATTERNS.reduce(
      (str, pattern) => str.replace(pattern, ""),
      text,
    );
  }

  /** Split on a delimiter and keep one item (-1 = last) */
  function splitKeep(text, { delimiter, itemIndex }) {
    const values = text.split(delimiter);
    return itemIndex == -1 ? values[values.length - 1] : values[itemIndex];
  }

  /** Split on a delimiter and drop one item */
  function splitRemove(text, { delimiter, itemIndex }) {
    if (itemIndex < 0) return text;
    const values = text.split(delimiter);
    values.splice(itemIndex, 1);
    return values.join(delimiter);
  }

  /** Match a pattern and return the first match (or the text unchanged) */
  function firstMatch(text, pattern) {
    const words = text.match(pattern);
    return words && words.length > 0 ? words[0].trim() : text;
  }

  // Each step takes (currentText, params, originalText, context) and returns the new text
  const PARSER_STEPS = {
    CleanTitle: (text, params, original, context) => cleanTitle(text, context),
    Episodes: (text) => normalizeEpisodes(text),
    Replace: (text, { search, replace }) => text.replace(search, replace),
    PrefixSuffix: (text, params) => prefixSuffix(text, params),
    StripPattern: (text) => stripPatterns(text),
    // Each item is plain text matched as a whole word or phrase, like Clean Title
    // does: "web" leaves "Webster" alone, and "[HD" or "C++" are not patterns
    ReplaceArray: (text, { search, replace }) =>
      search.reduce((str, item) => {
        const pattern = phrasePattern(item);
        return pattern ? str.replace(pattern, replace).trim() : str;
      }, text),
    UrlPattern: (text, { pattern, itemIndex }) =>
      text.match(pattern)?.[itemIndex] ?? text,
    StringSpaceNum: (text) => {
      const match = text.match(/(\d+)/);
      return match ? text.replace(match[0], ` ${match[0]} `) : text;
    },
    FindDate: (text) => extractDate(text) ?? "",
    DatePattern: (text, { pattern, itemIndex }) => {
      const year = text
        .match(pattern)
        ?.[itemIndex]?.replace(/[^a-zA-Z0-9 – + ,!.]/g, "");
      return year?.length == 4 ? year : "";
    },
    yyyymmdd: (text, { pattern, itemIndex }) => {
      // Retry the match after stripping common separators
      let digits = text.match(pattern)?.[itemIndex];
      for (const [from, to] of [
        [".", ""],
        ["_", " "],
        ["-", ""],
      ]) {
        if (digits) break;
        text = text.replaceAll(from, to);
        digits = text.match(pattern)?.[itemIndex];
      }
      return digits?.length == 8
        ? `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`
        : "";
    },
    RegExYM: (text, { pattern }) => {
      const words = text.match(pattern);
      return words && words.length > 0
        ? (words[0] + "01").replaceAll("/", "-")
        : text;
    },
    RegExp: (text, { pattern }) => firstMatch(text, pattern),
    RegExp_Multi: (text, params, original) =>
      firstMatch(
        text,
        (original.includes("Set") ? params.Set : params.default).pattern,
      ),
    CamelCase: (text) => titleCase(text),
    LowerCase: (text) => text.toLowerCase(),
    UpperCase: (text) => text.toUpperCase(),
    // Keep the original text when the split leaves nothing
    Split: (text, params) => splitKeep(text, params)?.trim() || text,
    SplitKeep: (text, params) => splitKeep(text, params)?.trim() || text,
    SplitRemove: (text, params) => splitRemove(text, params)?.trim() || text,
  };

  /**
   * Run the parser steps in order, collapsing the whitespace each one leaves
   * behind. `context` carries card data some steps use (studio, performers).
   * Returns null if a step throws.
   */
  function applyParsers(inputText, parsers, context = {}) {
    try {
      return parsers.reduce((text, { Method, params = {} }) => {
        const step = PARSER_STEPS[Method];
        if (!step) {
          console.warn(`[MSBTaskManager] Unknown parser step: ${Method}`);
          return text;
        }
        const result = step(text, params, inputText, context)
          .replace(/\s+/g, " ")
          .trim();
        debugLog(`applyParsers:${Method}`, result);
        return result;
      }, inputText);
    } catch (err) {
      console.error("[MSBTaskManager] Parser error:", err.message);
      return null;
    }
  }

  Object.assign(MSB, { applyParsers, extractDate, cleanTitle, normalizeEpisodes });
})();
