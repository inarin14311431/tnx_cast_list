import { getImageObjectPosition, getImageScale, getImageTransformOrigin } from "./image-focus.js?v=d32e5230";
import { prepareNeoTokyoLoading, runNeoTokyoIntro } from "./act-showcase-neotokyo.js?v=4076a85d";
import { loadPublicShowcase, loadPublicShowcaseGuests, normalizeShowcaseSlug } from "./public-showcase-service.js?v=5da4463c";
import { buildKeyStyle, buildVisualCaption } from "./act-showcase-visual-caption.js?v=47f6e034";
import { normalizeShowcaseDisplayQuotes } from "./showcase-display-format.js?v=728d9084";
import { castNumberFromSlot } from "./showcase-cast-number.js?v=944a948e";
import { CUSTOM_PATTERN, DEFAULT_SCENE_PATTERN, playWithFallback, resolveSceneComposition } from "./act-showcase-scenes.js?v=a4f64116";
import { normalizeReadyGuests } from "./act-showcase-ready-b.js?v=9ce6ca41";
import { showLoadError } from "./act-showcase-load-error.js?v=5fbf444f";
import { createFinaleB } from "./act-showcase-finale-b.js?v=adbb911d";
import { HANDOUT_PLACEHOLDERS } from "./act-showcase-finale-b-model.js?v=52242e0d";

const POSTER_SAMPLE_BACKGROUND = "./assets/showcase/act-showcase-moon-city-v2.svg";

const status = document.querySelector("#act-showcase-status");
const root = document.querySelector("#act-showcase-root");
const story = document.querySelector("#showcase-story");
const opening = document.querySelector("#scene-opening");
const cinematicIntro = document.querySelector("#cinematic-intro");
const pageStartedAt = performance.now();

// The finale is the page itself (docs/ACT_SHOWCASE_SCENES.md section 6, "7 の5つ目"). Each pattern draws the hero and the board of
// the model and returns the hero section and the board that initializeMotion() moves with the scroll (null when a pattern has none).
// A pattern other than "a" has to leave the static page as it is until it has succeeded, so that a failure plays "a" on an untouched page.
const FINALE_PATTERNS = {
  [DEFAULT_SCENE_PATTERN]: renderFinaleA,
  b: renderFinaleB,
  custom: renderFinaleCustom
};

initialize();

async function initialize() {
  try {
    const params = new URLSearchParams(location.search);
    const slug = normalizeShowcaseSlug(params.get("id"));
    const isNeoTokyo = document.body?.id === "act-showcase-page";
    if (isNeoTokyo) prepareNeoTokyoLoading(cinematicIntro);
    if (!slug) throw new Error("アクト識別名が指定されていません。");

    const data = await loadPublicShowcase(slug);
    globalThis.TNX_SHOWCASE_THEME?.applySaved(data?.theme);
    const model = createShowcaseModel(data, slug);
    if (isNeoTokyo) await applyCustomScenes(model, data);
    // the patterns that draw the guests themselves (the boot log of LOADING B, ACT READY B, finale B); pattern A gets them from js/act-showcase-supporting-cast.js
    const drawsGuests = model.scenes.loading === "b" || model.scenes.ready === "b" || model.scenes.finale === "b";
    if (isNeoTokyo && drawsGuests) {
      const guestRows = await loadGuestRows(slug);
      model.guests = normalizeReadyGuests(guestRows);
      model.guestRows = guestRows;
    }
    // the finale: the hero and the cast board, drawn by the pattern the composition asks for (a failing pattern B plays A instead)
    const finale = await playWithFallback(
      FINALE_PATTERNS,
      model.scenes.finale,
      draw => draw(model),
      (error, pattern) => console.warn(`ACT SHOWCASE: scene "finale" pattern "${pattern}" failed, playing "${DEFAULT_SCENE_PATTERN}" instead`, error)
    );

    status.hidden = true;
    root.hidden = false;
    document.body.classList.add("showcase-poster-v2-ready");
    document.body.classList.remove(
      "showcase-adaptive-ready",
      "showcase-editorial-ready",
      "showcase-poster-ready",
      "showcase-poster-motion",
      "showcase-scroll-motion"
    );
    requestAnimationFrame(() => story?.classList.add("is-ready"));

    if (isNeoTokyo) {
      await runNeoTokyoIntro({ intro: cinematicIntro, model });
      finishIntro(0);
    } else {
      finishIntro();
    }
    initializeMotion(finale.opening, finale.board);
    finale.play?.({ reducedMotion: prefersReducedMotion() });
  } catch (error) {
    console.error(error);
    showLoadError(error?.message || "アクト紹介を読み込めませんでした。");
  }
}

