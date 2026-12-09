// 从 index.html 搬出的原有功能，后续逐步拆分

  // 找到需要操作的页面元素
    const home = document.getElementById("home");
    const appPage = document.getElementById("app-page");
    const appTitle = document.getElementById("app-title");
    const appDescription = document.getElementById("app-description");

    // 每个应用的名称和介绍，可以自行修改
    const apps = {
      chat: {
  title: "聊天",
  description: ""
},
      characters: {
        title: "角色",
        description: "这里将设置角色的名字、头像、性格和背景故事。"
      },
      worldbook: {
        title: "世界书",
        description: "这里将保存故事背景、世界规则，以及角色生活的环境。"
      },
      settings: {
        title: "设置",
        description: "这里将设置壁纸、主题颜色，以及后续的 AI 接口。"
      }
    };

    // 1. 找到刚才添加的设置区域、按钮和提示文字
const settingsActions = document.getElementById("settings-actions");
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

    // ===== 聊天：找到页面元素 =====
const chatPanel = document.getElementById("chat-panel");
const chatMessages = document.getElementById("chat-messages");
const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const chatStatus = document.getElementById("chat-status");

// 本地存储中的名称：以后更新网页也不要随意改它
let CHAT_STORAGE_KEY = "dou.practice-chat.v1";

// 内存中的消息列表
let messages = [];

// 如果原有数据无法读取，暂停发送，避免覆盖原来的记录
let chatStorageReady = true;

// ===== 打开网页时，读取设备中保存的记录 =====
try {
  const saved = localStorage.getItem(CHAT_STORAGE_KEY);

  if (saved !== null) {
    const parsed = JSON.parse(saved);

    // 检查数据结构，避免把损坏的数据当作聊天记录
    if (
      !Array.isArray(parsed) ||
      !parsed.every(message =>
        message !== null &&
        typeof message === "object" &&
        typeof message.text === "string" &&
        typeof message.createdAt === "string"
      )
    ) {
      throw new Error("聊天数据格式不正确");
    }

    messages = parsed;
  }

} catch (error) {
  chatStorageReady = false;
  chatStatus.textContent =
    "本地记录暂时无法读取，已暂停发送以保护原数据。";
}

// ===== 把消息显示在页面上 =====
function renderMessages() {
  chatMessages.replaceChildren();

  const info = window.DouChatUI?.getInfo() || {
    name: "练习联系人",
    avatar: "💬"
  };

  // 聊天顶部显示当前角色名字
  if (!appPage.hidden && !chatPanel.hidden) {
    appTitle.textContent = info.name;
  }

  if (messages.length === 0) {
    const empty = document.createElement("p");

    empty.className = "chat-empty";
    empty.textContent = "先发消息，再按 ▷ 让对方回复。";

    chatMessages.append(empty);
  }

  messages.forEach(message => {
    const isAI = message.role === "assistant";

    // 一整行消息：头像＋气泡
    const row = document.createElement("div");

    row.className =
      "message-row " + (isAI ? "is-ai" : "is-user");

    const avatar = document.createElement("div");

    avatar.className = "chat-avatar";
    avatar.setAttribute("role", "img");

    avatar.setAttribute(
      "aria-label",
      isAI ? info.name + "的头像" : "我的头像"
    );

    const picture = window.DouChatUI?.getAvatar(isAI) ||
      (isAI ? info.avatar : "👤");

    // 只把本功能生成的 JPEG 数据作为图片，其余按文字显示
    if (picture.startsWith("data:image/jpeg;base64,")) {
      const img = document.createElement("img");

      img.src = picture;
      img.alt = "";

      avatar.append(img);

    } else {
      avatar.textContent = picture;
    }

    const bubble = document.createElement("div");

    bubble.className = "chat-bubble";
    bubble.textContent = message.text;

    row.append(avatar, bubble);
    chatMessages.append(row);
  });

  chatMessages.scrollTop = chatMessages.scrollHeight;
}
    
    // ===== 发送消息并获取 AI 回复 =====

