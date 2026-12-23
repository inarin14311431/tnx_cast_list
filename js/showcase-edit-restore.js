import { supabase } from "./supabase-client.js";
import { requireAuth } from "./auth-state.js?v=a766246e";
import { escapeHtml, escapeAttribute } from "./dom-escape.js?v=46402d5f";
import { planShowcaseRestore, findArchiveCast, isArchiveSerial } from "./showcase-restore-matching.js?v=4499fe96";
import { castNumberFromSlot } from "./showcase-cast-number.js?v=944a948e";
import { splitSavedFullName } from "./showcase-copy-source.js?v=8c89fbcc";
import { splitReading } from "./act-poster-layout.js?v=683febc8";
import { formatCustomScenesField } from "./showcase-custom-scenes.js?v=00a67a55";
import { formatSceneSelectionField } from "./act-showcase-scenes.js?v=a4f64116";

const MAX_CASTS = 6;
const RESTORE_PARAM = "edit";
const elements = {
  host: document.querySelector(".showcase-panel .showcase-panel__body.form-grid"),
  pageTitle: document.querySelector("#page-title"),
  actName: document.querySelector("#act-name"),
  showcaseTheme: document.querySelector("#showcase-theme"),
  showcaseScenes: document.querySelector("#showcase-scenes"),
  showcaseCustomScenes: document.querySelector("#showcase-custom-scenes"),
  rulerName: document.querySelector("#ruler-name"),
  publishSlug: document.querySelector("#publish-slug"),
  introText: document.querySelector("#intro-text"),
  backgroundUrl: document.querySelector("#background-url"),
  backgroundFile: document.querySelector("#background-file"),
  publicGrid: document.querySelector("#public-cast-grid"),
  libraryStatus: document.querySelector("#library-status"),
  privateStatus: document.querySelector("#private-library-status"),
  selectedCasts: document.querySelector("#selected-casts"),
  manualAddButton: document.querySelector("#add-manual-cast")
};

let currentUser = null;
let ownedActs = [];
let restoreSelect = null;
let restoreButton = null;
let restoreStatus = null;

mountRestorePanel();
void initializeRestore();

function mountRestorePanel() {
  // The generator page carries the panel (the band under the header); only a page without it gets one built here.
  const existing = document.querySelector("#owned-showcase-restore");
  if (existing) {
    restoreSelect = existing.querySelector("#owned-showcase-select");
    restoreButton = existing.querySelector("#load-owned-showcase");
    restoreStatus = existing.querySelector("#owned-showcase-status");
    return;
  }
  if (!elements.host) return;
  const section = document.createElement("section");
  section.id = "owned-showcase-restore";
  section.className = "private-history-selector form-grid__wide";
  section.setAttribute("aria-labelledby", "owned-showcase-restore-heading");
  section.innerHTML = `
    <header class="private-history-selector__header">
      <h3 id="owned-showcase-restore-heading">自分のアクト紹介を読み込む <small>OWNED SHOWCASE / EDIT RESTORE</small></h3>
      <p>RE-EDIT</p>
    </header>
    <p class="private-history-selector__lead">公開済みの自分のアクト紹介を選び、アクト情報・背景・出演順・参加枠・一言・ハンドアウトを編集欄へ復元します。読み込み後は通常どおり再生成・再公開できます。</p>
    <div class="selector-controls">
      <label>アクト紹介<select id="owned-showcase-select" disabled><option value="">読み込み中…</option></select></label>
      <button id="load-owned-showcase" class="manual-cast-add" type="button" disabled>読み込む <small>LOAD TO FORM</small></button>
    </div>
    <p id="owned-showcase-status" class="generator-status">自分のアクト紹介を確認中…</p>`;
  elements.host.prepend(section);
  restoreSelect = section.querySelector("#owned-showcase-select");
  restoreButton = section.querySelector("#load-owned-showcase");
  restoreStatus = section.querySelector("#owned-showcase-status");
}

async function initializeRestore() {
  if (!restoreSelect || !restoreButton) return;
  currentUser = await requireAuth();
  if (!currentUser) return;

  restoreSelect.addEventListener("change", () => {
    restoreButton.disabled = !restoreSelect.value;
  });
  restoreButton.addEventListener("click", () => {
    const slug = normalizeSlug(restoreSelect.value);
    if (!slug) return;
    const url = new URL(location.href);
    url.searchParams.set(RESTORE_PARAM, slug);
    location.assign(url.href);
  });

  await loadOwnedShowcases();

  const requestedSlug = normalizeSlug(new URLSearchParams(location.search).get(RESTORE_PARAM));
  if (!requestedSlug) return;
  restoreSelect.value = requestedSlug;
  restoreButton.disabled = false;
  await restoreOwnedShowcase(requestedSlug);
}

