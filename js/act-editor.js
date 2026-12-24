// Free-layout act showcase editor (act-editor.html, an unlinked prototype
// page). State, history, tabs/palette/layers/properties, drag & keyboard
// editing, JSON import/export, localStorage autosave and the public-cast
// assignment. Pure rules live in js/act-layout-core.js; part DOM and preview
// playback in js/act-layout-render.js.
//
// A/B/C modes are not re-drawn here: the existing showcase generation /
// display plays them, and this page only says so. Custom mode edits the
// layout JSON, which is kept when the mode changes.

import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  FRAME_VARIABLES,
  EFFECT_KINDS,
  HISTORY_LIMIT,
  MAX_CAST_PARTS,
  MAX_PARTS,
  PALETTE_KEYS,
  PC_SLOT,
  PART_TYPES,
  PART_TYPE_NAMES,
  SHAPE_KINDS,
  VARIABLES,
  canAddPart,
  clampNumber,
  createDefaultState,
  createLayout,
  createPart,
  createVariableContext,
  isValidColor,
  modesForFrame,
  movePartZ,
  newPartId,
  nextZ,
  parseSceneFile,
  parseState,
  partIsEmpty,
  resolveVars,
  serializeSceneFile,
  serializeState,
  validateState,
  withSectionMode,
  BLOCK_KINDS,
  bootLogLines,
  lineupCasts,
  handoutValues,
  partPhase
} from "./act-layout-core.js?v=8c45e880";
import { playLayoutPreview, renderLayout } from "./act-layout-render.js?v=9c58ee2b";
import { SCENE_FRAMES } from "./act-showcase-scenes.js?v=a4f64116";
import { SCENE_FRAME_LABELS, patternLabel } from "./showcase-scene-selector.js?v=93db9150";
import { supabase } from "./supabase-client.js";
import { TEMPLATES } from "./act-layout-templates.js?v=9a2ea223";
import { animationLength } from "./act-showcase-custom.js?v=88345802";
import { createCastAssignment } from "./act-editor-casts.js?v=bb2758e0";
import { createFields, element } from "./act-editor-fields.js?v=20ebc335";
import { DECORATION_LABELS, createPropsPanel } from "./act-editor-props.js?v=8a188ebf";
import { uploadManualImage, validateManualImage } from "./showcase-manual-image.js?v=775d7987";

const STORAGE_KEY = "tnx-act-layout-editor-v1";
const $ = id => document.getElementById(id);
// Opened by the showcase generator in a dialog (?embed=1): one frame's custom layout, previewed with the act being made,
// returned with postMessage. Nothing is read from or written to the standalone editor's saved state.
const EMBED = new URLSearchParams(location.search).has("embed") && window.parent !== window;
let embedModel = null;
let openedLayout = "";

// The default palette comes from the --act-* tokens in act-editor.css.
function readActPalette() {
  const styles = getComputedStyle($("act-editor"));
  const palette = {};
  for (const key of PALETTE_KEYS) {
    palette[key] = styles.getPropertyValue(`--act-${key}`).trim().toLowerCase();
  }
  const fallback = PALETTE_KEYS.map(key => palette[key]).find(isValidColor);
  for (const key of PALETTE_KEYS) {
    if (!isValidColor(palette[key])) palette[key] = fallback;
  }
  return palette;
}

const palette = readActPalette();

let state = loadInitialState();
let currentFrame = "title";
let selectedId = null;
let history = [];
let future = [];

function loadInitialState() {
  if (EMBED) return createDefaultState();
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return parseState(saved);
  } catch (error) {
    console.warn("保存済みレイアウトを読み込めませんでした。初期状態で開きます。", error);
  }
  return createDefaultState();
}

const section = () => state.sections.find(item => item.key === currentFrame);
const layout = () => section().layout;
const parts = () => layout().parts;
const selectedPart = () => parts().find(part => part.id === selectedId) || null;
// The standalone editor has no act: the handout-assign frame previews CAST1 as PC1 with a sample handout.
const SAMPLE_HANDOUT = {
  title: "サンプル用ハンドアウト",
  body: "コネ：サンプル　推奨スート：理性\nあなたのもとに、古い知人から依頼が届いた。\nPS：依頼人を守る"
};
const context = () => {
  if (embedModel) return createVariableContext(embedModel, { frame: currentFrame, pcIndex: currentFrame === "handout-assign" ? 0 : undefined });
  const pc = currentFrame === "handout-assign" && state.casts[0]
    ? { ...state.casts[0], number: "1", role: "", ...handoutValues(SAMPLE_HANDOUT) }
    : null;
  return { act: state.act, casts: state.casts, pc };
};
const isCustom = () => section().mode === "custom";

