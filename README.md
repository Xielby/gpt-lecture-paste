# GPT Lecture Paste · GPT 讲义粘贴

把带有 LaTeX 公式、表格和图示的 GPT 回答粘贴成可编辑的 Obsidian 笔记。插件适用于从聊天界面复制的 Markdown 和富文本，命令面板使用中文。

> [!IMPORTANT]
> **要完整复制 GPT 对话中的单条回答，请同时安装 [Chrome 扩展「单篇阅读 · Answer Bridge」](https://github.com/Xielby/answer-bridge/releases/latest)。**
>
> ChatGPT 网页和 Codex App 自带的复制功能可能只提供文字与部分格式，遗漏图片、SVG、分栏布局或交互组件。Obsidian 插件只能处理剪贴板实际收到的内容。只粘贴普通 Markdown、公式和表格时，可以单独使用本插件。
>
> 安装扩展后刷新 ChatGPT 网页，点击目标回答下的 **完整复制**，在 Obsidian 笔记空行按 **⌘V** 或 **Ctrl+V**。当前每次采集一条回答。受访问限制的图片和未提供源码或可记录状态的交互组件仍可能需要手动补充。

![在 Obsidian 中渲染的讲义知识图](docs/overview.png)

## 与 Chrome 单篇阅读协作

从 1.2.0 起，在 ChatGPT 网页的单条回答下选择配套扩展提供的「完整复制」，再在笔记空行使用系统粘贴键。可在实时预览和阅读视图中查看原位置的多栏图、内嵌图片、SVG、原生折叠和组件。此路径直接接收扩展提供的 Markdown，并保留 gpt-widget 组件。它不对内容应用旧版的课题识别规则。

带源码的组件在静态预览上方显示「运行交互」。请只运行可信源码。对没有源码的控件，扩展可记录部分操作并回放已经记录的状态。无法获取的动态组件需要在单篇阅读页补充独立 HTML 后再次复制。图片与组件数据压缩到笔记中，无需额外附件目录。编辑正文时请保留对应代码块。

本插件使用内嵌的 DOMPurify 净化预览内容，保留其许可声明。交互源码通过隔离的沙箱 iframe 打开。网络服务、依赖远程脚本的组件和未记录的状态不能保证离线运行。

## 使用

仅粘贴普通 Markdown 时，点击 ChatGPT 回答底部的**复制**按钮，切换到 Obsidian 的笔记编辑区，在空行按 **⌘V** 或 **Ctrl+V**。也可以运行 **从剪贴板粘贴 GPT 内容**，按个人习惯为它绑定快捷键。实时预览会在光标移开后显示公式和图表，阅读视图可连续查看整篇。

插件优先读取剪贴板里的公式源码与分组信息。仅有 Markdown 时，也可以识别常见的知识链、分情况讨论和成组的矩阵比较。例如，`\(a_i\)` 会变成 `$a_i$`，`\[A=X^T X\]` 会变成独立的公式块。表格公式里的范数和绝对值可正常排版，矩阵和多行推导保留 LaTeX 换行。

- **复制 Markdown**。适合包含标题、列表、数学公式、代码或 Mermaid 图的回答。代码块和行内代码会保留，文件与截图由 Obsidian 按常规方式粘贴。
- **复制网页选区**。选中图示和相邻正文一起复制。剪贴板中的公式标注可恢复为 LaTeX，受支持的分栏、SVG 和静态图形会保存到笔记。
- **修复既有笔记**。选中文字，在命令面板运行 **GPT Lecture Paste：整理选中内容**。可使用系统撤销快捷键恢复选区。
- **插入完整 HTML 图表**。复制或选中独立 HTML 源码，运行 **GPT Lecture Paste：插入 HTML 图表源码**。将图表使用的脚本、样式和图片包含在源码中。

插件提供 `gpt-widget`、`gpt-flow`、`gpt-geometry`、`gpt-figure`、`gpt-angle`、`gpt-gram` 和 `gpt-html` 代码块。下例会显示夹角滑块和两个单位向量的内积。

````markdown
```gpt-angle
60
```
````

当复制内容中包含同一对向量的 `u\notin v^\perp` 和 `u\in v^\perp` 两组讨论时，插件可根据公式绘制正交补平面对照图。其他支持的示例包括投影知识链、Householder 镜像滑块、斜投影与正交投影切换、夹角演示和可点击的 Gram 方阵。

不同客户端可能只提供文字。重建的图示用于说明公式，布局、配色和交互可能与原网页不同。任意图片、画布或交互组件如果没有随复制提供，也缺少足够的描述，就无法自动还原，可补贴截图。保留插件启用以显示这些自定义图表，普通 Markdown 和数学公式仍可独立阅读。

## 安装

从 [GitHub Releases](https://github.com/Xielby/gpt-lecture-paste/releases/latest) 下载同一版本的 `main.js`、`manifest.json`、`styles.css`，放入仓库的 `.obsidian/plugins/gpt-lecture-paste/`。打开 **设置 → 第三方插件**，刷新列表，启用 **GPT Lecture Paste**。

## 数据与网络

文本转换和数学渲染在本机完成。插件在粘贴事件中读取本次粘贴的数据。从剪贴板粘贴和插入 HTML 源码的命令会在执行时请求剪贴板内容。

使用插件无需账户、API 密钥或付费服务。插件没有使用统计，也不会把笔记或剪贴板内容发给 AI 服务。显示带外部图片链接的内容时，图片会从该链接指定的主机加载。点击外部链接会打开相应的网站。

`gpt-html` 区块中的源码可以运行内嵌 JavaScript。渲染器使用隔离来源的沙箱 iframe，并通过内容安全策略限制网络连接、外部脚本和外部资源。

## English

For a full copy of a single ChatGPT response, install [Answer Bridge for Chrome](https://github.com/Xielby/answer-bridge/releases/latest), refresh ChatGPT on the web, select **完整复制**, then paste into a blank line in Obsidian. The built-in copy buttons in ChatGPT on the web and in the Codex app may omit images, multi-column layouts and interactive elements. The extension is optional for plain Markdown, math and tables. Version 1.2 also supports Answer Bridge Markdown with embedded widgets, sandboxed HTML, and recorded interactions. The plugin converts LaTeX delimiters, preserves code and Mermaid, and imports supported math and diagrams from HTML or Markdown. It can rebuild some lecture diagrams from grouped text and formulas, including orthogonal complements, reflections, and projections. Images and arbitrary widgets missing from the clipboard may need a separate screenshot. The commands and example lecture layouts are in Chinese.

Processing takes place locally. Viewing remote images requests those images from their original hosts. Self-contained HTML figures can run their embedded scripts in a sandboxed frame.

## 构建与许可

使用 Node.js 18 或更高版本运行 `npm ci` 和 `npm run build`。构建命令根据 `src/` 生成 `main.js`，运行时使用 Obsidian 提供的 API 和 CodeMirror。发布标签与 `manifest.json` 中的版本号一致。

作者为 **Bingyan Liu**。本项目采用 [MIT 许可证](LICENSE)。
