const POPUP_WINDOW_URL = "popup.html";
const POPUP_WINDOW_URL_PREFIX = chrome.runtime.getURL("");
let creatingPopup = false;

async function findExistingPopupWindow() {
  // MV3 service worker 会被随时回收，内存变量不可靠（重启后丢失会导致重复开窗）；
  // 改为按 URL 实时查找已存在的弹窗（限定本扩展 origin，避免误匹配其他扩展的 popup.html）。
  const wins = await chrome.windows.getAll({ windowTypes: ["popup"], populate: true });
  for (const win of wins) {
    if (
      win.tabs &&
      win.tabs.some(
        (t) => t.url && t.url.startsWith(POPUP_WINDOW_URL_PREFIX) && t.url.endsWith(POPUP_WINDOW_URL)
      )
    ) {
      return win;
    }
  }
  return null;
}

chrome.action.onClicked.addListener(async (tab) => {
  // 防止极快连点两次图标时，两次都查不到已有窗口而开出双弹窗
  if (creatingPopup) {
    return;
  }

  // 每次点击都更新目标标签页：即使弹窗已存在（仅聚焦），后续采集也作用于当前点击的标签页
  await chrome.storage.local.set({ targetTabId: tab.id });

  const existing = await findExistingPopupWindow();
  if (existing) {
    await chrome.windows.update(existing.id, { focused: true });
    return;
  }

  creatingPopup = true;
  try {
    await chrome.windows.create({
      url: POPUP_WINDOW_URL,
      type: "popup",
      width: 620,
      height: 760
    });
  } finally {
    creatingPopup = false;
  }
});
