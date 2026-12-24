// Pure logic of the free-layout ("custom") act showcase pattern, shared by the
// editor (act-editor.html) and, later, the showcase page.
// No DOM access here: validation / normalisation of the layout JSON, variable
// substitution, empty checks and animation keyframes, so the rules can be
// unit-tested in Node (tests/act-layout-core.test.mjs).
// The stored format is described in docs/ACT_SHOWCASE_SCENES.md §8.
//
// Colours: part props store "theme:<PALETTE_KEYS>" (follows the theme, the
// default of new parts) or a fixed "#rrggbb". Drawing turns a theme reference
// into the --act-* custom property (cssColor); no colour value is written here.

import { CUSTOM_PATTERN, SCENE_FRAMES, SCENE_PATTERNS } from "./act-showcase-scenes.js?v=a4f64116";
import { castNumberFromSlot } from "./showcase-cast-number.js?v=944a948e";
import { handoutProse, parsePackedFields } from "./act-showcase-handout-fields.js?v=c3c45f7d";
import { roleForCast } from "./act-showcase-visual-caption.js?v=47f6e034";
import { bootLines } from "./act-showcase-loading-b.js?v=3bee12f5";

export const LAYOUT_VERSION = 1;
export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;
export const MAX_PARTS = 30;
export const MAX_CAST_PARTS = 6;
export const MAX_CAST_SLOTS = 6;
export const HISTORY_LIMIT = 50;
// props.slot of a cast part that follows the PC of the handout-assign scene.
export const PC_SLOT = "pc";

export { SCENE_FRAMES, SCENE_PATTERNS };

// A section mode is "none" (do not show), one of the existing showcase
// patterns for that frame ("a" / "b", plus "c" on the title frame), or
// "custom" (the free layout). The custom layout is kept whatever the mode is.
export function modesForFrame(frame) {
  const presets = (SCENE_PATTERNS[frame] || ["a"]).filter(pattern => pattern !== CUSTOM_PATTERN);
  return ["none", ...presets, CUSTOM_PATTERN];
}

export function isValidMode(frame, mode) {
  return modesForFrame(frame).includes(mode);
}

// The theme colours a part can follow; each is the --act-<key> custom property.
export const PALETTE_KEYS = Object.freeze([
  "cyan", "pink", "gold", "orange", "text", "cream", "bg", "surface"
]);

const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const THEME_PREFIX = "theme:";

// A fixed "#rrggbb" colour.
export function isValidColor(value) {
  return typeof value === "string" && COLOR_PATTERN.test(value);
}

export function themeColor(key) {
  if (!PALETTE_KEYS.includes(key)) throw new TypeError(`themeColor: unknown palette key "${key}"`);
  return `${THEME_PREFIX}${key}`;
}

// The palette key of a theme reference, or "" for anything else.
export function themeColorKey(value) {
  if (typeof value !== "string" || !value.startsWith(THEME_PREFIX)) return "";
  const key = value.slice(THEME_PREFIX.length);
  return PALETTE_KEYS.includes(key) ? key : "";
}

// Keeps a theme reference or a "#rrggbb" colour; anything else falls back (the
// fallback itself must be one of the two).
export function normalizeColor(value, fallback) {
  for (const candidate of [value, fallback]) {
    if (themeColorKey(candidate)) return candidate;
    if (isValidColor(candidate)) return candidate.toLowerCase();
  }
  throw new TypeError("normalizeColor: fallback must be a theme reference or a #RRGGBB colour");
}

// The CSS value to draw a stored colour with.
export function cssColor(value) {
  const key = themeColorKey(value);
  return key ? `var(--act-${key})` : value;
}

// The concrete colour of a stored value, for controls that cannot take var()
// (<input type="color">). `palette` holds the resolved --act-* values.
export function resolveColor(value, palette) {
  const key = themeColorKey(value);
  return key ? palette[key] : value;
}

export function clampNumber(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, number));
}

function enumValue(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function textValue(value, maxLength = 2000) {
  return typeof value === "string" ? value.slice(0, maxLength) : "";
}

// Only http(s) image URLs are kept; anything else (javascript:, data:, a bare
// id) becomes "" so rendering never has to second-guess the scheme.
export function normalizeImageUrl(value) {
  const url = textValue(value, 2048).trim();
  if (!url) return "";
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? url : "";
  } catch {
    return "";
  }
}

// A cast portrait: what the other showcase screens show as well (an image data URL, a bundled asset) besides http(s).
export function normalizePortraitUrl(value) {
  const url = typeof value === "string" ? value.trim() : "";
  return url.startsWith("data:image/") || url.startsWith("./assets/") ? url : normalizeImageUrl(url);
}

export const ALIGNS = Object.freeze(["left", "center", "right"]);
export const FONT_WEIGHTS = Object.freeze([400, 700, 800, 900]);
// props.font of a text part: stored only when it is not the default.
export const FONT_KINDS = Object.freeze([["gothic", "ゴシック"], ["serif", "明朝"]]);
// props.look of an assign-reveal block: stored only when it is not the default.
export const ASSIGN_LOOKS = Object.freeze([["standard", "標準"], ["cinema", "映画風"]]);
export const DECORATION_SHAPES = Object.freeze(["bar", "line", "frame"]);
export const IMAGE_FITS = Object.freeze(["cover", "contain"]);
export const FRAME_STYLES = Object.freeze([
  ["none", "なし"],
  ["solid", "実線"],
  ["neon", "ネオン発光"],
  ["double", "二重枠"],
  ["corner", "角だけ枠"]
]);
export const CAST_PATTERNS = Object.freeze([
  ["card", "四角カード"],
  ["image-large", "画像大"],
  ["image-small", "画像小"],
  ["circle", "丸アイコン"],
  ["banner", "横長バナー"],
  ["name-only", "名前だけ"]
]);
export const CAST_PATTERN_SIZES = Object.freeze({
  "card": [300, 420],
  "image-large": [300, 460],
  "image-small": [460, 180],
  "circle": [280, 360],
  "banner": [620, 170],
  "name-only": [420, 150]
});
export const IMAGE_SHAPES = Object.freeze([
  ["square", "四角"],
  ["rounded", "角丸"],
  ["circle", "丸"]
]);
export const EFFECT_KINDS = Object.freeze([
  ["neon-frame", "ネオン枠"],
  ["glitch", "グリッチ帯"],
  ["scanline", "走査線"],
  ["grid", "発光グリッド"],
  ["stripes", "斜めストライプ"],
  ["sparkle", "粒子／スパークル"],
  ["vignette", "ヴィネット"],
  ["ring", "同心円リング"]
]);
export const ANIMATION_KINDS = Object.freeze([
  "none", "fade", "slide-left", "slide-right", "slide-up", "slide-down", "zoom", "glitch"
]);
export const ANIMATION_EASINGS = Object.freeze(["ease-out", "ease-in-out", "linear"]);

