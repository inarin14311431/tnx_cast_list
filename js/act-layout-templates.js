// Ready-made layouts to start a custom frame from, close to patterns A and B (not identical). Pure data.
import { createLayout, createPart } from "./act-layout-core.js?v=8c45e880";

const part = (type, x, y, w, h, props = {}, more = {}) => ({
  ...createPart(type, { x, y, props, animation: more.animation }), w, h, ...(more.phase === 2 ? { phase: 2 } : {})
});

const badge = (x, y) => part("badge", x, y, 320, 52, { text: "HANDOUT // PC{{pc.number}}", fontSize: 22 });
const heading = (x, y) => part("title", x, y, 640, 90, { text: "{{pc.handoutTitle}}", fontSize: 40 }, { animation: { delayMs: 100 } });

const centred = (type, y, h, text, fontSize, delayMs = 0) =>
  part(type, 60, y, 1160, h, { text, fontSize, align: "center" }, { animation: { delayMs } });
const lineup = (x, y, w, h, look, delayMs) => part("block", x, y, w, h, { kind: "cast-lineup", look }, { animation: { delayMs, durationMs: 300 } });

const effect = (x, y, w, h, kind, more = {}) => part("effect", x, y, w, h, { kind, opacity: 0.6, ...more });

// ---- C "movie trailer": its own colours (not the theme's), letterbox bars, serif type and a slow push in.
const GOLD = "#c9a45c", IVORY = "#efe9dc", DIM = "#8d877a", RED = "#a3202c", SHADE = "#3a2f2a", BLACK = "#000000";
const fade = (delayMs, durationMs = 1400, kind = "fade") => ({ animation: { kind, delayMs, durationMs } });
const serif = (x, y, w, h, text, fontSize, props = {}, more = {}) =>
  part("text", x, y, w, h, { text, fontSize, color: IVORY, align: "center", font: "serif", ...props }, more);
const rect = (x, y, w, h, color, more) => part("shape", x, y, w, h, { shape: "rectangle", color, opacity: 1 }, more);
const vignette = () => effect(0, 0, 1280, 720, "vignette", { color: BLACK, opacity: 0.9 });
// the loading frame moves on when the camera stops, so its push is as short as its parts
const cinema = (parts, cameraMs = 9000) => {
  const layout = createLayout([...parts, rect(0, 0, 1280, 82, BLACK), rect(0, 638, 1280, 82, BLACK)]);
  layout.canvas.background = { kind: "gradient", from: "#07090f", to: "#1d1420", angle: 160 };
  layout.canvas.camera = { ...layout.canvas.camera, toScale: 1.05, durationMs: cameraMs };
  layout.canvas.transition = { kind: "fade-black", durationMs: 700, color: BLACK };
  return layout;
};
const cinemaLineup = (x, y, w, h, delayMs) => part("block", x, y, w, h,
  { kind: "cast-lineup", look: "cinema", accentColor: GOLD }, fade(delayMs, 900));