function autosave() {
  if (EMBED) return;
  try {
    localStorage.setItem(STORAGE_KEY, serializeState(state));
  } catch (error) {
    console.warn("自動保存に失敗しました。", error);
  }
}

function snapshot() {
  return serializeState(state);
}

function pushHistory() {
  history.push(snapshot());
  if (history.length > HISTORY_LIMIT) history.shift();
  future = [];
  syncUndoButtons();
}

function restore(json) {
  state = validateState(JSON.parse(json));
  if (!state.sections.some(item => item.key === currentFrame)) currentFrame = "title";
  selectedId = null;
  render();
}

function undo() {
  if (!history.length) return;
  future.push(snapshot());
  restore(history.pop());
}

function redo() {
  if (!future.length) return;
  history.push(snapshot());
  restore(future.pop());
}

function syncUndoButtons() {
  $("act-undo").disabled = !history.length;
  $("act-redo").disabled = !future.length;
}

function message(text, kind = "") {
  const node = $("act-msg");
  node.textContent = text || "";
  node.className = `act-editor__note${kind ? ` act-editor__note--${kind}` : ""}`;
}

function modeLabel(frame, mode) {
  if (mode === "none") return "使わない";
  if (mode === "custom") return "カスタム";
  return patternLabel(frame, mode);
}

// ---- Tabs and mode choice --------------------------------------------------

function renderTabs() {
  const nav = $("act-tabs");
  nav.replaceChildren();
  for (const item of state.sections) {
    const button = element(
      "button", item.key === currentFrame ? "is-active" : "",
      `${SCENE_FRAME_LABELS[item.key] || item.key}（${modeLabel(item.key, item.mode)}）`
    );
    button.type = "button";
    button.addEventListener("click", () => {
      currentFrame = item.key;
      selectedId = null;
      render();
    });
    nav.append(button);
  }
  const modes = element("div", "act-editor__modes");
  modes.append(element("span", "", `${SCENE_FRAME_LABELS[currentFrame] || currentFrame}の表示:`));
  for (const mode of modesForFrame(currentFrame)) {
    const button = element(
      "button", section().mode === mode ? "is-active" : "", modeLabel(currentFrame, mode)
    );
    button.type = "button";
    button.addEventListener("click", () => {
      if (section().mode === mode) return;
      pushHistory();
      state = withSectionMode(state, currentFrame, mode);
      selectedId = null;
      render();
      message(`モードを「${modeLabel(currentFrame, mode)}」にしました。カスタムレイアウトは保持されます。`);
    });
    modes.append(button);
  }
  nav.append(modes);
}

// ---- Palette and layers ----------------------------------------------------

function renderPalette() {
  const paletteBox = $("act-palette");
  paletteBox.replaceChildren();
  const castCount = parts().filter(part => part.type === "cast").length;
  // Custom scenes show cast portraits only: no image part with a typed URL.
  for (const type of PART_TYPE_NAMES.filter(name => !(EMBED && name === "image"))) {
    const check = canAddPart(layout(), type);
    // the blocks are listed apart from the plain parts
    if (type === "block") paletteBox.append(element("p", "act-editor__palette-head", "演出ブロック"));
    for (const [kind, label] of type === "block" ? BLOCK_KINDS : [[undefined, PART_TYPES[type].label]]) {
      const button = element("button", "", `＋ ${label}`);
      button.type = "button";
      button.disabled = !isCustom() || !check.ok;
      button.title = !isCustom() ? "カスタムモードで追加できます" : check.reason;
      button.addEventListener("click", () => addPart(type, kind));
      paletteBox.append(button);
    }
  }
  const note = $("act-limit-note");
  note.replaceChildren();
  note.append(document.createTextNode(
    `パーツ ${parts().length} / ${MAX_PARTS}　cast ${castCount} / ${MAX_CAST_PARTS}`
  ));
  if (parts().length >= MAX_PARTS) {
    note.append(element("br"), element(
      "span", "act-editor__note--warn",
      "上限に達しています。追加するにはパーツを削除してください。"
    ));
  } else if (castCount >= MAX_CAST_PARTS) {
    note.append(element("br"), element("span", "act-editor__note--warn", "cast枠は上限です。"));
  }
}

