# GPT Lecture Paste 使用指南

[返回首页](../README.md) · [安装插件](../README.md#安装) · [安装 Chrome 扩展](https://github.com/Xielby/answer-bridge#快速开始)

## 找到「完整复制」

等回答生成完毕，在原生操作图标下方找到扩展添加的这一排按钮。**完整复制** 在最左边，每次复制一条回答。

![Chrome 中回答下方新增的完整复制、独立阅读和记录交互按钮](chrome-copy.png)

## 网页图片和 SVG

下图展示同一条示例回答粘贴前后的效果。左栏是 [NASA 的地球照片](https://images.nasa.gov/details/as17-148-22727)，右栏是 SVG 入射角示意图。

| Chrome 中的回答 | Obsidian 阅读视图 |
| --- | --- |
| ![网页照片和矢量示意图并排显示](chrome-media.png) | ![粘贴后保留了分栏、图片、图注和公式](obsidian-media.png) |

复制提示会列出已保存、低清和缺失的图片。图片链接过期、需要登录或不允许跨域访问时，回到原页点 **重新采集**。也可在独立阅读页选择 **补入图片** 或 **替换图片**，再重新复制。更新插件后，旧笔记里的低清位图仍需重新采集。

![复制结果中网络图片和矢量图各保存一张，无低清或缺失图片](chrome-receipt.png)

## 交互图表

| Chrome 中的原图 | Obsidian 中的预览 |
| --- | --- |
| ![带夹角滑块的单位向量图](chrome-angle.png) | ![图表上方的运行交互和源码按钮](obsidian-angle-preview.png) |

**附带源码时**，确认来源可信后点击 **运行交互**。下图展示拖动滑块时向量、投影和内积的变化。可[下载交互示例和源码](https://github.com/Xielby/answer-bridge/releases/download/1.1.0/answer-bridge-examples.zip)，解压并打开 `example.html` 试用。

![Obsidian 中拖动夹角滑块，内积从正数变为零，再变为负数](obsidian-slider.gif)

**没有源码时**，Answer Bridge 1.1.0 支持先点 **记录交互**，操作图表并确认计数增加，再停止记录并点 **完整复制**。只能回放成功记录的状态，部分控件可能只保留外观。依赖服务器计算的图表仍需打开原网页。如果有完整的本地 HTML 文件，可在独立阅读页选择 **补充 HTML**。

## 独立阅读

点击 **独立阅读**，在新标签页用目录定位小节、检查资源或查看原图。右上角可以 **复制到 Obsidian**、保存离线 HTML 或下载 Markdown。再次粘贴会替换当前内容，请先保存。

![独立阅读页的目录、可交互向量图和复制到 Obsidian 按钮](reader-demo.png)

## 常用命令

在 Obsidian 命令面板中搜索 **GPT Lecture Paste**。

| 命令 | 用途 |
| --- | --- |
| 从剪贴板粘贴 GPT 内容 | 按需转换公式和 Markdown，可自行绑定快捷键。 |
| 整理选中内容 | 修复已经粘贴的文字，处理后可以撤销。 |
| 插入 HTML 图表源码 | 插入包含脚本、样式和数据的独立 HTML 图表。 |

## 编辑笔记

正文和 LaTeX 公式可直接编辑。扩展保存的图片和图表数据放在 `gpt-widget` 代码块中，显示它们需要保留代码块并启用插件。若看到源码，请把光标移到代码块之外，或切换到阅读视图。

没有网页组件时，插件也能根据部分文字和公式绘制知识链或矩阵对照图。生成的图示可能与网页布局不同。

![Obsidian 根据讲义内容渲染的知识图](overview.png)

例如，在笔记中插入下列代码块，可以查看带滑块的单位向量夹角图。

````markdown
```gpt-angle
60
```
````

## 数据与网络

插件在本机处理本次粘贴的数据。使用剪贴板命令时会读取剪贴板。无需账户或 API 密钥，没有使用统计，插件不会把笔记发给 AI 服务。外链图片会向原主机发起请求。

插件使用 DOMPurify 清理预览内容。HTML 图表可在隔离的沙箱中运行内嵌脚本，网络连接和外部资源受到限制。请只运行来源可信的源码。

## 构建与测试

使用 Node.js 18+，在仓库根目录运行以下命令。

```sh
npm ci
npm run build
npm test
```

构建命令从 `src/` 生成 `main.js`。手动安装时，请确保 `main.js`、`manifest.json` 和 `styles.css` 来自同一版本。

## English

[Install GPT Lecture Paste](https://github.com/Xielby/gpt-lecture-paste/releases/latest) to paste Markdown, math and tables. For images, SVG and supported interactive figures, also install [Answer Bridge for Chrome](https://github.com/Xielby/answer-bridge/releases/latest). Refresh ChatGPT, click **完整复制**, then paste into a blank line in Obsidian. The homepage GIF uses a local test build. Automatic capture of the three angle presets is unreleased.