// The custom pattern (js/act-showcase-custom.js) is loaded only when the composition names it. A frame it cannot play,
// or a failure to load it, leaves that frame on pattern "a".
async function applyCustomScenes(model, data) {
  if (!Object.values(model.scenes).includes(CUSTOM_PATTERN)) return;
  try {
    const { prepareCustomScenes } = await import("./act-showcase-custom.js?v=dca3efe7");
    model.custom = prepareCustomScenes(data, model.scenes);
    model.scenes = model.custom.composition;
  } catch (error) {
    console.warn(`ACT SHOWCASE: the custom pattern is unavailable, playing "${DEFAULT_SCENE_PATTERN}" instead`, error);
    model.scenes = Object.fromEntries(Object.entries(model.scenes)
      .map(([frame, pattern]) => [frame, pattern === CUSTOM_PATTERN ? DEFAULT_SCENE_PATTERN : pattern]));
  }
}

// The guests of the act (the rows as published), or none: a guest list that fails or is slow (2 s) is left out, it never holds
// the showcase back.
async function loadGuestRows(slug) {
  const timeout = new Promise(resolve => setTimeout(() => resolve([]), 2000));
  const rows = loadPublicShowcaseGuests(slug).then(result => (Array.isArray(result) ? result : []), () => []);
  return Promise.race([rows, timeout]);
}

function renderFinaleA(model) {
  renderOpening(model);
  applyBackground(model.background);
  return { opening, board: renderPoster(model) };
}

// The custom finale replaces the hero only: the cast board below it (details and links) is pattern A's, and the root stays
// marked "a" so the layers of that board still apply. The view is built first, so a failure leaves the page untouched.
function renderFinaleCustom(model) {
  const { view, play } = model.custom.createView("finale", model, { className: "act-custom--finale" });
  const { board } = renderFinaleA(model);
  // kept in the page (other layers write into it) but not shown: its layout rules outrank the hidden attribute
  opening.style.setProperty("display", "none", "important");
  opening.before(view);
  return { opening: view, board, play };
}

// Pattern B ("key visual") builds its whole page in a detached tree first; only when that has worked is the static hero replaced and the
// root marked as pattern B. A failure before that leaves the page untouched, and playWithFallback then plays pattern A on it.
// It has no hero section and no board for initializeMotion(): its motion is a short fade-in in css.
function renderFinaleB(model) {
  const view = createFinaleB({ model });
  document.title = model.pageTitle;
  applyBackground(model.background);
  opening.replaceWith(view);
  root.setAttribute("data-scene-pattern", "b");
  return { opening: null, board: null };
}

