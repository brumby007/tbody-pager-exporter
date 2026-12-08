const dom = {
  iframeSelect: document.getElementById("iframeSelect"),
  refreshFramesBtn: document.getElementById("refreshFramesBtn"),
  theadXpath: document.getElementById("theadXpath"),
  tbodyXpath: document.getElementById("tbodyXpath"),
  nextXpath: document.getElementById("nextXpath"),
  highlightTheadBtn: document.getElementById("highlightTheadBtn"),
  highlightTbodyBtn: document.getElementById("highlightTbodyBtn"),
  highlightNextBtn: document.getElementById("highlightNextBtn"),
  maxWaitMs: document.getElementById("maxWaitMs"),
  maxPages: document.getElementById("maxPages"),
  startBtn: document.getElementById("startBtn"),
  stopBtn: document.getElementById("stopBtn"),
  closeBtn: document.getElementById("closeBtn"),
  log: document.getElementById("log")
};

let currentTabId = null;
let stopRequested = false;
const XPATH_STORAGE_KEY = "xpathInputs";
const TARGET_TAB_KEY = "targetTabId";
const PAGE_POLL_INTERVAL_MS = 400;
const PAGE_STABLE_POLLS = 3;
const PAGE_RECLICK_LIMIT = 2;
const DUPLICATE_RECHECK_LIMIT = 3;
const DUPLICATE_RECHECK_DELAY_MS = 500;

function log(message) {
  const now = new Date();
  const ts = now.toTimeString().slice(0, 8);
  dom.log.textContent += `[${ts}] ${message}\n`;
  dom.log.scrollTop = dom.log.scrollHeight;
}

function setBusy(busy) {
  const buttons = [
    dom.refreshFramesBtn,
    dom.highlightTheadBtn,
    dom.highlightTbodyBtn,
    dom.highlightNextBtn,
    dom.startBtn
  ];
  for (const btn of buttons) {
    btn.disabled = busy;
  }
  // 采集中禁止切换 frame，避免采集目标被中途改变
  dom.iframeSelect.disabled = busy;
  dom.stopBtn.disabled = !busy;
}

async function loadSavedXpaths() {
  const data = await chrome.storage.local.get(XPATH_STORAGE_KEY);
  const saved = data?.[XPATH_STORAGE_KEY] || {};
  dom.theadXpath.value = typeof saved.theadXpath === "string" ? saved.theadXpath : "";
  dom.tbodyXpath.value = typeof saved.tbodyXpath === "string" ? saved.tbodyXpath : "";
  dom.nextXpath.value = typeof saved.nextXpath === "string" ? saved.nextXpath : "";
}

async function saveXpaths() {
  const payload = {
    theadXpath: dom.theadXpath.value,
    tbodyXpath: dom.tbodyXpath.value,
    nextXpath: dom.nextXpath.value
  };
  await chrome.storage.local.set({ [XPATH_STORAGE_KEY]: payload });
}

function getSelectedFrameId() {
  // Number("") === 0 恰好是顶层 frame 的 ID，必须显式拦截，否则未选择 frame 时
  // 会在顶层页面静默执行并报误导性错误
  if (dom.iframeSelect.value === "") {
    throw new Error("请先点击「扫描 iframe」并选择目标 frame");
  }
  return Number(dom.iframeSelect.value);
}

async function getTargetTabId() {
  const data = await chrome.storage.local.get(TARGET_TAB_KEY);
  const tabId = data?.[TARGET_TAB_KEY];
  if (typeof tabId !== "number") {
    throw new Error("未找到目标标签页，请重新点击插件图标");
  }
  return tabId;
}

async function runInFrame(tabId, frameId, func, args = []) {
  const results = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    func,
    args
  });
  if (!results || !results.length) {
    throw new Error("脚本执行无返回结果");
  }
  return results[0].result;
}

function frameMetaScript() {
  return {
    title: document.title || "",
    url: location.href || "",
    isTop: window.top === window
  };
}

