
// 引入公共存储模块，供聊天、角色、API 预设和头像共同使用
import { readText, writeText } from "./core/storage.js";

// 聊天功能使用的公共 API 方法
import {
  fetchChatCompletion,
  getActiveAPI
} from "./core/api.js";

// 设置 App 的启动方法
import { initSettings } from "./apps/settings/settings.js";

// 引入全局角色数据、字段清单和人设生成方法
import {
  loadCharacters,
  saveCharacters,
  getCharacterById,
  CHARACTER_FIELDS,
  buildCharacterPrompt
} from "./core/characters.js";

// 引入角色 App 的表单和关系编辑界面
import {
  createCharacterFields,
  fillCharacterForm,
  renderCharacterRelations
} from "./apps/characters/character-editor.js";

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
  const saved = readText(CHAT_STORAGE_KEY);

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
  writeText(
    CHAT_STORAGE_KEY,
    JSON.stringify(nextMessages)
  );

  messages = nextMessages;
}

// 获取当前 API 配置
function readChatAPI() {
  const config = getActiveAPI();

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
       // 通过公共 API 模块请求回复
    const response = await fetchChatCompletion({
      ...config,
      messages: context,
      signal: controller.signal
    });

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

    // 初始化设置 App：绑定按钮并读取 API 预设
initSettings();

// ===== 聊天页面：统一管理键盘与可见区域 =====
(() => {
  const page = document.getElementById("app-page");
  const panel = document.getElementById("chat-panel");
  const input = document.getElementById("chat-input");
  const list = document.getElementById("chat-messages");
  const root = document.documentElement;
  const viewport = window.visualViewport;

  // 这三个变量分别控制高度、顶部补偿、底部遮挡量
  const properties = [
    "--chat-height",
    "--chat-top",
    "--chat-covered-bottom"
  ];

  let frame = 0;
  let previous = "";

  const isOpen = () => !page.hidden && !panel.hidden;

  function updateLayout() {
    frame = 0;

    if (!isOpen()) return;

    // 双指缩放交给浏览器处理，避免误判成键盘弹出
    if (
      viewport &&
      Math.abs(viewport.scale - 1) > 0.01
    ) {
      return;
    }

    const fullHeight =
      root.clientHeight || window.innerHeight;

    const height = Math.max(1, Math.round(
      viewport ? viewport.height : window.innerHeight
    ));

    // 限制补偿范围，避免键盘收起后残留偏移
    const top = Math.round(Math.min(
      Math.max(0, viewport ? viewport.offsetTop : 0),
      Math.max(0, fullHeight - height)
    ));

    const covered = Math.max(
      0,
      fullHeight - height - top
    );

    // 尺寸没变时，不重复修改样式或滚动位置
    const next = `${height}/${top}/${covered}`;

    if (next === previous) return;

    // 正在查看历史消息时，不强行拉回最新消息
    const atBottom =
      list.scrollHeight -
      list.scrollTop -
      list.clientHeight < 60;

    previous = next;

    page.style.setProperty(properties[0], `${height}px`);
    page.style.setProperty(properties[1], `${top}px`);
    page.style.setProperty(properties[2], `${covered}px`);

    // 原本就在底部时，调整后继续显示最新消息
    if (atBottom) {
      list.scrollTop = list.scrollHeight;
    }
  }

  // 连续发生的尺寸变化，合并到下一帧处理
  function scheduleLayout() {
    if (!frame) {
      frame = requestAnimationFrame(updateLayout);
    }
  }

  function syncPage() {
    const open = isOpen();

    // 进入聊天时立即锁定外层
    root.classList.toggle("chat-open", open);
    page.classList.toggle("chat-mode", open);

    if (open) {
      scheduleLayout();
    } else {
      // 离开聊天时，恢复其他页面原有布局
      cancelAnimationFrame(frame);
      frame = 0;
      previous = "";

      properties.forEach(name => {
        page.style.removeProperty(name);
      });
    }
  }

  input.addEventListener("focus", () => {
    if (!isOpen()) return;

    // 只纠正网页外层意外产生的滚动
    // 不改变聊天记录容器的滚动位置
    if (window.scrollX || window.scrollY) {
      window.scrollTo({
        left: 0,
        top: 0,
        behavior: "instant"
      });
    }

    scheduleLayout();
  });

  input.addEventListener("blur", scheduleLayout);

  viewport?.addEventListener("resize", scheduleLayout);
  viewport?.addEventListener("scroll", scheduleLayout);

  window.addEventListener("resize", scheduleLayout);
  window.addEventListener("pageshow", syncPage);

  // 监听原有的页面显示与隐藏方式
  const observer = new MutationObserver(syncPage);

  [page, panel].forEach(element => {
    observer.observe(element, {
      attributes: true,
      attributeFilter: ["hidden"]
    });
  });

  syncPage();
})();

// ===== 临时测量：键盘问题查完后，整段删除 =====
(() => {
  const page = document.getElementById("app-page");
  const input = document.getElementById("chat-input");
  const viewport = window.visualViewport;

  const report = document.createElement("pre");

  report.style.cssText = `
    position: fixed;
    z-index: 9999;
    right: 8px;
    top: calc(env(safe-area-inset-top, 0px) + 52px);
    max-width: 270px;
    margin: 0;
    padding: 8px;
    background: white;
    color: #111;
    border: 1px solid #888;
    font: 11px/1.5 monospace;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    pointer-events: none;
  `;

  report.hidden = true;
  document.body.append(report);

  let before = null;
  let peak = 0;
  let timer = 0;

  function measure() {
    const rect = page.getBoundingClientRect();

    return {
      full: window.innerHeight,
      root: document.documentElement.clientHeight,
      visible: Math.round(
        viewport?.height ?? window.innerHeight
      ),
      offset: Math.round(viewport?.offsetTop ?? 0),
      top: Math.round(rect.top),
      height: Math.round(rect.height)
    };
  }

  function sample() {
    if (!before || page.hidden) return;

    const now = measure();

    peak = Math.max(
      peak,
      Math.abs(now.top - now.offset)
    );
  }

  input.addEventListener("pointerdown", () => {
    if (document.activeElement === input) return;

    before = measure();
    peak = 0;
    report.hidden = true;
  });

  input.addEventListener("focus", () => {
    before ??= measure();
    clearTimeout(timer);

    // 等键盘展开后再显示结果，避免显示框参与弹出过程
    timer = setTimeout(() => {
      sample();

      report.textContent =
        "键盘测量（临时）\n" +
        "弹出前：" + JSON.stringify(before) + "\n" +
        "弹出后：" + JSON.stringify(measure()) + "\n" +
        "已采样顶部最大偏移：" + peak + "px";

      report.hidden = false;
    }, 1000);
  });

  viewport?.addEventListener("resize", sample);
  viewport?.addEventListener("scroll", sample);
  window.addEventListener("resize", sample);

  input.addEventListener("blur", () => {
    clearTimeout(timer);
    report.hidden = true;
    before = null;
  });
})();

    // ===== 第一版角色管理 =====
(() => {
  const byId = id => document.getElementById(id);

  const panel = byId("roles-panel");
  const picker = byId("role-picker");
  const form = byId("role-form");
  const status = byId("role-status");
  const start = byId("role-start");
  const contact = document.querySelector(".chat-contact");

    // 表单使用公共角色字段清单。
  const fields = CHARACTER_FIELDS;

    // 由角色 App 模块创建表单输入框。
  createCharacterFields();

  // roles 是角色档案，links 是人物关系
  let state = { roles: [], links: [] };
  let editable = true;
  let editingId = "";
  let activeId = ""; // 空编号表示练习联系人

  // 暂存切换对话前尚未发送的输入，刷新后不会保留
  const drafts = new Map();
  let relationRows = [];

  // ===== 通过公共模块读取角色档案 =====
  try {
    state = loadCharacters();
  } catch (error) {
    editable = false;
    status.textContent =
      "角色档案读取失败，已暂停修改以保护原数据。";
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

   // 从角色 App 获取关系输入框，保存时读取它们的内容。
  function renderRelations() {
    relationRows = renderCharacterRelations({
      state,
      editingId
    });
  } 
 
  // 把已有角色填入编辑表单；没有编号则新建
  function loadEditor(id) {
    const role = state.roles.find(r => r.id === id);
    editingId = role?.id || "";
    
    fillCharacterForm(role);
    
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
      state = saveCharacters(next);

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
      const raw = readText(key);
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

  // 当前对话仍由聊天选择器决定，提示词由公共模块生成。
  window.DouCharacters = {
    getPrompt() {
      return buildCharacterPrompt(activeId);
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
    const saved = readText(lookKey);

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
           const role = getCharacterById(id);
      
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
      writeText(lookKey, JSON.stringify(next));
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
  