function createShowcaseModel(data, slug = "") {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("指定されたアクト紹介は公開されていません。公開画面から再度『アクト紹介を公開』してください。");
  }

  const casts = Array.isArray(data.casts)
    ? data.casts.slice(0, 6).map(cast => ({
        ...cast,
        fullName: normalizeShowcaseDisplayQuotes(cast?.fullName || cast?.full_name || cast?.name),
        reading: normalizeShowcaseDisplayQuotes(cast?.reading)
      }))
    : [];
  if (!casts.length) throw new Error("このアクト紹介には表示できるキャストがありません。");

  const pageTitle = text(data.pageTitle) || "ACT SHOWCASE";
  const heroTitle = text(data.heroTitle) || pageTitle;
  const actName = text(data.actName) || heroTitle;
  const trailerSource = data.trailer && typeof data.trailer === "object" && !Array.isArray(data.trailer)
    ? data.trailer
    : null;
  const trailer = trailerSource
    ? text(trailerSource.body || trailerSource.text)
    : text(data.trailer || data.actTrailer || data.trailerText || data.trailerBody || data.intro);
  const trailerTitle = trailerSource
    ? text(trailerSource.title)
    : text(data.trailerTitle);

  // the code of the theme in use ("NEON GRID"); the theme was applied before the model is built
  const themeRuntime = globalThis.TNX_SHOWCASE_THEME;
  const themeCode = text(themeRuntime?.themes?.[themeRuntime.current?.()]?.code);

  return {
    // the id of the act as the page was opened with (?id=); the boot log of LOADING B names it
    slug,
    themeCode,
    pageTitle,
    heroTitle,
    heroSubTitle: text(data.heroSubTitle) || "CAST SHOWCASE",
    actName,
    rulerName: text(data.rulerName),
    // drawn by pattern B of the title frame; pattern A gets it from js/act-showcase-scenario-writer.js
    scenarioWriterName: text(data.scenarioWriterName),
    trailer,
    trailerTitle,
    background: safeImageUrl(data.background),
    // the pattern of each scene frame (js/act-showcase-scenes.js). Not played yet: every frame still runs pattern a.
    scenes: resolveSceneComposition(data),
    // display names of the guests (ACT READY B) and the guest rows as published (finale B); filled by initialize() when a frame
    // plays a pattern that draws them
    guests: [],
    guestRows: [],
    casts
  };
}

function renderOpening(model) {
  document.title = model.pageTitle;
  setText("#showcase-kicker", "PUBLIC ACT SHOWCASE");
  setText("#opening-act-name", model.actName);
  setText("#opening-subtitle", model.heroSubTitle);

  const ruler = document.querySelector("#opening-ruler");
  if (ruler) {
    ruler.hidden = !model.rulerName;
    ruler.textContent = model.rulerName ? `RULER // ${model.rulerName}` : "";
  }

  const topbar = el("div", "poster-v2-topbar");
  const brand = el("div", "poster-v2-brand");
  brand.append(
    textEl("strong", "poster-v2-brand__logo", "N◎VA"),
    textEl("span", "poster-v2-brand__sub", "TRPG\nACT SHOWCASE")
  );

  const note = el("div", "poster-v2-topnote");
  note.append(textEl("span", "", "PUBLIC ACT ARCHIVE"), textEl("small", "", "NOVA MUNICIPAL DATABASE"));
  topbar.append(brand, note);
  opening.prepend(topbar);
  opening.append(createPosterOrnament());
  opening.append(
    textEl("div", "poster-v2-sidecopy", "この都市で、まだ見ぬ物語を。"),
    Object.assign(el("div", "poster-v2-aside"), {
      innerHTML: "<strong>CITY LIVES.</strong><span>STORIES REMAIN.</span><small>PUBLIC ARCHIVE</small>"
    })
  );
}

function createPosterOrnament() {
  const layer = el("div", "poster-ornament");
  layer.setAttribute("aria-hidden", "true");
  const seal = el("div", "poster-ornament__seal");
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 800 800");
  const shape = (tag, attributes, parent = svg) => {
    const item = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) item.setAttribute(key, String(value));
    parent.append(item);
    return item;
  };
  const outer = shape("g", { class: "poster-ornament__orbit", fill: "none", stroke: "#70dfee" });
  for (const [r, dash, opacity] of [[370, "2 12", .55], [351, "130 25 4 25", .45], [325, "1 0", .18]]) {
    shape("circle", { cx: 400, cy: 400, r, "stroke-dasharray": dash, opacity }, outer);
  }
  for (let i = 0; i < 60; i += 1) {
    shape("path", { d: `M400 30V${i % 5 === 0 ? 56 : 40}`, transform: `rotate(${i * 6} 400 400)`, "stroke-width": i % 5 === 0 ? 3 : 1, opacity: .65 }, outer);
  }
  const inner = shape("g", { class: "poster-ornament__orbit poster-ornament__orbit--reverse", fill: "none" });
  shape("circle", { cx: 400, cy: 400, r: 290, stroke: "#ee83c9", "stroke-width": 2, "stroke-dasharray": "220 80 20 80", opacity: .55 }, inner);
  shape("path", { d: "M400 137L628 268V532L400 663L172 532V268Z", stroke: "#76def1", opacity: .35 }, inner);
  shape("circle", { cx: 400, cy: 400, r: 225, stroke: "#76def1", "stroke-dasharray": "3 9", opacity: .45 }, inner);
  shape("path", { d: "M0 400H160M640 400H800M400 0V150M400 650V800", stroke: "#76def1", opacity: .3 });
  const core = el("div", "poster-ornament__core");
  core.append(textEl("span", "", "TOKYO // NEURO AGE"), textEl("strong", "", "N◎VA"), textEl("span", "", "PUBLIC ACT ARCHIVE"));
  seal.append(svg, core);
  layer.append(el("div", "poster-ornament__grid"), seal, el("div", "poster-ornament__scan"), el("div", "poster-ornament__ticks"));
  return layer;
}

