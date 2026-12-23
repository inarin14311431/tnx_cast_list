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
  ANIMATION_EASINGS,
  ANIMATION_KINDS,
  BACKGROUND_KINDS,
  BLEND_MODES,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CAST_PATTERNS,
  CAST_PATTERN_SIZES,
  CLIP_STYLES,
  FRAME_VARIABLES,
  EFFECT_KINDS,
  FRAME_STYLES,
  HISTORY_LIMIT,
  IMAGE_SHAPES,
  LOOP_KINDS,
  MAX_CAST_PARTS,
  MOTION_KINDS,
  MAX_CAST_SLOTS,
  MAX_PARTS,
  PALETTE_KEYS,
  PC_SLOT,
  PART_TYPES,
  PART_TYPE_NAMES,
  SHAPE_KINDS,
  TEXT_ANIM_KINDS,
  TEXT_PART_TYPES,
  TRANSITION_KINDS,
  VARIABLES,
  WRITING_MODES,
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
  normalizeCastSlot,
  normalizeColor,
  resolveColor,
  parseSceneFile,
  parseState,
  partIsEmpty,
  resolveVars,
  serializeSceneFile,
  serializeState,
  validateState,
  withSectionMode
} from "./act-layout-core.js?v=138d70ee";
import { playLayoutPreview, renderLayout } from "./act-layout-render.js?v=e09f7904";
import { SCENE_FRAMES } from "./act-showcase-scenes.js?v=a4f64116";
import { SCENE_FRAME_LABELS, patternLabel } from "./showcase-scene-selector.js?v=945a042d";
import { supabase } from "./supabase-client.js";
import { uploadManualImage, validateManualImage } from "./showcase-manual-image.js?v=775d7987";

const DECORATION_LABELS = [["bar", "バー"], ["line", "線"], ["frame", "枠"]];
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
let publicCasts = [];
let castFetchState = "loading"; // loading | ready | failed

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
const context = () => (embedModel
  ? createVariableContext(embedModel, { frame: currentFrame, pcIndex: currentFrame === "handout-assign" ? 0 : undefined })
  : { act: state.act, casts: state.casts });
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

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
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
    const button = element(
      "button", "",
      `＋ ${PART_TYPES[type].label}${type === "cast" ? `（${castCount}/${MAX_CAST_PARTS}）` : ""}`
    );
    button.type = "button";
    button.disabled = !isCustom() || !check.ok;
    button.title = !isCustom() ? "カスタムモードで追加できます" : check.reason;
    button.addEventListener("click", () => addPart(type));
    paletteBox.append(button);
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
  const base = PART_TYPES[part.type].label;
  let detail = "";
  if (part.type === "cast") {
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
  fitStage();
}

// ---- Property panel ----------------------------------------------------------

function field(labelText, input) {
  const wrap = element("div", "act-editor__field");
  wrap.append(element("label", "", labelText), input);
  return wrap;
}

function commit(mutator) {
  pushHistory();
  mutator();
  render();
}

function textInput(value, onChange) {
  const input = element("input");
  input.value = value ?? "";
  input.addEventListener("change", () => commit(() => onChange(input.value)));
  return input;
}

function variableArea(value, onChange) {
  const wrap = element("div");
  const area = element("textarea");
  area.rows = 3;
  area.value = value ?? "";
  area.addEventListener("change", () => commit(() => onChange(area.value)));
  wrap.append(area);
  wrap.append(element("div", "act-editor__var-head", "変数（クリックで挿入）"));
  const box = element("div", "act-editor__var-box");
  for (const variable of EMBED ? FRAME_VARIABLES[currentFrame] : VARIABLES) {
    const button = element("button", "", variable);
    button.type = "button";
    button.addEventListener("click", () => {
      const start = area.selectionStart ?? area.value.length;
      const end = area.selectionEnd ?? start;
      area.value = area.value.slice(0, start) + variable + area.value.slice(end);
      area.focus();
      area.setSelectionRange(start + variable.length, start + variable.length);
      area.dispatchEvent(new Event("change"));
    });
    box.append(button);
  }
  wrap.append(box);
  const resolved = resolveVars(area.value, context());
  wrap.append(element(
    "p", "act-editor__note",
    `表示例: ${resolved.text || "（空）"}${resolved.empty ? " ※空の変数あり" : ""}`
  ));
  return wrap;
}

