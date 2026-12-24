// The blocks of the custom pattern (part type "block"): DOM and playback. A block draws itself to fit its own box
// (container query units in the CSS), and at rest shows its final state: that is what the editor and reduced motion see.
import { ASSIGN_TIMING, LINEUP_ENTER_MS, PC_SLOT, bootLogLines, castForSlot, cssColor, lineupCasts, lineupColumns, normalizePortraitUrl } from "./act-layout-core.js?v=8c45e880";
import { getImageObjectPosition, getImageScale, getImageTransformOrigin } from "./image-focus.js?v=d32e5230";

function element(doc, tag, className, text) {
  const node = doc.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// The position and zoom chosen for a portrait on the character sheet travel in its URL.
export function applyImageFocus(img, url) {
  img.style.objectPosition = getImageObjectPosition(url);
  img.style.transformOrigin = getImageTransformOrigin(url);
  img.style.transform = `scale(${getImageScale(url)})`;
}

function portraitOf(doc, cast, className) {
  const portrait = element(doc, "div", className);
  const imageUrl = normalizePortraitUrl(cast?.imageUrl);
  if (imageUrl) {
    const img = element(doc, "img", "act-cast__image");
    img.src = imageUrl;
    img.alt = "";
    applyImageFocus(img, imageUrl);
    portrait.append(img);
  } else {
    portrait.append(element(doc, "span", "act-cast__glyph", cast ? "👤" : "？"));
  }
  return portrait;
}

// Every assigned cast, as many columns as suit the box.
function fillLineup(doc, body, part, context) {
  const props = part.props;
  const casts = lineupCasts(context);
  const columns = lineupColumns(casts.length, part.w, part.h);
  const list = element(doc, "div", `act-lineup act-lineup--${props.look}`);
  list.style.color = cssColor(props.accentColor);
  list.style.setProperty("--act-lineup-columns", String(columns || 1));
  list.style.setProperty("--act-lineup-rows", String(Math.ceil(casts.length / (columns || 1)) || 1));
  for (const cast of casts) {
    const item = element(doc, "div", "act-lineup__item");
    const who = element(doc, "div", "act-lineup__who");
    if (props.showName) {
      if (cast.title) who.append(element(doc, "p", "act-lineup__handle", `“${cast.title}”`));
      who.append(element(doc, "h4", "act-lineup__name", cast.name));
    }
    if (props.showStyle && cast.style) who.append(element(doc, "p", "act-lineup__style", cast.style));
    if (props.showPlayer && cast.player) who.append(element(doc, "p", "act-lineup__player", `PL: ${cast.player}`));
    item.append(portraitOf(doc, cast, "act-lineup__portrait"), who);
    list.append(item);
  }
  body.append(list);
}

// A terminal that logs the lines, with a bar that fills as they appear.
function fillBootLog(doc, body, part, context) {
  const boot = element(doc, "div", "act-boot");
  boot.style.color = cssColor(part.props.color);
  const log = element(doc, "div", "act-boot__log");
  for (const line of bootLogLines(part, context)) log.append(element(doc, "p", "act-boot__line", line));
  const bar = element(doc, "div", "act-boot__bar");
  const fill = element(doc, "span", "act-boot__fill");
  fill.style.background = cssColor(part.props.barColor);
  bar.append(fill);
  boot.append(log, bar);
  body.append(boot);
}

function playBootLog(node, part, delayMs) {
  const log = node.querySelector(".act-boot__log");
  const fill = node.querySelector(".act-boot__fill");
  if (!log || !fill) return;
  const view = node.ownerDocument.defaultView;
  // each line keeps its place while the letters not yet typed stay hidden
  const lines = [...log.children].map(line => {
    const chars = Array.from(line.textContent);
    const typed = element(node.ownerDocument, "span", "act-text__typed");
    const rest = element(node.ownerDocument, "span", "act-text__rest", line.textContent);
    line.replaceChildren(typed, rest);
    return { chars, typed, rest, line };
  });
  const total = lines.reduce((sum, item) => sum + item.chars.length, 0);
  const start = view.performance.now() + delayMs;
  const frame = now => {
    if (!node.isConnected) return;
    const progress = part.props.durationMs ? Math.min(1, Math.max(0, (now - start) / part.props.durationMs)) : 1;
    let left = Math.floor(progress * total);
    for (const item of lines) {
      const shown = Math.min(left, item.chars.length);
      left -= shown;
      item.typed.textContent = item.chars.slice(0, shown).join("");
      item.rest.textContent = item.chars.slice(shown).join("");
      if (shown) log.scrollTop = Math.max(0, item.line.offsetTop + item.line.offsetHeight - log.clientHeight);
    }
    fill.style.width = `${progress * 100}%`;
    if (progress < 1) view.requestAnimationFrame(frame);
  };
  frame(view.performance.now());
}

export function fillBlock(doc, body, part, context) {
  const props = part.props;
  if (props.kind === "boot-log") {
    fillBootLog(doc, body, part, context);
    return;
  }
  if (props.kind === "cast-lineup") {
    fillLineup(doc, body, part, context);
    return;
  }
  const cast = castForSlot(props.slot, context);
  const block = element(doc, "div", "act-assign");
  if (props.look === "cinema") block.classList.add("act-assign--cinema");
  block.dataset.step = "assigned";
  block.style.color = cssColor(props.accentColor);

  const ring = element(doc, "div", "act-assign__ring");
  const portrait = portraitOf(doc, cast, "act-assign__portrait");
  ring.append(portrait, element(doc, "span", "act-assign__state", "MATCH FOUND"));

  const who = element(doc, "div", "act-assign__who");
  const number = props.slot === PC_SLOT ? `PC${cast?.number ?? ""}` : `CAST${props.slot}`;
  who.append(element(doc, "p", "act-assign__micro", `${number} // CAST ASSIGNED`));
  if (cast?.title) who.append(element(doc, "p", "act-assign__handle", `“${cast.title}”`));
  who.append(element(doc, "h4", "act-assign__name", cast?.name || "未登録"));
  if (props.showPlayer && cast?.player) who.append(element(doc, "p", "act-assign__player", `PL: ${cast.player}`));

  const cards = element(doc, "div", "act-assign__cards is-flipped");
  if (props.showStyleCards) {
    String(cast?.style || "").split(" / ").filter(Boolean).forEach((label, index) => {
      const card = element(doc, "div", "act-assign__card");
      card.style.setProperty("--act-card-index", String(index));
      const inner = element(doc, "div", "act-assign__card-inner");
      inner.append(element(doc, "div", "act-assign__card-back"), element(doc, "div", "act-assign__card-front", label));
      card.append(inner);
      cards.append(card);
    });
  }
  block.append(ring, who);
  if (cards.childElementCount) block.append(cards);
  body.append(block);
}

// SEARCHING → MATCH FOUND (the portrait) → the name → the style cards turn over. The timers stop mattering once the
// screen is replaced: they only touch this block's own nodes.
export function playBlock(node, part, { delayMs = 0, reducedMotion = false } = {}) {
  if (part.props.kind === "boot-log") {
    if (!reducedMotion) playBootLog(node, part, delayMs);
    return;
  }
  if (part.props.kind === "cast-lineup") {
    if (reducedMotion) return;
    node.querySelectorAll(".act-lineup__item").forEach((item, index) => {
      item.animate?.([{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }],
        { delay: delayMs + index * part.props.staggerMs, duration: LINEUP_ENTER_MS, easing: "ease-out", fill: "backwards" });
    });
    return;
  }
  const block = node.querySelector(".act-assign");
  if (!block || reducedMotion) return;
  const view = node.ownerDocument.defaultView;
  const state = block.querySelector(".act-assign__state");
  const cards = block.querySelector(".act-assign__cards");
  const step = (name, label) => {
    block.dataset.step = name;
    state.textContent = label;
  };
  step("searching", "SEARCHING");
  cards?.classList.remove("is-flipped");
  const found = delayMs + part.props.searchMs;
  view.setTimeout(() => step("found", "MATCH FOUND"), found);
  view.setTimeout(() => step("assigned", "MATCH FOUND"), found + ASSIGN_TIMING.found);
  view.setTimeout(() => cards?.classList.add("is-flipped"), found + ASSIGN_TIMING.found + ASSIGN_TIMING.cardsAfter);
}