// Canvas background kinds. "color" is the original form ({ kind, value });
// "gradient" adds from/to/angle and "image" adds imageUrl/blur/overlay
// (value stays as the colour under the image). An image background is an
// arbitrary typed URL like an image part, so allowImage: false rejects it.
export const BACKGROUND_KINDS = Object.freeze([
  ["color", "単色"],
  ["gradient", "グラデーション"],
  ["image", "画像"]
]);
// Mask/clip applied to every part (props.clip).
export const CLIP_STYLES = Object.freeze([
  ["none", "なし"],
  ["diagonal", "斜めカット"],
  ["circle", "丸／楕円"],
  ["hexagon", "六角形"],
  ["corner-cut", "角カット"],
  ["fade-bottom", "下へフェード"],
  ["fade-right", "右へフェード"]
]);
// Geometry of a shape part (props.shape), drawn with clip-path.
export const SHAPE_KINDS = Object.freeze([
  ["triangle", "三角形"],
  ["parallelogram", "平行四辺形"],
  ["arrow", "矢印"],
  ["star", "星"],
  ["hexagon", "六角形"],
  ["rectangle", "四角形"]
]);
// Safe mix-blend-mode values (props.blendMode).
export const BLEND_MODES = Object.freeze([
  ["normal", "通常"],
  ["screen", "スクリーン"],
  ["multiply", "乗算"],
  ["overlay", "オーバーレイ"],
  ["lighten", "比較（明）"],
  ["darken", "比較（暗）"],
  ["soft-light", "ソフトライト"],
  ["hard-light", "ハードライト"],
  ["difference", "差の絶対値"]
]);
// Looping motion of an effect part (props.loop), separate from the entrance
// animation; stopped under prefers-reduced-motion in the CSS.
export const LOOP_KINDS = Object.freeze([
  ["none", "なし"],
  ["scan-flow", "走査帯が流れる"],
  ["sparkle-drift", "粒子が漂う"],
  ["neon-flicker", "ネオン明滅"],
  ["pulse", "脈動"],
  ["sheen", "光が横切る"]
]);
export const WRITING_MODES = Object.freeze([
  ["horizontal", "横組み"],
  ["vertical", "縦組み"]
]);
// Continuous part motion after the entrance (part.motion). Amplitude is px
// for the translations; pulse-scale reads it as a percentage-ish amount
// (12 -> scale 1.06 at the peak). Phase shifts where in the cycle it starts.
export const MOTION_KINDS = Object.freeze([
  ["none", "なし"],
  ["float", "漂う（上下）"],
  ["sway-x", "左右に往復"],
  ["sway-y", "上下に往復"],
  ["orbit", "円運動"],
  ["pulse-scale", "拡大縮小を繰り返す"],
  ["spin", "回転し続ける"]
]);
// Per-character text animation (props.textAnim). "none" keeps the older
// typewriter switch; any other value takes its place.
export const TEXT_ANIM_KINDS = Object.freeze([
  ["none", "なし（1文字ずつ表示の設定に従う）"],
  ["scramble", "スクランブル"],
  ["stagger-bounce", "1文字ずつ跳ねる"],
  ["stagger-slide", "1文字ずつスライド"],
  ["converge", "字間が締まる"]
]);
// How a custom scene enters (canvas.transition), played over the canvas.
export const TRANSITION_KINDS = Object.freeze([
  ["none", "なし"],
  ["diagonal-wipe", "斜めワイプ"],
  ["glitch", "グリッチ遷移"],
  ["flash", "フラッシュ"],
  ["fade-black", "黒フェード"]
]);
// Part types that carry the text-effect props.
export const TEXT_PART_TYPES = Object.freeze(["title", "text", "badge", "quote"]);

const frameStyleValues = FRAME_STYLES.map(([value]) => value);
const castPatternValues = CAST_PATTERNS.map(([value]) => value);
const imageShapeValues = IMAGE_SHAPES.map(([value]) => value);
const effectKindValues = EFFECT_KINDS.map(([value]) => value);
const clipValues = CLIP_STYLES.map(([value]) => value);
const shapeKindValues = SHAPE_KINDS.map(([value]) => value);
const blendModeValues = BLEND_MODES.map(([value]) => value);
const loopKindValues = LOOP_KINDS.map(([value]) => value);
const writingModeValues = WRITING_MODES.map(([value]) => value);
const motionKindValues = MOTION_KINDS.map(([value]) => value);
const textAnimKindValues = TEXT_ANIM_KINDS.map(([value]) => value);
const transitionKindValues = TRANSITION_KINDS.map(([value]) => value);

// Props every part carries: hide-when-empty, frame style, neon shadow, glow,
// mask/clip, rotation/skew and blend/filter.
function commonProps() {
  return {
    hideIfEmpty: true,
    frameStyle: "none",
    frameColor: themeColor("cyan"),
    shadowBlur: 0,
    shadowColor: themeColor("cyan"),
    glow: 0,
    clip: "none",
    rotation: 0,
    skewX: 0,
    skewY: 0,
    blendMode: "normal",
    filterBlur: 0,
    brightness: 1,
    saturate: 1
  };
}

// Text-effect props of title/text/badge/quote (tilt is rotation above).
function textEffectProps() {
  return {
    textStrokeWidth: 0,
    textStrokeColor: themeColor("bg"),
    gradientText: false,
    gradientColor: themeColor("pink"),
    writingMode: "horizontal",
    letterSpacing: 0,
    italic: false,
    typewriter: false,
    typeCharMs: 60,
    typeMaxMs: 30000,
    cursor: false,
    textAnim: "none",
    textAnimCharMs: 60
  };
}

// Part type definitions: label, minimum size, default size and default props.
export const PART_TYPES = Object.freeze({
  title: {
    label: "タイトル",
    min: [120, 40],
    size: [640, 90],
    defaults: () => ({
      text: "新しいタイトル", color: themeColor("cyan"), fontSize: 48, fontWeight: 800, align: "left",
      ...textEffectProps()
    })
  },
  text: {
    label: "本文",
    min: [120, 40],
    size: [560, 150],
    defaults: () => ({
      text: "あらすじをここに書く。", color: themeColor("text"), fontSize: 24, lineHeight: 1.6, align: "left",
      ...textEffectProps()
    })
  },
  cast: {
    label: "キャスト枠",
    min: [120, 60],
    size: [300, 420],
    defaults: () => ({
      slot: 1, pattern: "card", imageShape: "rounded", accentColor: themeColor("gold"),
      showName: true, showTitle: true, showStyle: true, showPlayer: false
    })
  },
  image: {
    label: "画像",
    min: [100, 80],
    size: [420, 300],
    defaults: () => ({ imageUrl: "", fit: "cover", radius: 12 })
  },
  decoration: {
    label: "装飾",
    min: [40, 8],
    size: [520, 24],
    defaults: () => ({ shape: "bar", color: themeColor("cyan"), opacity: 0.9, thickness: 6 })
  },
  badge: {
    label: "バッジ",
    min: [90, 36],
    size: [220, 56],
    defaults: () => ({
      text: "ACT 03", color: themeColor("bg"), backgroundColor: themeColor("gold"), fontSize: 24,
      ...textEffectProps()
    })
  },
  quote: {
    label: "台詞・引用",
    min: [180, 70],
    size: [620, 150],
    defaults: () => ({
      text: "「台詞をここに」", speaker: "話者", color: themeColor("text"), fontSize: 36,
      ...textEffectProps()
    })
  },
  shape: {
    label: "図形",
    min: [1, 1],
    size: [240, 240],
    defaults: () => ({ shape: "triangle", color: themeColor("cyan"), opacity: 0.9 })
  },
  effect: {
    label: "演出枠",
    min: [100, 60],
    size: [560, 320],
    defaults: () => ({
      kind: "neon-frame", color: themeColor("pink"), opacity: 0.85,
      loop: "none", loopDurationMs: 4000
    })
  },
  // A ready-made piece of a scene: props.kind says which (BLOCK_KINDS). It draws itself to fit its own box.
  block: {
    label: "演出ブロック",
    min: [320, 320],
    size: [480, 600],
    // each kind has its own props
    defaults: kind => (kind === "boot-log"
      ? { kind, lines: "", durationMs: 2400, color: themeColor("cyan"), barColor: themeColor("pink") }
      : kind === "cast-lineup"
      ? { kind, look: "card", accentColor: themeColor("gold"), showName: true, showStyle: true, showPlayer: false, staggerMs: 200 }
      : { kind: "assign-reveal", slot: PC_SLOT, accentColor: themeColor("gold"), searchMs: 1000, showStyleCards: true, showPlayer: false })
  }
});