function numberInput(value, min, max, onChange, step = 1) {
  const input = element("input");
  input.type = "number";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  input.addEventListener("change", () => commit(() => onChange(clampNumber(input.value, min, max))));
  return input;
}

function colorInput(value, onChange) {
  const wrap = element("div", "act-editor__row");
  const picker = element("input");
  picker.type = "color";
  picker.value = resolveColor(normalizeColor(value, palette.cyan), palette);
  const text = element("input");
  text.value = normalizeColor(value, palette.cyan);
  picker.addEventListener("input", () => { text.value = picker.value; });
  picker.addEventListener("change", () => commit(() => onChange(picker.value)));
  text.addEventListener("change", () => commit(() => onChange(normalizeColor(text.value, palette.cyan))));
  wrap.append(picker, text);
  return wrap;
}

function selectInput(value, options, onChange) {
  const select = element("select");
  for (const [optionValue, label] of options) {
    const option = element("option", "", label);
    option.value = optionValue;
    select.append(option);
  }
  select.value = value;
  select.addEventListener("change", () => commit(() => onChange(select.value)));
  return select;
}

function checkInput(value, onChange) {
  const input = element("input");
  input.type = "checkbox";
  input.checked = Boolean(value);
  input.addEventListener("change", () => commit(() => onChange(input.checked)));
  return input;
}

// Canvas background: colour / gradient / image. Switching kind keeps the
// values already entered (remembered per frame while the editor is open). An image background is a typed URL like an image
// part, so the embedded (publishing) editor does not offer it.
const backgroundMemory = new Map();

function renderBackgroundFields(box) {
  const background = layout().canvas.background;
  box.append(element("h3", "", "キャンバス背景"));
  const kinds = EMBED
    ? BACKGROUND_KINDS.filter(([kind]) => kind !== "image")
    : BACKGROUND_KINDS;
  box.append(field("背景の種類", selectInput(background.kind, kinds, kind => {
    const current = { ...backgroundMemory.get(currentFrame), ...layout().canvas.background };
    backgroundMemory.set(currentFrame, current);
    if (kind === "gradient") {
      layout().canvas.background = {
        kind,
        from: current.from ?? current.value ?? "theme:bg",
        to: current.to ?? "theme:surface",
        angle: current.angle ?? 135
      };
    } else if (kind === "image") {
      layout().canvas.background = {
        kind,
        imageUrl: current.imageUrl ?? "",
        blur: current.blur ?? 0,
        overlay: current.overlay ?? 0.45,
        value: current.value ?? current.from ?? "theme:bg"
      };
    } else {
      layout().canvas.background = {
        kind: "color",
        value: current.value ?? current.from ?? "theme:bg"
      };
    }
  })));
  if (background.kind === "gradient") {
    box.append(field("開始色", colorInput(background.from, v => {
      layout().canvas.background.from = v;
    })));
    box.append(field("終了色", colorInput(background.to, v => {
      layout().canvas.background.to = v;
    })));
    box.append(field("角度", numberInput(background.angle, 0, 360, v => {
      layout().canvas.background.angle = v;
    }, 5)));
  } else if (background.kind === "image") {
    box.append(field("背景画像URL", textInput(background.imageUrl, v => {
      layout().canvas.background.imageUrl = v.trim();
    })));
    box.append(field("ぼかし", numberInput(background.blur, 0, 40, v => {
      layout().canvas.background.blur = v;
    })));
    box.append(field("暗転（不透明度）", numberInput(background.overlay, 0, 1, v => {
      layout().canvas.background.overlay = v;
    }, 0.05)));
    box.append(field("下地の色", colorInput(background.value, v => {
      layout().canvas.background.value = v;
    })));
    box.append(element(
      "p", "act-editor__note",
      "背景画像は単体エディタ用です。公開するカスタム場面では使えません（画像パーツと同じ扱い）。"
    ));
  } else {
    box.append(field("背景色", colorInput(background.value, v => {
      layout().canvas.background = { kind: "color", value: v };
    })));
  }
}

