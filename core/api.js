/*
 * 公共 API 请求模块
 *
 * 接收调用方提供的配置，不在代码中填写真实 Key。
 * 返回原始响应，由调用方继续检查结果和显示提示。
 */

// API 预设通过公共存储模块读写
import { readText, writeText } from "./storage.js";

// 拉取接口提供的模型列表
export function fetchModels({ baseURL, apiKey, signal }) {
  return fetch(baseURL + "/models", {
    method: "GET",

    headers: {
      "Authorization": "Bearer " + apiKey,
      "Accept": "application/json"
    },

    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    signal
  });
}

// 请求一次聊天回复
export function fetchChatCompletion({
  baseURL,
  apiKey,
  model,
  messages,
  signal
}) {
  return fetch(baseURL + "/chat/completions", {
    method: "POST",

    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + apiKey
    },

    body: JSON.stringify({
      model,
      messages,
      stream: false
    }),

    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    signal
  });
}
// ===== 公共 API 预设管理 =====

// 沿用原来的存储名称，继续读取已有配置。
const API_PRESETS_KEY = "dou.api-presets.v1";

// 公共模块保存正式配置；设置表单获取它的副本。
let presetState = { presets: [], activeId: "" };
let presetsReady = false;

// 复制数据，避免表单中的修改直接影响正在使用的配置。
const copyPresets = value =>
  JSON.parse(JSON.stringify(value));

// 检查预设格式，沿用原来的检查规则。
function validatePresets(parsed) {
  const valid =
    parsed !== null &&
    typeof parsed === "object" &&
    typeof parsed.activeId === "string" &&
    Array.isArray(parsed.presets) &&
    parsed.presets.every(p =>
      p !== null &&
      typeof p === "object" &&
      typeof p.id === "string" &&
      typeof p.name === "string" &&
      typeof p.baseURL === "string" &&
      typeof p.apiKey === "string" &&
      typeof p.model === "string" &&
      Array.isArray(p.models) &&
      p.models.every(id => typeof id === "string") &&
      p.models.includes(p.model)
    );

  if (!valid) {
    throw new Error("预设格式不正确");
  }

  const ids = parsed.presets.map(p => p.id);

  if (
    new Set(ids).size !== ids.length ||
    ids.includes("") ||
    (parsed.activeId !== "" && !ids.includes(parsed.activeId))
  ) {
    throw new Error("预设编号不正确");
  }
}

// 初始化：读取已有预设，不自动写入或覆盖数据。
export function loadAPIPresets() {
  presetsReady = false;
  presetState = { presets: [], activeId: "" };

  const saved = readText(API_PRESETS_KEY);

  const next = saved === null
    ? { presets: [], activeId: "" }
    : JSON.parse(saved);

  validatePresets(next);

  presetState = copyPresets(next);
  presetsReady = true;

  return copyPresets(presetState);
}

// 保存：本地写入成功后，才更新正式配置。
export function saveAPIPresets(nextState) {
  if (!presetsReady) {
    throw new Error(
      "本地预设无法读取，暂时不能保存或删除。"
    );
  }

  validatePresets(nextState);

  const next = copyPresets(nextState);
  const snapshot = copyPresets(next);

  writeText(API_PRESETS_KEY, JSON.stringify(next));

  presetState = next;

  return snapshot;
}

// 获取当前启用的聊天配置，不读取页面表单。
export function getActiveAPI() {
  if (!presetsReady) return null;

  const active = presetState.presets.find(
    p => p.id === presetState.activeId
  );

  return active
    ? {
        baseURL: active.baseURL,
        apiKey: active.apiKey,
        model: active.model
      }
    : null;
}