async function scanFrames() {
  dom.iframeSelect.innerHTML = "";
  const results = await chrome.scripting.executeScript({
    target: { tabId: currentTabId, allFrames: true },
    func: frameMetaScript
  });

  const frames = results
    .map((r) => ({ frameId: r.frameId, ...r.result }))
    .sort((a, b) => a.frameId - b.frameId);

  for (const frame of frames) {
    const option = document.createElement("option");
    const title = frame.title ? frame.title.slice(0, 40) : "(无标题)";
    const url = frame.url ? frame.url.slice(0, 80) : "";
    const kind = frame.isTop ? "顶层" : "iframe";
    option.value = String(frame.frameId);
    option.textContent = `${frame.frameId} | ${kind} | ${title} | ${url}`;
    dom.iframeSelect.appendChild(option);
  }

  if (!frames.length) {
    throw new Error("未发现可访问的 frame");
  }

  log(`扫描完成，共发现 ${frames.length} 个 frame`);
}

function highlightScript(xpath) {
  function evaluateXPath(xp) {
    try {
      return document.evaluate(
        xp,
        document,
        null,
        XPathResult.FIRST_ORDERED_NODE_TYPE,
        null
      ).singleNodeValue;
    } catch (error) {
      return { __error: String(error) };
    }
  }

  const old = document.querySelectorAll('[data-codex-highlight="1"]');
  for (const el of old) {
    el.style.outline = el.dataset.codexOldOutline || "";
    el.style.backgroundColor = el.dataset.codexOldBg || "";
    el.removeAttribute("data-codex-highlight");
  }

  const found = evaluateXPath(xpath);
  if (!found) {
    return { ok: false, message: "XPath 未匹配到元素" };
  }
  if (found.__error) {
    return { ok: false, message: `XPath 语法错误: ${found.__error}` };
  }
  if (!(found instanceof Element)) {
    return { ok: false, message: "匹配结果不是可高亮元素" };
  }

  found.dataset.codexOldOutline = found.style.outline || "";
  found.dataset.codexOldBg = found.style.backgroundColor || "";
  found.style.outline = "3px solid #ef4444";
  found.style.backgroundColor = "rgba(255, 221, 0, 0.18)";
  found.setAttribute("data-codex-highlight", "1");
  found.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });

  return { ok: true, message: "已高亮匹配元素" };
}

function extractPageScript(theadXpath, tbodyXpath, nextXpath) {
  const escapeHtml = (s) =>
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");

  function evaluateXPath(xp) {
    if (!xp) return null;
    return document.evaluate(
      xp,
      document,
      null,
      XPathResult.FIRST_ORDERED_NODE_TYPE,
      null
    ).singleNodeValue;
  }

  function sectionToRowsHtml(section, defaultTag) {
    if (!section) return "";
    const rows = section.querySelectorAll("tr");
    const list = [];
    for (const row of rows) {
      const cells = row.querySelectorAll("th,td");
      if (!cells.length) {
        const text = row.textContent || "";
        list.push(`<tr><${defaultTag}>${escapeHtml(text)}</${defaultTag}></tr>`);
        continue;
      }
      let cellsHtml = "";
      for (const cell of cells) {
        const tag = cell.tagName.toLowerCase() === "th" ? "th" : "td";
        const text = cell.innerText ?? cell.textContent ?? "";
        cellsHtml += `<${tag}>${escapeHtml(text)}</${tag}>`;
      }
      list.push(`<tr>${cellsHtml}</tr>`);
    }
    return list.join("\n");
  }

  function hashString(input) {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash +=
        (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
    }
    return (hash >>> 0).toString(16);
  }

  const tbodyEl = evaluateXPath(tbodyXpath);
  if (!tbodyEl) {
    return { ok: false, message: "未找到 tbody 元素" };
  }

  const theadEl = evaluateXPath(theadXpath);
  const nextEl = evaluateXPath(nextXpath);

  const rowsHtml = sectionToRowsHtml(tbodyEl, "td");
  const theadHtml = sectionToRowsHtml(theadEl, "th");

  const rows = tbodyEl.querySelectorAll("tr");
  const tbodyText = Array.from(rows)
    .map((row) => row.innerText || row.textContent || "")
    .join("\n");
  const signature = `${rows.length}|${hashString(tbodyText)}`;

  const nextExists = !!nextEl;
  const nextDisabled =
    nextEl &&
    (nextEl.hasAttribute("disabled") ||
      nextEl.getAttribute("aria-disabled") === "true" ||
      nextEl.classList.contains("disabled"));

  return {
    ok: true,
    rowsHtml,
    theadHtml,
    signature,
    rowCount: rows.length,
    nextExists,
    nextClickable: nextExists && !nextDisabled
  };
}