function applyBackground(background) {
  const selected = background || POSTER_SAMPLE_BACKGROUND;
  document.body.style.setProperty("--showcase-background", `url("${escapeCssString(selected)}")`);
  document.body.classList.add("has-showcase-background");
  document.body.classList.toggle("showcase-poster-sample-background", !background);
}

function renderPoster(model) {
  const board = el("section", "poster-v2-board");
  board.id = "poster-showcase-board-v2";
  board.setAttribute("aria-label", "アクト紹介ショーケース");
  const frame = el("div", "poster-v2-frame poster-v2-frame--select");
  frame.append(createActMetaBar(model));
  let activeCastIndex = 0;
  let grid = createCastGrid(model.casts[activeCastIndex]);

  // Character-select layout: the roster sits above the cast grid. A single cast has nothing to select.
  let roster = null;
  if (model.casts.length > 1) {
    roster = createRoster(model.casts, index => {
      if (index === activeCastIndex || !model.casts[index]) return;
      activeCastIndex = index;
      const nextGrid = createCastGrid(model.casts[activeCastIndex], { switching: true });
      grid.replaceWith(nextGrid);
      grid = nextGrid;
      setActiveRosterItem(roster, activeCastIndex);
    });
    frame.append(roster);
  }
  frame.append(grid);

  board.append(frame);
  story.append(board);

  const cue = opening?.querySelector(".opening-scroll");
  if (cue) {
    const label = cue.querySelector("span");
    if (label) label.textContent = "SCROLL TO SHOWCASE";
    cue.addEventListener("click", () => board.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start"
    }));
  }
  return board;
}

// RULER / KEY STYLE come from `model` directly (not read back from the DOM) and the PUBLIC DATA
// bar is built in its final poster-v2-grid--showcase3 form from the start. Previously a throwaway
// poster-v2-panel--credits panel was created here just so js/act-showcase-board-layout.js's
// polishBoard() could scrape RULER/KEY STYLE off it a frame later, then delete it; that transient
// panel is gone now. board-layout.js's polishBoard()/ensureActMeta() are intentionally left in
// place as a no-op safety net (they only act on a grid that isn't already poster-v2-grid--showcase3,
// which this file no longer produces; the credits-panel handling itself was removed).
function createActMetaBar(model) {
  const bar = el("section", "poster-v2-act-meta");
  bar.setAttribute("aria-label", "アクト公開情報");

  const identity = el("div", "poster-v2-act-meta__identity");
  identity.append(
    textEl("span", "poster-v2-act-meta__eyebrow", "ACT FILE // PUBLIC DATA"),
    textEl("strong", "poster-v2-act-meta__title", model.actName || "ACT SHOWCASE"),
    textEl("small", "", "N◎VA MUNICIPAL DATABASE // PUBLIC ARCHIVE")
  );

  const status = el("div", "poster-v2-act-meta__status");
  status.append(el("i", ""), textEl("span", "", "PUBLIC LINK"), textEl("strong", "", "VERIFIED"));

  bar.append(
    identity,
    createActMetaCell("RULER", model.rulerName || "—", "is-ruler"),
    createActMetaCell("KEY STYLE", buildKeyStyle(model.casts), "is-style"),
    status
  );
  return bar;
}