export const BLOCK_KINDS = Object.freeze([["assign-reveal", "割り当て公開"], ["cast-lineup", "キャスト一覧"], ["boot-log", "起動ログ"]]);
export const LINEUP_LOOKS = Object.freeze([["card", "カード"], ["circle", "丸い肖像"], ["cinema", "映画風"], ["poster", "ポスター"]]);
export const LINEUP_ENTER_MS = 500;

// The lines a boot-log block types: its own (a line with an empty variable is left out), or the facts of the act as
// pattern B logs them.
export function bootLogLines(part, context) {
  if (part.props.lines.trim()) {
    return part.props.lines.split(/\r?\n/).map(line => resolveVars(line, context)).filter(line => !line.empty).map(line => line.text);
  }
  return context?.boot || bootLines({
    actName: context?.act?.title,
    rulerName: context?.act?.ruler,
    casts: (context?.casts || []).filter(Boolean).map(cast => ({ fullName: cast.title ? `“${cast.title}” ${cast.name}` : cast.name }))
  });
}

// The casts a cast-lineup block shows: the assigned ones of CAST1..6, in order.
export const lineupCasts = context => (context?.casts || []).filter(Boolean);

// The number of columns that gives each of `count` portraits (about 3:4) the most room in a w x h box.
export function lineupColumns(count, w, h) {
  let best = 1;
  let room = 0;
  for (let columns = 1; columns <= count; columns += 1) {
    const size = Math.min(w / columns, (h / Math.ceil(count / columns)) * 0.75);
    if (size >= room) [best, room] = [columns, size];
  }
  return best;
}

// The steps of the assign-reveal block, in ms (searching → match found → name → the style cards turn).
export const ASSIGN_TIMING = Object.freeze({ found: 600, cardsAfter: 700, cardGap: 250, cardTurn: 600 });

export const PART_TYPE_NAMES = Object.freeze(Object.keys(PART_TYPES));

let idCounter = 0;
export function newPartId() {
  idCounter += 1;
  return `p_${idCounter}_${Math.random().toString(36).slice(2, 7)}`;
}

// Scene camera: the whole canvas moves from the "from" framing to the "to"
// framing over durationMs (zoom = scale, pan = x/y px, tilt = rotate deg),
// with an optional decaying shake (px). The defaults do not move.
export function defaultCamera() {
  return {
    fromScale: 1, toScale: 1, fromX: 0, fromY: 0, toX: 0, toY: 0,
    fromRotate: 0, toRotate: 0, shake: 0,
    delayMs: 0, durationMs: 6000, easing: "ease-in-out"
  };
}

export function normalizeCamera(raw) {
  const camera = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const defaults = defaultCamera();
  const scale = key => clampNumber(camera[key] ?? defaults[key], 0.5, 2.5);
  const pan = key => clampNumber(camera[key] ?? defaults[key], -640, 640);
  const tilt = key => clampNumber(camera[key] ?? defaults[key], -15, 15);
  return {
    fromScale: scale("fromScale"), toScale: scale("toScale"),
    fromX: pan("fromX"), fromY: pan("fromY"), toX: pan("toX"), toY: pan("toY"),
    fromRotate: tilt("fromRotate"), toRotate: tilt("toRotate"),
    shake: clampNumber(camera.shake ?? defaults.shake, 0, 40),
    delayMs: clampNumber(camera.delayMs ?? defaults.delayMs, 0, 10000),
    durationMs: clampNumber(camera.durationMs ?? defaults.durationMs, 0, 30000),
    easing: enumValue(camera.easing, ANIMATION_EASINGS, defaults.easing)
  };
}

export function cameraIsStill(camera) {
  const c = normalizeCamera(camera);
  return c.fromScale === c.toScale && c.fromX === c.toX && c.fromY === c.toY
    && c.fromRotate === c.toRotate && !c.shake;
}

export function defaultTransition() {
  return { kind: "none", durationMs: 700, color: themeColor("bg") };
}

export function normalizeTransition(raw) {
  const transition = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const defaults = defaultTransition();
  return {
    kind: enumValue(transition.kind, transitionKindValues, defaults.kind),
    durationMs: clampNumber(transition.durationMs ?? defaults.durationMs, 0, 5000),
    color: normalizeColor(transition.color, defaults.color)
  };
}

export function defaultPartMotion() {
  return { kind: "none", amplitude: 12, periodMs: 4000, phaseDeg: 0 };
}

export function normalizePartMotion(raw) {
  const motion = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const defaults = defaultPartMotion();
  return {
    kind: enumValue(motion.kind, motionKindValues, defaults.kind),
    amplitude: clampNumber(motion.amplitude ?? defaults.amplitude, 0, 200),
    periodMs: clampNumber(motion.periodMs ?? defaults.periodMs, 300, 30000),
    phaseDeg: clampNumber(motion.phaseDeg ?? defaults.phaseDeg, -360, 360)
  };
}

export function createPart(type, { x = 80, y = 80, props = {}, animation = {}, motion = {}, id } = {}) {
  const definition = PART_TYPES[type];
  if (!definition) throw new Error(`未知のパーツ種別: ${type}`);
  return {
    id: id || newPartId(),
    type,
    x,
    y,
    w: definition.size[0],
    h: definition.size[1],
    z: 0,
    visible: true,
    props: { ...commonProps(), ...definition.defaults(props.kind), ...props },
    animation: { kind: "fade", delayMs: 0, durationMs: 600, easing: "ease-out", ...animation },
    motion: { ...defaultPartMotion(), ...motion }
  };
}

export function createLayout(parts) {
  parts.forEach((part, index) => { part.z = index + 1; });
  return {
    version: LAYOUT_VERSION,
    canvas: {
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      background: { kind: "color", value: themeColor("bg") },
      camera: defaultCamera(),
      transition: defaultTransition()
    },
    parts
  };
}

// ---- Cast slots / variable context ---------------------------------------

// One CAST1..6 slot: a public cast assigned from the archive, or hand-typed
// values. `title` is the handle (二つ名). null means the slot is empty.
export function normalizeCastSlot(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const slot = {
    publicId: textValue(raw.publicId, 128),
    name: textValue(raw.name, 200),
    title: textValue(raw.title, 200),
    player: textValue(raw.player, 200),
    style: textValue(raw.style, 200),
    imageUrl: normalizeImageUrl(raw.imageUrl)
  };
  return slot.name || slot.title || slot.player || slot.style || slot.imageUrl ? slot : null;
}

export function emptyCastSlots() {
  return Array.from({ length: MAX_CAST_SLOTS }, () => null);
}

// Sample slots so the editor previews sensibly before/without the public
// cast fetch. Clearly labelled as samples; assigning a real cast replaces it.
export function sampleCastSlots() {
  const slots = emptyCastSlots();
  slots[0] = {
    publicId: "", name: "サンプルキャスト1", title: "sample-one",
    player: "サンプルPL", style: "カタナ◎ / フェイト", imageUrl: ""
  };
  slots[1] = {
    publicId: "", name: "サンプルキャスト2", title: "sample-two",
    player: "サンプルPL", style: "カブト◎ / アヤカシ●", imageUrl: ""
  };
  return slots;
}

