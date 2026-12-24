// Form controls of the free-layout editor (js/act-editor.js). Every change goes through `commit`, which records the history
// and renders again.

import { clampNumber, normalizeColor, resolveColor, resolveVars } from "./act-layout-core.js?v=dcbcf6d2";

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createFields({ commit, palette, variables, context }) {
  function field(labelText, input) {
    const wrap = element("div", "act-editor__field");
    wrap.append(element("label", "", labelText), input);
    return wrap;
  }

  function textInput(value, onChange) {
    const input = element("input");
    input.value = value ?? "";
    input.addEventListener("change", () => commit(() => onChange(input.value)));
    return input;
  }

  function variableArea(value, onChange) {
    const wrap = element("div");
    const area = element("textarea");
    area.rows = 3;
    area.value = value ?? "";
    area.addEventListener("change", () => commit(() => onChange(area.value)));
    wrap.append(area);
    wrap.append(element("div", "act-editor__var-head", "変数（クリックで挿入）"));
    const box = element("div", "act-editor__var-box");
    for (const variable of variables()) {
      const button = element("button", "", variable);
      button.type = "button";
      button.addEventListener("click", () => {
        const start = area.selectionStart ?? area.value.length;
        const end = area.selectionEnd ?? start;
        area.value = area.value.slice(0, start) + variable + area.value.slice(end);
        area.focus();
        area.setSelectionRange(start + variable.length, start + variable.length);
        area.dispatchEvent(new Event("change"));
      });
      box.append(button);
    }
    wrap.append(box);
    const resolved = resolveVars(area.value, context());
    wrap.append(element(
      "p", "act-editor__note",
      `表示例: ${resolved.text || "（空）"}${resolved.empty ? " ※空の変数あり" : ""}`
    ));
    return wrap;
  }

  function numberInput(value, min, max, onChange, step = 1) {
    const input = element("input");
    input.type = "number";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.addEventListener("change", () => commit(() => onChange(clampNumber(input.value, min, max))));
    return input;
  }

  function colorInput(value, onChange) {
    const wrap = element("div", "act-editor__row");
    const picker = element("input");
    picker.type = "color";
    picker.value = resolveColor(normalizeColor(value, palette.cyan), palette);
    const text = element("input");
    text.value = normalizeColor(value, palette.cyan);
    picker.addEventListener("input", () => { text.value = picker.value; });
    picker.addEventListener("change", () => commit(() => onChange(picker.value)));
    text.addEventListener("change", () => commit(() => onChange(normalizeColor(text.value, palette.cyan))));
    wrap.append(picker, text);
    return wrap;
  }

  function selectInput(value, options, onChange) {
    const select = element("select");
    for (const [optionValue, label] of options) {
      const option = element("option", "", label);
      option.value = optionValue;
      select.append(option);
    }
    select.value = value;
    select.addEventListener("change", () => commit(() => onChange(select.value)));
    return select;
  }

  function checkInput(value, onChange) {
    const input = element("input");
    input.type = "checkbox";
    input.checked = Boolean(value);
    input.addEventListener("change", () => commit(() => onChange(input.checked)));
    return input;
  }

  return { field, textInput, variableArea, numberInput, colorInput, selectInput, checkInput };
}