function layerLabel(part) {
  const step = part.phase === 2 ? "〔2段目〕" : "";
  const kindLabel = part.type === "block" && BLOCK_KINDS.find(([kind]) => kind === part.props.kind)?.[1];
  const base = `${step}${kindLabel || PART_TYPES[part.type].label}`;
  let detail = "";
  if (part.type === "block" && part.props.kind === "boot-log") {
    detail = `${bootLogLines(part, context()).length}行`;
  } else if (part.type === "block" && part.props.kind === "cast-lineup") {
    detail = `${lineupCasts(context()).length}人`;
  } else if (part.type === "cast" || part.type === "block") {
    const cast = context().casts[part.props.slot - 1];
    detail = part.props.slot === PC_SLOT
      ? "今のPC"
      : `CAST${part.props.slot}${cast ? ` ${cast.name}` : " 未登録"}`;
  } else if (part.type === "shape" || part.type === "effect" || part.type === "decoration") {
    const names = part.type === "shape" ? SHAPE_KINDS : part.type === "effect" ? EFFECT_KINDS : DECORATION_LABELS;
    const value = part.type === "effect" ? part.props.kind : part.props.shape;
    detail = names.find(([key]) => key === value)?.[1] || part.id;
  } else {
    detail = resolveVars(part.props.text || "", context()).text
      || part.props.imageUrl || part.id;
  }
  const hidden = partIsEmpty(part, context()) && part.props.hideIfEmpty ? "（非表示）" : "";
  return `${base}: ${detail}${hidden}`;
}

function renderLayers() {
  const box = $("act-layers");
  box.replaceChildren();
  if (!isCustom()) {
    box.append(element("p", "act-editor__note", "カスタムモードで表示されます。"));
    return;
  }
  if (!parts().length) {
    box.append(element("p", "act-editor__note", "パーツがありません。"));
    return;
  }
  for (const part of [...parts()].sort((a, b) => b.z - a.z)) {
    const row = element("div", "act-editor__layer");
    const button = element("button", part.id === selectedId ? "is-active" : "", layerLabel(part));
    button.type = "button";
    button.addEventListener("click", () => {
      selectedId = part.id;
      render();
    });
    const eye = element("button", "", part.visible ? "👁" : "—");
    eye.type = "button";
    eye.title = "表示切替";
    eye.addEventListener("click", () => {
      pushHistory();
      part.visible = !part.visible;
      render();
    });
    row.append(button, eye);
    box.append(row);
  }
}

// ---- Stage -----------------------------------------------------------------

function fitStage() {
  const wrap = $("act-stage-wrap");
  const stage = $("act-stage");
  const outer = $("act-stage-outer");
  const scale = Math.min(1, Math.max(0.1, (wrap.clientWidth - 30) / CANVAS_WIDTH));
  stage.style.transform = `scale(${scale})`;
  outer.style.width = `${CANVAS_WIDTH * scale}px`;
  outer.style.height = `${CANVAS_HEIGHT * scale}px`;
  stage.dataset.scale = String(scale);
}

function renderStage() {
  const stage = $("act-stage");
  const placeholder = $("act-placeholder");
  const outer = $("act-stage-outer");
  stage.classList.toggle("is-grid", $("act-grid").checked);
  if (!isCustom()) {
    outer.hidden = true;
    placeholder.hidden = false;
    placeholder.replaceChildren();
    const mode = section().mode;
    const label = SCENE_FRAME_LABELS[currentFrame] || currentFrame;
    placeholder.append(element(
      "div", "act-editor__placeholder-big",
      mode === "none" ? `${label}は使わない` : `${label}は${modeLabel(currentFrame, mode)}で表示`
    ));
    placeholder.append(element("p", "", mode === "none"
      ? "この構成は表示されません。カスタムに切り替えると、保持されているレイアウトを編集できます。"
      : `既存${modeLabel(currentFrame, mode)}の表示は、既存のアクト紹介生成・表示で再生されます（このページでは見た目を再現しません）。カスタムに切り替えると、保持されているレイアウトを編集できます。`));
    return;
  }
  outer.hidden = false;
  placeholder.hidden = true;
  renderLayout(stage, layout(), context(), { mode: "edit", selectedId });
  // the step shown while editing (handout-assign only)
  const view = currentFrame === "handout-assign" ? Number($("act-phase-view").value) : 0;
  if (view) {
    for (const part of parts()) {
      const node = partPhase(part) !== view && stage.querySelector(`[data-part-id="${CSS.escape(part.id)}"]`);
      if (node) node.style.display = "none";
    }
  }
  fitStage();
}

