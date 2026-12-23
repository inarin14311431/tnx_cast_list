import { actShowcaseCssEntry, actShowcaseCss, stripSceneScope } from "./helpers/act-showcase-css.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("cinematic route is owned by the page identity and centralized public service", async () => {
  const [source, service] = await Promise.all([
    read("js/act-showcase-page.js"),
    read("js/public-showcase-service.js")
  ]);
  assert.match(source, /document\.body\?\.id === "act-showcase-page"/);
  assert.match(source, /prepareNeoTokyoLoading\(cinematicIntro\)/);
  assert.match(source, /runNeoTokyoIntro\(\{ intro: cinematicIntro, model \}\)/);
  assert.match(source, /renderPoster\(model\)/);
  assert.match(source, /loadPublicShowcase\(slug\)/);
  assert.match(service, /get_public_act_showcase/);
  assert.doesNotMatch(source, /bgSample|\/rest\/v1\/rpc\/get_public_act_showcase/);
});

test("ACT system access is automatic while title and later narrative phases wait for explicit advance", async () => {
  const source = await read("js/act-showcase-neotokyo.js");
  const { INTRO_SCENES } = await import("../js/act-showcase-neotokyo.js");
  // the intro plays the scene frames in the order of the table, opening first and the summary last
  assert.deepEqual(
    INTRO_SCENES.map(scene => [scene.frame, scene.patterns.a.name]),
    [
      ["loading", "showOpening"],
      ["title", "showActTitle"],
      ["trailer", "showTrailer"],
      ["handout-assign", "showHandoutsAndAssigns"],
      ["ready", "showSummary"]
    ]
  );
  assert.match(source, /for \(const scene of INTRO_SCENES\) \{[\s\S]*?await playWithFallback\(\s*scene\.patterns,\s*model\.scenes\?\.\[scene\.frame\],\s*draw => draw\(state, model, scene\),[\s\S]*?\);\s*if \(state\.finished\) return;/);
  // pattern B and the custom pattern exist for every frame the intro plays: loading, title, trailer, handout / assignment and ACT READY
  assert.deepEqual(INTRO_SCENES.map(scene => Object.keys(scene.patterns)), [["a", "b", "custom"], ["a", "b", "c", "custom"], ["a", "b", "custom"], ["a", "b", "custom"], ["a", "b", "custom"]]);
  assert.equal(INTRO_SCENES[0].patterns.b.name, "showOpeningB");
  assert.equal(INTRO_SCENES[3].patterns.b.name, "showHandoutAssignsB");
  assert.equal(INTRO_SCENES[1].patterns.b.name, "showActTitleB");
  assert.equal(INTRO_SCENES[1].patterns.c.name, "showActTitleC");
  assert.equal(INTRO_SCENES[2].patterns.b.name, "showTrailerB");
  assert.equal(INTRO_SCENES[4].patterns.b.name, "showReadyB");
  const openingBody = source.slice(source.indexOf("async function showOpening"), source.indexOf("async function showActTitle"));
  const titleBody = source.slice(source.indexOf("async function showActTitle"), source.indexOf("async function showTrailer"));
  const trailerBody = source.slice(source.indexOf("async function showTrailer"), source.indexOf("async function showHandoutAndAssign"));
  assert.doesNotMatch(openingBody, /waitForAdvance/);
  assert.match(titleBody, /waitForAdvance\(state, "NEXT \/\/ ACT TRAILER"\)/);
  assert.match(trailerBody, /waitForAdvance\(state, "NEXT \/\/ HANDOUT 01"\)/);
  assert.match(source, /waitForAdvance\(state, `ASSIGN \/\/ PC\$\{pcNumber\}`\)/);
  assert.match(source, /NEXT \/\/ ACT SUMMARY/);
  assert.match(source, /OPEN FULL SHOWCASE/);
});

test("title and summary screens no longer duplicate the subtitle already shown on #opening-subtitle", async () => {
  const [neotokyo, enhancer, hierarchyCss] = await Promise.all([
    read("js/act-showcase-neotokyo.js"),
    read("js/act-showcase-cinematic-enhancer.js"),
    stripSceneScope(actShowcaseCss("act-showcase-neotokyo-hierarchy"))
  ]);
  // js/act-showcase-neotokyo.js's showActTitle()/showSummary() used to read model.heroSubTitle via
  // getActOverview() and build a .neotokyo-sequence__act-overview / .neotokyo-sequence__overview-intro
  // box labeled "ACT OVERVIEW // アクト概要" on each screen. #opening-subtitle already shows the exact
  // same label (via this CSS file's `#opening-subtitle:before{content:"ACT OVERVIEW // アクト概要"}`)
  // immediately followed by model.heroSubTitle itself, so those boxes were a pure duplicate. Confirmed
  // by live rendering before removing them.
  assert.doesNotMatch(neotokyo, /getActOverview|neotokyo-sequence__act-overview|neotokyo-sequence__overview-intro/);
  assert.match(hierarchyCss, /#opening-subtitle:before\{[^}]*content:"ACT OVERVIEW \/\/ アクト概要"/);
  // js/act-showcase-cinematic-enhancer.js used to delete those same boxes right after this file built
  // them; that removal (and the now-empty summary-screen branch it lived in) is gone too, since the
  // boxes are never created in the first place. enhanceTitle()'s own title-logo decoration is untouched.
  assert.doesNotMatch(enhancer, /neotokyo-sequence__act-overview|neotokyo-sequence__overview-intro/);
  assert.match(enhancer, /title\.classList\.add\("is-cinematic-title"\)/);
});

test("NeoTokyo handout remains visible and shifts left while ASSIGN opens on the right", async () => {
  const [source, css] = await Promise.all([
    read("js/act-showcase-neotokyo.js"),
    actShowcaseCss("act-showcase-neotokyo-linked")
  ]);
  const body = source.slice(source.indexOf("async function showHandoutAndAssign"), source.indexOf("function createAssignedCast"));
  assert.match(body, /neotokyo-sequence__screen--linked/);
  assert.match(body, /neotokyo-sequence__handout-panel/);
  assert.match(body, /neotokyo-sequence__assign-panel/);
  assert.match(body, /sequence\.classList\.add\("is-splitting"\)/);
  assert.match(body, /assignPanel\.replaceChildren\(search\)/);
  assert.match(body, /assignPanel\.replaceChildren\(castCard\)/);
  assert.match(css, /is-splitting .*grid-template-columns/s);
  assert.match(css, /neotokyo-linked-cast-in/);
});

test("participation role is an explicit ASSIGN slot, not a fallback handout title", async () => {
  const [source, css] = await Promise.all([
    read("js/act-showcase-neotokyo.js"),
    stripSceneScope(actShowcaseCss("act-showcase-neotokyo-hierarchy"))
  ]);
  const handoutBody = source.slice(source.indexOf("async function showHandoutAndAssign"), source.indexOf("function createAssignedCast"));
  assert.match(handoutBody, /const handoutTitle = clean\(handout\.title\) \|\| `PC\$\{pcNumber\} HANDOUT`/);
  assert.doesNotMatch(handoutBody, /handoutTitle = .*participationRole/);
  assert.match(source, /ASSIGN SLOT \/\/ 参加スタイル枠/);
  assert.match(source, /participation_role/);
  assert.match(css, /neotokyo-sequence__role-slot/);
});

test("NeoTokyo assignment preserves search, match and assigned sequence", async () => {
  const source = await read("js/act-showcase-neotokyo.js");
  assert.match(source, /SEARCHING CAST\.\.\./);
  assert.match(source, /MATCH FOUND/);
  assert.match(source, /CAST ASSIGNED/);
  assert.match(source, /ALL CASTS ASSIGNED/);
  assert.match(source, /ACT READY/);
});

test("NeoTokyo loader stays hidden after phase 6 exits", async () => {
  const [html, css, page] = await Promise.all([
    read("act-showcase.html"),
    stripSceneScope(actShowcaseCss("act-showcase-neotokyo-hierarchy")),
    read("js/act-showcase-page.js")
  ]);
  assert.match(html, /id="act-showcase-status" class="showcase-loading"/);
  assert.match(page, /status\.hidden = true/);
  assert.match(css, /^\.showcase-loading\[hidden\]\{display:none\}/);
});

test("NeoTokyo intro supports current trailer data and safe missing-data fallback", async () => {
  const [page, sequence] = await Promise.all([
    read("js/act-showcase-page.js"),
    read("js/act-showcase-neotokyo.js")
  ]);
  assert.match(page, /data\.trailer \|\| data\.actTrailer \|\| data\.trailerText \|\| data\.trailerBody \|\| data\.intro/);
  assert.match(sequence, /SAMPLE_TRAILER_MESSAGE/);
  assert.match(sequence, /公開用アクトトレーラーは未登録です/);
});

test("NeoTokyo assets are reachable through the CSS entry and page imports", async () => {
  const [entry, page] = await Promise.all([
    actShowcaseCssEntry(),
    read("js/act-showcase-page.js")
  ]);
  assert.match(entry, /act-showcase-neotokyo\.css/);
  assert.match(entry, /act-showcase-neotokyo-linked\.css/);
  assert.match(entry, /act-showcase-neotokyo-hierarchy\.css/);
  assert.match(page, /act-showcase-neotokyo\.js/);
});

test("NeoTokyo cast images keep protocol validation", async () => {
  const source = await read("js/act-showcase-neotokyo.js");
  assert.match(source, /safeImageUrl/);
  assert.match(source, /\["http:", "https:"\]\.includes\(url\.protocol\)/);
});

test("assigned cast remains visible when reduced motion disables its animation", async () => {
  const css = stripSceneScope(await actShowcaseCss("act-showcase-neotokyo"));
  const rule = css.match(/\.neotokyo-sequence__cast\{([^}]+)\}/)[1];
  assert.match(rule, /opacity:1;/);
  assert.match(rule, /transform:none;/);
});
