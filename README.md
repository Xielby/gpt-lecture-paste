# GPT Lecture Paste · GPT 讲义粘贴

把带有 LaTeX 公式、表格和图示的 GPT 回答粘贴成可编辑的 Obsidian 笔记。插件适用于从聊天界面复制的 Markdown 和富文本，命令面板使用中文。

![在 Obsidian 中渲染的讲义知识图](docs/overview.png)

## 使用

在聊天界面复制回答，在笔记的编辑视图中按 **⌘V** 或 **Ctrl+V**。例如，`\(a_i\)` 会变成 `$a_i$`，`\[A=X^T X\]` 会变成独立的公式块。表格公式里的范数和绝对值可正常排版，矩阵和多行推导保留 LaTeX 换行。公式可在实时预览和阅读视图中查看。

- **复制 Markdown**。适合包含标题、列表、数学公式、代码或 Mermaid 图的回答。代码块和行内代码会保留，文件与截图由 Obsidian 按常规方式粘贴。
- **复制网页选区**。选中图示和相邻正文一起复制。剪贴板中的公式标注可恢复为 LaTeX，受支持的分栏、SVG 和静态图形会保存到笔记。
- **修复既有笔记**。选中文字，在命令面板运行 **GPT Lecture Paste：整理选中内容**。可使用系统撤销快捷键恢复选区。
- **插入完整 HTML 图表**。复制或选中独立 HTML 源码，运行 **GPT Lecture Paste：插入 HTML 图表源码**。将图表使用的脚本、样式和图片包含在源码中。

插件提供 `gpt-flow`、`gpt-figure`、`gpt-angle`、`gpt-gram` 和 `gpt-html` 代码块。下例会显示夹角滑块和两个单位向量的内积。

````markdown
```gpt-angle
60
```
````

内置的中文线性代数讲义模板可以把特定的纯文字片段重建为流程图、夹角演示和可点击的 Gram 方阵。其余网页图表的还原程度取决于剪贴板里包含的图形、布局或源码。只有文字时，可另行粘贴图表截图。

## 安装

从本仓库的 GitHub Release 下载同一版本的 `main.js`、`manifest.json`、`styles.css`，放入仓库的 `.obsidian/plugins/gpt-lecture-paste/`。打开 **设置 → 第三方插件**，刷新列表，启用 **GPT Lecture Paste**。

## 数据与网络

文本转换和数学渲染在本机完成。插件在粘贴事件中读取本次粘贴的数据。从剪贴板粘贴和插入 HTML 源码的命令会在执行时请求剪贴板内容。

使用插件无需账户、API 密钥或付费服务。插件没有使用统计，也不会把笔记或剪贴板内容发给 AI 服务。显示带外部图片链接的内容时，图片会从该链接指定的主机加载。点击外部链接会打开相应的网站。

`gpt-html` 区块中的源码可以运行内嵌 JavaScript。渲染器使用隔离来源的沙箱 iframe，并通过内容安全策略限制网络连接、外部脚本和外部资源。

## English

Paste AI-generated lecture notes in editing view. The plugin converts LaTeX delimiters, preserves code and Mermaid, and imports supported math and diagrams from HTML clipboard selections. It also renders a unit-vector angle slider and a clickable Gram matrix. The commands and example lecture layouts are in Chinese.

Processing takes place locally. Viewing remote images requests those images from their original hosts. Self-contained HTML figures can run their embedded scripts in a sandboxed frame.

## 构建与许可

使用 Node.js 18 或更高版本运行 `npm ci` 和 `npm run build`。构建命令根据 `src/` 生成 `main.js`，运行时使用 Obsidian 提供的 API 和 CodeMirror。发布标签与 `manifest.json` 中的版本号一致。

作者为 **Bingyan Liu**。本项目采用 [MIT 许可证](LICENSE)。