function clickNextScript(nextXpath) {
  function evaluateXPath(xp) {
    if (!xp) return null;
    return document.evaluate(
      xp,
      document,
      null,
      XPathResult.FIRST_ORDERED_NODE_TYPE,
      null
    ).singleNodeValue;
  }

  const el = evaluateXPath(nextXpath);
  if (!el || !(el instanceof Element)) {
    return { clicked: false, message: "未找到下一页按钮" };
  }

  const disabled =
    el.hasAttribute("disabled") ||
    el.getAttribute("aria-disabled") === "true" ||
    el.classList.contains("disabled");
  if (disabled) {
    return { clicked: false, message: "下一页按钮不可点击" };
  }

  el.scrollIntoView({ behavior: "auto", block: "center", inline: "center" });
  el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  el.click();
  return { clicked: true };
}

function signatureScript(tbodyXpath) {
  function evaluateXPath(xp) {
    if (!xp) return null;
    return document.evaluate(
      xp,
      document,
      null,
      XPathResult.FIRST_ORDERED_NODE_TYPE,
      null
    ).singleNodeValue;
  }

  function hashString(input) {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash +=
        (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
    }
    return (hash >>> 0).toString(16);
  }

  const tbody = evaluateXPath(tbodyXpath);
  if (!tbody) return "";
  const rows = tbody.querySelectorAll("tr");
  // 0 行视为「未加载完成」（与 tbody 不存在等价）：
  // 翻页加载期常清空 tbody，若返回 "0|<hash>" 会被等待逻辑误判为新页、
  // 且空签名会污染 seen 集合，导致后续加载页全部误判为签名重复
  if (!rows.length) return "";
  const tbodyText = Array.from(rows)
    .map((row) => row.innerText || row.textContent || "")
    .join("\n");
  return `${rows.length}|${hashString(tbodyText)}`;
}

async function getTbodySignature(frameId, tbodyXpath) {
  return runInFrame(currentTabId, frameId, signatureScript, [tbodyXpath]);
}

// 智能等待翻页（类似 Selenium 显式等待）：点击后立即轮询 tbody 签名，
// 签名与旧页不同且连续 PAGE_STABLE_POLLS 次轮询一致才认定新页加载完成
// （稳定确认，避免把 loading 中间态当成新页采走），整体受 maxWaitMs 约束。
// tbody 短暂消失（返回空签名）或内容回到旧页时，重置稳定计数继续等。
async function waitForStableNextPage(frameId, tbodyXpath, previousSignature, maxWaitMs) {
  const startedAt = Date.now();
  let lastSignature = null;
  let stableCount = 0;
  while (Date.now() - startedAt < maxWaitMs) {
    if (stopRequested) {
      return false;
    }
    const current = await getTbodySignature(frameId, tbodyXpath);
    if (current && current !== previousSignature) {
      if (current === lastSignature) {
        stableCount += 1;
        if (stableCount >= PAGE_STABLE_POLLS) {
          return true;
        }
      } else {
        lastSignature = current;
        stableCount = 1;
      }
    } else {
      lastSignature = null;
      stableCount = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, PAGE_POLL_INTERVAL_MS));
  }
  return false;
}

async function handleHighlight(inputEl) {
  try {
    const xpath = inputEl.value.trim();
    if (!xpath) {
      log("请输入 XPath");
      return;
    }
    const frameId = getSelectedFrameId();
    const result = await runInFrame(currentTabId, frameId, highlightScript, [xpath]);
    if (!result?.ok) {
      throw new Error(result?.message || "点亮失败");
    }
    log(result.message);
  } catch (error) {
    log(`点亮失败: ${error.message || error}`);
  }
}

