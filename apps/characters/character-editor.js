/*
 * 角色 App 的表单界面
 * 字段清单来自公共角色模块。
 */

import { CHARACTER_FIELDS } from "../../core/characters.js";

// 创建角色信息输入框，网页启动时调用一次。
export function createCharacterFields() {
  const container = document.getElementById("role-fields");

  // 简短信息用单行输入框，其余使用多行文本框。
  const shortFields = new Set([
    "name", "avatar", "age", "gender",
    "height", "job", "userName"
  ]);

  CHARACTER_FIELDS.forEach(([key, title, hint]) => {
    const label = document.createElement("label");
    label.htmlFor = "role-" + key;
    label.textContent = title;

    const input = document.createElement(
      shortFields.has(key) ? "input" : "textarea"
    );

    input.id = label.htmlFor;
    input.placeholder = hint;
    input.maxLength = shortFields.has(key) ? 120 : 10000;
    input.required = key === "name";

    container.append(label, input);
  });
}

// 编辑时填入已保存资料；新建时清空表单。
export function fillCharacterForm(role) {
  CHARACTER_FIELDS.forEach(([key]) => {
    document.getElementById("role-" + key).value =
      role?.[key] || "";
  });
}
// 为关系编辑区创建带标题的输入框。
function relationInput(parent, title, value) {
  const label = document.createElement("label");
  label.textContent = title;

  const input = document.createElement("textarea");
  input.value = value;
  input.maxLength = 10000;

  label.append(input);
  parent.append(label);

  return input;
}

// 显示当前角色与其他角色的关系。
// 返回输入框列表，供保存操作读取用户填写的内容。
export function renderCharacterRelations({ state, editingId }) {
  const relationBox = document.getElementById("role-relations");
  const relationRows = [];

  relationBox.replaceChildren();

  // 新建角色尚无编号，先清空关系编辑区。
  if (!editingId) return [];

  const me = state.roles.find(r => r.id === editingId);

  state.roles
    .filter(r => r.id !== editingId)
    .forEach(other => {
      const link = state.links.find(l =>
        (l.a === editingId && l.b === other.id) ||
        (l.b === editingId && l.a === other.id)
      );

      const mineFirst = link?.a === editingId;

      const box = document.createElement("div");
      box.className = "role-link";

      const title = document.createElement("strong");
      title.textContent = me.name + " ↔ " + other.name;
      box.append(title);

      const story = relationInput(
        box,
        "关系与共同经历",
        link?.story || ""
      );

      const mine = relationInput(
        box,
        me.name + "对对方的态度",
        link ? (mineFirst ? link.aView : link.bView) : ""
      );

      const theirs = relationInput(
        box,
        other.name + "对本角色的态度",
        link ? (mineFirst ? link.bView : link.aView) : ""
      );

      relationBox.append(box);

      relationRows.push({
        targetId: other.id,
        story,
        mine,
        theirs
      });
    });

  if (!relationRows.length) {
    relationBox.textContent =
      "创建第二个角色后，可在这里填写人物关系。";
  }

  return relationRows;
}
