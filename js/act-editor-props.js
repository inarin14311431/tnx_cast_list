// The right panel of the free-layout editor (js/act-editor.js): a tab for the selected part, whose settings are grouped in
// collapsible categories, and a tab for the scene (background, camera, entering transition).

import {
  ANIMATION_EASINGS, ANIMATION_KINDS, BACKGROUND_KINDS, BLEND_MODES, BLOCK_KINDS, CANVAS_HEIGHT, CANVAS_WIDTH, CAST_PATTERNS,
  CAST_PATTERN_SIZES, CLIP_STYLES, EFFECT_KINDS, FRAME_STYLES, IMAGE_SHAPES, ASSIGN_LOOKS, FONT_KINDS, LINEUP_LOOKS, LOOP_KINDS, MAX_CAST_SLOTS, MOTION_KINDS,
  PART_TYPES, PC_SLOT, SHAPE_KINDS, TEXT_ANIM_KINDS, TEXT_PART_TYPES, TRANSITION_KINDS, WRITING_MODES, clampNumber,
  createPart
} from "./act-layout-core.js?v=8c45e880";
import { element } from "./act-editor-fields.js?v=20ebc335";

export const DECORATION_LABELS = [["bar", "バー"], ["line", "線"], ["frame", "枠"]];

const EASING_OPTIONS = ANIMATION_EASINGS.map(easing => [easing, easing]);
const CAST_TOGGLES = ["showName", "showTitle", "showStyle", "showPlayer"];
const isText = part => TEXT_PART_TYPES.includes(part.type);

// The categories of the part tab, in order. `open`: open when the page starts. `keys`: the props whose change from the
// default puts a mark on the category (position and content always differ, so those two have none).
export const PART_CATEGORIES = Object.freeze([
  { id: "basic", label: "基本", open: true },
  { id: "content", label: "内容", open: true },
  { id: "look", label: "見た目", open: true, keys: ["color", "barColor", "backgroundColor", "fontSize", "font", "look", "fontWeight", "align", "lineHeight", "opacity", "thickness", "radius", "accentColor", ...CAST_TOGGLES] },
  { id: "textFx", label: "文字効果", applies: isText, keys: ["textStrokeWidth", "textStrokeColor", "gradientText", "gradientColor", "writingMode", "letterSpacing", "italic"] },
  { id: "textMotion", label: "文字の動き", applies: isText, keys: ["typewriter", "typeCharMs", "typeMaxMs", "cursor", "textAnim", "textAnimCharMs"] },
  { id: "frame", label: "枠・影・発光", keys: ["frameStyle", "frameColor", "shadowBlur", "shadowColor", "glow", "hideIfEmpty"] },
  { id: "transform", label: "マスク・変形・合成", keys: ["clip", "rotation", "skewX", "skewY", "blendMode", "filterBlur", "brightness", "saturate"] },
  { id: "animation", label: "出現アニメーション", open: true, group: "animation" },
  { id: "motion", label: "動き続けるアニメーション", group: "motion" }
]);

export function categoryChanged(category, part) {
  if (!category.keys && !category.group) return false;
  const initial = createPart(part.type);
  if (category.group) {
    return Object.keys(initial[category.group]).some(key => part[category.group][key] !== initial[category.group][key]);
  }
  return category.keys.some(key => key in initial.props && part.props[key] !== initial.props[key]);
}