const CAST_NUMBERS = Array.from({ length: MAX_CAST_SLOTS }, (_, index) => index + 1);
const CAST_KEYS = ["name", "title", "player", "style"];

const COMMON_VARIABLES = Object.freeze([
  "{{act.title}}",
  "{{act.ruler}}",
  "{{act.writer}}",
  ...CAST_NUMBERS.flatMap(slot => CAST_KEYS.map(key => `{{cast${slot}.${key}}}`))
]);

// The variables each scene frame can use. pc.* is the PC whose handout and
// assignment are on screen (one layout, repeated for every PC).
export const FRAME_VARIABLES = Object.freeze(Object.fromEntries(SCENE_FRAMES.map(frame => {
  const own = {
    trailer: ["{{act.trailerTitle}}", "{{act.trailer}}"],
    "handout-assign": ["number", ...CAST_KEYS, "handout", "role", "handoutTitle", "handoutText", "recommendStyle", "connection", "suit", "ps"]
      .map(key => `{{pc.${key}}}`)
  }[frame] || [];
  return [frame, Object.freeze([...COMMON_VARIABLES, ...own])];
})));

const KNOWN_VARIABLES = new Set(Object.values(FRAME_VARIABLES).flat());

// The editor prototype's click-to-insert list.
export const VARIABLES = Object.freeze(COMMON_VARIABLES.filter(
  variable => variable !== "{{act.ruler}}" && variable !== "{{act.writer}}"
));

const VARIABLE_PATTERN = /\{\{\s*(act|pc|cast([1-6]))\.([a-zA-Z]+)\s*\}\}/g;

// Substitutes the variables from the context { act, casts, pc, frame }. A known
// variable with no value becomes "" and flags `empty` (drives hideIfEmpty).
// Unknown variables, and with context.frame those the frame cannot use, are
// left as written. The result is plain text: set it with textContent only.
export function resolveVars(text, context) {
  let empty = false;
  const missing = [];
  const allowed = context?.frame ? new Set(FRAME_VARIABLES[context.frame]) : KNOWN_VARIABLES;
  const resolved = String(text ?? "").replace(VARIABLE_PATTERN, (match, who, slotNumber, key) => {
    if (!allowed.has(`{{${who}.${key}}}`)) return match;
    const source = slotNumber ? context?.casts?.[Number(slotNumber) - 1] : context?.[who];
    const value = source ? source[key] : undefined;
    if (value === undefined || value === null || value === "") {
      empty = true;
      missing.push(match);
      return "";
    }
    return String(value);
  });
  return { text: resolved, empty, missing };
}

// A published cast (js/act-showcase-page.js createShowcaseModel) as a cast
// slot. fullName is “二つ名” 名前; PLAYER is one of the meta rows.
function castSlotFromShowcase(cast) {
  const fullName = String(cast?.fullName ?? "").trim();
  const [, title = "", name = fullName] = fullName.match(/^“([^”]*)”\s*(.*)$/s) || [];
  const player = (Array.isArray(cast?.meta) ? cast.meta : []).find(item => item?.label === "PLAYER")?.value;
  const slot = normalizeCastSlot({
    name,
    title,
    player: player === "—" ? "" : player,
    style: (Array.isArray(cast?.styles) ? cast.styles : []).map(item => item?.label).filter(Boolean).join(" / ")
  });
  const imageUrl = normalizePortraitUrl(cast?.imageUrl);
  if (!slot && !imageUrl) return null;
  return { publicId: "", name: "", title: "", player: "", style: "", ...slot, imageUrl };
}

// The context of one frame, from the showcase model. castN is the Nth cast in
// appearance order; pcIndex (0-based) picks the PC of a handout-assign scene.
export function createVariableContext(model, { frame, pcIndex } = {}) {
  const casts = Array.isArray(model?.casts) ? model.casts : [];
  const slots = emptyCastSlots().map((_, index) => castSlotFromShowcase(casts[index]));
  const cast = Number.isInteger(pcIndex) ? casts[pcIndex] : undefined;
  return {
    frame,
    act: {
      title: textValue(model?.actName, 500),
      ruler: textValue(model?.rulerName, 200),
      writer: textValue(model?.scenarioWriterName, 200),
      trailerTitle: textValue(model?.trailerTitle, 500),
      trailer: textValue(model?.trailer, 20000)
    },
    casts: slots,
    boot: bootLines(model),
    pc: cast ? {
      ...slots[pcIndex],
      number: String(castNumberFromSlot(cast.slot, pcIndex)),
      role: textValue(roleForCast(cast), 200),
      ...handoutValues(cast.handout)
    } : null
  };
}

// The handout as the {{pc.*}} variables: the whole text, the text without its field lines, and the fields written in it.
export function handoutValues(handout) {
  const body = textValue(handout?.body, 20000).trim();
  const fields = new Map();
  for (const line of body.split(/\r?\n/)) {
    for (const field of parsePackedFields(line)) if (!fields.has(field.key)) fields.set(field.key, field.value);
  }
  return {
    handout: body,
    handoutTitle: textValue(handout?.title, 500).trim(),
    handoutText: handoutProse(body),
    recommendStyle: fields.get("style") || "",
    connection: fields.get("connection") || "",
    suit: fields.get("suit") || "",
    ps: fields.get("ps") || ""
  };
}

// Whether a part waits for the button (the second step of the handout-assign frame).
export const partPhase = part => (part.phase === 2 ? 2 : 1);

// How long a block's own animation takes, from the end of its entrance delay.
export function blockDurationMs(part, context) {
  if (part.type !== "block") return 0;
  if (part.props.kind === "boot-log") return part.props.durationMs;
  if (part.props.kind === "cast-lineup") {
    const count = lineupCasts(context).length;
    return count ? (count - 1) * part.props.staggerMs + LINEUP_ENTER_MS : 0;
  }
  const cards = part.props.showStyleCards
    ? String(castForSlot(part.props.slot, context)?.style || "").split(" / ").filter(Boolean).length
    : 0;
  const reveal = part.props.searchMs + ASSIGN_TIMING.found;
  return cards ? reveal + ASSIGN_TIMING.cardsAfter + (cards - 1) * ASSIGN_TIMING.cardGap + ASSIGN_TIMING.cardTurn : reveal;
}

// The cast a cast part shows: CAST1..6, or the current PC ("pc").
export function castForSlot(slot, context) {
  return (slot === PC_SLOT ? context?.pc : context?.casts?.[slot - 1]) || null;
}

// Whether a part has nothing to show in this context (an unassigned cast
// slot, or text whose variables resolved empty).
export function partIsEmpty(part, context) {
  if (part.type === "block" && part.props.kind === "boot-log") return !bootLogLines(part, context).length;
  if (part.type === "block" && part.props.kind === "cast-lineup") return !lineupCasts(context).length;
  if (part.type === "cast" || part.type === "block") return !castForSlot(part.props.slot, context);
  if (["title", "text", "badge", "quote"].includes(part.type)) {
    if (resolveVars(part.props.text || "", context).empty) return true;
    if (part.type === "quote" && part.props.speaker) {
      return resolveVars(part.props.speaker, context).empty;
    }
  }
  return false;
}

// ---- Normalisation / validation ------------------------------------------

