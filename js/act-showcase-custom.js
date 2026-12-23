// Playback of the "custom" scene pattern (docs/ACT_SHOWCASE_SCENES.md section 8). Imported only by a showcase whose
// composition names it, so other showcases load nothing more. Everything that can make a frame unusable is decided here
// before the page draws anything: such a frame is turned back into pattern "a".
import { CANVAS_HEIGHT, CANVAS_WIDTH, createVariableContext, resolveCustomScene, typeDurationMs } from "./act-layout-core.js?v=bd80c648";
import { playLayoutPreview, renderLayout } from "./act-layout-render.js?v=916359c1";
import { CUSTOM_PATTERN, DEFAULT_SCENE_PATTERN, SCENE_FRAMES } from "./act-showcase-scenes.js?v=a4f64116";
import { getImageObjectPosition, getImageScale, getImageTransformOrigin } from "./image-focus.js?v=d32e5230";

// The composition with every unusable custom frame turned into "a", and the validated layouts of the others. Pure.
export function resolveCustomComposition(data, scenes) {
  const composition = { ...scenes };
  const layouts = {};
  for (const frame of SCENE_FRAMES) {
    if (composition[frame] !== CUSTOM_PATTERN) continue;
    const layout = resolveCustomScene(data, frame);
    if (layout) layouts[frame] = layout;
    else composition[frame] = DEFAULT_SCENE_PATTERN;
  }
  return { composition, layouts };
}

// How long the entrance animations of a layout take, in ms.
export function animationLength(layout, context) {
  return Math.max(0, ...layout.parts.filter(part => part.visible).map(part => {
    const entrance = part.animation.kind === "none" ? 0 : part.animation.delayMs + part.animation.durationMs;
    const typing = typeDurationMs(part, context);
    return typing ? Math.max(entrance, part.animation.delayMs + typing) : entrance;
  }));
}

// One frame as a box holding the scaled canvas. The canvas stays hidden until play(), so no part is seen before its entrance.
function createView(layout, context, className) {
  const view = document.createElement("section");
  view.className = `act-custom ${className}`;
  view.dataset.scene = context.frame;
  view.dataset.scenePattern = CUSTOM_PATTERN;
  const canvas = document.createElement("div");
  canvas.className = "act-custom__canvas";
  canvas.style.visibility = "hidden";
  renderLayout(canvas, layout, context, { mode: "preview" });
  // the crop chosen for a portrait travels in its URL, as on the other showcase screens
  for (const image of canvas.querySelectorAll(".act-cast__image")) {
    const url = image.getAttribute("src");
    image.style.objectPosition = getImageObjectPosition(url);
    image.style.transformOrigin = getImageTransformOrigin(url);
    image.style.transform = `scale(${getImageScale(url)})`;
  }
  view.append(canvas);
  new ResizeObserver(() => {
    const scale = Math.min(view.clientWidth / CANVAS_WIDTH, view.clientHeight / CANVAS_HEIGHT);
    if (scale > 0) view.style.setProperty("--act-custom-scale", String(scale));
  }).observe(view);
  const play = ({ reducedMotion = false } = {}) => {
    canvas.style.visibility = "";
    playLayoutPreview(canvas, layout, context, { reducedMotion });
  };
  return { view, play, duration: animationLength(layout, context) };
}

// For a showcase with custom frames: { composition, createView(frame, model, { pcIndex, className }) }.
export function prepareCustomScenes(data, scenes) {
  const { composition, layouts } = resolveCustomComposition(data, scenes);
  return {
    composition,
    createView(frame, model, { pcIndex, className = "" } = {}) {
      return createView(layouts[frame], createVariableContext(model, { frame, pcIndex }), className);
    }
  };
}
