// The players of an act its RL ran. They are kept with the RL record (acts.ruler_players) and printed on the RL's
// experience ticket where other tickets carry the ruler's signature. Pure except for syncRulerPlayers.
import { castNumberFromSlot, resolveCastNumber, MAX_CAST_NUMBER } from "./showcase-cast-number.js?v=944a948e";

export const MAX_PLAYER_NAME_LENGTH = 80;

// [{ no, name }] in handout order. `no` is the CAST No; a cast without a player name keeps its place with "".
export function normalizeRulerPlayers(players) {
  return (Array.isArray(players) ? players : [])
    .filter(item => Number.isInteger(item?.no) && item.no >= 1 && item.no <= MAX_CAST_NUMBER)
    .map(item => {
      const name = String(item.name ?? "").trim();
      return { no: item.no, name: name === "—" ? "" : Array.from(name).slice(0, MAX_PLAYER_NAME_LENGTH).join("") };
    })
    .sort((a, b) => a.no - b.no)
    .slice(0, MAX_CAST_NUMBER);
}

// From the cards of a published showcase (also used for acts published before the names were kept).
export function playersFromShowcaseCasts(casts) {
  return normalizeRulerPlayers((Array.isArray(casts) ? casts : []).map((cast, index) => ({
    no: castNumberFromSlot(cast?.slot, index),
    name: (cast?.meta || []).find(item => String(item?.label || "").trim().toUpperCase() === "PLAYER")?.value
  })));
}

// From the generator's selected casts (recording the history without publishing).
export function playersFromSelection(items) {
  return normalizeRulerPlayers((Array.isArray(items) ? items : []).map((item, index) => ({
    no: resolveCastNumber(item?.castNo, index),
    name: item?.character?.player_name
  })));
}

export function playerSignatureLines(players) {
  return normalizeRulerPlayers(players).map(player => `HO${player.no}：${player.name}`);
}

export async function syncRulerPlayers(supabase, slug, players) {
  const { error } = await supabase.rpc("set_ruler_players_for_current_user", { p_slug: slug, p_players: normalizeRulerPlayers(players) });
  if (error) {
    // Publishing already succeeded; a missing or failing sync must not turn it into an error.
    console.warn("The players of the RL record could not be saved.", error);
    return { ok: false, error };
  }
  return { ok: true };
}