async function loadOwnedShowcases() {
  setRestoreStatus("自分のアクト紹介を読み込み中…");
  const { data, error } = await supabase
    .from("acts")
    .select("slug,act_name,ruler_name,showcase_public,showcase_updated_at,updated_at")
    .eq("published_by", currentUser.id)
    .not("showcase_data", "is", null)
    .order("showcase_updated_at", { ascending: false, nullsFirst: false });

  if (error) {
    console.error("Owned showcases could not be listed.", error);
    restoreSelect.innerHTML = '<option value="">取得できませんでした</option>';
    setRestoreStatus("自分のアクト紹介を取得できませんでした。", "error");
    return;
  }

  ownedActs = data || [];
  restoreSelect.disabled = false;
  restoreSelect.innerHTML = ownedActs.length
    ? `<option value="">選択してください</option>${ownedActs.map(act => `<option value="${escapeAttribute(act.slug)}">${escapeHtml(act.act_name || act.slug)} // ${escapeHtml(act.slug)}</option>`).join("")}`
    : '<option value="">公開済みのアクト紹介はありません</option>';
  setRestoreStatus(
    ownedActs.length ? `${ownedActs.length}件の自分のアクト紹介を読み込みました。` : "再編集できる公開済みアクト紹介はありません。",
    ownedActs.length ? "success" : ""
  );
}

async function restoreOwnedShowcase(slug) {
  try {
    setRestoreStatus("編集データを取得中…");
    await waitForGeneratorLibrary();

    const { data, error } = await supabase.rpc("get_owned_act_showcase_editor", { p_slug: slug });
    if (error) throw error;
    const showcase = data?.showcaseData;
    const casts = Array.isArray(showcase?.casts) ? showcase.casts.slice(0, MAX_CASTS) : [];
    const participants = Array.isArray(data?.participants) ? data.participants : [];
    if (!showcase || typeof showcase !== "object") throw new Error("保存済みのアクト紹介データを確認できませんでした。");
    if (!casts.length) throw new Error("保存済みの出演キャスト情報を確認できませんでした。");

    // The generator forgets which pictures it uploaded or retired before it clears the rows (js/showcase-manual-image.js).
    document.dispatchEvent(new CustomEvent("tnx:showcase-restore-start"));
    await clearSelections();
    restoreBasicFields(data, showcase, slug);
    const ruler = document.querySelector("#ruler-participation");
    if (ruler) ruler.checked = data?.rulerParticipation === true;
    const fallbackCount = await restoreCasts(casts, participants);

    // The publish column learns that this act is already published (its buttons read "update and republish").
    document.dispatchEvent(new CustomEvent("tnx:showcase-restored", { detail: { slug } }));

    const cleanUrl = new URL(location.href);
    cleanUrl.searchParams.delete(RESTORE_PARAM);
    history.replaceState(null, "", cleanUrl.href);

    setRestoreStatus(
      fallbackCount
        ? `アクト紹介を復元しました。${fallbackCount}名は公開キャストにも自分の非公開キャストにも見つからないため手動枠として復元しています。内容を確認して再生成してください。`
        : `アクト紹介を復元しました。${casts.length}名の出演枠と保存済み情報を編集できます。`,
      fallbackCount ? "error" : "success"
    );
  } catch (error) {
    console.error("Owned showcase could not be restored.", error);
    setRestoreStatus(error?.message || "アクト紹介を復元できませんでした。", "error");
  }
}

export function restoreBasicFields(data, showcase, slug) {
  setField(elements.pageTitle, showcase.pageTitle || "ACT CAST FILE");
  setField(elements.actName, showcase.actName || data?.actName || slug);
  setField(elements.showcaseTheme, ["nova", "intron", "vlad", "lutetia"].includes(showcase.theme) ? showcase.theme : "nova");
  elements.showcaseTheme?.dispatchEvent(new Event("change", { bubbles: true }));
  // Always written, also when empty, so the composition of a previously restored act does not leak into this one.
  setField(elements.showcaseScenes, formatSceneSelectionField(showcase.scenes));
  setField(elements.showcaseCustomScenes, formatCustomScenesField(showcase.customScenes));
  setField(elements.rulerName, showcase.rulerName || data?.rulerName || "");
  setField(elements.introText, showcase.trailer?.body || showcase.intro || "");

  if (elements.publishSlug) {
    elements.publishSlug.value = slug;
    elements.publishSlug.dataset.edited = "true";
    dispatchInput(elements.publishSlug);
    elements.publishSlug.dispatchEvent(new Event("change", { bubbles: true }));
  }

  if (elements.backgroundFile) elements.backgroundFile.value = "";
  setField(elements.backgroundUrl, showcase.background || "");
}

