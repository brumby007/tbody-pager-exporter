<div align="center">

<img src="icons/icon128.png" width="96" alt="TBody Auto Pager Exporter icon">

# TBody Auto Pager Exporter

### 自动翻页采集网页表格，合并导出为一个文件

不用一页页复制粘贴。指定表头、表体和“下一页”按钮的 XPath，  
扩展会自动翻页、等待数据加载，并把所有页面合并导出。

[![GitHub stars](https://img.shields.io/github/stars/brumby007/tbody-pager-exporter?style=flat-square)](https://github.com/brumby007/tbody-pager-exporter/stargazers)
[![GitHub last commit](https://img.shields.io/github/last-commit/brumby007/tbody-pager-exporter?style=flat-square)](https://github.com/brumby007/tbody-pager-exporter/commits/main)
[![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-4285F4?style=flat-square&logo=googlechrome&logoColor=white)](https://www.google.com/chrome/)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square)](LICENSE)


![TBody Auto Pager Exporter 分页表格合并导出演示](assets/demo.svg)

</div>

## 它解决什么问题？

很多业务后台、报表系统和内部平台只能逐页查看表格，没有完整的导出功能。手工复制几十页数据既慢，又容易漏页、重复或把长编号变成科学计数法。

TBody Auto Pager Exporter 让你在浏览器里直接完成：

```text
选择目标页面 / iframe
        ↓
填写 thead、tbody、下一页按钮 XPath
        ↓
自动翻页并等待表格更新
        ↓
合并全部数据，只下载一个 HTML 文件
```

导出的 HTML 可以直接用 Excel 打开，单元格按文本原样保留。

## 核心特点

- **支持 iframe**：先扫描页面中的 frame，再选择真正的表格所在区域。
- **XPath 精确定位**：分别指定表头、表体和下一页按钮，并可“点亮”验证匹配结果。
- **智能等待翻页**：点击下一页后轮询表格内容，数据变化且稳定后立即继续，不必每页固定等待。
- **自动重试**：翻页超时会自动重试点击，降低偶发加载失败造成的漏采。
- **文本原样保留**：避免长编号、身份证号、银行卡号被 Excel 转成科学计数法。
- **只下载一次**：全部页面采集完成后合并导出，不会逐页弹出下载框。
- **本地处理**：采集和导出在浏览器中完成，不需要把业务数据上传到第三方网站。

## 快速开始

1. 下载或克隆本仓库。
2. 打开 Chrome，进入 `chrome://extensions/`。
3. 开启右上角「开发者模式」。
4. 点击「加载已解压的扩展程序」，选择本仓库目录。
5. 打开目标表格页面，点击扩展图标。
6. 点击「扫描 iframe」，选择目标 frame。
7. 填写 `thead XPath`、`tbody XPath` 和 `下一页按钮 XPath`。
8. 用「点亮」确认定位正确，再点击「开始采集并导出」。

## XPath 示例

实际 XPath 取决于目标网站结构，下面只是常见写法：

```xpath
//table[contains(@class,'data-table')]//thead
//table[contains(@class,'data-table')]//tbody
//a[normalize-space()='下一页']
```

如果页面里有多张表，建议在 XPath 中加入表格的 `id`、class 或上级容器，避免匹配到其他表格。

## 适合谁？

- 需要从业务后台、报表平台批量导出分页表格的人
- 经常处理 iframe 内嵌表格的人
- 希望保留原始文本格式、避免 Excel 自动改数的人
- 需要一个轻量、可自行修改的 Chrome 表格采集工具的人

## 使用边界

- 目标页面需要有可定位的表格结构和下一页按钮。
- 采集期间请保持操作窗口打开；关闭窗口会中止任务。
- 请只采集你有权访问和使用的数据，并遵守目标网站的规则。

## English summary

TBody Auto Pager Exporter is a Chrome extension that collects HTML table rows across paginated pages and exports them as one merged HTML file that Excel can open. It supports tables inside iframes, XPath-based targeting, smart waiting for page updates, automatic retry, and text-preserving export to avoid scientific-notation conversion.

## 许可证

本项目采用 [GNU General Public License v3.0](LICENSE) 授权。

## 反馈与支持

如果某个页面无法定位或翻页，欢迎提交 Issue，并附上页面结构示例、使用的 XPath 和浏览器版本（请勿提交敏感业务数据）。  
如果它帮你省下了逐页复制的时间，欢迎点一个 **Star**。

---

## 详细说明

自动翻页采集网页表格数据，跨页合并后导出为单个 HTML 文件（可用 Excel 直接打开，文本原样保留、防科学计数法）。

## 安装（开发者模式加载）
1. 打开 Chrome，进入 `chrome://extensions/`
2. 开启右上角「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择本扩展所在目录（即本 README 所在文件夹）

## 使用
1. 打开目标网页并保持该标签页激活
2. 点击扩展图标（会弹出独立操作窗口，并自动锁定当前标签页为目标）
3. 先点「扫描 iframe」，在下拉框中选择目标 frame（可能是顶层，也可能是某个 iframe）
4. 输入 `thead XPath`、`tbody XPath`、`下一页按钮 XPath`
5. 可先点击每个「点亮」按钮验证 XPath 是否匹配正确
6. 设置翻页最长等待时间和最大页数
7. 点击「开始采集并导出」

> 注意：操作窗口打开后如果切换到其他标签页再次点击扩展图标，目标会自动切换到新标签页并重新扫描 frame。

## 说明
- 采集过程中不会逐页弹下载框，全部采集完成后只下载一次 HTML。
- 导出时按文本保留单元格内容，不进行数字计算，避免因脚本转换导致科学计数法。
- 翻页采用智能等待：点击下一页后立即轮询表格内容，内容变化且稳定后即翻下一页，不受固定延时限制；空 tbody（0 行）视为未加载。整体受「翻页最长等待」约束（默认 30 秒），超时会自动重试点击下一页（最多 2 次），仍未变化才停止以避免重复采集。
- 采集期间请勿关闭操作窗口（窗口关闭即中止，进度不保留）。

## 打包上架（如需要）
打 zip 时只包含以下文件，**排除** `test-page.html`、`test-page-iframe.html`、`.git*` 等开发文件：
```
manifest.json  background.js  popup.html  popup.css  popup.js  icons/
```

## 开发
- `test-page.html`：多页翻页表格测试页（含干扰表格、隐藏列）
- `test-page-iframe.html`：把测试页嵌入 iframe，用于测试 frame 定位
