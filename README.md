# GPT Lecture Paste · GPT 讲义粘贴

把 GPT 回答粘贴成可编辑的 Obsidian 笔记，保留标题、LaTeX 公式、表格和代码。配合 Answer Bridge 还能带走网页图片、SVG 矢量图、分栏和受支持的交互图表。

> [!IMPORTANT]
> **要从 ChatGPT 网页完整复制图文和交互内容，需要同时安装 [免费 Chrome 扩展「单篇阅读 · Answer Bridge」](https://github.com/Xielby/answer-bridge/releases/download/1.1.0/answer-bridge-1.1.0.zip) 和 [Obsidian 插件 GPT Lecture Paste](https://github.com/Xielby/gpt-lecture-paste/releases/download/1.2.0/gpt-lecture-paste-1.2.0.zip)。**
>
> ChatGPT 网页和 Codex App 自带的复制功能可能漏掉图片、布局或交互源码。请在 Chrome 中打开网页版原回答，使用扩展的 **完整复制**。只粘贴普通 Markdown、公式和表格时，单独使用 Obsidian 插件即可。

## 如何完整复制一条回答

**深度拷贝入口在回答最下方。** 等回复生成完毕，在原生图标下方新增的一排按钮里，点击最左边的 **完整复制**。每次复制一条回答。

![示例回答末尾，原生复制图标下方是扩展新增的完整复制、独立阅读和记录交互按钮，左侧完整复制处于悬停状态](docs/chrome-copy.png)

1. [下载免费 Chrome 扩展（ZIP）](https://github.com/Xielby/answer-bridge/releases/download/1.1.0/answer-bridge-1.1.0.zip) 并解压。在 `chrome://extensions/` 打开「开发者模式」，点击「加载已解压的扩展程序」，选择含 `manifest.json` 的 `answer-bridge` 文件夹。保留该文件夹，刷新 ChatGPT 网页。
2. 在 Obsidian 中[安装并启用 GPT Lecture Paste](#安装) 1.2.0 或更新版本。
3. 点击上图中的 **完整复制**。在笔记的空行按 **⌘V** 或 **Ctrl+V**，移开光标或切换到阅读视图。无需另设粘贴快捷键。

## 网页图片和 SVG 的复制效果

左边的地球照片来自网页，右边的入射角示意图是 SVG。粘贴后，两栏图文和下方的公式都保留在笔记里。点击任一截图可放大查看。

| Chrome 中的示例回答 | 粘贴到 Obsidian 后的阅读视图 |
| --- | --- |
| ![复制前，网页照片与入射角 SVG 左右排列，底部有完整复制按钮](docs/chrome-media.png) | ![复制后，Obsidian 笔记保留了照片、矢量图、图注和角度公式](docs/obsidian-media.png) |

**复制后先看提示。** 这次两张图都保存成功了。如果看到缺失或低清提示，请在原页重试，或在独立阅读页补图后再复制。

![复制完成提示，矢量图和网络图片各保存 1 张，画面替代或低清 0，缺失 0](docs/chrome-receipt.png)

演示使用本地示例回答和测试笔记库。扩展实际注入了工具栏，通过允许跨域读取的测试地址加载了 [NASA 阿波罗 17 号拍摄的地球照片](https://images.nasa.gov/details/as17-148-22727)。实际网页中的图片可能受登录状态、链接有效期或跨域限制影响。

## 粘贴后还能拖动滑块吗？

**能，前提是扩展取得了可独立运行的交互源码。** 下面的示例把向量图和滑块一起复制。在 Obsidian 里先看到静态预览，确认来源可信后，点击图表右上方的 **运行交互**。

| Chrome 中点击「完整复制」 | Obsidian 中点击「运行交互」 |
| --- | --- |
| ![浏览器中的单位向量示例，夹角为 60 度，内积为 0.500，回答下方有完整复制按钮](docs/chrome-angle.png) | ![Obsidian 显示粘贴后的交互图表预览，右上方有运行交互和源码按钮](docs/obsidian-angle-preview.png) |

**在 Obsidian 中实际拖动滑块**，夹角从 60° 变为 90°、120°，内积随之从 0.500 变为 0.000、−0.500。蓝色向量和投影也会跟着移动。

![Obsidian 实录，拖动滑块使向量依次经过锐角、直角和钝角，内积随夹角变化](docs/obsidian-slider.gif)

[下载交互示例和源码（ZIP）](https://github.com/Xielby/answer-bridge/releases/download/1.1.0/answer-bridge-examples.zip)，解压后打开 `example.html`，在「内积与夹角」一节点击 **运行交互**。也可以用右上方的 **复制到 Obsidian** 在自己的笔记中试一遍。

**如果没有源码**，可先在网页点 **记录交互**，操作支持的控件，停止记录后再点 **完整复制**。此时只能回放已记录的状态。依赖在线计算的组件可能仍需回到原网页。

<details>
<summary>也可以先用 Chrome 的「独立阅读」检查回答</summary>

点击回答下方的 **独立阅读**，在新标签页检查图片和交互，再点击右上方的 **复制到 Obsidian**。下图来自配套示例。

![独立阅读页中可见目录、交互图和右上角的复制到 Obsidian 按钮，示例夹角为 120 度](docs/reader-demo.png)

</details>

## 编辑和保存图表

正文和数学公式可以直接编辑。扩展复制的图片和组件数据会压缩到笔记中的 `gpt-widget` 代码块里，请保留这些代码块和插件。已保存的图片无需额外的附件目录。若已取得完整的 HTML 文件，可在独立阅读页点 **补充 HTML**，再复制到笔记。

本插件使用内嵌的 DOMPurify 净化预览内容。点击 **运行交互** 后，源码在隔离的沙箱中打开。网络服务和远程脚本会受到限制。

## 普通粘贴与讲义图示

![在 Obsidian 中渲染的讲义知识图](docs/overview.png)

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

[下载插件 ZIP](https://github.com/Xielby/gpt-lecture-paste/releases/download/1.2.0/gpt-lecture-paste-1.2.0.zip) 并解压，或从 [GitHub Releases](https://github.com/Xielby/gpt-lecture-paste/releases/latest) 下载同一版本的 `main.js`、`manifest.json`、`styles.css`，放入仓库的 `.obsidian/plugins/gpt-lecture-paste/`。打开 **设置 → 第三方插件**，刷新列表，启用 **GPT Lecture Paste**。

## 数据与网络

文本转换和数学渲染在本机完成。插件在粘贴事件中读取本次粘贴的数据。从剪贴板粘贴和插入 HTML 源码的命令会在执行时请求剪贴板内容。

使用插件无需账户、API 密钥或付费服务。插件没有使用统计，也不会把笔记或剪贴板内容发给 AI 服务。显示带外部图片链接的内容时，图片会从该链接指定的主机加载。点击外部链接会打开相应的网站。

`gpt-html` 区块中的源码可以运行内嵌 JavaScript。渲染器使用隔离来源的沙箱 iframe，并通过内容安全策略限制网络连接、外部脚本和外部资源。

## English

For a full copy of a single ChatGPT response, install the free [Answer Bridge for Chrome](https://github.com/Xielby/answer-bridge/releases/latest), refresh ChatGPT on the web, select **完整复制**, then paste into a blank line in Obsidian. The built-in copy buttons in ChatGPT on the web and in the Codex app may omit images, multi-column layouts and interactive elements. The extension is optional for plain Markdown, math and tables. Version 1.2 also supports Answer Bridge Markdown with embedded widgets, sandboxed HTML, and recorded interactions. The plugin converts LaTeX delimiters, preserves code and Mermaid, and imports supported math and diagrams from HTML or Markdown. It can rebuild some lecture diagrams from grouped text and formulas, including orthogonal complements, reflections, and projections. Images and arbitrary widgets missing from the clipboard may need a separate screenshot. The commands and example lecture layouts are in Chinese.

Processing takes place locally. Viewing remote images requests those images from their original hosts. Self-contained HTML figures can run their embedded scripts in a sandboxed frame.

## 构建与许可

使用 Node.js 18 或更高版本运行 `npm ci` 和 `npm run build`。构建命令根据 `src/` 生成 `main.js`，运行时使用 Obsidian 提供的 API 和 CodeMirror。发布标签与 `manifest.json` 中的版本号一致。

作者为 **Bingyan Liu**。本项目采用 [MIT 许可证](LICENSE)。
