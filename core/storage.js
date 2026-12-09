/*
 * 公共本地存储入口
 *
 * 本阶段继续使用 localStorage。
 * 保留原来的存储名称和内容，不迁移已有数据。
 */

// 读取原始文字；没有保存过这个名称时，返回 null。
export function readText(key) {
  return localStorage.getItem(key);
}

// 保存原始文字。
// 保存失败时，让调用它的 App 继续处理错误和显示提示。
export function writeText(key, value) {
  localStorage.setItem(key, value);
}
