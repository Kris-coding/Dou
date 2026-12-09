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

 // ===== API 预设管理 =====
(() => {

  // 简写：通过 id 找到页面元素
  const find = id => document.getElementById(id);

  const presetSelect = find("api-presets");
  const nameInput = find("api-name");
  const baseInput = find("api-base");
  const keyInput = find("api-key");
  const modelSelect = find("api-model");

  const newButton = find("api-new");
  const deleteButton = find("api-delete");
  const fetchButton = find("api-fetch");
  const saveButton = find("api-save");

  const status = find("api-status");
  const activeLabel = find("api-active");

  // presets 保存所有配置，activeId 记录当前使用哪一个
  let state = {
    presets: [],
    activeId: ""
  };

  // 当前正在编辑的预设；空字符串表示新建
  let editingId = "";

  // 当前表单中的模型列表
  let modelIds = [];

  // 管理拉取请求，防止旧请求覆盖新配置
  let controller = null;
  let requestNumber = 0;
  let storageReady = true;

  function showStatus(message) {
    status.textContent = message;
  }

    // ===== 通过公共模块读取本地预设 =====
  try {
    state = loadAPIPresets();
  } catch (error) {
    storageReady = false;
    showStatus(
      "本地 API 预设读取失败，已暂停修改以保护原数据。"
    );
  }
  
   // ===== 保存成功后，更新设置界面使用的数据 =====
  function persist(nextState) {
    if (!storageReady) {
      showStatus(
        "本地预设无法读取，暂时不能保存或删除。"
      );
      return false;
    }

    try {
      state = saveAPIPresets(nextState);
      return true;
    } catch (error) {
      showStatus(
        "保存失败，原有预设未修改。请检查设备存储空间。"
      );
      return false;
    }
  }

  // ===== 更新“当前使用”的文字 =====
  function renderActive() {
    const active = state.presets.find(p => p.id === state.activeId);

    activeLabel.textContent = active
      ? `当前使用：${active.name} · ${active.model}`
      : "当前尚未启用接口";
  }

  // ===== 绘制预设下拉列表 =====
  function renderPresets() {
    presetSelect.replaceChildren(
      new Option("新建预设", "")
    );

    state.presets.forEach(p => {
      const label = p.name +
        (p.id === state.activeId ? "（当前使用）" : "");

      presetSelect.add(new Option(label, p.id));
    });

    presetSelect.value = editingId;
    deleteButton.disabled = !editingId || !storageReady;
    renderActive();
  }

  // ===== 绘制模型下拉列表 =====
  function renderModels(selected = "") {
    modelSelect.replaceChildren(
      new Option(
        modelIds.length ? "请选择模型" : "请先拉取模型",
        ""
      )
    );

    modelIds.forEach(id => {
      modelSelect.add(new Option(id, id));
    });

    modelSelect.value = modelIds.includes(selected) ? selected : "";
  }

  // ===== 取消旧请求 =====
  function cancelFetch() {
    requestNumber += 1;

    if (controller) {
      controller.abort();
      controller = null;
    }

    fetchButton.disabled = false;
  }

  // ===== 将某个预设填入编辑区 =====
  function loadPreset(id) {
    cancelFetch();

    const preset = state.presets.find(p => p.id === id);

    editingId = preset ? preset.id : "";

    nameInput.value = preset ? preset.name : "";
    baseInput.value = preset ? preset.baseURL : "";
    keyInput.value = preset ? preset.apiKey : "";

    modelIds = preset ? [...preset.models] : [];

    renderModels(preset ? preset.model : "");
    renderPresets();
    showStatus("");
  }

  // ===== 检查接口地址 =====
  function readBaseURL() {
    let url;

    try {
      url = new URL(baseInput.value.trim());
    } catch (error) {
      throw new Error("请填写完整地址，例如 https://接口域名/v1");
    }

    if (url.protocol !== "https:") {
      throw new Error("此版本请使用 HTTPS 接口地址。");
    }

    if (url.username || url.password || url.search || url.hash) {
      throw new Error("地址中不要包含账号、密码、查询参数或 #。");
    }

    // 去掉结尾斜杠，方便后面拼接 /models
    const base = url.href.replace(/\/+$/, "");

    if (/\/(models|chat\/completions|responses)$/i.test(base)) {
      throw new Error(
        "请填写基础地址，例如 https://接口域名/v1，" +
        "不要填写 /models 或 /chat/completions。"
      );
    }

    return base;
  }

  // 地址或 Key 改变，旧模型列表就不能继续套用
  function invalidateModels() {
    cancelFetch();
    modelIds = [];
    renderModels();
    showStatus("接口信息已修改，请重新拉取模型。");
  }

  baseInput.addEventListener("input", invalidateModels);
  keyInput.addEventListener("input", invalidateModels);

  // ===== 拉取模型 =====
  fetchButton.addEventListener("click", async () => {
    let baseURL;
    const apiKey = keyInput.value.trim();

    try {
      baseURL = readBaseURL();

      if (!apiKey) {
        throw new Error("请先填写 API Key。");
      }
    } catch (error) {
      showStatus(error.message);
      return;
    }

    const previousModel = modelSelect.value;

    cancelFetch();
    const thisRequest = requestNumber;
    const currentController = new AbortController();

    controller = currentController;
    fetchButton.disabled = true;
    showStatus("正在拉取模型列表…");

    // 最长等待 20 秒
    const timeout = setTimeout(
      () => currentController.abort(),
      20000
    );

    try {
           // 通过公共 API 模块拉取模型
      const response = await fetchModels({
        baseURL,
        apiKey,
        signal: currentController.signal
      });
      
      if (!response.ok) {
        const explanations = {
          401: "Key 无效或验证失败。",
          403: "这个 Key 没有访问权限。",
          404: "未找到模型列表，请检查基础地址和接口格式。",
          429: "请求受限，可能与频率或额度有关。"
        };

        throw new Error(
          `HTTP ${response.status}：` +
          (explanations[response.status] || "接口暂时无法处理请求。")
        );
      }

      const data = await response.json();

      // 常见兼容格式：{ data: [{ id: "模型名称" }] }
      if (!data || !Array.isArray(data.data)) {
        throw new Error("返回格式不兼容：没有找到 data 模型列表。");
      }

      const ids = [...new Set(
        data.data
          .map(item => item && item.id)
          .filter(id => typeof id === "string" && id.trim() !== "")
      )].sort();

      if (!ids.length) {
        throw new Error("接口返回了空模型列表。");
      }

      // 用户可能已经切换预设或修改 Key，旧结果就丢弃
      if (thisRequest !== requestNumber) {
        return;
      }

      modelIds = ids;
      renderModels(previousModel);

      showStatus(
        `已获取 ${ids.length} 个模型。请选择模型，再保存并使用。`
      );

    } catch (error) {
      if (thisRequest !== requestNumber) {
        return;
      }

      if (error.name === "AbortError") {
        showStatus("拉取超时，请检查网络或接口地址。");

      } else if (error instanceof TypeError) {
        showStatus(
          "连接失败。可能是网络、接口跨域限制或重定向问题。" +
          "请确认这个接口允许浏览器直接访问。"
        );

      } else {
        showStatus(
          error instanceof SyntaxError
            ? "接口返回的不是有效 JSON，请检查地址。"
            : error.message
        );
      }

    } finally {
      clearTimeout(timeout);

      if (thisRequest === requestNumber) {
        fetchButton.disabled = false;
        controller = null;
      }
    }
  });

  // ===== 保存并启用当前表单 =====
  saveButton.addEventListener("click", () => {
    try {
      const name = nameInput.value.trim();
      const baseURL = readBaseURL();
      const apiKey = keyInput.value.trim();
      const model = modelSelect.value;

      if (!name) {
        throw new Error("请给预设起一个名字。");
      }

      if (!apiKey) {
        throw new Error("请填写 API Key。");
      }

      if (!model || !modelIds.includes(model)) {
        throw new Error("请先拉取并选择模型。");
      }

      const id = editingId || crypto.randomUUID();

      const preset = {
        id,
        name,
        baseURL,
        apiKey,
        model,
        models: [...modelIds]
      };

      // 同一编号表示编辑旧预设；新编号表示新增
      const presets = state.presets.filter(p => p.id !== id);
      presets.push(preset);

      if (!persist({ presets, activeId: id })) {
        return;
      }

      editingId = id;
      renderPresets();
      showStatus("已保存在当前设备，并设为当前使用的接口。");

    } catch (error) {
      showStatus(error.message);
    }
  });

  // ===== 切换编辑对象、新建、删除 =====
  presetSelect.addEventListener("change", () => {
    loadPreset(presetSelect.value);
  });

  newButton.addEventListener("click", () => {
    loadPreset("");
  });

  deleteButton.addEventListener("click", () => {
    const preset = state.presets.find(p => p.id === editingId);

    if (!preset) {
      return;
    }

    if (!confirm(`删除 API 预设“${preset.name}”？聊天记录不会删除。`)) {
      return;
    }

    const nextState = {
      presets: state.presets.filter(p => p.id !== editingId),
      activeId: state.activeId === editingId ? "" : state.activeId
    };

    if (persist(nextState)) {
      loadPreset(state.activeId);
      showStatus("预设已删除，聊天记录未修改。");
    }
  });

  // 打开网页时，默认显示当前使用的配置
  loadPreset(state.activeId);

  if (!storageReady) {
    saveButton.disabled = true;
    deleteButton.disabled = true;
    showStatus("本地 API 预设读取失败，已暂停修改以保护原数据。");
  }
})();

}
