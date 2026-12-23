import { actShowcaseCssEntry, actShowcaseCss, stripSceneScope } from "./helpers/act-showcase-css.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { assertVersionedMatch } from "./helpers/cache-version.mjs";

const read = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("showcase generator exposes ACT TRAILER instead of intro wording", async () => {
  const html = await read("showcase-generator.html");
  assert.match(html, /アクトトレーラー/);
  assert.match(html, /ACT TRAILER \/\/ プレアクトで読み上げるトレーラー/);
  assert.match(html, /id="intro-text"/);
  assert.doesNotMatch(html, />イントロ文</);
});

test("current dynamic publisher stores trailer and not legacy intro", async () => {
  const [loader, publisher] = await Promise.all([
    read("js/showcase-generator-loader.js"),
    read("js/showcase-dynamic-publish-v3.js")
  ]);
  assertVersionedMatch(loader, /showcase-dynamic-publish-v3\.js\?v=VERSION/);
  assert.match(publisher, /version: 2/);
  assert.match(publisher, /trailer: trailerBody \? \{ title: "アクトトレーラー", body: trailerBody \} : null/);
  assert.doesNotMatch(publisher, /\n\s*intro:/);
});

test("final ACT TRAILER keeps the English main heading and localizes the duplicate subtitle", async () => {
  const source = await read("js/act-showcase-final-trailer.js");
  assert.match(source, /poster-v2-trailer-stage__heading", "ACT TRAILER"/);
  assert.match(source, /return "アクトトレーラー"/);
  assert.match(source, /\^ACT\\s\*TRAILER\$\/i/);
});

test("showcase publish normalizes nested handle quotation marks without changing stored character data", async () => {
  const [publisher, normalizer] = await Promise.all([
    read("js/showcase-dynamic-publish-v3.js"),
    read("js/showcase-handle-normalizer.js")
  ]);
  assert.match(publisher, /normalizeDisplayQuotes/);
  assert.match(publisher, /fullName: normalizeDisplayQuotes/);
  assert.match(normalizer, /cast-pick-card__handle/);
  assert.match(normalizer, /selected-cast__identity h3/);
  assert.doesNotMatch(normalizer, /supabase|\.update\(|\.insert\(|\.upsert\(/i);
});

test("cinematic enhancer loads before the canonical page module through bootstrap", async () => {
  const [bootstrap, entry] = await Promise.all([
    read("js/act-showcase-bootstrap.js"),
    actShowcaseCssEntry()
  ]);
  const enhancerIndex = bootstrap.indexOf("act-showcase-cinematic-enhancer.js");
  const pageIndex = bootstrap.indexOf("act-showcase-page.js");
  assert.ok(enhancerIndex >= 0 && pageIndex > enhancerIndex);
  assert.match(entry, /act-showcase-cinematic\.css/);
});

test("legacy trailer payload fallback stays in the canonical model without a second RPC bridge", async () => {
  const [enhancer, page] = await Promise.all([
    read("js/act-showcase-cinematic-enhancer.js"),
    read("js/act-showcase-page.js")
  ]);
  assert.match(page, /data\.trailer \|\| data\.actTrailer \|\| data\.trailerText \|\| data\.trailerBody \|\| data\.intro/);
  assert.doesNotMatch(enhancer, /showcaseMode|bgSample|get_public_act_showcase|\/rest\/v1\/rpc\//);
});

test("act title uses cinematic reveal while multiline fitting is owned by cinematic-v2", async () => {
  const [enhancer, css] = await Promise.all([
    read("js/act-showcase-cinematic-enhancer.js"),
    stripSceneScope(actShowcaseCss("act-showcase-cinematic-v2"))
  ]);
  assert.match(enhancer, /is-cinematic-title/);
  assert.doesNotMatch(enhancer, /whiteSpace = "nowrap"|fitSingleLineTitle/);
  assert.match(css, /act-title--logo\.showcase-fit-title\{[\s\S]*white-space:normal/);
});

test("ACT FILE ACCESS uses a dedicated cinematic access treatment", async () => {
  const [enhancer, builder, layout, css] = await Promise.all([
    read("js/act-showcase-cinematic-enhancer.js"),
    read("js/act-showcase-neotokyo.js"),
    read("js/act-showcase-cinematic-layout-v2.js"),
    actShowcaseCss("act-showcase-cinematic")
  ]);
  // The builder emits the final access copy and NODE label itself; the enhancers no longer overwrite them.
  // the step number and the progress value come from the loading row of INTRO_SCENES ("01", 5)
  assert.match(builder, /\{ frame: "loading", step: "01", progress: 5, patterns: Object\.freeze\(\{ a: showOpening, b: showOpeningB, custom: showOpeningCustom \}\) \}/);
  assert.match(builder, /eyebrow: `\$\{scene\.step\} \/\/ N◎VA MUNICIPAL DATABASE`/);
  assert.match(builder, /title: "ACT FILE \/\/ ACCESS"/);
  assert.match(builder, /sub: "ESTABLISHING PUBLIC SESSION"/);
  assert.match(builder, /textNode\("span", "", "NODE \/\/ TOKYO N◎VA"\)/);
  assert.match(builder, /title\.textContent = "ACT FILE \/\/ ACCESS"/);
  assert.match(builder, /sub\.textContent = "CONNECTING TO PUBLIC ACT FILE…"/);
  assert.match(builder, /setProgress\(state, scene\.progress, "ACT FILE ACCESS"\)/);
  assert.doesNotMatch(builder, /SYSTEM ACCESS|公開アクトファイルへ接続中|NODE \/\/ NEOTOKYO/);
  assert.doesNotMatch(enhancer, /ACT FILE \/\/ ACCESS|ESTABLISHING PUBLIC SESSION|opening-title|opening-sub/);
  assert.doesNotMatch(layout, /normalizeNodeLabel|NEOTOKYO/);
  assert.match(enhancer, /is-cinematic-access/);
  assert.match(enhancer, /PUBLIC ACCESS \/\/ AUTHORIZED/);
  assert.match(css, /cinematic-aperture/);
  assert.match(css, /cinematic-access-scan/);
});

test("ACT TRAILER is presented as PC terminal input with a blinking cursor", async () => {
  const [enhancer, css] = await Promise.all([
    read("js/act-showcase-cinematic-enhancer.js"),
    actShowcaseCss("act-showcase-cinematic")
  ]);
  assert.match(enhancer, /ACT_TRAILER\.TXT/);
  assert.match(enhancer, /INPUT MODE \/\/ REC/);
  assert.match(enhancer, /is-terminal-readout/);
  assert.match(css, /cinematic-cursor/);
  assert.match(css, /Share Tech Mono/);
});

test("cinematic override follows CSS audit rule and contains no important declarations", async () => {
  const css = await actShowcaseCss("act-showcase-cinematic");
  assert.doesNotMatch(css, /!important/);
});

test("finale access gate uses the destiny phrase with an intentional two-line title", async () => {
  const [polish, emphasis] = await Promise.all([
    read("js/act-showcase-cinematic-polish.js"),
    actShowcaseCss("act-showcase-visual-emphasis")
  ]);
  assert.match(polish, /ACT ENTRY \/\/ AUTHORIZED/);
  assert.match(polish, /\["THUS OPENS", "THE GATE OF DESTINY"\]/);
  assert.match(polish, /neotokyo-finale__access-title-line/);
  assert.match(polish, /OPEN FULL SHOWCASE/);
  assert.doesNotMatch(polish, /ACCESS \/\/ AUTHORIZED|label\.textContent = "ACCESS ACT"/);
  assert.match(emphasis, /neotokyo-finale__access-title-line\{[\s\S]*display:block/);
  assert.match(emphasis, /white-space:nowrap/);
  assert.doesNotMatch(emphasis, /!important/);
});