// 找到原来的发送按钮
const sendButton = chatForm.querySelector('button[type="submit"]');

// 防止连续点击，产生多个同时进行的请求
let replyBusy = false;

// 创建重试按钮，放在聊天提示的后面
const retryButton = document.createElement("button");
retryButton.type = "button";
retryButton.className = "chat-retry";
retryButton.textContent = "重新获取回复";
retryButton.hidden = true;
chatStatus.after(retryButton);

// 旧版消息没有 role，统一视为用户发送的消息
function messageRole(message) {
  return message.role === "assistant" ? "assistant" : "user";
}

// 最后一条是用户消息，表示还可以请求一次回复
function canRetryReply() {
  return messages.length > 0 &&
    messageRole(messages[messages.length - 1]) === "user";
}

// 保存整个消息列表，保留原来的存储名称
function saveChat(nextMessages) {
  localStorage.setItem(
    CHAT_STORAGE_KEY,
    JSON.stringify(nextMessages)
  );

  messages = nextMessages;
}

// 获取当前 API 配置
function readChatAPI() {
  const config = window.DouAPI?.getActive();

  if (!config) {
    throw new Error("请先到设置中保存并启用一个 API 预设。");
  }

  return config;
}

// ===== 向 API 请求回复 =====
async function requestAIReply() {
  if (replyBusy || !chatStorageReady || !canRetryReply()) {
    return;
  }

  let config;

  try {
    // 请求开始时固定使用这一份配置
    config = readChatAPI();
  } catch (error) {
    chatStatus.textContent = error.message;
    retryButton.hidden = false;
    return;
  }

  replyBusy = true;
  sendButton.disabled = true;
  retryButton.hidden = true;
  chatStatus.textContent = "正在等待回复…";

  const controller = new AbortController();

  // 超过 90 秒则停止等待，不会自动重复请求
  const timeout = setTimeout(() => controller.abort(), 90000);

  try {
    // 仅将最近 20 条消息交给模型作为上下文
    // 本地保存的完整聊天记录不会因此删除
    const context = messages.slice(-20).map(message => ({
      role: messageRole(message),
      content: message.text
    }));
// 人设始终放在最前面，不参与最近 20 条消息的截取
const rolePrompt = window.DouCharacters?.getPrompt();

if (rolePrompt) {
  context.unshift({
    role: "system",
    content: rolePrompt
  });
}
    const response = await fetch(
      config.baseURL + "/chat/completions",
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + config.apiKey
        },

        body: JSON.stringify({
          model: config.model,
          messages: context,
          stream: false
        }),

        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: controller.signal
      }
    );

    if (!response.ok) {
      const explanations = {
        400: "请求格式或模型不兼容。",
        401: "Key 验证失败。",
        403: "没有调用权限。",
        404: "聊天接口或模型不存在。",
        429: "请求受限，请检查频率或额度。"
      };

      throw new Error(
        `HTTP ${response.status}：` +
        (explanations[response.status] || "接口暂时无法完成回复。")
      );
    }

    const data = await response.json();

    // 常见返回格式：choices[0].message.content
    const reply = data?.choices?.[0]?.message?.content;

    if (typeof reply !== "string" || reply.trim() === "") {
      throw new Error("没有收到有效的文字回复，请检查模型是否支持聊天。");
    }

    const nextMessages = [
      ...messages,
      {
        role: "assistant",
        text: reply,
        createdAt: new Date().toISOString()
      }
    ];

    try {
      // 回复先保存，再显示为正常收到
      saveChat(nextMessages);
      renderMessages();
      chatStatus.textContent = "";

    } catch (error) {
      // 保存失败也先显示回复，方便用户复制出来
      messages = nextMessages;
      renderMessages();

      // 暂停后续发送，避免继续产生无法保存的消息
      chatStorageReady = false;

      chatStatus.textContent =
        "回复已收到，但本地保存失败。请先复制回复备份，暂时不要刷新。";
    }

  } catch (error) {
    let explanation;

    if (error.name === "AbortError") {
      explanation = "等待超时。";

    } else if (error instanceof TypeError) {
      explanation = "连接失败，可能是网络或接口跨域限制。";

    } else if (error instanceof SyntaxError) {
      explanation = "接口返回的不是有效 JSON。";

    } else {
      explanation = error.message;
    }

    chatStatus.textContent =
      explanation +
      " 你的消息已经保存在本地，可以点击重新获取回复。";

    retryButton.hidden = false;

  } finally {
    clearTimeout(timeout);
    replyBusy = false;
    sendButton.disabled = !chatStorageReady;
  }
}