export function createPropsPanel({ fields, embed, commit, isCustom, currentFrame, layout, selectedPart, casts, uploadImagePart, operations }) {
  const { field, textInput, variableArea, numberInput, colorInput, selectInput, checkInput } = fields;
  const EMBED = embed;
  const openCategories = new Set(PART_CATEGORIES.filter(category => category.open).map(category => category.id));
  let activeTab = "scene";
  let shownSelection = null;
  // the values of the other background kinds, remembered per frame while the editor is open
  const backgroundMemory = new Map();

  const row = (...children) => {
    const box = element("div", "act-editor__row");
    box.append(...children);
    return box;
  };

  function renderBackgroundFields(box) {
    const background = layout().canvas.background;
    box.append(element("h3", "", "キャンバス背景"));
    const kinds = EMBED
      ? BACKGROUND_KINDS.filter(([kind]) => kind !== "image")
      : BACKGROUND_KINDS;
    box.append(field("背景の種類", selectInput(background.kind, kinds, kind => {
      const current = { ...backgroundMemory.get(currentFrame()), ...layout().canvas.background };
      backgroundMemory.set(currentFrame(), current);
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

  const builders = {
    basic(box, part) {
      const min = PART_TYPES[part.type].min;
      box.append(
        row(
          field("X", numberInput(Math.round(part.x), -CANVAS_WIDTH, CANVAS_WIDTH, v => { part.x = v; })),
          field("Y", numberInput(Math.round(part.y), -CANVAS_HEIGHT, CANVAS_HEIGHT, v => { part.y = v; }))
        ),
        row(
          field("幅", numberInput(Math.round(part.w), min[0], CANVAS_WIDTH, v => { part.w = v; })),
          field("高さ", numberInput(Math.round(part.h), min[1], CANVAS_HEIGHT, v => { part.h = v; }))
        )
      );
      if (currentFrame() === "handout-assign") {
        box.append(field("現れるタイミング", selectInput(
          part.phase === 2 ? "2" : "1",
          [["1", "1段目（最初から）"], ["2", "2段目（ASSIGNボタンの後）"]],
          v => { if (v === "2") part.phase = 2; else delete part.phase; }
        )));
      }
      const ops = element("div", "act-editor__ops");
      for (const [label, handler] of operations) {
        const button = element("button", "", label);
        button.type = "button";
        button.addEventListener("click", handler);
        ops.append(button);
      }
      box.append(ops);
    },
    content(box, part) {
      const { props } = part;
      if ("text" in props) box.append(field("文字", variableArea(props.text, v => { props.text = v; })));
      if (part.type === "quote") box.append(field("話者（変数可）", variableArea(props.speaker, v => { props.speaker = v; })));
      if (part.type === "block") {
        if (props.kind === "boot-log") {
          box.append(
            field("行（1行ずつ。空ならアクトの情報から自動）", variableArea(props.lines, v => { props.lines = v; })),
            field("打ち終わるまでms", numberInput(props.durationMs, 0, 15000, v => { props.durationMs = v; }, 200))
          );
        }
        if (props.kind === "cast-lineup") {
          box.append(
            field("見せ方", selectInput(props.look, LINEUP_LOOKS, v => { props.look = v; })),
            field("1人ずつの間隔ms", numberInput(props.staggerMs, 0, 2000, v => { props.staggerMs = v; }, 50)),
            row(
              field("名前表示", checkInput(props.showName, v => { props.showName = v; })),
              field("スタイル表示", checkInput(props.showStyle, v => { props.showStyle = v; }))
            ),
            field("プレイヤー名表示", checkInput(props.showPlayer, v => { props.showPlayer = v; }))
          );
        }
      }
      if (part.type === "cast" || (part.type === "block" && props.kind === "assign-reveal")) {
        box.append(field("キャスト枠", selectInput(
          String(props.slot),
          [
            ...Array.from({ length: MAX_CAST_SLOTS }, (_, index) => {
              const slot = index + 1;
              const cast = casts()[index];
              return [String(slot), `CAST${slot}${cast ? `：${cast.name}` : "（未登録）"}`];
            }),
            // "the current PC" exists in the handout-assign frame; elsewhere only a part that already has it offers it
            ...(props.slot === PC_SLOT || (part.type === "block" && currentFrame() === "handout-assign") ? [[PC_SLOT, "今のPC"]] : [])
          ],
          v => { props.slot = v === PC_SLOT ? PC_SLOT : Number(v); }
        )));
      }
      if (part.type === "block" && props.kind === "assign-reveal") {
        box.append(
          field("見せ方", selectInput(props.look || "standard", ASSIGN_LOOKS, v => {
            if (v === "cinema") props.look = v; else delete props.look;
          })),
          field("検索している時間ms", numberInput(props.searchMs, 0, 5000, v => { props.searchMs = v; }, 100)),
          field("スタイルカード", checkInput(props.showStyleCards, v => { props.showStyleCards = v; })),
          field("プレイヤー名表示", checkInput(props.showPlayer, v => { props.showPlayer = v; }))
        );
      }
      if (part.type === "cast") {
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
      }
      if (part.type === "image") {
        box.append(field("画像URL（アップロード基盤の公開URL）", textInput(props.imageUrl, v => { props.imageUrl = v.trim(); })));
        const fileInput = element("input");
        fileInput.type = "file";
        fileInput.accept = "image/jpeg,image/png,image/webp";
        fileInput.addEventListener("change", () => uploadImagePart(part, fileInput.files?.[0]));
        box.append(field("画像アップロード（ログイン必須・1MB以下）", fileInput));
        box.append(field("fit", selectInput(props.fit, [["cover", "cover"], ["contain", "contain"]], v => { props.fit = v; })));
      }
      if (part.type === "decoration") box.append(field("形", selectInput(props.shape, DECORATION_LABELS, v => { props.shape = v; })));
      if (part.type === "shape") box.append(field("図形", selectInput(props.shape, SHAPE_KINDS, v => { props.shape = v; })));
      if (part.type === "effect") {
        box.append(field("演出", selectInput(props.kind, EFFECT_KINDS, v => { props.kind = v; })));
        box.append(field("ループ演出", selectInput(props.loop, LOOP_KINDS, v => { props.loop = v; })));
        box.append(field("ループ周期ms", numberInput(props.loopDurationMs, 500, 20000, v => { props.loopDurationMs = v; }, 250)));
      }
    },
    look(box, part) {
      const { props } = part;
      if ("color" in props) box.append(field("色", colorInput(props.color, v => { props.color = v; })));
      if ("backgroundColor" in props) box.append(field("背景色", colorInput(props.backgroundColor, v => { props.backgroundColor = v; })));
      if ("barColor" in props) box.append(field("バーの色", colorInput(props.barColor, v => { props.barColor = v; })));
      if ("accentColor" in props) box.append(field("アクセント色", colorInput(props.accentColor, v => { props.accentColor = v; })));
      if ("fontSize" in props) box.append(field("文字サイズ", numberInput(props.fontSize, 10, 160, v => { props.fontSize = v; })));
      if ("fontSize" in props) {
        box.append(field("書体", selectInput(props.font || "gothic", FONT_KINDS, v => {
          if (v === "serif") props.font = v; else delete props.font;
        })));
      }
      if ("fontWeight" in props) {
        box.append(field("太さ", selectInput(
          String(props.fontWeight),
          [["400", "400"], ["700", "700"], ["800", "800"], ["900", "900"]],
          v => { props.fontWeight = Number(v); }
        )));
      }
      if ("align" in props) {
        box.append(field("揃え", selectInput(props.align, [["left", "左"], ["center", "中央"], ["right", "右"]], v => { props.align = v; })));
      }
      if ("lineHeight" in props) box.append(field("行間", numberInput(props.lineHeight, 1, 3, v => { props.lineHeight = v; }, 0.1)));
      if ("opacity" in props) box.append(field("不透明度", numberInput(props.opacity, 0, 1, v => { props.opacity = v; }, 0.05)));
      if ("thickness" in props) box.append(field("太さ", numberInput(props.thickness, 1, 40, v => { props.thickness = v; })));
      if ("radius" in props) box.append(field("角丸", numberInput(props.radius, 0, 80, v => { props.radius = v; })));
      if (part.type === "cast") {
        box.append(row(
          field("名前表示", checkInput(props.showName, v => { props.showName = v; })),
          field("二つ名表示", checkInput(props.showTitle, v => { props.showTitle = v; })),
          field("スタイル表示", checkInput(props.showStyle, v => { props.showStyle = v; })),
          field("プレイヤー名表示", checkInput(props.showPlayer, v => { props.showPlayer = v; }))
        ));
      }
    },
    textFx(box, part) {
      const { props } = part;
      box.append(
        field("縁取りの太さ", numberInput(props.textStrokeWidth, 0, 12, v => { props.textStrokeWidth = v; }, 0.5)),
        field("縁取りの色", colorInput(props.textStrokeColor, v => { props.textStrokeColor = v; })),
        row(
          field("グラデーション文字", checkInput(props.gradientText, v => { props.gradientText = v; })),
          field("斜体", checkInput(props.italic, v => { props.italic = v; }))
        ),
        field("グラデーション終了色", colorInput(props.gradientColor, v => { props.gradientColor = v; })),
        field("書字方向", selectInput(props.writingMode, WRITING_MODES, v => { props.writingMode = v; })),
        field("字間px", numberInput(props.letterSpacing, -2, 60, v => { props.letterSpacing = v; }, 0.5))
      );
    },
    textMotion(box, part) {
      const { props } = part;
      box.append(
        field("1文字ずつ表示", checkInput(props.typewriter, v => { props.typewriter = v; })),
        field("速度：1文字あたりms（小さいほど速い）", numberInput(props.typeCharMs, 10, 500, v => { props.typeCharMs = v; }, 10)),
        field("長文を打ち切るまでの上限ms", numberInput(props.typeMaxMs, 500, 30000, v => { props.typeMaxMs = v; }, 500)),
        field("カーソルを出す", checkInput(props.cursor, v => { props.cursor = v; })),
        field("文字アニメーション", selectInput(props.textAnim, TEXT_ANIM_KINDS, v => { props.textAnim = v; })),
        field("文字アニメ速度：1文字あたりms", numberInput(props.textAnimCharMs, 10, 500, v => { props.textAnimCharMs = v; }, 10))
      );
    },
    frame(box, part) {
      const { props } = part;
      box.append(
        field("枠スタイル", selectInput(props.frameStyle, FRAME_STYLES, v => { props.frameStyle = v; })),
        field("枠の色", colorInput(props.frameColor, v => { props.frameColor = v; })),
        field("影のぼかし（box-shadow）", numberInput(props.shadowBlur, 0, 60, v => { props.shadowBlur = v; })),
        field("影の色", colorInput(props.shadowColor, v => { props.shadowColor = v; }))
      );
      if (isText(part)) box.append(field("文字の発光（text-shadow）", numberInput(props.glow, 0, 40, v => { props.glow = v; })));
      if (isText(part) || part.type === "cast" || part.type === "block") {
        box.append(field("変数が空なら非表示", checkInput(props.hideIfEmpty, v => { props.hideIfEmpty = v; })));
      }
    },
    transform(box, part) {
      const { props } = part;
      box.append(
        field("マスク／クリップ", selectInput(props.clip, CLIP_STYLES, v => { props.clip = v; })),
        field("回転（度）", numberInput(props.rotation, -180, 180, v => { props.rotation = v; })),
        row(
          field("傾斜X（度）", numberInput(props.skewX, -45, 45, v => { props.skewX = v; })),
          field("傾斜Y（度）", numberInput(props.skewY, -45, 45, v => { props.skewY = v; }))
        ),
        field("ブレンドモード", selectInput(props.blendMode, BLEND_MODES, v => { props.blendMode = v; })),
        field("ぼかし（filter）", numberInput(props.filterBlur, 0, 40, v => { props.filterBlur = v; }, 0.5)),
        row(
          field("明るさ", numberInput(props.brightness, 0, 3, v => { props.brightness = v; }, 0.05)),
          field("彩度", numberInput(props.saturate, 0, 3, v => { props.saturate = v; }, 0.05))
        )
      );
    },
    animation(box, part) {
      box.append(
        field("種類", selectInput(part.animation.kind, ANIMATION_KINDS.map(kind => [kind, kind]), v => { part.animation.kind = v; })),
        row(
          field("遅延ms", numberInput(part.animation.delayMs, 0, 10000, v => { part.animation.delayMs = v; }, 50)),
          field("時間ms", numberInput(part.animation.durationMs, 0, 5000, v => { part.animation.durationMs = v; }, 50))
        ),
        field("イージング", selectInput(part.animation.easing, EASING_OPTIONS, v => { part.animation.easing = v; }))
      );
    },
    motion(box, part) {
      box.append(
        field("種類", selectInput(part.motion.kind, MOTION_KINDS, v => { part.motion.kind = v; })),
        field("振幅px（拡大縮小では強さ）", numberInput(part.motion.amplitude, 0, 200, v => { part.motion.amplitude = v; })),
        row(
          field("周期ms", numberInput(part.motion.periodMs, 300, 30000, v => { part.motion.periodMs = v; }, 250)),
          field("位相（度）", numberInput(part.motion.phaseDeg, -360, 360, v => { part.motion.phaseDeg = v; }, 15))
        )
      );
    }
  };

  function category(definition, part) {
    const details = element("details", "act-editor__category");
    details.dataset.category = definition.id;
    details.open = openCategories.has(definition.id);
    const summary = element("summary", "", definition.label);
    if (categoryChanged(definition, part)) {
      const mark = element("span", "act-editor__changed", "●");
      mark.title = "初期値から変えています";
      summary.append(mark);
    }
    details.append(summary);
    // on the click, not on "toggle": the panel is rebuilt after every change and a queued event could come too late
    summary.addEventListener("click", () => {
      if (details.open) openCategories.delete(definition.id);
      else openCategories.add(definition.id);
    });
    builders[definition.id](details, part);
    return details;
  }

  function renderPartTab(box) {
    const part = selectedPart();
    if (!part) {
      box.append(element("p", "act-editor__note", "パーツを選んでください。"));
      return;
    }
    const heading = element("p", "act-editor__part-name");
    const label = part.type === "block" ? BLOCK_KINDS.find(([kind]) => kind === part.props.kind)?.[1] : PART_TYPES[part.type].label;
    heading.append(element("b", "", label), document.createTextNode(` ${part.id}`));
    box.append(heading);
    for (const definition of PART_CATEGORIES) {
      if (definition.applies && !definition.applies(part)) continue;
      box.append(category(definition, part));
    }
  }

  function render() {
    const box = document.getElementById("act-props");
    box.replaceChildren();
    if (!isCustom()) {
      box.append(element("p", "act-editor__note", "カスタムモードに切り替えると編集できます。"));
      return;
    }
    // selecting another part (or none) opens the tab it belongs to; a tab chosen by hand stays until then
    const selection = selectedPart()?.id ?? null;
    if (selection !== shownSelection) {
      shownSelection = selection;
      activeTab = selection ? "part" : "scene";
    }
    const tabs = element("div", "act-editor__prop-tabs");
    tabs.setAttribute("role", "group");
    for (const [id, label] of [["part", "パーツ"], ["scene", "シーン"]]) {
      const button = element("button", id === activeTab ? "is-active" : "", label);
      button.type = "button";
      button.setAttribute("aria-pressed", String(id === activeTab));
      button.addEventListener("click", () => { activeTab = id; render(); });
      tabs.append(button);
    }
    box.append(tabs);
    if (activeTab === "part") renderPartTab(box);
    else {
      renderBackgroundFields(box);
      renderSceneMotionFields(box);
    }
  }

  return { render, resetBackgroundMemory: () => backgroundMemory.clear() };
}