function createActMetaCell(label, value, className) {
  const cell = el("div", `poster-v2-act-meta__cell ${className}`);
  cell.append(textEl("span", "", label), textEl("strong", "", value));
  return cell;
}

// Panel order (visual, profile, handout) is what initializeMotion() and js/act-showcase-board-layout.js rely on.
// The visual panel is the hero card; the profile panel overlays its lower-left corner with the identity block.
function createCastGrid(cast, { switching = false } = {}) {
  const visual = createVisualPanel(cast);
  const profile = createProfilePanel(cast);
  const handout = createHandoutPanel([cast]);
  const grid = el("div", "poster-v2-grid poster-v2-grid--showcase3");
  grid.classList.add("poster-v2-grid--select");
  if (!handout) grid.classList.add("poster-v2-grid--no-handout");
  if (switching) grid.classList.add("is-cast-switch");
  grid.append(visual, profile);
  if (handout) grid.append(handout);
  return grid;
}

function createCastImage(cast, { alt, loading }) {
  const image = document.createElement("img");
  image.src = safeImageUrl(cast?.imageUrl) || "./assets/placeholders/scan-failed.webp";
  image.alt = alt;
  image.loading = loading;
  image.decoding = "async";
  image.style.objectPosition = getImageObjectPosition(cast?.imageUrl);
  image.style.setProperty("--tnx-image-scale", String(getImageScale(cast?.imageUrl)));
  image.style.setProperty("--tnx-image-origin", getImageTransformOrigin(cast?.imageUrl));
  image.addEventListener("error", () => {
    if (!image.src.endsWith("scan-failed.webp")) image.src = "./assets/placeholders/scan-failed.webp";
  });
  return image;
}

function createVisualPanel(cast) {
  const name = text(cast?.fullName) || "CAST";
  const visual = createPanel("", "", "poster-v2-panel--visual");
  const visualImage = el("div", "poster-v2-visual");
  visualImage.append(createCastImage(cast, { alt: text(cast?.imageAlt) || name, loading: "eager" }));

  // The caption is built in its final form here (assigned style, affiliation, identity code), so
  // nothing rewrites it afterwards. Rules live in act-showcase-visual-caption.js.
  const { meta, code } = buildVisualCaption(cast, name);
  const caption = el("div", "poster-v2-visual__caption");
  const metaLine = textEl("span", "poster-v2-visual__meta", meta);
  metaLine.dataset.visualMetaApplied = "true";
  metaLine.setAttribute("aria-label", "キャスト公開ビジュアル情報");
  const codeLine = textEl("strong", "poster-v2-visual__code", code);
  codeLine.dataset.visualCodeApplied = "true";
  codeLine.setAttribute("aria-label", "公開ビジュアル識別コード");
  caption.append(metaLine, codeLine);
  visualImage.append(caption);
  visual.querySelector(".poster-v2-panel__body").append(visualImage);
  return visual;
}

function createProfilePanel(cast) {
  const profile = createPanel("", "", "poster-v2-panel--profile");
  const body = profile.querySelector(".poster-v2-panel__body");
  const name = text(cast?.fullName) || "CAST";
  const reading = text(cast?.reading);
  const tagline = text(cast?.tagline);

  // identity (reading / name / tagline) is laid over the hero portrait; details (styles / data / link) sit beside it.
  const identity = el("div", "poster-v2-identity");
  if (reading) identity.append(textEl("p", "poster-v2-reading", reading));
  identity.append(textEl("h2", "poster-v2-name", name));
  if (tagline) identity.append(textEl("p", "poster-v2-tagline", tagline));
  const details = el("div", "poster-v2-details");
  body.append(identity, details);

  const styles = Array.isArray(cast?.styles) ? cast.styles.map(item => text(item?.label)).filter(Boolean) : [];
  if (styles.length) {
    const tags = el("div", "poster-v2-tags");
    styles.forEach(value => tags.append(textEl("span", "", value)));
    details.append(tags);
  }

  const metaItems = Array.isArray(cast?.meta) ? cast.meta.slice(0, 6) : [];
  if (metaItems.length) {
    const meta = el("dl", "poster-v2-meta");
    for (const item of metaItems) {
      meta.append(
        textEl("dt", "", text(item?.label) || "DATA"),
        textEl("dd", "", text(item?.value) || "—")
      );
    }
    details.append(meta);
  }

  const href = !cast?.link?.disabled ? safeLinkUrl(cast?.link?.href) : "";
  if (href) {
    const anchor = textEl("a", "poster-v2-cta", "VIEW FULL PROFILE →");
    anchor.href = href;
    anchor.target = "_blank";
    anchor.rel = "noopener";
    details.append(anchor);
  }
  return profile;
}