// ---- Property panel (js/act-editor-props.js) ----

function commit(mutator) {
  pushHistory();
  mutator();
  render();
}

// Image upload reuses the showcase manual-image base (public bucket
// character-images, the signed-in user's own folder). Without a session the
// URL field above is the way in.
async function uploadImagePart(part, file) {
  if (!file) return;
  const problem = validateManualImage(file);
  if (problem) {
    message(problem, "warn");
    render();
    return;
  }
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      message("アップロードにはログインが必要です。ログイン済みのブラウザで開くか、画像URLを直接入力してください。", "warn");
      render();
      return;
    }
    message("画像をアップロード中…");
    const { url } = await uploadManualImage(supabase, session.user.id, file);
    commit(() => { part.props.imageUrl = url; });
    message("画像をアップロードしました。");
  } catch (error) {
    message(`アップロードに失敗しました: ${error.message}`, "error");
    render();
  }
}

// ---- Part operations ---------------------------------------------------------

function addPart(type, kind) {
  if (!isCustom()) return;
  const check = canAddPart(layout(), type);
  if (!check.ok) {
    message(check.reason, "warn");
    return;
  }
  pushHistory();
  const offset = 80 + parts().length * 24;
  const part = createPart(type, { x: offset, y: offset, props: kind ? { kind } : {} });
  // the list of casts is a wide band
  if (kind === "cast-lineup") Object.assign(part, { x: 60, y: 200, w: 1160, h: 440 });
  if (kind === "boot-log") Object.assign(part, { x: 140, y: 90, w: 1000, h: 540 });
  // "the current PC" only exists in the handout-assign frame
  if (kind === "assign-reveal" && currentFrame !== "handout-assign") part.props.slot = 1;
  if (type === "cast") {
    const used = new Set(parts().filter(item => item.type === "cast").map(item => item.props.slot));
    const free = [1, 2, 3, 4, 5, 6].find(slot => !used.has(slot));
    if (free) part.props.slot = free;
  }
  part.z = nextZ(layout());
  parts().push(part);
  selectedId = part.id;
  render();
}

function duplicateSelected() {
  const part = selectedPart();
  if (!part) return;
  const check = canAddPart(layout(), part.type);
  if (!check.ok) {
    message(check.reason, "warn");
    return;
  }
  pushHistory();
  const copy = JSON.parse(JSON.stringify(part));
  copy.id = newPartId();
  copy.x = clampNumber(copy.x + 24, -copy.w + 40, CANVAS_WIDTH - 40);
  copy.y = clampNumber(copy.y + 24, -copy.h + 40, CANVAS_HEIGHT - 40);
  copy.z = nextZ(layout());
  parts().push(copy);
  selectedId = copy.id;
  render();
}

function deleteSelected() {
  const part = selectedPart();
  if (!part) return;
  pushHistory();
  layout().parts = parts().filter(item => item.id !== part.id);
  selectedId = null;
  render();
}

function moveSelectedZ(dir) {
  const part = selectedPart();
  if (!part) return;
  const before = snapshot();
  if (!movePartZ(layout(), part.id, dir)) return;
  history.push(before);
  if (history.length > HISTORY_LIMIT) history.shift();
  future = [];
  render();
}

// ---- Drag, keyboard, preview -------------------------------------------------

let drag = null;

$("act-stage").addEventListener("pointerdown", event => {
  const node = event.target.closest(".act-part");
  if (!node || !isCustom()) return;
  const part = parts().find(item => item.id === node.dataset.partId);
  if (!part) return;
  selectedId = part.id;
  drag = {
    part,
    resize: Boolean(event.target.dataset.handle),
    startX: event.clientX,
    startY: event.clientY,
    originX: part.x,
    originY: part.y,
    originW: part.w,
    originH: part.h,
    scale: Number($("act-stage").dataset.scale || 1),
    moved: false,
    before: snapshot()
  };
  node.setPointerCapture(event.pointerId);
  render();
});