// ===== 发送自己的消息：只保存，不调用 API =====
chatForm.addEventListener("submit", event => {
  event.preventDefault();

  if (replyBusy || !chatStorageReady) return;

  const text = chatInput.value.trim();

  if (!text) return;

  try {
    saveChat([
      ...messages,
      {
        role: "user",
        text,
        createdAt: new Date().toISOString()
      }
    ]);

  } catch (error) {
    chatStatus.textContent = "保存失败，输入文字已保留。";
    return;
  }

  chatInput.value = "";
  chatStatus.textContent = "";

  renderMessages();
});

// Enter 发送，Shift+Enter 换行
// 中文输入法正在选词时，不把 Enter 当作发送
let chatComposing = false;
let compositionFinishedAt = -Infinity;

chatInput.addEventListener("compositionstart", () => {
  chatComposing = true;
});

chatInput.addEventListener("compositionend", () => {
  chatComposing = false;
  compositionFinishedAt = performance.now();
});

chatInput.addEventListener("keydown", event => {
  if (event.key !== "Enter" || event.shiftKey) return;

  if (
    event.isComposing ||
    chatComposing ||
    event.keyCode === 229 ||
    performance.now() - compositionFinishedAt < 80
  ) {
    return;
  }

  event.preventDefault();

  chatForm.requestSubmit();
});

// 重试只请求回复，不会再插入一条相同的用户消息
retryButton.addEventListener("click", requestAIReply);

// 刷新后如果最后一条是用户消息，允许手动获取回复
// 不自动请求，以免刷新时重复调用 API
retryButton.hidden = !chatStorageReady || !canRetryReply();

// 第一次加载时绘制已有记录
renderMessages();
    
    let lastAppButton = null;

    // 点击桌面图标，打开对应页面
    document.querySelectorAll("[data-app]").forEach((button) => {
      button.addEventListener("click", () => {
        const app = apps[button.dataset.app];

        lastAppButton = button;
        appTitle.textContent = app.title;
        appDescription.textContent = app.description;
        // 当前打开的是设置，就显示更新区域；其他应用则隐藏
settingsActions.hidden = button.dataset.app !== "settings";
        
// 只有打开聊天应用时，才显示聊天窗口
chatPanel.hidden = button.dataset.app !== "chat";

// 聊天页面不显示原来的占位介绍
appDescription.hidden = button.dataset.app === "chat";
        home.hidden = true;
        appPage.hidden = false;
        appTitle.focus();
        // 聊天窗口显示之后，再定位到最新一条消息
if (button.dataset.app === "chat") {
  renderMessages();
}
      });
    });

    // 点击返回，回到桌面
    document.getElementById("back-button").addEventListener("click", () => {
      appPage.hidden = true;
      home.hidden = false;
      lastAppButton?.focus();
    });
    // ===== API 预设管理 =====
