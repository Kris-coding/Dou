/*
 * 设置 App 的界面操作
 * 负责版本显示、刷新按钮及 API 预设表单。
 * 预设数据和网络请求交给公共 API 模块。
 */

import {
  fetchModels,
  loadAPIPresets,
  saveAPIPresets
} from "../../core/api.js";

// 由 main.js 在网页启动时调用一次
export function initSettings() {
const updateButton = document.getElementById("update-button");
const updateStatus = document.getElementById("update-status");

// 2. 读取开头的版本号，并显示在设置页面
document.getElementById("current-version").textContent =
  document.querySelector('meta[name="dou-version"]').content;

// 3. 点击按钮时执行刷新操作
updateButton.addEventListener("click", async () => {

  // 防止连续点击
  updateButton.disabled = true;
  updateStatus.textContent = "正在连接网站，请稍候…";

  // 超过 15 秒还未完成，就停止此次请求
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    // 复制当前网址，保留原来的域名和路径
    const nextURL = new URL(window.location.href);

    // 加上本次更新的时间，帮助避开旧 HTML 缓存
    nextURL.searchParams.set("_dou_update", Date.now().toString());

    // 先检查网页能否正常获取
    const response = await fetch(nextURL.href, {
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error("网页暂时不可用");
    }

    const html = await response.text();

    // 简单检查返回的内容是否仍然是我们的小手机页面
    if (
      !html.includes('name="dou-version"') ||
      !html.includes('id="home"')
    ) {
      throw new Error("返回内容不是 Dou 网页");
    }

    updateStatus.textContent = "已连接，正在重新打开网页…";

    // 用新地址重新打开，不清除本地存储
    window.location.replace(nextURL.href);

  } catch (error) {

    // 网络失败时保留当前页面
    updateStatus.textContent =
      "刷新未完成，请检查网络后重试。当前页面和本地数据已保留。";

  } finally {

    clearTimeout(timeout);
    updateButton.disabled = false;

  }
});

  // 【位置二】放入 API 预设表单代码

}
