/*
 * 全局角色数据模块
 *
 * 统一读取、检查和保存角色档案及人物关系。
 * 沿用原来的角色 id、存储名称和数据格式。
 */

import { readText, writeText } from "./storage.js";

const CHARACTERS_KEY = "dou.characters.v1";

// 当前版本已有的角色信息字段
const CHARACTER_KEYS = [
  "name",
  "avatar",
  "summary",
  "age",
  "gender",
  "height",
  "job",
  "personality",
  "speech",
  "background",
  "userRelation",
  "userName",
  "currentState",
  "extra"
];

// 公共模块保存正式数据，界面拿到的是副本。
let characterState = { roles: [], links: [] };
let charactersReady = false;

const copyCharacters = value =>
  JSON.parse(JSON.stringify(value));

// 沿用原来的角色和关系检查规则。
function validateCharacters(data) {
  if (
    !data ||
    !Array.isArray(data.roles) ||
    !Array.isArray(data.links) ||
    !data.roles.every(r =>
      r &&
      typeof r.id === "string" &&
      r.id &&
      CHARACTER_KEYS.every(k => typeof r[k] === "string")
    ) ||
    new Set(data.roles.map(r => r.id)).size !== data.roles.length ||
    !data.links.every(l =>
      l &&
      typeof l.a === "string" &&
      typeof l.b === "string" &&
      l.a !== l.b &&
      ["story", "aView", "bView"].every(
        k => typeof l[k] === "string"
      ) &&
      data.roles.some(r => r.id === l.a) &&
      data.roles.some(r => r.id === l.b)
    )
  ) {
    throw new Error("角色档案格式不正确");
  }
}

// 启动时读取档案，不自动写入或覆盖原数据。
export function loadCharacters() {
  charactersReady = false;
  characterState = { roles: [], links: [] };

  const saved = readText(CHARACTERS_KEY);

  const next = saved === null
    ? { roles: [], links: [] }
    : JSON.parse(saved);

  validateCharacters(next);

  characterState = copyCharacters(next);
  charactersReady = true;

  return copyCharacters(characterState);
}

// 保存成功后，才更新公共模块中的正式数据。
export function saveCharacters(nextState) {
  if (!charactersReady) {
    throw new Error("角色档案无法读取，暂时不能保存。");
  }

  validateCharacters(nextState);

  const next = copyCharacters(nextState);
  const snapshot = copyCharacters(next);

  writeText(CHARACTERS_KEY, JSON.stringify(next));

  characterState = next;

  return snapshot;
}

// 按唯一编号查找角色；找不到则返回 null。
export function getCharacterById(characterId) {
  if (!charactersReady) return null;

  const role = characterState.roles.find(
    r => r.id === characterId
  );

  return role ? copyCharacters(role) : null;
}