export const TEMPLATES = Object.freeze({
  loading: [
    {
      id: "a", label: "A風（中央の見出し＋走査線）",
      build: () => createLayout([
        effect(0, 0, 1280, 720, "scanline", { loop: "scan-flow", opacity: 0.35 }),
        centred("title", 270, 90, "ACT FILE ACCESS", 56),
        centred("text", 380, 56, "{{act.title}}", 30, 400),
        part("decoration", 440, 470, 400, 8, { shape: "bar" }, { animation: { delayMs: 700 } })
      ])
    },
    {
      id: "b", label: "B風（起動ログ）",
      build: () => createLayout([
        part("block", 140, 90, 1000, 540, { kind: "boot-log" }, { animation: { durationMs: 200 } })
      ])
    },
    {
      id: "c", label: "C 映画の予告編（暗転から）",
      build: () => cinema([
        vignette(),
        serif(240, 290, 800, 34, "TOKYO N◎VA", 22, { color: DIM, letterSpacing: 16 }, fade(200)),
        rect(540, 358, 200, 1, GOLD, fade(700)),
        serif(240, 388, 800, 34, "{{act.title}}", 20, { color: IVORY, letterSpacing: 8 }, fade(1100))
      ], 2500)
    }
  ],
  title: [
    {
      id: "a", label: "A風（大見出し＋クレジット）",
      build: () => createLayout([
        centred("title", 250, 150, "{{act.title}}", 84),
        centred("text", 440, 50, "RULER // {{act.ruler}}", 26, 500),
        centred("text", 495, 50, "SCENARIO // {{act.writer}}", 22, 650)
      ])
    },
    {
      id: "b", label: "B風（光が横切るタイトルカード）",
      build: () => createLayout([
        effect(120, 130, 1040, 460, "neon-frame", { loop: "sheen", opacity: 0.9 }),
        part("title", 160, 260, 960, 150, { text: "{{act.title}}", fontSize: 76, align: "center", textAnim: "converge", textAnimCharMs: 90 }),
        centred("text", 440, 50, "RL {{act.ruler}}", 24, 900)
      ])
    },
    {
      id: "c", label: "C 映画の予告編（題字）",
      build: () => cinema([
        vignette(),
        effect(190, -90, 900, 900, "ring", { color: GOLD, opacity: 0.12 }),
        serif(240, 150, 800, 30, "TOKYO N◎VA THE AXLERATION", 15, { color: DIM, letterSpacing: 9 }, fade(200)),
        rect(600, 200, 80, 2, GOLD, fade(600)),
        serif(60, 255, 1160, 150, "{{act.title}}", 92, { fontWeight: 900, letterSpacing: 8, textAnim: "converge", textAnimCharMs: 160 }, fade(900, 600)),
        rect(340, 440, 600, 1, GOLD, fade(2300)),
        serif(240, 462, 800, 36, "RULER　{{act.ruler}}", 22, { letterSpacing: 4 }, fade(2600)),
        serif(240, 506, 800, 32, "SCENARIO　{{act.writer}}", 18, { color: DIM, letterSpacing: 4 }, fade(2900)),
        serif(390, 560, 500, 30, "A NEW ACT BEGINS", 14, { color: GOLD, letterSpacing: 12 }, fade(3200))
      ])
    }
  ],
  trailer: [
    {
      id: "a", label: "A風（端末の枠に本文を打つ）",
      build: () => createLayout([
        part("title", 90, 50, 1100, 90, { text: "{{act.trailerTitle}}", fontSize: 52 }),
        effect(70, 160, 1140, 500, "neon-frame", { opacity: 0.8 }),
        part("text", 110, 195, 1060, 430, { text: "{{act.trailer}}", fontSize: 28, typewriter: true, typeCharMs: 40, typeMaxMs: 12000, cursor: true }, { animation: { delayMs: 500 } })
      ])
    },
    {
      id: "b", label: "B風（縦書き）",
      build: () => createLayout([
        part("title", 1040, 70, 160, 580, { text: "{{act.trailerTitle}}", fontSize: 52, writingMode: "vertical" }),
        part("text", 80, 70, 930, 580, { text: "{{act.trailer}}", fontSize: 30, writingMode: "vertical", typewriter: true, typeCharMs: 45, typeMaxMs: 12000 }, { animation: { delayMs: 400 } })
      ])
    },
    {
      id: "c", label: "C 映画の予告編（語り）",
      build: () => cinema([
        vignette(),
        serif(140, 112, 1000, 50, "{{act.trailerTitle}}", 30, { color: GOLD, letterSpacing: 8 }, fade(200)),
        rect(600, 180, 80, 1, RED, fade(600)),
        serif(190, 208, 900, 380, "{{act.trailer}}", 26, { lineHeight: 2.2, letterSpacing: 2, typewriter: true, typeCharMs: 60, typeMaxMs: 14000 }, fade(900, 300)),
        serif(390, 598, 500, 26, "TOKYO N◎VA", 13, { color: DIM, letterSpacing: 14 }, fade(1200))
      ])
    }
  ],
  ready: [
    {
      id: "a", label: "A風（見出し＋カード一覧）",
      build: () => createLayout([
        centred("title", 50, 100, "ACT READY", 72),
        centred("text", 165, 56, "{{act.title}}", 30, 150),
        lineup(60, 250, 1160, 430, "card", 300)
      ])
    },
    {
      id: "b", label: "B風（中央に丸い肖像）",
      build: () => createLayout([
        lineup(60, 80, 1160, 420, "circle", 0),
        centred("title", 530, 90, "ACT READY", 60, 400),
        centred("text", 625, 50, "{{act.title}}", 26, 550)
      ])
    },
    {
      id: "c", label: "C 映画の予告編（出演者）",
      build: () => cinema([
        vignette(),
        serif(240, 100, 800, 30, "CAST", 18, { color: GOLD, letterSpacing: 18 }, fade(100)),
        serif(60, 138, 1160, 62, "{{act.title}}", 34, { letterSpacing: 6 }, fade(300)),
        cinemaLineup(90, 220, 1100, 390, 700)
      ])
    }
  ],
  finale: [
    {
      id: "a", label: "A風（アクト名＋一覧）",
      build: () => createLayout([
        centred("title", 40, 100, "{{act.title}}", 60),
        centred("text", 150, 50, "RL {{act.ruler}}", 24, 150),
        lineup(60, 230, 1160, 450, "card", 300)
      ])
    },
    {
      id: "b", label: "B風（キャストを横並びに）",
      build: () => createLayout([
        lineup(20, 20, 1240, 520, "card", 0),
        centred("title", 555, 100, "{{act.title}}", 60, 500),
        centred("text", 660, 44, "SCENARIO {{act.writer}}", 20, 650)
      ])
    },
    {
      id: "c", label: "C 映画の予告編（本日公開）",
      build: () => cinema([
        effect(190, -250, 900, 900, "ring", { color: GOLD, opacity: 0.14 }),
        effect(0, 82, 1280, 556, "sparkle", { color: GOLD, opacity: 0.16, loop: "sparkle-drift" }),
        vignette(),
        serif(240, 90, 800, 24, "TOKYO N◎VA THE AXLERATION", 13, { color: DIM, letterSpacing: 10 }, fade(100)),
        serif(60, 114, 1160, 92, "{{act.title}}", 60, { fontWeight: 900, letterSpacing: 8, gradientText: true, gradientColor: GOLD, textAnim: "converge", textAnimCharMs: 120 }, fade(300, 600)),
        rect(150, 218, 370, 1, GOLD, fade(1100)),
        serif(520, 205, 240, 28, "NOW SHOWING", 14, { color: GOLD, letterSpacing: 8 }, fade(1300)),
        rect(760, 218, 370, 1, GOLD, fade(1100)),
        part("block", 90, 242, 1100, 350, { kind: "cast-lineup", look: "poster", accentColor: GOLD, staggerMs: 320 }, fade(1500, 900, "slide-up")),
        serif(140, 602, 1000, 28, "RULER　{{act.ruler}}", 17, { letterSpacing: 6 }, fade(2600))
      ])
    }
  ],
  "handout-assign": [
    {
      id: "a", label: "A風（本文→右に公開）",
      build: () => createLayout([
        badge(60, 40),
        heading(60, 110),
        part("text", 60, 220, 620, 450, { text: "{{pc.handout}}", typewriter: true, typeCharMs: 24 }, { animation: { delayMs: 300 } }),
        part("block", 740, 60, 480, 600, {}, { phase: 2, animation: { durationMs: 300 } })
      ])
    },
    {
      id: "b", label: "B風（左に丸い肖像）",
      build: () => createLayout([
        part("block", 50, 60, 480, 600, {}, { phase: 2, animation: { durationMs: 300 } }),
        badge(580, 40),
        heading(580, 110),
        part("text", 580, 220, 320, 50, { text: "CONNECTION : {{pc.connection}}", fontSize: 22, color: "theme:gold" }),
        part("text", 920, 220, 300, 50, { text: "SUIT : {{pc.suit}}", fontSize: 22, color: "theme:gold" }),
        part("text", 580, 290, 640, 380, { text: "{{pc.handoutText}}", typewriter: true, typeCharMs: 24 }, { animation: { delayMs: 300 } })
      ])
    },
    {
      id: "c", label: "C 映画の予告編（配役発表）",
      build: () => cinema([
        vignette(),
        serif(540, 84, 240, 200, "{{pc.number}}", 160, { color: SHADE, align: "right", fontWeight: 900 }, fade(0, 1800)),
        serif(100, 138, 300, 26, "HANDOUT ／ PC{{pc.number}}", 16, { color: GOLD, letterSpacing: 7, align: "left" }, fade(200)),
        serif(100, 182, 660, 70, "{{pc.handoutTitle}}", 44, { fontWeight: 800, letterSpacing: 3, align: "left" }, fade(500, 900, "slide-left")),
        rect(100, 272, 90, 3, RED, fade(900)),
        serif(100, 298, 660, 200, "{{pc.handoutText}}", 24, { align: "left", lineHeight: 2, typewriter: true, typeCharMs: 35 }, fade(1100, 300)),
        serif(100, 516, 660, 30, "コネ　{{pc.connection}}　　推奨スート　{{pc.suit}}", 18, { color: DIM, align: "left" }, fade(1400)),
        serif(100, 556, 660, 34, "PS　{{pc.ps}}", 22, { color: GOLD, align: "left" }, fade(1700)),
        rect(810, 110, 1, 500, GOLD, fade(600)),
        part("block", 850, 100, 380, 525, { kind: "assign-reveal", accentColor: GOLD, look: "cinema" }, { ...fade(0, 600), phase: 2 })
      ])
    }
  ]
});