(() => {
  // 这个存储名称以后不要随意改，更新网页时继续读取它
  const STORAGE_KEY = "dou.api-presets.v1";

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

  // ===== 读取本地预设 =====
  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (saved !== null) {
      const parsed = JSON.parse(saved);

      // 读取前检查格式，损坏的数据不自动覆盖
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

      state = parsed;
    }
  } catch (error) {
    storageReady = false;
    showStatus("本地 API 预设读取失败，已暂停修改以保护原数据。");
  }

  // ===== 保存：先写入成功，再更新内存状态 =====
  function persist(nextState) {
    if (!storageReady) {
      showStatus("本地预设无法读取，暂时不能保存或删除。");
      return false;
    }

    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(nextState)
      );

      state = nextState;
      return true;

    } catch (error) {
      showStatus("保存失败，原有预设未修改。请检查设备存储空间。");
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
      const response = await fetch(baseURL + "/models", {
        method: "GET",

        headers: {
          "Authorization": "Bearer " + apiKey,
          "Accept": "application/json"
        },

        // 不携带网站 Cookie，不缓存返回的列表
        credentials: "omit",
        cache: "no-store",

        // 不跟随重定向，避免把凭证交给意外地址
        redirect: "error",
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

  // 给之后的聊天功能预留一个读取当前配置的方法
  // 不会把 Key 显示在页面或输出到控制台
  window.DouAPI = {
    getActive() {
      const active = state.presets.find(p => p.id === state.activeId);

      return active
        ? {
            baseURL: active.baseURL,
            apiKey: active.apiKey,
            model: active.model
          }
        : null;
    }
  };

  // 打开网页时，默认显示当前使用的配置
  loadPreset(state.activeId);

  if (!storageReady) {
    saveButton.disabled = true;
    deleteButton.disabled = true;
    showStatus("本地 API 预设读取失败，已暂停修改以保护原数据。");
  }
})();
   // ===== 聊天页面：适配手机键盘 =====
(() => {
  const page = document.getElementById("app-page");
  const panel = document.getElementById("chat-panel");
  const input = document.getElementById("chat-input");
  const list = document.getElementById("chat-messages");
  const root = document.documentElement;

  // 浏览器当前真正可见的区域
  const viewport = window.visualViewport;

  let frame = 0;

  function updateChatLayout() {
    frame = 0;

    // 只有聊天页面打开时，才启用这套布局
    const isChatOpen = !page.hidden && !panel.hidden;

    page.classList.toggle("chat-mode", isChatOpen);
    root.classList.toggle("chat-open", isChatOpen);

    if (!isChatOpen) {
      page.classList.remove("keyboard-open");
      page.style.removeProperty("--chat-height");
      page.style.removeProperty("--chat-top");
      return;
    }

    // 记录调整前是否接近最新消息
    const nearBottom =
      list.scrollHeight - list.scrollTop - list.clientHeight < 60;

    const visibleHeight = viewport
      ? viewport.height
      : window.innerHeight;

    const visibleTop = viewport
      ? viewport.offsetTop
      : 0;

    // 用可见高度调整聊天页面，用偏移量补偿 Safari 的自动上移
    page.style.setProperty(
      "--chat-height",
      visibleHeight + "px"
    );

    page.style.setProperty(
      "--chat-top",
      visibleTop + "px"
    );

    // 根据输入焦点和高度差，估计键盘是否展开
    const fullHeight = Math.max(
      root.clientHeight,
      window.innerHeight
    );

    const keyboardOpen =
      document.activeElement === input &&
      fullHeight - visibleHeight > 120;

    page.classList.toggle("keyboard-open", keyboardOpen);

    // 原本就在底部时，调整后继续显示最新消息
    if (nearBottom) {
      list.scrollTop = list.scrollHeight;
    }
  }

  // 把连续触发的事件合并到下一次画面更新
  function scheduleLayout() {
    if (!frame) {
      frame = requestAnimationFrame(updateChatLayout);
    }
  }

  // 键盘弹出、收起或 Safari 移动可见区域时重新计算
  if (viewport) {
    viewport.addEventListener("resize", scheduleLayout);
    viewport.addEventListener("scroll", scheduleLayout);
  }

  window.addEventListener("resize", scheduleLayout);
  window.addEventListener("pageshow", scheduleLayout);

  input.addEventListener("focus", scheduleLayout);
  input.addEventListener("blur", scheduleLayout);

  // 原有代码通过 hidden 切换页面；
  // 这里监听它，自动判断是否进入或离开聊天
  const observer = new MutationObserver(scheduleLayout);

  observer.observe(page, {
    attributes: true,
    attributeFilter: ["hidden"]
  });

  observer.observe(panel, {
    attributes: true,
    attributeFilter: ["hidden"]
  });

  scheduleLayout();
})(); 
    // ===== 第一版角色管理 =====
(() => {
  const KEY = "dou.characters.v1";
  const byId = id => document.getElementById(id);

  const panel = byId("roles-panel");
  const picker = byId("role-picker");
  const form = byId("role-form");
  const status = byId("role-status");
  const relationBox = byId("role-relations");
  const start = byId("role-start");
  const contact = document.querySelector(".chat-contact");

  // 每行依次是：存储字段、显示名称、填写提示
  const fields = [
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
    ["userName", "角色怎么称呼我", "例如：小陆"],
    ["currentState", "当前生活状态", "故事现在从哪里开始"],
    ["extra", "补充设定", "其他希望角色知道的信息"]
  ];

  // 简短信息用 input，其余用多行 textarea
  const shortFields = new Set([
    "name", "avatar", "age", "gender", "height", "job", "userName"
  ]);

  fields.forEach(([key, title, hint]) => {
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

    byId("role-fields").append(label, input);
  });

  // roles 是角色档案，links 是人物关系
  let state = { roles: [], links: [] };
  let editable = true;
  let editingId = "";
  let activeId = ""; // 空编号表示练习联系人

  // 暂存切换对话前尚未发送的输入，刷新后不会保留
  const drafts = new Map();
  let relationRows = [];

  // ===== 读取本地角色档案 =====
  try {
    const saved = localStorage.getItem(KEY);

    if (saved !== null) {
      const data = JSON.parse(saved);

      if (
        !data ||
        !Array.isArray(data.roles) ||
        !Array.isArray(data.links) ||
        !data.roles.every(r =>
          r &&
          typeof r.id === "string" &&
          r.id &&
          fields.every(([k]) => typeof r[k] === "string")
        ) ||
        new Set(data.roles.map(r => r.id)).size !== data.roles.length ||
        !data.links.every(l =>
          l &&
          typeof l.a === "string" &&
          typeof l.b === "string" &&
          l.a !== l.b &&
          ["story", "aView", "bView"].every(k => typeof l[k] === "string") &&
          data.roles.some(r => r.id === l.a) &&
          data.roles.some(r => r.id === l.b)
        )
      ) {
        throw new Error("角色档案格式不正确");
      }

      state = data;
    }
  } catch (error) {
    editable = false;
    status.textContent = "角色档案读取失败，已暂停修改以保护原数据。";
    form.querySelector('button[type="submit"]').disabled = true;
  }

  // 在聊天顶部加入角色选择器
  const contactName = document.createElement("span");
  const chatPicker = document.createElement("select");

  chatPicker.id = "chat-role-picker";
  chatPicker.setAttribute("aria-label", "选择聊天角色");
  contact.replaceChildren(contactName, chatPicker);

  function renderChoices() {
    picker.replaceChildren(new Option("新建角色", ""));
    chatPicker.replaceChildren(new Option("练习联系人", ""));

    state.roles.forEach(r => {
      const title = (r.avatar ? r.avatar + " " : "") + r.name;

      picker.add(new Option(title, r.id));
      chatPicker.add(new Option(title, r.id));
    });

    picker.value = editingId;
    chatPicker.value = activeId;

    contactName.textContent =
      state.roles.find(r => r.id === activeId)?.name || "练习联系人";

    start.disabled = !editingId || !editable;
  }

  // 为关系编辑区创建一个带标题的输入框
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

  // ===== 显示当前角色与其他人的关系 =====
  function renderRelations() {
    relationBox.replaceChildren();
    relationRows = [];

    if (!editingId) return;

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
  }

  // 把已有角色填入编辑表单；没有编号则新建
  function loadEditor(id) {
    const role = state.roles.find(r => r.id === id);
    editingId = role?.id || "";

    fields.forEach(([key]) => {
      byId("role-" + key).value = role?.[key] || "";
    });

    renderChoices();
    renderRelations();
  }

  picker.addEventListener("change", () => loadEditor(picker.value));

  byId("role-new").addEventListener("click", () => loadEditor(""));

  // ===== 保存角色和关系 =====
  form.addEventListener("submit", event => {
    event.preventDefault();

    if (!editable) return;

    if (replyBusy) {
      status.textContent = "请等当前回复完成后，再修改角色。";
      return;
    }

  // 编辑时沿用编号，新建时生成唯一编号
    const role = {
      id: editingId || crypto.randomUUID()
    };

    fields.forEach(([key]) => {
      role[key] = byId("role-" + key).value.trim();
    });

    if (!role.name) {
      status.textContent = "请填写角色名字。";
      return;
    }

    // 先保留不涉及此角色的关系，再写入当前编辑结果
    const links = state.links.filter(l =>
      l.a !== role.id && l.b !== role.id
    );

    relationRows.forEach(row => {
      const story = row.story.value.trim();
      const aView = row.mine.value.trim();
      const bView = row.theirs.value.trim();

      if (story || aView || bView) {
        links.push({
          a: role.id,
          b: row.targetId,
          story,
          aView,
          bView
        });
      }
    });

    const next = {
      roles: [
        ...state.roles.filter(r => r.id !== role.id),
        role
      ],
      links
    };

    try {
      // 先保存成功，再更新内存与界面
      localStorage.setItem(KEY, JSON.stringify(next));
      state = next;

      loadEditor(role.id);

      status.textContent =
        "已保存在本机。可以继续填写关系，或点击与此角色聊天。";

    } catch (error) {
      status.textContent =
        "保存失败，填写内容仍保留在表单中。";
    }
  });

  // ===== 切换聊天记录 =====
  function selectConversation(id) {
    if (replyBusy || !chatStorageReady) {
      status.textContent =
        "请先等待回复完成；如有未保存回复，请先复制备份。";

      chatStatus.textContent = status.textContent;
      chatPicker.value = activeId;
      return false;
    }

    if (id && !state.roles.some(r => r.id === id)) {
      return false;
    }

    // 每个角色拥有自己的存储位置
    const key = id
      ? "dou.character-chat.v1." + id
      : "dou.practice-chat.v1";

    try {
      const raw = localStorage.getItem(key);
      const history = raw === null ? [] : JSON.parse(raw);

      if (
        !Array.isArray(history) ||
        !history.every(m =>
          m &&
          typeof m.text === "string" &&
          typeof m.createdAt === "string" &&
          (
            m.role === undefined ||
            ["user", "assistant"].includes(m.role)
          )
        )
      ) {
        throw new Error("聊天记录格式不正确");
      }

      // 确认目标记录能正常读取之后，再切换
      drafts.set(activeId, chatInput.value);

      activeId = id;
      CHAT_STORAGE_KEY = key;
      messages = history;

      chatInput.value = drafts.get(id) || "";
      chatStatus.textContent = "";
      retryButton.hidden = !canRetryReply();

      renderChoices();
      renderMessages();

      return true;

    } catch (error) {
      chatPicker.value = activeId;

      status.textContent =
        "目标聊天记录读取失败，当前对话未切换，原数据未修改。";

      chatStatus.textContent = status.textContent;
      return false;
    }
  }

  chatPicker.addEventListener("change", () => {
    selectConversation(chatPicker.value);
  });

  start.addEventListener("click", () => {
    if (selectConversation(editingId)) {
      document.querySelector('[data-app="chat"]').click();
    }
  });

  // ===== 跟随桌面应用切换 =====
  document.querySelectorAll("[data-app]").forEach(button => {
    button.addEventListener("click", () => {
      const isRoles = button.dataset.app === "characters";

      panel.hidden = !isRoles;

      if (isRoles) {
        appDescription.hidden = true;
      }
    });
  });

  // ===== 为 API 请求生成人设 =====
  window.DouCharacters = {
    getPrompt() {
      const role = state.roles.find(r => r.id === activeId);

      if (!role) return "";

      const lines = [
        "请扮演以下虚构故事中的角色，与用户对话。"
      ];

      fields
        .filter(([key]) => key !== "avatar")
        .forEach(([key, label]) => {
          if (role[key]) {
            lines.push(label + "：" + role[key]);
          }
        });

      state.links
        .filter(l => l.a === role.id || l.b === role.id)
        .forEach(l => {
          const first = l.a === role.id;

          const other = state.roles.find(r =>
            r.id === (first ? l.b : l.a)
          );

          lines.push(
            "与" + other.name + "的关系和共同经历：" + l.story
          );

          // 只发送当前角色自己的态度
          lines.push(
            "你对对方的态度：" +
            (first ? l.aView : l.bView)
          );
        });

      return lines.join("\n");
    }
  };

  loadEditor("");
})();
    // ===== 聊天界面、手动回复与本地头像 =====
(() => {
  const header = appPage.querySelector(".header");
  const lookKey = "dou.chat-avatars.v1";

  let looks = {};
  let looksReady = true;

  // 读取本机保存的聊天头像
  try {
    const saved = localStorage.getItem(lookKey);

    if (saved !== null) {
      looks = JSON.parse(saved);

      if (
        !looks ||
        Array.isArray(looks) ||
        typeof looks !== "object" ||
        !Object.values(looks).every(v => typeof v === "string")
      ) {
        throw new Error("头像数据格式异常");
      }
    }
  } catch (error) {
    looks = {};
    looksReady = false;
  }

  // 获取当前聊天角色的名字与原来的头像符号
  function getInfo() {
    const id = document.getElementById("chat-role-picker")?.value;

    try {
      const data = JSON.parse(
        localStorage.getItem("dou.characters.v1") || "null"
      );

      const role = data?.roles?.find(r => r.id === id);

      if (role) {
        return {
          name: role.name,
          avatar: role.avatar || "💬"
        };
      }
    } catch (error) {}

    return {
      name: "练习联系人",
      avatar: "💬"
    };
  }

  // 供消息绘制函数使用
  window.DouChatUI = {
    getInfo,

    getAvatar(isAI) {
      const key = isAI
        ? "contact:" + CHAT_STORAGE_KEY
        : "user";

      return looks[key] || (isAI ? getInfo().avatar : "👤");
    }
  };

  // 原来的重试按钮不再显示，统一使用输入栏中的 ▷
  retryButton.classList.add("legacy-retry");

  // type="button"：点击它不会提交发送表单
  const replyControl = document.createElement("button");

  replyControl.type = "button";
  replyControl.id = "chat-reply-control";
  replyControl.textContent = "▷";
  replyControl.title = "让对方回复";
  replyControl.setAttribute("aria-label", "让对方回复或重试");

  chatForm.append(replyControl);

  function syncReplyControl() {
    replyControl.disabled =
      replyBusy || !chatStorageReady || !canRetryReply();

    replyControl.textContent = replyBusy ? "…" : "▷";
  }

  replyControl.addEventListener("click", async () => {
    const pending = requestAIReply();

    syncReplyControl();

    try {
      await pending;
    } finally {
      syncReplyControl();
    }
  });

  // 消息或提示更新后，同步回复按钮状态
  const observer = new MutationObserver(syncReplyControl);

  observer.observe(chatMessages, {
    childList: true
  });

  observer.observe(chatStatus, {
    childList: true,
    characterData: true,
    subtree: true
  });

  // 顶部“切换”按钮：展开或收起原来的联系人选择器
  const switchButton = document.createElement("button");

  switchButton.type = "button";
  switchButton.className = "chat-header-action";
  switchButton.textContent = "切换";
  switchButton.setAttribute("aria-expanded", "false");

  switchButton.addEventListener("click", () => {
    const open = appPage.classList.toggle("show-chat-selector");

    switchButton.setAttribute("aria-expanded", String(open));
  });

  // 头像设置弹窗：这里只放固定的界面标签
  const dialog = document.createElement("dialog");

  dialog.className = "avatar-dialog";

  dialog.innerHTML = `
    <h3>聊天头像</h3>

    <p>图片保存在当前设备，不上传。</p>

    <label>
      更换谁的头像？
      <select id="avatar-owner">
        <option value="user">我自己（所有聊天共用）</option>
        <option value="contact">当前对方</option>
      </select>
    </label>

    <label>
      选择图片
      <input id="avatar-file"
             type="file"
             accept="image/jpeg,image/png,image/webp">
    </label>

    <p id="avatar-feedback" role="status"></p>

    <button type="button" id="avatar-close">完成</button>
  `;

  document.body.append(dialog);

  const owner = dialog.querySelector("#avatar-owner");
  const fileInput = dialog.querySelector("#avatar-file");
  const feedback = dialog.querySelector("#avatar-feedback");

  let contactKey = "";

  const avatarButton = document.createElement("button");

  avatarButton.type = "button";
  avatarButton.className = "chat-header-action";
  avatarButton.textContent = "头像";

  avatarButton.addEventListener("click", () => {
    contactKey = "contact:" + CHAT_STORAGE_KEY;

    feedback.textContent = looksReady
      ? ""
      : "头像数据读取失败，已暂停修改。";

    fileInput.disabled = !looksReady;

    dialog.showModal();
  });

  dialog.querySelector("#avatar-close").addEventListener(
    "click",
    () => dialog.close()
  );

  header.append(avatarButton, switchButton);

  // ===== 选择图片、缩小并保存 =====
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];

    if (!file || !looksReady) return;

    // 固定本次操作的目标，避免异步处理中指向别的角色
    const target = owner.value === "user"
      ? "user"
      : contactKey;

    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    ) {
      feedback.textContent =
        "请选择 10MB 以内的 JPG、PNG 或 WebP 图片。";

      fileInput.value = "";
      return;
    }

    fileInput.disabled = true;
    feedback.textContent = "正在处理…";

    const url = URL.createObjectURL(file);

    try {
      const image = new Image();

      image.src = url;
      await image.decode();

      // 居中裁为正方形，缩小到 192×192，节约本地空间
      const canvas = document.createElement("canvas");

      canvas.width = canvas.height = 192;

      const side = Math.min(
        image.naturalWidth,
        image.naturalHeight
      );

      canvas.getContext("2d").drawImage(
        image,
        (image.naturalWidth - side) / 2,
        (image.naturalHeight - side) / 2,
        side,
        side,
        0,
        0,
        192,
        192
      );

      const next = {
        ...looks,
        [target]: canvas.toDataURL("image/jpeg", 0.85)
      };

      // 保存成功后才替换当前头像
      localStorage.setItem(lookKey, JSON.stringify(next));
      looks = next;

      renderMessages();

      feedback.textContent = "头像已保存。";

    } catch (error) {
      feedback.textContent =
        "图片处理或保存失败，原头像仍保留。";

    } finally {
      URL.revokeObjectURL(url);

      fileInput.value = "";
      fileInput.disabled = false;
    }
  });

  renderMessages();
  syncReplyControl();
})();
  
