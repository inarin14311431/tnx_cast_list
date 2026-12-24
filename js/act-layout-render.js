// DOM rendering for free-layout act showcase parts (act-editor.html).
// Shared by the editor canvas and the preview playback; a future display page
// reuses the same part elements. All user text goes through textContent and
// image URLs are re-checked against the http(s) rule from the core.

import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  PC_SLOT,
  cameraIsStill,
  cameraKeyframes,
  castForSlot,
  clipCssFor,
  cssColor,
  effectiveTextAnim,
  keyframesFor,
  motionKeyframes,
  normalizeCamera,
  normalizePartMotion,
  normalizeTransition,
  transitionKeyframes,
  normalizeImageUrl,
  normalizePortraitUrl,
  partFilter,
  partIsEmpty,
  partPhase,
  partTransform,
  resolveVars,
  splitCharacters,
  textAnimDurationMs,
  typingMs
} from "./act-layout-core.js?v=8c45e880";
import { fillBlock, playBlock, applyImageFocus } from "./act-layout-blocks.js?v=74f0aab3";

function element(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function applyFrameAndShadow(node, props) {
  if (props.shadowBlur > 0) {
    node.style.boxShadow = `0 0 ${props.shadowBlur}px ${cssColor(props.shadowColor)}`
      + (props.frameStyle === "neon"
        ? `, inset 0 0 ${Math.round(props.shadowBlur * 0.7)}px ${cssColor(props.shadowColor)}`
        : "");
  }
  if (props.frameStyle === "solid") node.style.border = `3px solid ${cssColor(props.frameColor)}`;
  else if (props.frameStyle === "neon") {
    node.style.border = `3px solid ${cssColor(props.frameColor)}`;
    if (!props.shadowBlur) {
      node.style.boxShadow = `0 0 20px ${cssColor(props.frameColor)}, inset 0 0 16px ${cssColor(props.frameColor)}`;
    }
  } else if (props.frameStyle === "double") {
    node.style.border = `6px double ${cssColor(props.frameColor)}`;
  }
  if (props.glow > 0) {
    node.style.textShadow = `0 0 ${props.glow}px currentColor, `
      + `0 0 ${Math.round(props.glow * 0.45)}px currentColor`;
  }
}

// Text effects of title/text/badge/quote. Stroke/writing-mode/spacing/italic
// go on the body (they inherit); a gradient fill goes on each text span, so a
// badge keeps its pill background and a quote's speaker gets its own gradient.
const SERIF_STACK = '"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", "Noto Serif JP", serif';

function applyTextEffects(body, spans, props) {
  if (props.font === "serif") body.style.fontFamily = SERIF_STACK;
  if (props.textStrokeWidth > 0) {
    body.style.webkitTextStroke = `${props.textStrokeWidth}px ${cssColor(props.textStrokeColor)}`;
  }
  if (props.writingMode === "vertical") {
    body.style.writingMode = "vertical-rl";
    body.style.overflowX = "auto";
  }
  if (props.letterSpacing) body.style.letterSpacing = `${props.letterSpacing}px`;
  if (props.italic) body.style.fontStyle = "italic";
  if (props.gradientText) {
    for (const span of spans) {
      span.classList.add("act-text--gradient");
      span.style.backgroundImage =
        `linear-gradient(90deg, ${cssColor(props.color)}, ${cssColor(props.gradientColor)})`;
    }
  }
}

function textSpan(doc, text) {
  return element(doc, "span", "act-text__content", text);
}

function appendCorners(doc, node, color) {
  for (const position of ["tl", "tr", "bl", "br"]) {
    const corner = element(doc, "span", `act-part__corner act-part__corner--${position}`);
    corner.style.borderColor = color;
    node.append(corner);
  }
}

function castFace(doc, cast, props) {
  const face = element(doc, "div", `act-cast__face act-cast__face--${props.imageShape}`);
  face.style.color = cssColor(props.accentColor);
  face.style.boxShadow = `inset 0 0 0 2px ${cssColor(props.accentColor)}`;
  const imageUrl = normalizePortraitUrl(cast?.imageUrl);
  if (imageUrl) {
    const img = element(doc, "img", "act-cast__image");
    img.src = imageUrl;
    img.alt = "";
    applyImageFocus(img, imageUrl);
    face.append(img);
  } else {
    face.append(element(doc, "span", "act-cast__glyph", cast ? "👤" : "？"));
  }
  return face;
}

function castInfo(doc, cast, props, mode) {
  const info = element(doc, "div", "act-cast__info");
  info.append(element(doc, "p", "act-cast__slot", props.slot === PC_SLOT ? `PC${cast?.number ?? ""}` : `CAST${props.slot}`));
  if (cast) {
    if (props.showName) info.append(element(doc, "h4", "act-cast__name", cast.name));
    if (props.showTitle && cast.title) {
      info.append(element(doc, "p", "act-cast__title", `“${cast.title}”`));
    }
    if (props.showStyle && cast.style) {
      info.append(element(doc, "p", "act-cast__style", cast.style));
    }
    if (props.showPlayer && cast.player) {
      info.append(element(doc, "p", "act-cast__player", `PL: ${cast.player}`));
    }
  } else {
    info.append(element(doc, "h4", "act-cast__name", "未登録"));
    if (mode === "edit") {
      info.append(element(
        doc, "p", "act-cast__style",
        props.hideIfEmpty ? "表示時は非表示" : "空のまま表示"
      ));
    }
  }
  return info;
}

function fillPart(doc, node, part, context, mode) {
  const props = part.props;
  if (part.type === "title" || part.type === "text") {
    node.style.color = cssColor(props.color);
    node.style.fontSize = `${props.fontSize}px`;
    node.style.textAlign = props.align;
    if (part.type === "title") node.style.fontWeight = String(props.fontWeight);
    else node.style.lineHeight = String(props.lineHeight);
    const span = textSpan(doc, resolveVars(props.text, context).text);
    node.append(span);
    if (props.cursor) node.classList.add("act-text--cursor");
    applyTextEffects(node, [span], props);
    return;
  }
  if (part.type === "cast") {
    node.classList.add(`act-cast--${props.pattern}`);
    if (props.frameStyle === "none") node.style.borderColor = cssColor(props.accentColor);
    const cast = castForSlot(props.slot, context);
    const info = castInfo(doc, cast, props, mode);
    if (props.pattern === "name-only") node.append(info);
    else if (props.pattern === "banner") node.append(info, castFace(doc, cast, props));
    else node.append(castFace(doc, cast, props), info);
    return;
  }
  if (part.type === "image") {
    node.style.borderRadius = `${props.radius}px`;
    const imageUrl = normalizeImageUrl(props.imageUrl);
    if (imageUrl) {
      const img = element(doc, "img", "act-image__img");
      img.src = imageUrl;
      img.alt = "";
      img.style.objectFit = props.fit;
      node.append(img);
    } else {
      node.append(
        element(doc, "div", "act-image__placeholder", "🖼 画像"),
        element(doc, "small", "act-image__note", "画像URL未入力（アップロード基盤のURLを入れる）"),
        element(doc, "small", "act-image__note", `fit: ${props.fit}`)
      );
    }
    return;
  }
  if (part.type === "decoration") {
    node.classList.add(`act-decoration--${props.shape}`);
    node.style.color = cssColor(props.color);
    node.style.opacity = String(props.opacity);
    if (props.shape === "line") {
      node.style.borderTopWidth = `${props.thickness}px`;
      node.style.borderTopColor = cssColor(props.color);
    } else if (props.shape === "frame") {
      node.style.borderWidth = `${props.thickness}px`;
      node.style.borderColor = cssColor(props.color);
    } else {
      node.style.background = cssColor(props.color);
    }
    return;
  }
  if (part.type === "badge") {
    node.style.color = cssColor(props.color);
    node.style.background = cssColor(props.backgroundColor);
    node.style.fontSize = `${props.fontSize}px`;
    const span = textSpan(doc, resolveVars(props.text, context).text);
    node.append(span);
    if (props.cursor) node.classList.add("act-text--cursor");
    applyTextEffects(node, [span], props);
    return;
  }
  if (part.type === "quote") {
    node.style.color = cssColor(props.color);
    node.style.fontSize = `${props.fontSize}px`;
    const span = textSpan(doc, resolveVars(props.text, context).text);
    node.append(span);
    const spans = [span];
    if (props.speaker) {
      const speaker = element(
        doc, "span", "act-quote__speaker",
        `— ${resolveVars(props.speaker, context).text}`
      );
      node.append(speaker);
      spans.push(speaker);
    }
    if (props.cursor) node.classList.add("act-text--cursor");
    applyTextEffects(node, spans, props);
    return;
  }
  if (part.type === "shape") {
    // The geometry is the fill's clip-path, so the part's own clip/mask (on
    // the body) still applies on top of it.
    const fill = element(doc, "div", `act-shape__fill act-shape--${props.shape}`);
    fill.style.background = cssColor(props.color);
    node.style.opacity = String(props.opacity);
    node.append(fill);
    return;
  }
  if (part.type === "block") {
    fillBlock(doc, node, part, context);
    return;
  }
  if (part.type === "effect") {
    node.classList.add(`act-effect--${props.kind}`);
    node.style.color = cssColor(props.color);
    node.style.opacity = String(props.opacity);
    if (props.kind === "neon-frame") node.style.borderColor = cssColor(props.color);
    if (props.loop && props.loop !== "none") {
      node.classList.add(`act-loop--${props.loop}`);
      node.style.setProperty("--act-loop-duration", `${props.loopDurationMs}ms`);
      node.style.setProperty("--act-loop-opacity", String(props.opacity));
    }
  }
}

// Builds one part element at its canvas coordinates. In edit mode an empty
// hideIfEmpty part is shown as a ghost and the selected part gets a resize
// handle; in preview mode empty hideIfEmpty parts are not rendered at all.
//
// Two elements: the outer .act-part carries position, rotation/skew,
// blend/filter and the entrance animation; the inner .act-part__body carries
// the clip/mask, frame/shadow, the looping effect motion and the content.
// That keeps the editor's selection outline and resize handle unclipped, the
// loop from overriding the base transform/filter, and the entrance opacity
// from replacing a part's own opacity.
export function createPartElement(part, context, { mode = "edit", selected = false, doc = document } = {}) {
  const empty = partIsEmpty(part, context);
  if (mode === "preview" && empty && part.props.hideIfEmpty) return null;
  const props = part.props;
  const node = element(doc, "div", `act-part act-part--${part.type}`);
  node.dataset.partId = part.id;
  node.style.left = `${part.x}px`;
  node.style.top = `${part.y}px`;
  node.style.width = `${part.w}px`;
  node.style.height = `${part.h}px`;
  node.style.zIndex = String(part.z);
  if (!part.visible) node.style.display = "none";
  if (empty && props.hideIfEmpty) node.classList.add("act-part--empty-ghost");
  const transform = partTransform(props);
  if (transform) node.style.transform = transform;
  if (props.blendMode && props.blendMode !== "normal") {
    node.style.mixBlendMode = props.blendMode;
  }
  const filter = partFilter(props);
  if (filter) node.style.filter = filter;

  const body = element(doc, "div", `act-part__body act-part__body--${part.type}`);
  const clip = clipCssFor(props.clip);
  if (clip.clipPath) body.style.clipPath = clip.clipPath;
  if (clip.maskImage) {
    body.style.maskImage = clip.maskImage;
    body.style.webkitMaskImage = clip.maskImage;
  }
  applyFrameAndShadow(body, props);
  fillPart(doc, body, part, context, mode);
  if (props.frameStyle === "corner") appendCorners(doc, body, cssColor(props.frameColor));
  node.append(body);

  if (mode === "edit" && selected) {
    node.classList.add("act-part--selected");
    const handle = element(doc, "div", "act-part__handle");
    handle.dataset.handle = "1";
    node.append(handle);
  }
  return node;
}

// The gradient/image background layer behind the parts (a plain colour is
// the stage's own background). The image URL is re-checked here as well.
function backgroundLayer(doc, background) {
  if (background.kind === "gradient") {
    const layer = element(doc, "div", "act-canvas__bg");
    layer.style.backgroundImage =
      `linear-gradient(${background.angle}deg, ${cssColor(background.from)}, ${cssColor(background.to)})`;
    return layer;
  }
  if (background.kind === "image") {
    const layer = element(doc, "div", "act-canvas__bg act-canvas__bg--image");
    const imageUrl = normalizeImageUrl(background.imageUrl);
    if (imageUrl) layer.style.backgroundImage = `url(${JSON.stringify(imageUrl)})`;
    if (background.blur > 0) layer.style.filter = `blur(${background.blur}px)`;
    if (background.overlay > 0) {
      const overlay = element(doc, "div", "act-canvas__bg-overlay");
      overlay.style.backgroundColor = cssColor("theme:bg");
      overlay.style.opacity = String(background.overlay);
      layer.append(overlay);
    }
    return layer;
  }
  return null;
}

// Renders a whole layout into the stage element, applying the canvas
// background. The stage itself is sized/transformed by the caller. The stage
// is isolated so a part's blend mode blends with the canvas, not the page.
export function renderLayout(stage, layout, context, options = {}) {
  const doc = stage.ownerDocument || document;
  const background = layout.canvas.background;
  stage.style.width = `${CANVAS_WIDTH}px`;
  stage.style.height = `${CANVAS_HEIGHT}px`;
  stage.style.isolation = "isolate";
  stage.style.backgroundImage = "";
  stage.style.backgroundColor = cssColor(
    background.kind === "gradient" ? background.from : background.value
  );
  stage.replaceChildren();
  // The world holds the background and the parts so the scene camera can move
  // them together; the transition overlay sits above it. In edit mode both
  // are inert (no transform, overlay hidden), so dragging is unaffected.
  const world = element(doc, "div", "act-canvas__world");
  const layer = backgroundLayer(doc, background);
  if (layer) world.append(layer);
  const parts = [...layout.parts].sort((a, b) => a.z - b.z);
  for (const part of parts) {
    const node = createPartElement(part, context, {
      ...options,
      selected: options.selectedId === part.id,
      doc
    });
    if (node) world.append(node);
  }
  stage.append(world);
  const transition = normalizeTransition(layout.canvas.transition);
  if (transition.kind !== "none") {
    const overlay = element(doc, "div", `act-canvas__transition act-transition--${transition.kind}`);
    // the glitch draws its stripes in currentColor: a solid background of the same colour would hide them
    if (transition.kind !== "glitch") overlay.style.backgroundColor = cssColor(transition.color);
    overlay.style.color = cssColor(transition.color);
    overlay.style.visibility = "hidden";
    stage.append(overlay);
  }
}

// Plays the entrance animations of the visible parts already rendered in the
// stage (preview mode), then each part's continuous motion, the scene camera
// and the entering transition. With reduced motion every part simply
// appears and nothing keeps moving.
// Types a part's text spans one character at a time. The text not yet typed stays in the layout (hidden), so lines
// do not move; a part that scrolls follows the last typed character. Stops by itself once the node leaves the page.
function textRuns(node) {
  const doc = node.ownerDocument;
  return [...node.querySelectorAll(".act-text__content, .act-quote__speaker")].map(span => ({
    span,
    chars: splitCharacters(span.textContent),
    doc
  }));
}

function typeText(node, { delayMs, charMs, maxMs }) {
  const body = node.querySelector(".act-part__body");
  const view = node.ownerDocument.defaultView;
  const runs = textRuns(node).map(({ span, chars, doc }) => {
    const typed = element(doc, "span", "act-text__typed");
    const rest = element(doc, "span", "act-text__rest", chars.join(""));
    span.replaceChildren(typed, rest);
    return { chars, typed, rest, shown: 0 };
  });
  const total = runs.reduce((sum, run) => sum + run.chars.length, 0);
  if (!total) return;
  const step = typingMs(total, charMs, maxMs) / total;
  const start = view.performance.now() + delayMs;
  const frame = now => {
    if (!node.isConnected) return;
    let left = Math.min(total, Math.max(0, Math.floor((now - start) / step)));
    const done = left === total;
    for (const run of runs) {
      const shown = Math.min(left, run.chars.length);
      left -= shown;
      if (shown === run.shown) continue;
      run.shown = shown;
      run.typed.textContent = run.chars.slice(0, shown).join("");
      run.rest.textContent = run.chars.slice(shown).join("");
      const end = run.typed.offsetTop + run.typed.offsetHeight;
      if (body.scrollHeight > body.clientHeight) body.scrollTop = Math.max(0, end - body.clientHeight);
      // vertical writing grows to the left
      if (body.scrollWidth > body.clientWidth && view.getComputedStyle(body).writingMode.startsWith("vertical")) {
        const column = [...run.typed.getClientRects()].at(-1);
        const box = body.getBoundingClientRect();
        if (column && column.left < box.left) body.scrollLeft -= (box.left - column.left) / (box.width / body.offsetWidth || 1);
      }
    }
    if (!done) view.requestAnimationFrame(frame);
  };
  view.requestAnimationFrame(frame);
}

const SCRAMBLE_GLYPHS = "アイウエオカキクケコサシスセソタチツテト0123456789#%&@$*+=<>";

// Scramble: characters settle one by one from the left; the unsettled tail
// flickers through random glyphs. Whitespace and line breaks stay put, so
// the layout does not move. The final text is restored exactly.
function scrambleText(node, { delayMs, charMs }) {
  const view = node.ownerDocument.defaultView;
  const runs = textRuns(node);
  const total = runs.reduce((sum, run) => sum + run.chars.length, 0);
  if (!total) return;
  const step = typingMs(total, charMs) / total;
  const start = view.performance.now() + delayMs;
  const frame = now => {
    if (!node.isConnected) return;
    let settled = Math.min(total, Math.max(0, Math.floor((now - start) / step)));
    const done = settled === total;
    for (const run of runs) {
      const count = Math.min(settled, run.chars.length);
      settled -= count;
      run.span.textContent = run.chars.map((char, index) => {
        if (index < count || /\s/.test(char)) return char;
        return SCRAMBLE_GLYPHS[Math.floor(Math.random() * SCRAMBLE_GLYPHS.length)];
      }).join("");
    }
    if (!done) view.requestAnimationFrame(frame);
  };
  view.requestAnimationFrame(frame);
}

// Stagger: each character bounces or slides in, offset by charMs. Characters
// keep their places (inline-block spans), so lines do not move.
function staggerText(node, { delayMs, charMs, kind }) {
  const runs = textRuns(node);
  const total = runs.reduce((sum, run) => sum + run.chars.length, 0);
  if (!total) return [];
  const step = typingMs(total, charMs) / total;
  const animations = [];
  let index = 0;
  for (const run of runs) {
    // a line break stays a break: inside an inline-block it would not break the line
    const nodes = run.chars.map(char => (char === "\n"
      ? element(run.doc, "br")
      : element(run.doc, "span", "act-text__char", char === " " ? "\u00a0" : char)));
    run.span.replaceChildren(...nodes);
    for (const span of nodes) {
      if (span.tagName !== "BR" && typeof span.animate === "function") {
        animations.push(span.animate(
          kind === "stagger-bounce"
            ? [
              { opacity: 0, transform: "translateY(0.55em)" },
              { opacity: 1, transform: "translateY(-0.16em)", offset: 0.62 },
              { opacity: 1, transform: "translateY(0)" }
            ]
            : [
              { opacity: 0, transform: "translateX(0.7em)" },
              { opacity: 1, transform: "translateX(0)" }
            ],
          {
            delay: delayMs + index * step,
            duration: Math.max(180, step * 5),
            easing: "ease-out",
            fill: "backwards"
          }
        ));
      }
      index += 1;
    }
  }
  return animations;
}

// phase: 1 plays everything but the parts that wait for the button (they are hidden), 2 plays those; without it all play.
export function playLayoutPreview(stage, layout, context, { reducedMotion = false, phase } = {}) {
  const animations = [];
  const camera = normalizeCamera(layout.canvas.camera);
  const world = stage.querySelector(".act-canvas__world");
  const framing = cameraKeyframes(camera);
  if (phase !== 2 && world && framing.length) {
    if (cameraIsStill(camera)) {
      // a fixed framing is composition, not movement: applied with reduced motion too
      world.style.transform = framing[0].transform;
    } else if (!reducedMotion && typeof world.animate === "function") {
      animations.push(world.animate(framing, {
        delay: camera.delayMs,
        duration: Math.max(1, camera.durationMs),
        easing: camera.easing,
        fill: "both"
      }));
    }
  }
  if (!reducedMotion && phase !== 2) {
    const transition = normalizeTransition(layout.canvas.transition);
    const overlay = stage.querySelector(".act-canvas__transition");
    if (overlay && transition.kind !== "none" && typeof overlay.animate === "function") {
      overlay.style.visibility = "";
      const animation = overlay.animate(transitionKeyframes(transition), {
        duration: Math.max(1, transition.durationMs),
        easing: "ease-out",
        fill: "both"
      });
      animation.finished.then(() => { overlay.style.visibility = "hidden"; }).catch(() => {});
      animations.push(animation);
    }
  }
  for (const part of layout.parts) {
    if (!part.visible) continue;
    if (partIsEmpty(part, context) && part.props.hideIfEmpty) continue;
    const node = stage.querySelector(`[data-part-id="${CSS.escape(part.id)}"]`);
    if (!node || typeof node.animate !== "function") continue;
    if (phase && partPhase(part) !== phase) {
      if (phase === 1) node.style.visibility = "hidden";
      continue;
    }
    node.style.visibility = "";
    if (part.type === "block") playBlock(node, part, { delayMs: part.animation.delayMs, reducedMotion });
    if (!reducedMotion) {
      const textAnim = effectiveTextAnim(part);
      if (textAnim === "typewriter") {
        typeText(node, { delayMs: part.animation.delayMs, charMs: part.props.typeCharMs, maxMs: part.props.typeMaxMs });
      } else if (textAnim === "scramble") {
        scrambleText(node, { delayMs: part.animation.delayMs, charMs: part.props.textAnimCharMs });
      } else if (textAnim === "converge") {
        const spacing = `${part.props.letterSpacing}px`;
        for (const span of node.querySelectorAll(".act-text__content, .act-quote__speaker")) {
          animations.push(span.animate(
            [{ letterSpacing: "0.6em", opacity: 0 }, { letterSpacing: spacing, opacity: 1 }],
            {
              delay: part.animation.delayMs, duration: Math.max(1, textAnimDurationMs(part, context)),
              easing: "ease-out", fill: "backwards"
            }
          ));
        }
      } else if (textAnim === "stagger-bounce" || textAnim === "stagger-slide") {
        animations.push(...staggerText(node, {
          delayMs: part.animation.delayMs, charMs: part.props.textAnimCharMs, kind: textAnim
        }));
      }
    }
    animations.push(node.animate(
      keyframesFor(reducedMotion ? "none" : part.animation.kind, part.props),
      {
        delay: reducedMotion ? 0 : part.animation.delayMs,
        duration: Math.max(1, part.animation.durationMs),
        easing: part.animation.easing,
        fill: "backwards"
      }
    ));
    // Continuous motion starts as the entrance ends, so the two transforms
    // never fight; it then loops until the scene is replaced.
    const motion = normalizePartMotion(part.motion);
    if (!reducedMotion && motion.kind !== "none") {
      animations.push(node.animate(motionKeyframes(part), {
        delay: part.animation.delayMs + part.animation.durationMs,
        duration: motion.periodMs,
        // the frames already follow a sine; easing each cycle again would slow it down at every loop point
        easing: "linear",
        iterations: Infinity
      }));
    }
  }
  return animations;
}