function normalizeProps(type, rawProps) {
  const definition = PART_TYPES[type];
  const defaults = { ...commonProps(), ...definition.defaults(rawProps?.kind) };
  const raw = rawProps && typeof rawProps === "object" && !Array.isArray(rawProps) ? rawProps : {};
  const props = { ...defaults };

  props.hideIfEmpty = raw.hideIfEmpty !== false;
  props.frameStyle = enumValue(raw.frameStyle, frameStyleValues, defaults.frameStyle);
  props.frameColor = normalizeColor(raw.frameColor, defaults.frameColor);
  props.shadowBlur = clampNumber(raw.shadowBlur ?? defaults.shadowBlur, 0, 60);
  props.shadowColor = normalizeColor(raw.shadowColor, defaults.shadowColor);
  props.glow = clampNumber(raw.glow ?? defaults.glow, 0, 40);
  props.clip = enumValue(raw.clip, clipValues, defaults.clip);
  props.rotation = clampNumber(raw.rotation ?? defaults.rotation, -180, 180);
  props.skewX = clampNumber(raw.skewX ?? defaults.skewX, -45, 45);
  props.skewY = clampNumber(raw.skewY ?? defaults.skewY, -45, 45);
  props.blendMode = enumValue(raw.blendMode, blendModeValues, defaults.blendMode);
  props.filterBlur = clampNumber(raw.filterBlur ?? defaults.filterBlur, 0, 40);
  props.brightness = clampNumber(raw.brightness ?? defaults.brightness, 0, 3);
  props.saturate = clampNumber(raw.saturate ?? defaults.saturate, 0, 3);

  if ("text" in defaults) props.text = textValue(raw.text ?? defaults.text);
  if ("color" in defaults) props.color = normalizeColor(raw.color, defaults.color);
  if ("backgroundColor" in defaults) {
    props.backgroundColor = normalizeColor(raw.backgroundColor, defaults.backgroundColor);
  }
  if ("fontSize" in defaults) {
    props.fontSize = clampNumber(raw.fontSize ?? defaults.fontSize, 10, 160);
  }
  if ("fontWeight" in defaults) {
    props.fontWeight = FONT_WEIGHTS.includes(Number(raw.fontWeight))
      ? Number(raw.fontWeight)
      : defaults.fontWeight;
  }
  if ("fontSize" in defaults && raw.font === "serif") props.font = "serif";
  if ("align" in defaults) props.align = enumValue(raw.align, ALIGNS, defaults.align);
  if ("lineHeight" in defaults) {
    props.lineHeight = clampNumber(raw.lineHeight ?? defaults.lineHeight, 1, 3);
  }
  if ("opacity" in defaults) props.opacity = clampNumber(raw.opacity ?? defaults.opacity, 0, 1);
  if ("thickness" in defaults) {
    props.thickness = clampNumber(raw.thickness ?? defaults.thickness, 1, 40);
  }

  if (type === "cast") {
    props.slot = raw.slot === PC_SLOT
      ? PC_SLOT
      : Math.round(clampNumber(raw.slot ?? defaults.slot, 1, MAX_CAST_SLOTS));
    props.pattern = enumValue(raw.pattern, castPatternValues, defaults.pattern);
    props.imageShape = enumValue(raw.imageShape, imageShapeValues, defaults.imageShape);
    props.accentColor = normalizeColor(raw.accentColor, defaults.accentColor);
    for (const key of ["showName", "showTitle", "showStyle", "showPlayer"]) {
      props[key] = raw[key] === undefined ? defaults[key] : raw[key] === true;
    }
  }
  if (type === "image") {
    // The prototype stored imageId; accept it when it is actually a URL.
    props.imageUrl = normalizeImageUrl(raw.imageUrl ?? raw.imageId ?? "");
    props.fit = enumValue(raw.fit, IMAGE_FITS, defaults.fit);
    props.radius = clampNumber(raw.radius ?? defaults.radius, 0, 80);
  }
  if (type === "decoration") {
    props.shape = enumValue(raw.shape, DECORATION_SHAPES, defaults.shape);
  }
  if (type === "shape") {
    props.shape = enumValue(raw.shape, shapeKindValues, defaults.shape);
  }
  if (type === "block") {
    // an unknown block (from a newer version) must not be drawn as another one: the frame falls back to pattern A
    if (raw.kind !== undefined && !BLOCK_KINDS.some(([kind]) => kind === raw.kind)) throw new Error(`未知の演出ブロック: ${raw.kind}`);
    props.kind = defaults.kind;
    if (props.kind !== "boot-log") {
      props.accentColor = normalizeColor(raw.accentColor, defaults.accentColor);
      props.showPlayer = raw.showPlayer === true;
    }
  }
  if (type === "block" && props.kind === "boot-log") {
    props.lines = textValue(raw.lines ?? "", 2000);
    props.durationMs = clampNumber(raw.durationMs ?? defaults.durationMs, 0, 15000);
    props.color = normalizeColor(raw.color, defaults.color);
    props.barColor = normalizeColor(raw.barColor, defaults.barColor);
  }
  if (type === "block" && props.kind === "cast-lineup") {
    props.look = enumValue(raw.look, LINEUP_LOOKS.map(([look]) => look), defaults.look);
    props.showName = raw.showName !== false;
    props.showStyle = raw.showStyle !== false;
    props.staggerMs = clampNumber(raw.staggerMs ?? defaults.staggerMs, 0, 2000);
  }
  if (type === "block" && props.kind === "assign-reveal") {
    props.slot = raw.slot === undefined || raw.slot === PC_SLOT
      ? PC_SLOT
      : Math.round(clampNumber(raw.slot, 1, MAX_CAST_SLOTS));
    props.searchMs = clampNumber(raw.searchMs ?? defaults.searchMs, 0, 5000);
    props.showStyleCards = raw.showStyleCards !== false;
    if (raw.look === "cinema") props.look = "cinema";
  }
  if (type === "quote") props.speaker = textValue(raw.speaker ?? defaults.speaker, 500);
  if (type === "effect") {
    props.kind = enumValue(raw.kind, effectKindValues, defaults.kind);
    props.loop = enumValue(raw.loop, loopKindValues, defaults.loop);
    props.loopDurationMs = clampNumber(raw.loopDurationMs ?? defaults.loopDurationMs, 500, 20000);
  }
  if (TEXT_PART_TYPES.includes(type)) {
    props.textStrokeWidth = clampNumber(raw.textStrokeWidth ?? defaults.textStrokeWidth, 0, 12);
    props.textStrokeColor = normalizeColor(raw.textStrokeColor, defaults.textStrokeColor);
    props.gradientText = raw.gradientText === true;
    props.gradientColor = normalizeColor(raw.gradientColor, defaults.gradientColor);
    props.writingMode = enumValue(raw.writingMode, writingModeValues, defaults.writingMode);
    props.letterSpacing = clampNumber(raw.letterSpacing ?? defaults.letterSpacing, -2, 60);
    props.italic = raw.italic === true;
    props.typewriter = raw.typewriter === true;
    props.typeCharMs = clampNumber(raw.typeCharMs ?? defaults.typeCharMs, 10, 500);
    props.typeMaxMs = clampNumber(raw.typeMaxMs ?? defaults.typeMaxMs, 500, TYPE_MAX_MS);
    props.cursor = raw.cursor === true;
    props.textAnim = enumValue(raw.textAnim, textAnimKindValues, defaults.textAnim);
    props.textAnimCharMs = clampNumber(raw.textAnimCharMs ?? defaults.textAnimCharMs, 10, 500);
  }

  return props;
}