function createHandoutPanel(casts) {
  const cast = casts.find(item => {
    const handout = item?.handout;
    if (!handout || typeof handout !== "object") return false;
    const copy = text(handout.body);
    return Boolean(copy) && !HANDOUT_PLACEHOLDERS.has(copy);
  });
  if (!cast) return null;

  const panel = createPanel("", "", "poster-v2-panel--handout");
  const body = panel.querySelector(".poster-v2-panel__body");
  body.append(
    textEl("p", "poster-v2-handout-eyebrow", "PLAYER INFORMATION"),
    textEl("h3", "poster-v2-section-title", text(cast.handout?.title) || "HANDOUT"),
    textEl("p", "poster-v2-handout-copy", text(cast.handout?.body))
  );
  return panel;
}

function createRoster(casts, onSelect) {
  const roster = el("div", "poster-v2-roster");
  roster.setAttribute("role", "group");
  roster.setAttribute("aria-label", "キャスト選択");
  const list = el("div", "poster-v2-roster__list");
  const items = [];
  casts.forEach((cast, index) => {
    const castNumber = castNumberFromSlot(cast?.slot, index);
    const name = text(cast?.fullName) || `CAST ${castNumber}`;
    const styles = Array.isArray(cast?.styles)
      ? cast.styles.map(item => text(item?.label)).filter(Boolean).join(" / ")
      : "";
    const item = el("article", "poster-v2-roster__item");
    item.dataset.castIndex = String(index);
    item.setAttribute("role", "button");
    item.setAttribute("tabindex", "0");
    item.setAttribute("aria-pressed", index === 0 ? "true" : "false");
    item.setAttribute("aria-label", `PC${castNumber} ${name} を表示`);
    if (index === 0) item.classList.add("is-active");

    // The face thumbnail reuses the hero portrait focus/zoom; the name is carried by the aria-label of the item.
    const thumb = el("div", "poster-v2-roster__thumb");
    thumb.append(createCastImage(cast, { alt: "", loading: "lazy" }), textEl("span", "poster-v2-roster__index", String(castNumber).padStart(2, "0")));
    const label = el("div", "poster-v2-roster__text");
    label.append(textEl("strong", "", name), textEl("small", "", styles || "PUBLIC CAST"));
    item.append(thumb, label);

    item.addEventListener("click", () => onSelect(index));
    item.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onSelect(index);
        return;
      }
      const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      const next = items[(index + step + items.length) % items.length];
      next.focus();
      onSelect(Number(next.dataset.castIndex));
    });
    items.push(item);
    list.append(item);
  });
  roster.append(list);
  return roster;
}

