![点击 ChatGPT 回答下方的「完整复制」，在 Obsidian 按 ⌘V 粘贴，再切换角度查看公式、流程图和 SVG 投影的变化](docs/full-copy.gif)

*左侧为 Chrome 扩展本地测试版回放，右侧为 Obsidian 实录。图中自动保存三个角度的功能尚未发布。*

# GPT Lecture Paste · GPT 讲义粘贴

把 GPT 回答粘贴成可编辑的 Obsidian 笔记，保留标题、LaTeX 公式、表格、代码和 Mermaid 图。

**[下载 Obsidian 插件](https://github.com/Xielby/gpt-lecture-paste/releases/download/1.2.0/gpt-lecture-paste-1.2.0.zip)** · **[下载免费 Chrome 扩展](https://github.com/Xielby/answer-bridge/releases/download/1.1.0/answer-bridge-1.1.0.zip)** · [图文指南](docs/guide.md) · [English](docs/guide.md#english)

**完整复制网页图片、SVG、分栏和交互图表，需要同时安装免费 Chrome 扩展 Answer Bridge。** ChatGPT 网页和 Codex App 的原生复制可能遗漏这些内容。只粘贴文字、公式和表格时，单独安装本插件即可。

## 安装

1. 解压插件 ZIP，将 `gpt-lecture-paste` 文件夹放入笔记库的 `.obsidian/plugins/` 目录。
2. 打开 Obsidian 的 **设置 → 第三方插件**，刷新列表并启用 **GPT Lecture Paste**。
3. 如需完整复制，按[扩展安装说明](https://github.com/Xielby/answer-bridge#快速开始)加载 Answer Bridge，刷新 ChatGPT 网页。

## 粘贴

点击网页版回答下方的 **完整复制**，在笔记空行按 **⌘V** 或 **Ctrl+V**。移开光标或切换到阅读视图即可查看，无需另设快捷键。

图表附带完整源码时，确认来源可信后点击 **运行交互**。没有源码时，已发布的扩展只能回放通过 **记录交互** 保存的状态。

[查看效果图](docs/guide.md#网页图片和-svg) · [常用命令](docs/guide.md#常用命令) · [数据与网络](docs/guide.md#数据与网络) · [构建与测试](docs/guide.md#构建与测试)

Bingyan Liu · [MIT License](LICENSE)