export function normalizePart(raw, index) {
  if (!raw || typeof raw !== "object" || !Object.hasOwn(PART_TYPES, raw.type)) {
    throw new Error(`未知のパーツ種別: ${raw?.type}`);
  }
  const definition = PART_TYPES[raw.type];
  const w = clampNumber(raw.w ?? definition.size[0], definition.min[0], CANVAS_WIDTH);
  const h = clampNumber(raw.h ?? definition.size[1], definition.min[1], CANVAS_HEIGHT);
  const animation = raw.animation && typeof raw.animation === "object" ? raw.animation : {};
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : newPartId(),
    type: raw.type,
    x: clampNumber(raw.x ?? 80, -w + 40, CANVAS_WIDTH - 40),
    y: clampNumber(raw.y ?? 80, -h + 40, CANVAS_HEIGHT - 40),
    w,
    h,
    z: clampNumber(raw.z ?? index + 1, -999, 999),
    visible: raw.visible !== false,
    props: normalizeProps(raw.type, raw.props),
    animation: {
      kind: enumValue(animation.kind, ANIMATION_KINDS, "fade"),
      delayMs: clampNumber(animation.delayMs ?? 0, 0, 10000),
      durationMs: clampNumber(animation.durationMs ?? 600, 0, 5000),
      easing: enumValue(animation.easing, ANIMATION_EASINGS, "ease-out")
    },
    motion: normalizePartMotion(raw.motion),
    ...(raw.phase === 2 ? { phase: 2 } : {})
  };
}

// The canvas background. The original { kind: "color", value } is kept as is;
// gradient/image carry their own fields (see BACKGROUND_KINDS). An unknown
// kind falls back to the theme background colour, as before. With
// allowImage: false an image background is rejected, like an image part:
// both are arbitrary typed URLs, and a published custom scene draws cast
// portraits only.
export function normalizeBackground(raw, { allowImage = true } = {}) {
  const background = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  if (background.kind === "gradient") {
    return {
      kind: "gradient",
      from: normalizeColor(background.from ?? background.value, themeColor("bg")),
      to: normalizeColor(background.to, themeColor("surface")),
      angle: clampNumber(background.angle ?? 135, 0, 360)
    };
  }
  if (background.kind === "image") {
    if (!allowImage) throw new Error("背景画像は使えません");
    return {
      kind: "image",
      imageUrl: normalizeImageUrl(background.imageUrl ?? ""),
      blur: clampNumber(background.blur ?? 0, 0, 40),
      overlay: clampNumber(background.overlay ?? 0, 0, 1),
      value: normalizeColor(background.value, themeColor("bg"))
    };
  }
  return {
    kind: "color",
    value: normalizeColor(background.kind === "color" ? background.value : undefined, themeColor("bg"))
  };
}

// allowImage: false rejects image parts and image backgrounds (the custom
// pattern draws cast portraits only; typed image URLs exist in the editor
// prototype alone).
export function normalizeLayout(rawLayout, frame, { allowImage = true } = {}) {
  if (rawLayout === undefined || rawLayout === null) return createLayout([]);
  if (typeof rawLayout !== "object" || Array.isArray(rawLayout)) {
    throw new Error(`${frame}: layoutが不正です`);
  }
  if (rawLayout.version !== LAYOUT_VERSION) {
    throw new Error(`${frame}: 対応していないlayout versionです（version: ${rawLayout.version}）`);
  }
  if (!Array.isArray(rawLayout.parts)) throw new Error(`${frame}: partsは配列が必要です`);
  if (rawLayout.parts.length > MAX_PARTS) {
    throw new Error(`${frame}: パーツ上限${MAX_PARTS}を超えています（${rawLayout.parts.length}個）`);
  }
  const parts = rawLayout.parts.map((raw, index) => normalizePart(raw, index));
  if (!allowImage && parts.some(part => part.type === "image")) {
    throw new Error(`${frame}: 画像パーツは使えません`);
  }
  if (parts.filter(part => part.type === "cast").length > MAX_CAST_PARTS) {
    throw new Error(`${frame}: cast上限${MAX_CAST_PARTS}を超えています`);
  }
  const seen = new Set();
  // only the handout-assign frame has a second step
  if (frame !== "handout-assign") for (const part of parts) delete part.phase;
  for (const part of parts) {
    if (seen.has(part.id)) part.id = newPartId();
    seen.add(part.id);
  }
  let background;
  try {
    background = normalizeBackground(rawLayout.canvas?.background, { allowImage });
  } catch {
    throw new Error(`${frame}: 背景画像は使えません`);
  }
  return {
    version: LAYOUT_VERSION,
    canvas: {
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      background,
      camera: normalizeCamera(rawLayout.canvas?.camera),
      transition: normalizeTransition(rawLayout.canvas?.transition)
    },
    parts
  };
}

// The custom layout of one frame as stored with a showcase
// (showcase_data.customScenes[frame]), validated for playback. null when there
// is nothing usable; the caller then plays pattern A.
export function resolveCustomScene(showcaseData, frame) {
  if (!SCENE_FRAMES.includes(frame)) return null;
  const raw = showcaseData?.customScenes?.[frame];
  if (!raw) return null;
  try {
    const layout = normalizeLayout(raw, frame, { allowImage: false });
    return layout.parts.length ? layout : null;
  } catch {
    return null;
  }
}

// Validates a whole editor state. Throws an Error with a message for the
// writer on anything structural (unknown version, wrong section count or
// order, unknown mode for a frame, part/cast limits); values inside a part
// are clamped / enum-checked / colour-fallbacked instead of rejected.
export function validateState(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("JSONの形式が不正です");
  }
  if (raw.version !== LAYOUT_VERSION) {
    throw new Error(`対応していないversionです（version: ${raw.version}）`);
  }
  if (!Array.isArray(raw.sections) || raw.sections.length !== SCENE_FRAMES.length) {
    throw new Error(`sectionsは${SCENE_FRAMES.length}構成必要です`);
  }
  const sections = raw.sections.map((section, index) => {
    const frame = SCENE_FRAMES[index];
    if (!section || typeof section !== "object" || section.key !== frame) {
      throw new Error(`構成${index + 1}のkeyは "${frame}" が必要です`);
    }
    if (!isValidMode(frame, section.mode)) {
      throw new Error(`${frame}: modeが不正です（${section.mode}）`);
    }
    return { key: frame, mode: section.mode, layout: normalizeLayout(section.layout, frame) };
  });

  let casts = emptyCastSlots();
  if (raw.casts !== undefined) {
    if (!Array.isArray(raw.casts) || raw.casts.length > MAX_CAST_SLOTS) {
      throw new Error(`castsは最大${MAX_CAST_SLOTS}枠の配列が必要です`);
    }
    casts = emptyCastSlots().map((_, index) => normalizeCastSlot(raw.casts[index]));
  }

  return {
    version: LAYOUT_VERSION,
    act: { title: textValue(raw.act?.title ?? "", 500) },
    casts,
    sections
  };
}

export function parseState(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("JSONとして読み取れませんでした");
  }
  return validateState(parsed);
}

export function serializeState(state) {
  return JSON.stringify(state, null, 2);
}

// ---- One scene's layout as a file, to hand to someone else (docs/ACT_SHOWCASE_SCENES.md section 8.3) ----
export const SCENE_FILE_TYPE = "tnx-act-layout";
export const MAX_SCENE_FILE_CHARS = 200000;

export function serializeSceneFile(layout, frame) {
  return JSON.stringify({ type: SCENE_FILE_TYPE, version: LAYOUT_VERSION, frame, layout }, null, 2);
}

