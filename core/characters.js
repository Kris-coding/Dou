/*
 * 全局角色数据模块
 *
 * 统一读取、检查和保存角色档案及人物关系。
 * 沿用原来的角色 id、存储名称和数据格式。
 */

import { readText, writeText } from "./storage.js";

const CHARACTERS_KEY = "dou.characters.v1";

// 公共角色字段：存储名称、显示标题、填写提示
export const CHARACTER_FIELDS = [
  ["name", "名字（必填）", "角色的名字"],
  ["avatar", "头像符号", "例如：🌙，暂时使用文字或 emoji"],
  ["summary", "一句话人设", "例如：慢热但细心的建筑师，是我的老朋友"],
  ["age", "年龄", "例如：28岁；不填也可以"],
  ["gender", "性别", "自由填写"],
  ["height", "身高", "例如：182cm"],
  ["job", "职业或身份", "例如：建筑师"],
  ["personality", "性格", "特点、优点、缺点、情绪表达习惯"],
  ["speech", "说话方式与对话示例", "语气、回复长短，以及你喜欢的对话例子"],
  ["background", "背景经历", "成长经历、重要事件与影响"],
  ["userRelation", "与我的关系", "我是谁？我们是什么关系？共同经历过什么？"],
  ["userName", "角色怎么称呼我", ""],
  ["currentState", "当前生活状态", "故事现在从哪里开始"],
  ["extra", "补充设定", "其他希望角色知道的信息"]
];

// 从字段清单中自动提取存储名称，用于检查数据。
const CHARACTER_KEYS = CHARACTER_FIELDS.map(([key]) => key);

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
// 根据角色编号，生成聊天请求使用的人设提示词。
export function buildCharacterPrompt(characterId) {
  if (!charactersReady) return "";

  const role = characterState.roles.find(
    r => r.id === characterId
  );

  // 练习联系人或不存在的角色不附加人设。
  if (!role) return "";

  const lines = [
    "请扮演以下虚构故事中的角色，与用户对话。"
  ];

  // 沿用原来的字段顺序，头像符号不发送给模型。
  CHARACTER_FIELDS
    .filter(([key]) => key !== "avatar")
    .forEach(([key, label]) => {
      if (role[key]) {
        lines.push(label + "：" + role[key]);
      }
    });

  // 加入共同经历，以及当前角色对另一方的态度。
  characterState.links
    .filter(l => l.a === role.id || l.b === role.id)
    .forEach(l => {
      const first = l.a === role.id;

      const other = characterState.roles.find(
        r => r.id === (first ? l.b : l.a)
      );

      lines.push(
        "与" + other.name + "的关系和共同经历：" + l.story
      );

      // 保持原有规则：只发送当前角色自己的态度。
      lines.push(
        "你对对方的态度：" +
        (first ? l.aView : l.bView)
      );
    });

  return lines.join("\n");
}