function setActiveRosterItem(roster, activeIndex) {
  roster?.querySelectorAll(".poster-v2-roster__item").forEach(item => {
    const active = Number(item.dataset.castIndex) === activeIndex;
    item.classList.toggle("is-active", active);
    item.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function createPanel(slot, title, extraClass) {
  const panel = el("article", `poster-v2-panel ${extraClass}`);
  if (slot || title) {
    const head = el("header", "poster-v2-panel__head");
    head.append(textEl("span", "", slot), textEl("strong", "", title));
    panel.append(head);
  }
  panel.append(el("div", "poster-v2-panel__body"));
  return panel;
}

function initializeMotion(openingSection, board) {
  if (!openingSection || !board) return;
  if (prefersReducedMotion()) {
    document.body.classList.add("showcase-poster-v2-reduced");
    return;
  }

  document.body.classList.add("showcase-poster-v2-motion");
  const frame = board.querySelector(".poster-v2-frame");
  const panels = [...board.querySelectorAll(".poster-v2-panel")];
  let raf = 0;
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(update);
  };
  const update = () => {
    raf = 0;
    const vh = Math.max(window.innerHeight, 1);
    const max = Math.max(document.documentElement.scrollHeight - vh, 1);
    document.documentElement.style.setProperty(
      "--poster-v2-page-progress",
      `${(clamp(window.scrollY / max, 0, 1) * 100).toFixed(2)}%`
    );

    const openingRect = openingSection.getBoundingClientRect();
    const op = clamp((-openingRect.top) / Math.max(openingRect.height * 0.78, 1), 0, 1);
    openingSection.style.setProperty("--poster-v2-open-y", `${(-op * 24).toFixed(2)}px`);
    openingSection.style.setProperty("--poster-v2-open-opacity", (1 - smoothstep(0.46, 0.94, op)).toFixed(4));
    openingSection.style.setProperty("--poster-v2-bg-y", `${(op * 34).toFixed(2)}px`);
    openingSection.style.setProperty("--poster-v2-bg-scale", (1 + op * 0.03).toFixed(4));

    const rect = board.getBoundingClientRect();
    const p = clamp((vh * 0.9 - rect.top) / Math.max(board.offsetHeight - vh * 0.12, vh * 0.86), 0, 1);
    const frameIn = smoothstep(0.02, 0.24, p);
    if (frame) {
      frame.style.setProperty("--poster-v2-frame-opacity", (0.18 + frameIn * 0.82).toFixed(4));
      frame.style.setProperty("--poster-v2-frame-y", `${((1 - frameIn) * 56).toFixed(2)}px`);
      frame.style.setProperty("--poster-v2-frame-scale", (0.972 + frameIn * 0.028).toFixed(4));
    }
    panels.forEach((panel, index) => {
      const start = 0.08 + index * 0.09;
      const enter = smoothstep(start, start + 0.24, p);
      const shift = (1 - enter) * (index < 2 ? 34 : 24);
      panel.style.setProperty("--poster-v2-panel-opacity", (0.04 + enter * 0.96).toFixed(4));
      panel.style.setProperty("--poster-v2-panel-x", `${(index === 0 ? -shift : index === 1 ? shift : 0).toFixed(2)}px`);
      panel.style.setProperty("--poster-v2-panel-y", `${(index >= 2 ? shift : 14 * (1 - enter)).toFixed(2)}px`);
      panel.style.setProperty("--poster-v2-panel-scale", (0.965 + enter * 0.035).toFixed(4));
    });
  };

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  requestAnimationFrame(() => requestAnimationFrame(schedule));
}

function finishIntro(delay) {
  if (!cinematicIntro) return;
  const elapsed = performance.now() - pageStartedAt;
  const wait = delay ?? Math.max(220, 1150 - elapsed);
  window.setTimeout(() => cinematicIntro.classList.add("is-hidden"), wait);
  window.setTimeout(() => cinematicIntro.remove(), wait + 850);
}

function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
}

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function textEl(tag, className, value) {
  const node = el(tag, className);
  node.textContent = value || "";
  return node;
}

function setText(selector, value) {
  const node = document.querySelector(selector);
  if (node) node.textContent = value;
}

function safeImageUrl(value) {
  const source = text(value);
  if (!source) return "";
  if (source.startsWith("data:image/")) return source;
  try {
    const url = new URL(source, location.href);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function safeLinkUrl(value) {
  const source = text(value);
  if (!source) return "";
  try {
    const url = new URL(source, location.href);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function escapeCssString(value) {
  return String(value).replace(/["\\\n\r]/g, character => ({
    '"': '\\"',
    "\\": "\\\\",
    "\n": "",
    "\r": ""
  }[character]));
}

function smoothstep(a, b, value) {
  if (a === b) return value >= b ? 1 : 0;
  const x = clamp((value - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function text(value) {
  return String(value ?? "").trim();
}