// The layout in a file someone made: a scene file, a bare layout, or the standalone editor's saved state (its section of
// `frame`). Validated like a published custom scene (no image URLs); throws with a message for the writer.
export function parseSceneFile(text, frame) {
  if (String(text ?? "").length > MAX_SCENE_FILE_CHARS) throw new Error("ファイルが大きすぎます");
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("JSONとして読み取れませんでした");
  }
  let raw = parsed;
  if (parsed?.type === SCENE_FILE_TYPE) raw = parsed.layout;
  else if (Array.isArray(parsed?.sections)) raw = parsed.sections.find(item => item?.key === frame)?.layout;
  if (!raw || !Array.isArray(raw.parts)) throw new Error("レイアウトのJSONではありません");
  const layout = normalizeLayout(raw, frame, { allowImage: false });
  if (!layout.parts.length) throw new Error("パーツがありません");
  return layout;
}

// Changing a section's mode never touches its custom layout.
export function withSectionMode(state, frame, mode) {
  if (!isValidMode(frame, mode)) throw new Error(`${frame}: modeが不正です（${mode}）`);
  const next = JSON.parse(JSON.stringify(state));
  const section = next.sections.find(item => item.key === frame);
  if (!section) throw new Error(`未知の構成: ${frame}`);
  section.mode = mode;
  return next;
}

// Whether a part of `type` may still be added, with the reason when not.
export function canAddPart(layout, type) {
  if (layout.parts.length >= MAX_PARTS) {
    return { ok: false, reason: `1画面${MAX_PARTS}個までです。追加するにはパーツを削除してください。` };
  }
  if (type === "cast" && layout.parts.filter(part => part.type === "cast").length >= MAX_CAST_PARTS) {
    return { ok: false, reason: `cast枠は${MAX_CAST_PARTS}個までです。` };
  }
  return { ok: true, reason: "" };
}

export function nextZ(layout) {
  return Math.max(0, ...layout.parts.map(part => part.z)) + 1;
}

// Swaps the z of a part with its neighbour in `dir` (+1 front, -1 back).
// Returns false when it is already at that end.
export function movePartZ(layout, partId, dir) {
  const sorted = [...layout.parts].sort((a, b) => a.z - b.z);
  const index = sorted.findIndex(part => part.id === partId);
  const neighbour = sorted[index + dir];
  if (index < 0 || !neighbour) return false;
  const z = neighbour.z;
  neighbour.z = sorted[index].z;
  sorted[index].z = z;
  return true;
}

// ---- Drawing values shared by the renderer --------------------------------

// The base transform of a part (rotation/skew), "" when it is not transformed.
export function partTransform(props) {
  const parts = [];
  if (props?.rotation) parts.push(`rotate(${props.rotation}deg)`);
  if (props?.skewX) parts.push(`skewX(${props.skewX}deg)`);
  if (props?.skewY) parts.push(`skewY(${props.skewY}deg)`);
  return parts.join(" ");
}

// The base filter of a part (blur/brightness/saturate), "" at the defaults.
export function partFilter(props) {
  const parts = [];
  if (props?.filterBlur) parts.push(`blur(${props.filterBlur}px)`);
  if (props?.brightness !== undefined && props.brightness !== 1) {
    parts.push(`brightness(${props.brightness})`);
  }
  if (props?.saturate !== undefined && props.saturate !== 1) {
    parts.push(`saturate(${props.saturate})`);
  }
  return parts.join(" ");
}

// The CSS for a clip value: a clip-path, or a mask for the fades. The mask
// gradient uses currentColor (only its alpha matters) so no colour is fixed.
export function clipCssFor(clip) {
  switch (clip) {
    case "diagonal":
      return { clipPath: "polygon(0 0, 100% 0, 100% 82%, 0 100%)" };
    case "circle":
      return { clipPath: "ellipse(50% 50% at 50% 50%)" };
    case "hexagon":
      return { clipPath: "polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)" };
    case "corner-cut":
      return {
        clipPath: "polygon(24px 0, calc(100% - 24px) 0, 100% 24px, 100% calc(100% - 24px), "
          + "calc(100% - 24px) 100%, 24px 100%, 0 calc(100% - 24px), 0 24px)"
      };
    case "fade-bottom":
      return { maskImage: "linear-gradient(to bottom, currentColor 55%, transparent 100%)" };
    case "fade-right":
      return { maskImage: "linear-gradient(to right, currentColor 55%, transparent 100%)" };
    default:
      return {};
  }
}

// ---- Typewriter -----------------------------------------------------------
// A text part with props.typewriter shows its characters one by one, starting after the entrance delay.

// A long text types faster instead of taking longer than this.
export const TYPE_MAX_MS = 30000;

// The characters as a reader counts them (an emoji or a kana with a combining mark is one).
export function splitCharacters(text) {
  const source = String(text ?? "");
  if (typeof Intl === "undefined" || !Intl.Segmenter) return Array.from(source);
  return Array.from(new Intl.Segmenter("ja").segment(source), item => item.segment);
}

export function typingMs(count, charMs, maxMs = TYPE_MAX_MS) {
  return Math.min(maxMs, count * charMs);
}

// The per-character animation a text part plays: props.textAnim wins over
// the older typewriter switch, so the two never run at once.
export function effectiveTextAnim(part) {
  if (!TEXT_PART_TYPES.includes(part.type)) return "none";
  if (part.props.textAnim && part.props.textAnim !== "none") return part.props.textAnim;
  return part.props.typewriter ? "typewriter" : "none";
}

// How long a part's per-character animation takes in this context; 0 when it
// has none. Scramble/stagger run at textAnimCharMs, typewriter at typeCharMs.
export function textAnimDurationMs(part, context) {
  const kind = effectiveTextAnim(part);
  if (kind === "none") return 0;
  const texts = [resolveVars(part.props.text, context).text];
  if (part.type === "quote" && part.props.speaker) texts.push(`— ${resolveVars(part.props.speaker, context).text}`);
  const charMs = kind === "typewriter" ? part.props.typeCharMs : part.props.textAnimCharMs;
  const count = texts.reduce((sum, text) => sum + splitCharacters(text).length, 0);
  return typingMs(count, charMs, kind === "typewriter" ? part.props.typeMaxMs : TYPE_MAX_MS);
}

export function typeDurationMs(part, context) {
  return textAnimDurationMs(part, context);
}

// ---- Animation ------------------------------------------------------------

// Entrance keyframes. `props` (the part's own) carries the base transform and
// filter into the keyframes, so a rotated/skewed/filtered part keeps them
// during the entrance and after it (the animation only fills backwards).
// Without props the original keyframes come back unchanged.
export function keyframesFor(kind, props) {
  const base = partTransform(props);
  const filter = partFilter(props);
  const withBase = entrance => (base ? `${entrance} ${base}` : entrance);
  const settled = entrance => (base || entrance);
  switch (kind) {
    case "fade":
      return [{ opacity: 0 }, { opacity: 1 }];
    case "slide-left":
      return [
        { opacity: 0, transform: withBase("translateX(-70px)") },
        { opacity: 1, transform: settled("translateX(0)") }
      ];
    case "slide-right":
      return [
        { opacity: 0, transform: withBase("translateX(70px)") },
        { opacity: 1, transform: settled("translateX(0)") }
      ];
    case "slide-up":
      return [
        { opacity: 0, transform: withBase("translateY(50px)") },
        { opacity: 1, transform: settled("translateY(0)") }
      ];
    case "slide-down":
      return [
        { opacity: 0, transform: withBase("translateY(-50px)") },
        { opacity: 1, transform: settled("translateY(0)") }
      ];
    case "zoom":
      return [
        { opacity: 0, transform: withBase("scale(.75)") },
        { opacity: 1, transform: settled("scale(1)") }
      ];
    case "glitch":
      return [
        {
          opacity: 0,
          transform: withBase("translateX(-8px)"),
          filter: filter ? `${filter} hue-rotate(90deg)` : "hue-rotate(90deg)"
        },
        { opacity: 1, transform: withBase("translateX(6px)") },
        { opacity: 0.4, transform: withBase("translateX(-4px)") },
        { opacity: 1, transform: settled("translateX(0)"), filter: filter || "none" }
      ];
    default:
      return [{ opacity: 1 }, { opacity: 1 }];
  }
}

