// The custom layouts of the generator (docs/ACT_SHOWCASE_SCENES.md section 8.2): the hidden field #showcase-custom-scenes holds
// { frame: layout } as JSON, and publishing / restoring read and write that field only. A frame whose pattern is "custom" gets a
// button that opens the free-layout editor (act-editor.html?embed=1) in a dialog; the two pages talk with postMessage.
// A stored layout is kept as it was written (also one this script cannot read) until the writer replaces it in the editor.
import { normalizeLayout } from "./act-layout-core.js?v=138d70ee";
import { CUSTOM_PATTERN, SCENE_FRAMES, parseSceneSelectionField } from "./act-showcase-scenes.js?v=a4f64116";

export function normalizeCustomScenes(value) {
  const scenes = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return scenes;
  for (const frame of SCENE_FRAMES) {
    const layout = value[frame];
    if (layout && typeof layout === "object" && !Array.isArray(layout)) scenes[frame] = layout;
  }
  return scenes;
}

export function parseCustomScenesField(text) {
  const source = String(text ?? "").trim();
  if (!source) return {};
  try {
    return normalizeCustomScenes(JSON.parse(source));
  } catch {
    return {};
  }
}

export function formatCustomScenesField(value) {
  const scenes = normalizeCustomScenes(value);
  return Object.keys(scenes).length ? JSON.stringify(scenes) : "";
}

// The layout of one frame: { layout } when it can be edited and played, { layout: null, error } when something is stored that
// this script cannot read, { layout: null } when nothing is stored (or it has no parts).
export function readCustomScene(text, frame) {
  const raw = parseCustomScenesField(text)[frame];
  if (!raw) return { layout: null };
  try {
    const layout = normalizeLayout(raw, frame, { allowImage: false });
    return { layout: layout.parts.length ? layout : null };
  } catch (error) {
    return { layout: null, error: error.message };
  }
}

// The field after the editor returned `layout` for `frame`; a layout without parts removes the entry. Throws on an unusable one.
export function fieldWithLayout(text, frame, layout) {
  if (!SCENE_FRAMES.includes(frame)) throw new Error("場面の指定が不正です");
  const normalized = normalizeLayout(layout, frame, { allowImage: false });
  const scenes = parseCustomScenesField(text);
  if (normalized.parts.length) scenes[frame] = normalized;
  else delete scenes[frame];
  return formatCustomScenesField(scenes);
}

export function mountCustomScenes({ host, scenesField, field, win = globalThis.window, doc = host?.ownerDocument } = {}) {
  if (!host || !scenesField || !field || !doc) return null;
  let dialog = null;
  let frame = null;
  let current = "";

  const controls = new Map();
  for (const row of host.querySelectorAll("[data-scene-choice]")) {
    const key = row.dataset.sceneChoice;
    const box = doc.createElement("div");
    box.className = "scene-custom";
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "scene-custom__edit";
    button.textContent = "レイアウトを編集";
    button.addEventListener("click", () => open(key));
    const note = doc.createElement("span");
    note.className = "scene-custom__note";
    box.append(button, note);
    row.append(box);
    controls.set(key, { box, note });
  }

  function refresh() {
    const selection = parseSceneSelectionField(scenesField.value);
    for (const [key, { box, note }] of controls) {
      box.hidden = selection[key] !== CUSTOM_PATTERN;
      const { layout, error } = readCustomScene(field.value, key);
      note.textContent = error ? "読み込めないレイアウトです(再生はA)"
        : layout ? `パーツ ${layout.parts.length}個` : "未作成(このままだとAで再生)";
    }
  }

  // What the editor previews with: the generator answers with the showcase model of what is selected now.
  function previewModel() {
    const detail = {};
    doc.dispatchEvent(new win.CustomEvent("tnx:showcase-preview-model-request", { detail }));
    return detail.model || { casts: [] };
  }

  function close() {
    dialog?.close();
    dialog?.remove();
    dialog = null;
    frame = null;
  }

  function open(key) {
    close();
    current = key;
    dialog = doc.createElement("dialog");
    dialog.className = "scene-editor-dialog";
    dialog.setAttribute("aria-label", "レイアウトの編集");
    // Escape would drop the edit without asking: closing goes through the editor's own button.
    dialog.addEventListener("cancel", event => event.preventDefault());
    frame = doc.createElement("iframe");
    frame.title = "アクト紹介 自由配置エディタ";
    frame.src = "./act-editor.html?embed=1";
    dialog.append(frame);
    doc.body.append(dialog);
    dialog.showModal();
  }

  win.addEventListener("message", event => {
    if (!frame || event.source !== frame.contentWindow || event.origin !== win.location.origin) return;
    const data = event.data || {};
    if (data.type === "act-editor:ready") {
      const { layout, error } = readCustomScene(field.value, current);
      frame.contentWindow.postMessage({ type: "act-editor:open", frame: current, layout, error, model: previewModel() }, win.location.origin);
    } else if (data.type === "act-editor:apply") {
      field.value = fieldWithLayout(field.value, current, data.layout);
      field.dispatchEvent(new win.Event("input", { bubbles: true }));
      close();
    } else if (data.type === "act-editor:close") {
      close();
    }
  });

  for (const input of [scenesField, field]) {
    input.addEventListener("input", refresh);
    input.addEventListener("change", refresh);
  }
  refresh();
  return { refresh };
}