$("act-stage").addEventListener("pointermove", event => {
  if (!drag) return;
  const dx = (event.clientX - drag.startX) / drag.scale;
  const dy = (event.clientY - drag.startY) / drag.scale;
  if (Math.abs(dx) + Math.abs(dy) > 0) drag.moved = true;
  const snap = value => ($("act-snap").checked && !event.altKey
    ? Math.round(value / 10) * 10
    : value);
  if (drag.resize) {
    drag.part.w = clampNumber(snap(drag.originW + dx), PART_TYPES[drag.part.type].min[0], CANVAS_WIDTH);
    drag.part.h = clampNumber(snap(drag.originH + dy), PART_TYPES[drag.part.type].min[1], CANVAS_HEIGHT);
  } else {
    drag.part.x = clampNumber(snap(drag.originX + dx), -drag.part.w + 40, CANVAS_WIDTH - 40);
    drag.part.y = clampNumber(snap(drag.originY + dy), -drag.part.h + 40, CANVAS_HEIGHT - 40);
  }
  renderStage();
  propsPanel.render();
});

$("act-stage").addEventListener("pointerup", () => {
  if (drag?.moved) {
    history.push(drag.before);
    if (history.length > HISTORY_LIMIT) history.shift();
    future = [];
  }
  drag = null;
  render();
});

document.addEventListener("keydown", event => {
  if (event.target.closest?.("dialog")) return;
  const tag = (event.target.tagName || "").toLowerCase();
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
    return;
  }
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  const part = selectedPart();
  if (!part || !isCustom()) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "d") {
    event.preventDefault();
    duplicateSelected();
    return;
  }
  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    deleteSelected();
    return;
  }
  const step = event.shiftKey ? 10 : 1;
  let used = true;
  if (event.key === "ArrowLeft") part.x -= step;
  else if (event.key === "ArrowRight") part.x += step;
  else if (event.key === "ArrowUp") part.y -= step;
  else if (event.key === "ArrowDown") part.y += step;
  else used = false;
  if (used) {
    event.preventDefault();
    part.x = clampNumber(part.x, -part.w + 40, CANVAS_WIDTH - 40);
    part.y = clampNumber(part.y, -part.h + 40, CANVAS_HEIGHT - 40);
    renderStage();
    autosave();
  }
});

const fields = createFields({
  commit,
  palette,
  variables: () => {
    if (EMBED) return FRAME_VARIABLES[currentFrame];
    return currentFrame === "handout-assign"
      ? [...VARIABLES, ...FRAME_VARIABLES[currentFrame].filter(name => name.startsWith("{{pc."))]
      : VARIABLES;
  },
  context: () => context()
});
const castAssignment = createCastAssignment({ casts: () => state.casts, commit, fields });
const propsPanel = createPropsPanel({
  fields,
  embed: EMBED,
  commit,
  isCustom,
  currentFrame: () => currentFrame,
  layout,
  selectedPart,
  casts: () => state.casts,
  uploadImagePart,
  operations: [["複製", duplicateSelected], ["削除", deleteSelected], ["前面へ", () => moveSelectedZ(1)], ["背面へ", () => moveSelectedZ(-1)]]
});

function playPreview() {
  if (!isCustom()) {
    message("プレビューはカスタムモードで再生できます。", "warn");
    return;
  }
  const stage = $("act-stage");
  renderLayout(stage, layout(), context(), { mode: "preview" });
  fitStage();
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const current = layout();
  const values = context();
  if (current.parts.some(part => part.visible && partPhase(part) === 2)) {
    // the button of the showcase is replaced by a short wait
    playLayoutPreview(stage, current, values, { reducedMotion, phase: 1 });
    const world = stage.firstElementChild;
    setTimeout(() => {
      if (stage.firstElementChild === world) playLayoutPreview(stage, current, values, { reducedMotion, phase: 2 });
    }, animationLength(current, values, 1) + 1200);
  } else {
    playLayoutPreview(stage, current, values, { reducedMotion });
  }
  message(`プレビュー再生中（${SCENE_FRAME_LABELS[currentFrame] || currentFrame}）`);
}

// ---- JSON in/out ---------------------------------------------------------------

function importJsonText(text) {
  try {
    const next = parseState(text);
    pushHistory();
    state = next;
    selectedId = null;
    render();
    message("JSONを読み込みました。");
  } catch (error) {
    message(`読み込みエラー: ${error.message}`, "error");
  }
}

// ---- Render and wiring ---------------------------------------------------------