async function restoreCasts(casts, participants) {
  let fallbackCount = 0;
  const plan = planShowcaseRestore(casts, participants);

  for (let index = 0; index < plan.length; index += 1) {
    const { cast: savedCast = {}, participant } = plan[index];
    let row = null;

    // Only a participant whose card is not selected yet may be clicked: clicking a selected card removes it.
    if (participant?.characterId && !findSelectedRow(participant.characterId)) {
      const card = findPublicCard(participant.characterId);
      if (card) {
        card.click();
        row = await waitFor(() => findSelectedRow(participant.characterId), 1800);
      }
    }

    if (!row) row = await selectArchiveRow(savedCast.serial);

    if (!row) {
      const previousCount = selectedRowCount();
      // "手動で追加" opens a form now; restoring asks the generator for an empty manual row and fills it below.
      document.dispatchEvent(new CustomEvent("tnx:showcase-add-manual-cast"));
      row = await waitFor(() => findRowByIndex(previousCount), 1200);
      if (participant || isArchiveSerial(savedCast.serial)) fallbackCount += 1;
      if (row) fillManualIdentity(row, savedCast);
    }

    if (!row) continue;
    fillCastNumber(row, savedCast.slot, index);
    fillRoleAndHandout(row, savedCast, participant);
    await fillTagline(row, savedCast.tagline);
  }

  return fallbackCount;
}

// Picks the registered cast of a saved card from the generator's libraries. null when it is not there.
async function selectArchiveRow(serial) {
  const libraries = { publicCharacters: [], ownPrivateCharacters: [] };
  document.dispatchEvent(new CustomEvent("tnx:showcase-library-request", { detail: libraries }));
  const match = findArchiveCast(serial, libraries, id => Boolean(findSelectedRow(id)));
  if (!match) return null;
  const detail = { source: match.source, characterId: match.character.id, selected: false };
  document.dispatchEvent(new CustomEvent("tnx:showcase-select-archive-cast", { detail }));
  return detail.selected ? waitFor(() => findSelectedRow(match.character.id), 1800) : null;
}

export function fillCastNumber(row, slot, index) {
  const number = castNumberFromSlot(slot, index);
  setControl(row.querySelector('[data-field="cast-no"]'), number === index + 1 ? "" : String(number));
}

function findPublicCard(characterId) {
  return [...(elements.publicGrid?.querySelectorAll("[data-public-character-id]") || [])]
    .find(card => String(card.dataset.publicCharacterId || "") === String(characterId));
}

export function findSelectedRow(characterId) {
  return [...(elements.selectedCasts?.querySelectorAll("[data-selected-index][data-character-id]") || [])]
    .find(row => String(row.dataset.characterId || "") === String(characterId));
}

export function findRowByIndex(index) {
  return elements.selectedCasts?.querySelector(`[data-selected-index="${index}"]`) || null;
}

export function selectedRowCount() {
  return elements.selectedCasts?.querySelectorAll("[data-selected-index]").length || 0;
}

export async function clearSelections() {
  for (let guard = 0; guard < MAX_CASTS + 2; guard += 1) {
    const remove = elements.selectedCasts?.querySelector('[data-action="remove"]');
    if (!remove) break;
    remove.click();
    await nextFrame();
  }
}