function buildHtmlDocument(theadRowsHtml, tbodyRowsHtml) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>tbody_merged_export</title>
  <style>
    body { font-family: "Segoe UI", "Microsoft YaHei", sans-serif; margin: 20px; }
    table { border-collapse: collapse; width: 100%; }
    th, td {
      border: 1px solid #d1d5db;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
      white-space: pre-wrap;
      mso-number-format: "\\@";
    }
    thead th { background: #f3f4f6; }
  </style>
</head>
<body>
  <table>
    ${theadRowsHtml ? `<thead>${theadRowsHtml}</thead>` : ""}
    <tbody>
${tbodyRowsHtml}
    </tbody>
  </table>
</body>
</html>`;
}

async function downloadHtml(content) {
  const now = new Date();
  const filename = `tbody_export_${now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\..+$/, "")}.html`;

  const blob = new Blob([content], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  try {
    let downloadId;
    try {
      downloadId = await chrome.downloads.download({
        url,
        filename,
        saveAs: true
      });
    } catch (error) {
      // 用户在"另存为"对话框点取消：Chrome 报 "Download canceled by the user"，
      // 这是正常操作而非失败，按取消处理
      if (String(error?.message || error).toLowerCase().includes("cancel")) {
        log("已取消「另存为」，本次导出未保存");
        return false;
      }
      throw error;
    }

    // 等下载真正完成（用户在"另存为"里确认并写入磁盘）后再回收 blob URL，
    // 避免固定延时回收导致对话框停留过久时下载失败
    if (typeof downloadId === "number") {
      await new Promise((resolve) => {
        const listener = (delta) => {
          if (delta.id !== downloadId || !delta.state) return;
          if (delta.state.current === "complete" || delta.state.current === "interrupted") {
            chrome.downloads.onChanged.removeListener(listener);
            clearTimeout(fallback);
            resolve();
          }
        };
        const fallback = setTimeout(() => {
          chrome.downloads.onChanged.removeListener(listener);
          resolve();
        }, 300000);
        chrome.downloads.onChanged.addListener(listener);
      });
    }
    return true;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function startCollectAndExport() {
  setBusy(true);
  stopRequested = false;
  dom.log.textContent = "";

  try {
    const frameId = getSelectedFrameId();
    const theadXpath = dom.theadXpath.value.trim();
    const tbodyXpath = dom.tbodyXpath.value.trim();
    const nextXpath = dom.nextXpath.value.trim();
    const maxWaitMs = Math.max(1000, Number(dom.maxWaitMs.value) || 30000);
    const maxPages = Math.max(1, Number(dom.maxPages.value) || 200);

    if (!tbodyXpath) {
      throw new Error("请填写 tbody XPath");
    }

    let mergedThead = "";
    const mergedRows = [];
    const seen = new Set();

    log("开始采集...");
    if (!theadXpath) {
      log("thead XPath 为空，将按无表头模式导出");
    }
    if (!nextXpath) {
      log("下一页 XPath 为空，将按单页模式采集");
    }

    for (let page = 1; page <= maxPages; page += 1) {
      if (stopRequested) {
        log("已手动停止采集");
        break;
      }

      let data = await runInFrame(currentTabId, frameId, extractPageScript, [
        theadXpath,
        tbodyXpath,
        nextXpath
      ]);

      if (!data?.ok) {
        throw new Error(data?.message || `第 ${page} 页采集失败`);
      }

      // 稳定确认与采集之间有极小竞态窗口（内容刚被清空会取到 0 行）：
      // 0 行按未加载处理，等待真实内容出现后重取一次，避免空签名进入 seen
      if (data.rowCount === 0) {
        log(`第 ${page} 页 tbody 为空，等待内容加载后重新获取`);
        const appeared = await waitForStableNextPage(frameId, tbodyXpath, "", maxWaitMs);
        if (!appeared) {
          log("tbody 持续为空，停止采集");
          break;
        }
        data = await runInFrame(currentTabId, frameId, extractPageScript, [
          theadXpath,
          tbodyXpath,
          nextXpath
        ]);
        if (!data?.ok) {
          throw new Error(data?.message || `第 ${page} 页采集失败`);
        }
      }

      // 签名与已采集页重复时，可能是加载态/渲染延迟造成的误判：
      // 等待后重取，连续多次仍重复才判定为真重复并停止翻页
      if (seen.has(data.signature)) {
        let resolved = false;
        for (let retry = 1; retry <= DUPLICATE_RECHECK_LIMIT; retry += 1) {
          log(
            `第 ${page} 页签名与已采集页重复，等待 0.5 秒后重新获取（${retry}/${DUPLICATE_RECHECK_LIMIT}）`
          );
          await new Promise((resolve) =>
            setTimeout(resolve, DUPLICATE_RECHECK_DELAY_MS)
          );
          if (stopRequested) {
            break;
          }
          const redata = await runInFrame(currentTabId, frameId, extractPageScript, [
            theadXpath,
            tbodyXpath,
            nextXpath
          ]);
          if (!redata?.ok) {
            throw new Error(redata?.message || `第 ${page} 页重取失败`);
          }
          data = redata;
          if (!seen.has(data.signature)) {
            resolved = true;
            break;
          }
        }
        if (!resolved) {
          if (stopRequested) {
            log("已手动停止采集");
          } else {
            log(`第 ${page} 页签名重复，停止翻页`);
          }
          break;
        }
      }

      if (!mergedThead && data.theadHtml) {
        mergedThead = data.theadHtml;
      }

      seen.add(data.signature);
      if (data.rowsHtml) {
        mergedRows.push(data.rowsHtml);
      }

      log(`第 ${page} 页采集完成，行数 ${data.rowCount}`);

      if (!nextXpath) {
        log("未提供下一页 XPath，单页采集结束");
        break;
      }
      if (!data.nextExists) {
        log("未找到下一页按钮，采集结束");
        break;
      }
      if (!data.nextClickable) {
        log("下一页按钮不可点击，采集结束");
        break;
      }

      if (stopRequested) {
        log("已手动停止采集");
        break;
      }

      const clicked = await runInFrame(currentTabId, frameId, clickNextScript, [nextXpath]);
      if (!clicked?.clicked) {
        log(clicked?.message || "点击下一页失败，采集结束");
        break;
      }

      let changed = false;
      for (let reclick = 0; reclick <= PAGE_RECLICK_LIMIT; reclick += 1) {
        changed = await waitForStableNextPage(frameId, tbodyXpath, data.signature, maxWaitMs);
        if (changed || stopRequested) {
          break;
        }
        if (reclick < PAGE_RECLICK_LIMIT) {
          log(
            `等待 ${Math.round(maxWaitMs / 1000)} 秒内 tbody 未稳定变化，重试点击下一页 ${reclick + 1}/${PAGE_RECLICK_LIMIT}`
          );
          const reclicked = await runInFrame(currentTabId, frameId, clickNextScript, [nextXpath]);
          if (!reclicked?.clicked) {
            log(reclicked?.message || "重试点击下一页失败");
            break;
          }
        }
      }
      if (!changed) {
        if (stopRequested) {
          log("已手动停止采集");
        } else {
          log(`翻页后 ${Math.round(maxWaitMs / 1000)} 秒内数据未稳定变化（含重试点击），停止以避免重复采集`);
        }
        break;
      }
    }

    if (!mergedRows.length) {
      throw new Error("未采集到任何 tbody 数据");
    }

    const html = buildHtmlDocument(mergedThead, mergedRows.join("\n"));
    const saved = await downloadHtml(html);
    if (saved) {
      log(`导出完成，共合并 ${mergedRows.length} 页数据`);
    }
  } catch (error) {
    log(`失败: ${error.message || error}`);
  } finally {
    setBusy(false);
  }
}

async function init() {
  try {
    await loadSavedXpaths();
    currentTabId = await getTargetTabId();
    await scanFrames();
  } catch (error) {
    log(`初始化失败: ${error.message || error}`);
  }
}

// 弹窗常驻时，用户可能在别的标签页重新点击插件图标：background 会更新 storage 中的
// targetTabId 并聚焦弹窗。此处监听该变化，同步 currentTabId 并自动重扫 frame，
// 否则 currentTabId 停留在 init() 时的旧值，采集会静默落到旧标签页上
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  const change = changes[TARGET_TAB_KEY];
  if (!change || typeof change.newValue !== "number") return;
  if (change.newValue === currentTabId) return;
  currentTabId = change.newValue;
  log("目标标签页已切换，自动重新扫描 frame");
  scanFrames().catch((error) => {
    log(`切换目标标签页后扫描失败: ${error.message || error}`);
  });
});

dom.refreshFramesBtn.addEventListener("click", async () => {
  try {
    await scanFrames();
  } catch (error) {
    log(`扫描失败: ${error.message || error}`);
  }
});

dom.highlightTheadBtn.addEventListener("click", () => handleHighlight(dom.theadXpath));
dom.highlightTbodyBtn.addEventListener("click", () => handleHighlight(dom.tbodyXpath));
dom.highlightNextBtn.addEventListener("click", () => handleHighlight(dom.nextXpath));
dom.startBtn.addEventListener("click", startCollectAndExport);
dom.stopBtn.addEventListener("click", () => {
  stopRequested = true;
  log("正在停止采集...");
});
dom.closeBtn.addEventListener("click", () => {
  stopRequested = true;
  window.close();
});
dom.theadXpath.addEventListener("input", saveXpaths);
dom.tbodyXpath.addEventListener("input", saveXpaths);
dom.nextXpath.addEventListener("input", saveXpaths);

init();
