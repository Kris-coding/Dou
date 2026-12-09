/*
 * 公共 API 请求模块
 *
 * 接收调用方提供的配置，不在代码中填写真实 Key。
 * 返回原始响应，由调用方继续检查结果和显示提示。
 */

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