export function fillManualIdentity(row, savedCast) {
  // The published name is "“handle” name" and the reading "“handle reading” name reading": each goes back to its own field.
  const { handle, name } = splitSavedFullName(savedCast.fullName);
  const { handleReading, nameReading } = splitReading(savedCast.reading);
  setControl(row.querySelector('[data-field="manual-handle"]'), handle);
  setControl(row.querySelector('[data-field="manual-name"]'), name || "名称未登録");
  setControl(row.querySelector('[data-field="manual-handle-kana"]'), handleReading);
  setControl(row.querySelector('[data-field="manual-name-kana"]'), nameReading);
  setControl(row.querySelector('[data-field="manual-styles"]'), (savedCast.styles || []).map(style => String(style?.label || "").trim()).filter(Boolean).join(" / "));
  setControl(row.querySelector('[data-field="manual-player"]'), getMetaValue(savedCast, "PLAYER"));
  setControl(row.querySelector('[data-field="manual-affiliation"]'), getMetaValue(savedCast, "AFFILIATION"));
  setControl(row.querySelector('[data-field="manual-age"]'), getMetaValue(savedCast, "AGE"));
  const [gender = "", rank = ""] = getMetaValue(savedCast, "GENDER / RANK").split(" / ");
  setControl(row.querySelector('[data-field="manual-gender"]'), gender);
  setControl(row.querySelector('[data-field="manual-rank"]'), rank);
  // The picture the cast was published with (a manual cast saved before pictures existed has the placeholder, which is left empty).
  const imageUrl = String(savedCast.imageUrl || "").trim();
  if (imageUrl && !/\/assets\/placeholders\/scan-failed\.webp(?:[?#].*)?$/.test(imageUrl)) setControl(row.querySelector('[data-field="manual-image-url"]'), imageUrl);
}

export function fillRoleAndHandout(row, savedCast, participant) {
  const role = String(participant?.participationRole || deriveRole(savedCast)).trim();
  const roleField = row.querySelector('[data-field="quote"]');
  if (roleField) setSelectOrInput(roleField, role);

  const body = String(savedCast?.handout?.body || "");
  setControl(
    row.querySelector('[data-field="description"]'),
    body.trim() === "ハンドアウト詳細は未登録です。" ? "" : body
  );
}

export async function fillTagline(row, value) {
  const text = stripOuterQuote(String(value || "").trim());
  const field = await waitFor(() => row.querySelector('[data-field="tagline"]'), 1800);
  if (field) setControl(field, text);
}

function deriveRole(savedCast) {
  const primary = (savedCast?.styles || []).find(style => style?.handoutRole);
  if (primary?.label) return normalizeStyleLabel(primary.label);
  const title = String(savedCast?.handout?.title || "").trim();
  if (/共通ハンドアウト/.test(title)) return "共通";
  const match = title.match(/[『「](.+?)[』」]用ハンドアウト/);
  return match?.[1] || "";
}

function setSelectOrInput(field, value) {
  if (!field) return;
  if (field.tagName === "SELECT") {
    const normalized = normalizeStyleLabel(value);
    const option = [...field.options].find(item => normalizeStyleLabel(item.value) === normalized);
    field.value = option?.value || value;
  } else {
    field.value = value;
  }
  dispatchInput(field);
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

export function setField(field, value) {
  if (!field) return;
  field.value = String(value ?? "");
  dispatchInput(field);
}

export function setControl(field, value) {
  if (!field) return;
  field.value = String(value ?? "");
  dispatchInput(field);
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

function dispatchInput(field) {
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

export async function waitForGeneratorLibrary() {
  const loaded = node => {
    const text = String(node?.textContent || "");
    return Boolean(text) && !text.includes("読み込み中");
  };
  await waitFor(() => loaded(elements.libraryStatus) && (!elements.privateStatus || loaded(elements.privateStatus)), 12000);
}

export function waitFor(predicate, timeoutMs) {
  return new Promise(resolve => {
    const started = performance.now();
    const check = () => {
      const result = predicate();
      if (result) return resolve(result);
      if (performance.now() - started >= timeoutMs) return resolve(null);
      requestAnimationFrame(check);
    };
    check();
  });
}

function nextFrame() {
  return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

function getMetaValue(savedCast, label) {
  const row = (savedCast?.meta || []).find(item => String(item?.label || "").trim().toUpperCase() === label);
  const value = String(row?.value || "").trim();
  return value === "—" ? "" : value;
}

function stripOuterQuote(value) {
  const pairs = [["“", "”"], ["\"", "\""], ["「", "」"], ["『", "』"]];
  for (const [open, close] of pairs) {
    if (value.startsWith(open) && value.endsWith(close) && value.length >= open.length + close.length) {
      return value.slice(open.length, value.length - close.length).trim();
    }
  }
  return value;
}

function normalizeStyleLabel(value) {
  return String(value || "").normalize("NFKC").replace(/HANDOUT ROLE/gi, "").replace(/[◎●]/g, "").replace(/\s+/g, "").trim();
}

function normalizeSlug(value) {
  return String(value || "").normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
}

function setRestoreStatus(message, state = "") {
  if (!restoreStatus) return;
  restoreStatus.textContent = message;
  restoreStatus.className = `generator-status${state ? ` is-${state}` : ""}`;
}