// ---- Continuous motion / camera / transition keyframes -------------------
// Pure keyframe builders for the renderer (Web Animations). All of them are
// skipped by the renderer under prefers-reduced-motion.

const round3 = value => Math.round(value * 1000) / 1000;

// One cycle of a part's continuous motion, sampled so phaseDeg is baked in.
// The base rotation/skew stays on every frame, like the entrance keyframes.
export function motionKeyframes(part) {
  const motion = normalizePartMotion(part.motion);
  if (motion.kind === "none") return [];
  const base = partTransform(part.props);
  const amp = motion.amplitude;
  const phase = motion.phaseDeg * Math.PI / 180;
  const frame = transform => ({ transform: base ? `${transform} ${base}` : transform });
  if (motion.kind === "spin") {
    return [0, 0.25, 0.5, 0.75, 1].map(t =>
      frame(`rotate(${round3(motion.phaseDeg + t * 360)}deg)`));
  }
  const samples = 16;
  const frames = [];
  for (let i = 0; i <= samples; i += 1) {
    const angle = phase + i / samples * Math.PI * 2;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    let transform;
    switch (motion.kind) {
      case "float":
        transform = `translate(${round3(cos * amp * 0.35)}px, ${round3(sin * amp)}px)`;
        break;
      case "sway-x":
        transform = `translateX(${round3(sin * amp)}px)`;
        break;
      case "sway-y":
        transform = `translateY(${round3(sin * amp)}px)`;
        break;
      case "orbit":
        transform = `translate(${round3(cos * amp)}px, ${round3(sin * amp)}px)`;
        break;
      case "pulse-scale":
        transform = `scale(${round3(1 + sin * amp / 200)})`;
        break;
      default:
        transform = "translate(0px, 0px)";
    }
    frames.push(frame(transform));
  }
  return frames;
}

// The camera move as keyframes over the whole canvas. Shake is a decaying
// jitter sampled into the frames, so it settles by the end of the move.
export function cameraKeyframes(camera) {
  const c = normalizeCamera(camera);
  // a framing that never moves still has to be applied when it is not the plain one (e.g. zoomed from start to end)
  if (cameraIsStill(c) && c.fromScale === 1 && !c.fromX && !c.fromY && !c.fromRotate) return [];
  const samples = c.shake ? 24 : 1;
  const frames = [];
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const decay = c.shake * (1 - t);
    const shakeX = decay ? Math.sin(t * Math.PI * 14) * decay : 0;
    const shakeY = decay ? Math.cos(t * Math.PI * 11) * decay * 0.7 : 0;
    const x = c.fromX + (c.toX - c.fromX) * t + shakeX;
    const y = c.fromY + (c.toY - c.fromY) * t + shakeY;
    const rotate = c.fromRotate + (c.toRotate - c.fromRotate) * t;
    const scale = c.fromScale + (c.toScale - c.fromScale) * t;
    frames.push({
      transform: `translate(${round3(x)}px, ${round3(y)}px) rotate(${round3(rotate)}deg) scale(${round3(scale)})`
    });
  }
  return frames;
}

// The overlay animation that brings a custom scene in. The overlay element
// itself (colour, stripes) is styled by the renderer's CSS classes.
export function transitionKeyframes(transition) {
  const t = normalizeTransition(transition);
  switch (t.kind) {
    case "diagonal-wipe":
      return [
        { transform: "translateX(-115%) skewX(-12deg)", opacity: 1 },
        { transform: "translateX(115%) skewX(-12deg)", opacity: 1 }
      ];
    case "glitch":
      return [
        { opacity: 0.9, transform: "translateX(-14px)", filter: "hue-rotate(90deg)" },
        { opacity: 0.35, transform: "translateX(10px)", filter: "hue-rotate(-60deg)" },
        { opacity: 0.75, transform: "translateX(-6px)", filter: "hue-rotate(40deg)" },
        { opacity: 0, transform: "translateX(0)", filter: "none" }
      ];
    case "flash":
      return [{ opacity: 0.95 }, { opacity: 0 }];
    case "fade-black":
      return [{ opacity: 1 }, { opacity: 0 }];
    default:
      return [];
  }
}

// ---- Default state --------------------------------------------------------

function titleSampleLayout() {
  const parts = [
    createPart("badge", {
      x: 80, y: 56, props: { text: "ACT 03" }, animation: { kind: "fade", delayMs: 0 }
    }),
    createPart("title", {
      x: 80, y: 130,
      props: { text: "{{act.title}}", fontSize: 54, glow: 18 },
      animation: { kind: "slide-left", delayMs: 150 }
    }),
    createPart("text", {
      x: 84, y: 310,
      props: {
        text: "{{cast1.name}}（{{cast1.title}}）と\n{{cast2.name}}（{{cast2.title}}）の護衛依頼。",
        fontSize: 26
      },
      animation: { kind: "fade", delayMs: 350 }
    }),
    createPart("cast", {
      x: 740, y: 80,
      props: {
        slot: 1, pattern: "image-large", imageShape: "rounded",
        frameStyle: "neon", frameColor: themeColor("gold"),
        shadowBlur: 24, shadowColor: themeColor("gold")
      },
      animation: { kind: "slide-right", delayMs: 300 }
    }),
    createPart("cast", {
      x: 1010, y: 110,
      props: {
        slot: 2, pattern: "circle", imageShape: "circle", accentColor: themeColor("orange"),
        frameStyle: "corner", frameColor: themeColor("orange"),
        shadowBlur: 18, shadowColor: themeColor("pink")
      },
      animation: { kind: "slide-right", delayMs: 500 }
    }),
    createPart("effect", {
      x: 720, y: 60,
      props: { kind: "neon-frame", opacity: 0.55 },
      animation: { kind: "fade", delayMs: 200 }
    })
  ];
  parts[3].w = 240; parts[3].h = 440;
  parts[4].w = 230; parts[4].h = 380;
  return createLayout(parts);
}

function finaleSampleLayout() {
  return createLayout([
    createPart("title", {
      x: 90, y: 80, props: { text: "CAST", color: themeColor("pink"), fontSize: 64 },
      animation: { kind: "zoom" }
    }),
    createPart("quote", {
      x: 100, y: 250,
      props: {
        text: "「天然ものなら、\nどこへでも行きます」",
        speaker: "{{cast2.name}}", color: themeColor("cream"), fontSize: 40, glow: 12
      },
      animation: { kind: "slide-up", delayMs: 300 }
    }),
    createPart("decoration", {
      x: 100, y: 480, animation: { kind: "fade", delayMs: 500 }
    })
  ]);
}

// First-run state: the title frame opens in custom mode with a sample layout,
// the finale keeps a sample layout behind its A pattern (mode switches keep
// layouts), everything else plays the existing A pattern.
export function createDefaultState() {
  const layouts = {
    title: titleSampleLayout(),
    finale: finaleSampleLayout()
  };
  return {
    version: LAYOUT_VERSION,
    act: { title: "クリスマス・オーヴァドライヴ" },
    casts: sampleCastSlots(),
    sections: SCENE_FRAMES.map(frame => ({
      key: frame,
      mode: frame === "title" ? "custom" : "a",
      layout: layouts[frame] || createLayout([])
    }))
  };
}
