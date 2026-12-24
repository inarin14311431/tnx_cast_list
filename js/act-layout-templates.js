// Ready-made layouts to start a custom frame from, close to patterns A and B (not identical). Pure data.
import { createLayout, createPart } from "./act-layout-core.js?v=348572c6";

const part = (type, x, y, w, h, props = {}, more = {}) => ({
  ...createPart(type, { x, y, props, animation: more.animation }), w, h, ...(more.phase === 2 ? { phase: 2 } : {})
});

const badge = (x, y) => part("badge", x, y, 320, 52, { text: "HANDOUT // PC{{pc.number}}", fontSize: 22 });
const heading = (x, y) => part("title", x, y, 640, 90, { text: "{{pc.handoutTitle}}", fontSize: 40 }, { animation: { delayMs: 100 } });

const centred = (type, y, h, text, fontSize, delayMs = 0) =>
  part(type, 60, y, 1160, h, { text, fontSize, align: "center" }, { animation: { delayMs } });
const lineup = (x, y, w, h, look, delayMs) => part("block", x, y, w, h, { kind: "cast-lineup", look }, { animation: { delayMs, durationMs: 300 } });

const effect = (x, y, w, h, kind, more = {}) => part("effect", x, y, w, h, { kind, opacity: 0.6, ...more });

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
    }
  ]
});