function syncFrameTools() {
  const handout = isCustom() && currentFrame === "handout-assign";
  $("act-phase-view").closest("label").hidden = !handout;
  const templates = isCustom() ? TEMPLATES[currentFrame] || [] : [];
  const select = $("act-template");
  select.hidden = !templates.length;
  select.replaceChildren(...[["", "ひな形から始める…"], ...templates.map(item => [item.id, item.label])].map(([value, label]) => {
    const option = element("option", "", label);
    option.value = value;
    return option;
  }));
}

function render() {
  syncFrameTools();
  renderTabs();
  renderPalette();
  renderStage();
  renderLayers();
  propsPanel.render();
  castAssignment.renderCastSlots();
  syncUndoButtons();
  const titleInput = $("act-title");
  if (document.activeElement !== titleInput) titleInput.value = state.act.title;
  autosave();
}

$("act-phase-view").addEventListener("change", renderStage);
$("act-template").addEventListener("change", event => {
  const template = (TEMPLATES[currentFrame] || []).find(item => item.id === event.target.value);
  if (!template) return;
  commit(() => {
    section().layout = template.build();
    selectedId = null;
  });
  message("ひな形を読み込みました。「戻す」で元に戻せます。");
});
$("act-undo").addEventListener("click", undo);
$("act-redo").addEventListener("click", redo);
$("act-play").addEventListener("click", playPreview);
$("act-grid").addEventListener("change", renderStage);
$("act-title").addEventListener("change", event => {
  commit(() => { state.act.title = event.target.value; });
});
$("act-cast-reload").addEventListener("click", castAssignment.loadPublicCasts);
$("act-casts-open").addEventListener("click", () => $("act-cast-dialog").showModal());
$("act-cast-close").addEventListener("click", () => $("act-cast-dialog").close());
$("act-export").addEventListener("click", () => {
  $("act-json").value = serializeState(state);
  $("act-json-box").open = true;
  message("JSONを書き出しました。");
});
$("act-import").addEventListener("click", () => {
  $("act-json-box").open = true;
  importJsonText($("act-json").value);
});
function downloadJson(json, name) {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(anchor.href);
}
$("act-download").addEventListener("click", () => downloadJson(serializeState(state), "act-layout-v1.json"));
$("act-load-file").addEventListener("change", async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  importJsonText(await file.text());
  event.target.value = "";
});
window.addEventListener("resize", fitStage);

function openEmbedded({ frame, layout: opened, error, model }) {
  if (!SCENE_FRAMES.includes(frame)) return;
  embedModel = model || { casts: [] };
  propsPanel.resetBackgroundMemory();
  state = createDefaultState();
  const casts = createVariableContext(embedModel, { frame }).casts;
  state.casts = casts;
  currentFrame = frame;
  state = withSectionMode(state, frame, "custom");
  section().layout = opened || createLayout([]);
  openedLayout = JSON.stringify(layout());
  $("act-embed-title").textContent = SCENE_FRAME_LABELS[frame] || frame;
  render();
  if (error) message(`保存されているレイアウトを読み込めません(${error})。反映すると上書きします。`, "warn");
}

if (EMBED) {
  const toParent = data => window.parent.postMessage(data, location.origin);
  $("act-editor").classList.add("is-embedded");
  $("act-embed").hidden = false;
  $("act-embed-apply").addEventListener("click", () => toParent({ type: "act-editor:apply", layout: layout() }));
  $("act-embed-export").addEventListener("click", () => {
    downloadJson(serializeSceneFile(layout(), currentFrame), `act-scene-${currentFrame}.json`);
  });
  $("act-embed-import").addEventListener("click", () => $("act-embed-file").click());
  $("act-embed-file").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const next = parseSceneFile(await file.text(), currentFrame);
      pushHistory();
      section().layout = next;
      selectedId = null;
      render();
      message("JSONを読み込みました。「戻す」で元に戻せます。");
    } catch (error) {
      message(`読み込みエラー: ${error.message}`, "error");
    }
  });
  $("act-embed-close").addEventListener("click", () => {
    if (JSON.stringify(layout()) !== openedLayout && !confirm("変更を反映せずに閉じますか？")) return;
    toParent({ type: "act-editor:close" });
  });
  window.addEventListener("message", event => {
    if (event.source !== window.parent || event.origin !== location.origin) return;
    if (event.data?.type === "act-editor:open") openEmbedded(event.data);
  });
  render();
  toParent({ type: "act-editor:ready" });
} else {
  render();
  castAssignment.loadPublicCasts();
}