// Scene camera + entering transition (canvas.camera / canvas.transition).
function renderSceneMotionFields(box) {
  const camera = layout().canvas.camera;
  const transition = layout().canvas.transition;
  box.append(element("h3", "", "カメラワーク"));
  const scaleRow = element("div", "act-editor__row");
  scaleRow.append(
    field("開始倍率", numberInput(camera.fromScale, 0.5, 2.5, v => { camera.fromScale = v; }, 0.05)),
    field("終了倍率", numberInput(camera.toScale, 0.5, 2.5, v => { camera.toScale = v; }, 0.05))
  );
  box.append(scaleRow);
  const fromRow = element("div", "act-editor__row");
  fromRow.append(
    field("開始X（パン）", numberInput(camera.fromX, -640, 640, v => { camera.fromX = v; }, 10)),
    field("開始Y（パン）", numberInput(camera.fromY, -640, 640, v => { camera.fromY = v; }, 10))
  );
  box.append(fromRow);
  const toRow = element("div", "act-editor__row");
  toRow.append(
    field("終了X（パン）", numberInput(camera.toX, -640, 640, v => { camera.toX = v; }, 10)),
    field("終了Y（パン）", numberInput(camera.toY, -640, 640, v => { camera.toY = v; }, 10))
  );
  box.append(toRow);
  const tiltRow = element("div", "act-editor__row");
  tiltRow.append(
    field("開始の傾き（度）", numberInput(camera.fromRotate, -15, 15, v => { camera.fromRotate = v; }, 0.5)),
    field("終了の傾き（度）", numberInput(camera.toRotate, -15, 15, v => { camera.toRotate = v; }, 0.5))
  );
  box.append(tiltRow);
  box.append(field("画面シェイク（px、減衰）", numberInput(camera.shake, 0, 40, v => {
    camera.shake = v;
  })));
  const cameraTimeRow = element("div", "act-editor__row");
  cameraTimeRow.append(
    field("カメラ遅延ms", numberInput(camera.delayMs, 0, 10000, v => { camera.delayMs = v; }, 100)),
    field("カメラ時間ms", numberInput(camera.durationMs, 0, 30000, v => { camera.durationMs = v; }, 250))
  );
  box.append(cameraTimeRow);
  box.append(field("カメラのイージング", selectInput(
    camera.easing, ANIMATION_EASINGS.map(easing => [easing, easing]),
    v => { camera.easing = v; }
  )));
  box.append(element("h3", "", "入りのトランジション"));
  box.append(field("種類", selectInput(transition.kind, TRANSITION_KINDS, v => {
    transition.kind = v;
  })));
  box.append(field("時間ms", numberInput(transition.durationMs, 0, 5000, v => {
    transition.durationMs = v;
  }, 50)));
  box.append(field("色", colorInput(transition.color, v => { transition.color = v; })));
}

