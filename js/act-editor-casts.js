// The cast assignment of the standalone editor: reads the public casts and fills CAST1..6 (shown in a dialog).

import { MAX_CAST_SLOTS, normalizeCastSlot } from "./act-layout-core.js?v=dcbcf6d2";
import { element } from "./act-editor-fields.js?v=74a3856b";
import { supabase } from "./supabase-client.js";

export function createCastAssignment({ casts, commit, fields }) {
  const { field, textInput } = fields;
  const $ = id => document.getElementById(id);
  let publicCasts = [];
  let castFetchState = "loading"; // loading | ready | failed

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
      node.textContent = `公開キャスト ${publicCasts.length}件を取得しました。「キャスト割り当て」からCAST1〜6へ割り当てられます。`;
    } else {
      node.textContent = "公開キャストを取得できませんでした。サンプル／手入力で編集できます（再取得ボタンで再試行）。";
    }
  }

  function renderCastSlots() {
    const box = $("act-cast-slots");
    box.replaceChildren();
    for (let index = 0; index < MAX_CAST_SLOTS; index += 1) {
      const cast = casts()[index];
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
        casts()[index] = select.value === ""
          ? null
          : { ...publicCasts[Number(select.value)] };
      }));
      wrap.append(select);

      const details = element("details");
      details.append(element("summary", "", "手入力で編集"));
      const manualField = (label, key) => field(label, textInput(cast?.[key] || "", value => {
        const current = casts()[index] || {
          publicId: "", name: "", title: "", player: "", style: "", imageUrl: ""
        };
        casts()[index] = normalizeCastSlot({ ...current, publicId: "", [key]: value });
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

  return { loadPublicCasts, renderCastSlots };
}
