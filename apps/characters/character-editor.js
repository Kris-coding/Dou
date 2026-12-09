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