function renderProps() {
  const box = $("act-props");
  box.replaceChildren();
  if (!isCustom()) {
    box.append(element("p", "act-editor__note", "カスタムモードに切り替えると編集できます。"));
    return;
  }
  const part = selectedPart();
  if (!part) {
    // Canvas background is editable even with nothing selected.
    box.append(element("p", "act-editor__note", "パーツを選んでください。"));
    renderBackgroundFields(box);
    renderSceneMotionFields(box);
    return;
  }
  const props = part.props;
  const heading = element("p");
  heading.append(element("b", "", PART_TYPES[part.type].label), document.createTextNode(` ${part.id}`));
  box.append(heading);

  const xy = element("div", "act-editor__row");
  xy.append(
    field("X", numberInput(Math.round(part.x), -CANVAS_WIDTH, CANVAS_WIDTH, v => { part.x = v; })),
    field("Y", numberInput(Math.round(part.y), -CANVAS_HEIGHT, CANVAS_HEIGHT, v => { part.y = v; }))
  );
  const wh = element("div", "act-editor__row");
  wh.append(
    field("幅", numberInput(Math.round(part.w), PART_TYPES[part.type].min[0], CANVAS_WIDTH, v => { part.w = v; })),
    field("高さ", numberInput(Math.round(part.h), PART_TYPES[part.type].min[1], CANVAS_HEIGHT, v => { part.h = v; }))
  );
  box.append(xy, wh);
  renderBackgroundFields(box);
  renderSceneMotionFields(box);

  if ("text" in props) {
    box.append(field("文字", variableArea(props.text, v => { props.text = v; })));
  }
  if (part.type === "cast") {
    box.append(field("キャスト枠", selectInput(
      String(props.slot),
      [
        ...Array.from({ length: MAX_CAST_SLOTS }, (_, index) => {
          const slot = index + 1;
          const cast = state.casts[index];
          return [String(slot), `CAST${slot}${cast ? `：${cast.name}` : "（未登録）"}`];
        }),
        // only a part that already follows the current PC (imported JSON) offers it
        ...(props.slot === PC_SLOT ? [[PC_SLOT, "今のPC"]] : [])
      ],
      v => { props.slot = v === PC_SLOT ? PC_SLOT : Number(v); }
    )));
    box.append(field("枠パターン", selectInput(props.pattern, CAST_PATTERNS, v => {
      props.pattern = v;
      const size = CAST_PATTERN_SIZES[v];
      if (size) {
        [part.w, part.h] = size;
        part.x = clampNumber(part.x, -part.w + 40, CANVAS_WIDTH - 40);
        part.y = clampNumber(part.y, -part.h + 40, CANVAS_HEIGHT - 40);
      }
      if (v === "circle") props.imageShape = "circle";
    })));
    if (props.pattern !== "name-only") {
      box.append(field("画像の形", selectInput(props.imageShape, IMAGE_SHAPES, v => { props.imageShape = v; })));
    }
    box.append(field("アクセント色", colorInput(props.accentColor, v => { props.accentColor = v; })));
    const row = element("div", "act-editor__row3");
    row.append(
      field("名前表示", checkInput(props.showName, v => { props.showName = v; })),
      field("二つ名表示", checkInput(props.showTitle, v => { props.showTitle = v; })),
      field("スタイル表示", checkInput(props.showStyle, v => { props.showStyle = v; }))
    );
    box.append(row);
    box.append(field("プレイヤー名表示", checkInput(props.showPlayer, v => { props.showPlayer = v; })));
  }
  if (part.type === "image") {
    box.append(field("画像URL（アップロード基盤の公開URL）", textInput(props.imageUrl, v => { props.imageUrl = v.trim(); })));
    const fileInput = element("input");
    fileInput.type = "file";
    fileInput.accept = "image/jpeg,image/png,image/webp";
    fileInput.addEventListener("change", () => uploadImagePart(part, fileInput.files?.[0]));
    box.append(field("画像アップロード（ログイン必須・1MB以下）", fileInput));
    box.append(field("fit", selectInput(props.fit, [["cover", "cover"], ["contain", "contain"]], v => { props.fit = v; })));
    box.append(field("角丸", numberInput(props.radius, 0, 80, v => { props.radius = v; })));
  }
  if (part.type === "decoration") {
    box.append(field("形", selectInput(
      props.shape, DECORATION_LABELS, v => { props.shape = v; }
    )));
  }
  if (part.type === "shape") {
    box.append(field("図形", selectInput(props.shape, SHAPE_KINDS, v => { props.shape = v; })));
  }
  if (part.type === "effect") {
    box.append(field("演出", selectInput(props.kind, EFFECT_KINDS, v => { props.kind = v; })));
    box.append(field("ループ演出", selectInput(props.loop, LOOP_KINDS, v => { props.loop = v; })));
    box.append(field("ループ周期ms", numberInput(
      props.loopDurationMs, 500, 20000, v => { props.loopDurationMs = v; }, 250
    )));
  }
  if (part.type === "quote") {
    box.append(field("話者（変数可）", variableArea(props.speaker, v => { props.speaker = v; })));
  }
  if ("color" in props) box.append(field("色", colorInput(props.color, v => { props.color = v; })));
  if ("backgroundColor" in props) {
    box.append(field("背景色", colorInput(props.backgroundColor, v => { props.backgroundColor = v; })));
  }
  if ("fontSize" in props) {
    box.append(field("文字サイズ", numberInput(props.fontSize, 10, 160, v => { props.fontSize = v; })));
  }
  if ("fontWeight" in props) {
    box.append(field("太さ", selectInput(
      String(props.fontWeight),
      [["400", "400"], ["700", "700"], ["800", "800"], ["900", "900"]],
      v => { props.fontWeight = Number(v); }
    )));
  }
  if ("align" in props) {
    box.append(field("揃え", selectInput(
      props.align, [["left", "左"], ["center", "中央"], ["right", "右"]], v => { props.align = v; }
    )));
  }
  if ("lineHeight" in props) {
    box.append(field("行間", numberInput(props.lineHeight, 1, 3, v => { props.lineHeight = v; }, 0.1)));
  }
  if ("opacity" in props) {
    box.append(field("不透明度", numberInput(props.opacity, 0, 1, v => { props.opacity = v; }, 0.05)));
  }
  if ("thickness" in props) {
    box.append(field("太さ", numberInput(props.thickness, 1, 40, v => { props.thickness = v; })));
  }

  if (TEXT_PART_TYPES.includes(part.type)) {
    box.append(element("h3", "", "文字効果"));
    box.append(field("縁取りの太さ", numberInput(
      props.textStrokeWidth, 0, 12, v => { props.textStrokeWidth = v; }, 0.5
    )));
    box.append(field("縁取りの色", colorInput(props.textStrokeColor, v => {
      props.textStrokeColor = v;
    })));
    const gradientRow = element("div", "act-editor__row");
    gradientRow.append(
      field("グラデーション文字", checkInput(props.gradientText, v => { props.gradientText = v; })),
      field("斜体", checkInput(props.italic, v => { props.italic = v; }))
    );
    box.append(gradientRow);
    box.append(field("グラデーション終了色", colorInput(props.gradientColor, v => {
      props.gradientColor = v;
    })));
    box.append(field("書字方向", selectInput(props.writingMode, WRITING_MODES, v => {
      props.writingMode = v;
    })));
    box.append(field("字間px", numberInput(
      props.letterSpacing, -2, 60, v => { props.letterSpacing = v; }, 0.5
    )));
    box.append(field("1文字ずつ表示", checkInput(props.typewriter, v => { props.typewriter = v; })));
    box.append(field("速度：1文字あたりms（小さいほど速い）", numberInput(
      props.typeCharMs, 10, 500, v => { props.typeCharMs = v; }, 10
    )));
    box.append(field("文字アニメーション", selectInput(props.textAnim, TEXT_ANIM_KINDS, v => {
      props.textAnim = v;
    })));
    box.append(field("文字アニメ速度：1文字あたりms", numberInput(
      props.textAnimCharMs, 10, 500, v => { props.textAnimCharMs = v; }, 10
    )));
  }

  box.append(element("h3", "", "枠・影・発光"));
  box.append(field("枠スタイル", selectInput(props.frameStyle, FRAME_STYLES, v => { props.frameStyle = v; })));
  box.append(field("枠の色", colorInput(props.frameColor, v => { props.frameColor = v; })));
  box.append(field("影のぼかし（box-shadow）", numberInput(props.shadowBlur, 0, 60, v => { props.shadowBlur = v; })));
  box.append(field("影の色", colorInput(props.shadowColor, v => { props.shadowColor = v; })));
  if (["title", "text", "badge", "quote"].includes(part.type)) {
    box.append(field("文字の発光（text-shadow）", numberInput(props.glow, 0, 40, v => { props.glow = v; })));
  }
  if (["title", "text", "badge", "quote", "cast"].includes(part.type)) {
    box.append(field("変数が空なら非表示", checkInput(props.hideIfEmpty, v => { props.hideIfEmpty = v; })));
  }

  box.append(element("h3", "", "マスク・変形・合成"));
  box.append(field("マスク／クリップ", selectInput(props.clip, CLIP_STYLES, v => {
    props.clip = v;
  })));
  box.append(field("回転（度）", numberInput(props.rotation, -180, 180, v => {
    props.rotation = v;
  })));
  const skewRow = element("div", "act-editor__row");
  skewRow.append(
    field("傾斜X（度）", numberInput(props.skewX, -45, 45, v => { props.skewX = v; })),
    field("傾斜Y（度）", numberInput(props.skewY, -45, 45, v => { props.skewY = v; }))
  );
  box.append(skewRow);
  box.append(field("ブレンドモード", selectInput(props.blendMode, BLEND_MODES, v => {
    props.blendMode = v;
  })));
  box.append(field("ぼかし（filter）", numberInput(props.filterBlur, 0, 40, v => {
    props.filterBlur = v;
  }, 0.5)));
  const filterRow = element("div", "act-editor__row");
  filterRow.append(
    field("明るさ", numberInput(props.brightness, 0, 3, v => { props.brightness = v; }, 0.05)),
    field("彩度", numberInput(props.saturate, 0, 3, v => { props.saturate = v; }, 0.05))
  );
  box.append(filterRow);

  box.append(element("h3", "", "出現アニメーション"));
  box.append(field("種類", selectInput(
    part.animation.kind, ANIMATION_KINDS.map(kind => [kind, kind]),
    v => { part.animation.kind = v; }
  )));
  const animationRow = element("div", "act-editor__row");
  animationRow.append(
    field("遅延ms", numberInput(part.animation.delayMs, 0, 10000, v => { part.animation.delayMs = v; }, 50)),
    field("時間ms", numberInput(part.animation.durationMs, 0, 5000, v => { part.animation.durationMs = v; }, 50))
  );
  box.append(animationRow);
  box.append(field("イージング", selectInput(
    part.animation.easing, ANIMATION_EASINGS.map(easing => [easing, easing]),
    v => { part.animation.easing = v; }
  )));

  box.append(element("h3", "", "動き続けるアニメーション"));
  box.append(field("種類", selectInput(part.motion.kind, MOTION_KINDS, v => {
    part.motion.kind = v;
  })));
  box.append(field("振幅px（拡大縮小では強さ）", numberInput(
    part.motion.amplitude, 0, 200, v => { part.motion.amplitude = v; }
  )));
  const motionRow = element("div", "act-editor__row");
  motionRow.append(
    field("周期ms", numberInput(part.motion.periodMs, 300, 30000, v => {
      part.motion.periodMs = v;
    }, 250)),
    field("位相（度）", numberInput(part.motion.phaseDeg, -360, 360, v => {
      part.motion.phaseDeg = v;
    }, 15))
  );
  box.append(motionRow);

  const ops = element("div", "act-editor__ops");
  const opButton = (label, handler) => {
    const button = element("button", "", label);
    button.type = "button";
    button.addEventListener("click", handler);
    return button;
  };
  ops.append(
    opButton("複製", duplicateSelected),
    opButton("削除", deleteSelected),
    opButton("前面へ", () => moveSelectedZ(1)),
    opButton("背面へ", () => moveSelectedZ(-1))
  );
  box.append(ops);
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

// ---- Cast slots --------------------------------------------------------------

function castSlotFromRow(row) {
  const styles = [1, 2, 3]
    .map(index => {
      const name = String(row[`style_${index}`] || "").trim();
      const mark = String(row[`style_${index}_mark`] || "").trim();
      return name ? `${name}${mark}` : "";
    })
    .filter(Boolean)
    .join(" / ");
  return normalizeCastSlot({
    publicId: row.public_id || "",
    name: row.character_name || "",
    title: row.handle || "",
    player: row.player_name || "",
    style: styles,
    imageUrl: row.image_url || ""
  });
}

async function loadPublicCasts() {
  castFetchState = "loading";
  renderCastStatus();
  try {
    const { data, error } = await supabase
      .from("characters")
      .select("public_id, player_name, character_name, handle, style_1, style_1_mark, style_2, style_2_mark, style_3, style_3_mark, image_url")
      .eq("visibility", "public")
      .order("updated_at", { ascending: false })
      .limit(1000);
    if (error) throw error;
    publicCasts = (data || []).map(castSlotFromRow).filter(Boolean);
    castFetchState = "ready";
  } catch (error) {
    console.warn("公開キャストの取得に失敗しました。", error);
    publicCasts = [];
    castFetchState = "failed";
  }
  renderCastStatus();
  renderCastSlots();
}

function renderCastStatus() {
  const node = $("act-cast-status");
  if (castFetchState === "loading") {
    node.textContent = "公開キャストを読み込み中…（それまではサンプル／手入力で編集できます）";
  } else if (castFetchState === "ready") {
    node.textContent = `公開キャスト ${publicCasts.length}件を取得しました。右の「キャスト枠の割り当て」からCAST1〜6へ割り当てられます。`;
  } else {
    node.textContent = "公開キャストを取得できませんでした。サンプル／手入力で編集できます（再取得ボタンで再試行）。";
  }
}

function renderCastSlots() {
  const box = $("act-cast-slots");
  box.replaceChildren();
  for (let index = 0; index < MAX_CAST_SLOTS; index += 1) {
    const cast = state.casts[index];
    const wrap = element("div", "act-editor__slot");
    wrap.append(element(
      "label", "",
      `CAST${index + 1}${cast ? `：${cast.name}` : "（未登録）"}`
    ));
    const select = element("select");
    const emptyOption = element("option", "", "未割り当て");
    emptyOption.value = "";
    select.append(emptyOption);
    publicCasts.forEach((candidate, candidateIndex) => {
      const option = element(
        "option", "",
        `${candidate.name}${candidate.title ? `（${candidate.title}）` : ""}`
      );
      option.value = String(candidateIndex);
      if (cast?.publicId && candidate.publicId === cast.publicId) option.selected = true;
      select.append(option);
    });
    select.disabled = castFetchState !== "ready";
    select.addEventListener("change", () => commit(() => {
      state.casts[index] = select.value === ""
        ? null
        : { ...publicCasts[Number(select.value)] };
    }));
    wrap.append(select);

    const details = element("details");
    details.append(element("summary", "", "手入力で編集"));
    const manualField = (label, key) => field(label, textInput(cast?.[key] || "", value => {
      const current = state.casts[index] || {
        publicId: "", name: "", title: "", player: "", style: "", imageUrl: ""
      };
      state.casts[index] = normalizeCastSlot({ ...current, publicId: "", [key]: value });
    }));
    details.append(
      manualField("名前", "name"),
      manualField("二つ名", "title"),
      manualField("プレイヤー", "player"),
      manualField("スタイル", "style"),
      manualField("画像URL", "imageUrl")
    );
    wrap.append(details);
    box.append(wrap);
  }
}

// ---- Part operations ---------------------------------------------------------

function addPart(type) {
  if (!isCustom()) return;
  const check = canAddPart(layout(), type);
  if (!check.ok) {
    message(check.reason, "warn");
    return;
  }
  pushHistory();
  const offset = 80 + parts().length * 24;
  const part = createPart(type, { x: offset, y: offset });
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
  renderProps();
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

function playPreview() {
  if (!isCustom()) {
    message("プレビューはカスタムモードで再生できます。", "warn");
    return;
  }
  const stage = $("act-stage");
  renderLayout(stage, layout(), context(), { mode: "preview" });
  fitStage();
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  playLayoutPreview(stage, layout(), context(), { reducedMotion });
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

function render() {
  renderTabs();
  renderPalette();
  renderStage();
  renderLayers();
  renderProps();
  renderCastSlots();
  syncUndoButtons();
  const titleInput = $("act-title");
  if (document.activeElement !== titleInput) titleInput.value = state.act.title;
  autosave();
}

$("act-undo").addEventListener("click", undo);
$("act-redo").addEventListener("click", redo);
$("act-play").addEventListener("click", playPreview);
$("act-grid").addEventListener("change", renderStage);
$("act-title").addEventListener("change", event => {
  commit(() => { state.act.title = event.target.value; });
});
$("act-cast-reload").addEventListener("click", loadPublicCasts);
$("act-export").addEventListener("click", () => {
  $("act-json").value = serializeState(state);
  message("JSONを書き出しました。");
});
$("act-import").addEventListener("click", () => importJsonText($("act-json").value));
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
  backgroundMemory.clear();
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
  loadPublicCasts();
}
