const { Plugin, Notice, MarkdownRenderChild, htmlToMarkdown, renderMath, finishRenderMath, loadMathJax } = require('obsidian');
const { Prec } = require('@codemirror/state');
const { EditorView } = require('@codemirror/view');

function pasteContent({ plain = '', markdown = '', html = '' }, doc, force = false) {
  // Answer Bridge already supplied editable Markdown. Avoid running legacy text heuristics over it.
  const answer = [plain, markdown].find(value => value.trimStart().startsWith(AnswerCodec.header));
  if (answer) return answer.trimStart().slice(AnswerCodec.header.length).trim() + '\n';
  const ownCopy = html.includes('<!-- obsidian -->');
  const hasMathSource = html.includes('data-math-source=');
  if (ownCopy || (!hasMathSource && hasTransportEscapes(plain))) {
    const normalized = normalizeMarkdown(plain);
    return force || normalized !== plain ? normalized : null;
  }
  const hasBookmark = html.includes('gh-inline-bookmark');
  if (hasBookmark || /<(?:(?:pre|figure|svg|math|mjx-container)\b|[^>]*(?:data-(?:math|tex|latex|mermaid)|katex|grid|flex))|\\[(\[]|\$|知识链|流程图|证明流程|知识脉络|推导流程|[Ff]lowchart|[Pp]roof outline/.test(html)) {
    const rich = readRichHTML(html, doc, htmlToMarkdown);
    if (rich && (!markdown || /`{3,}gpt-(?:figure|flow|geometry)\b/.test(rich))) {
      // A browser may use a single pre element as the carrier for an entire Markdown document.
      const isSource = /^`{3,}(?:markdown|md)?\n/.test(rich) && /^(?:\\?#{1,6}\s|\|.+\|\s*$)/m.test(plain) &&
        plain.trim() === rich.replace(/^`{3,}(?:markdown|md)?\n/, '').replace(/\n`{3,}\s*$/, '').trim();
      return normalizeMarkdown(isSource ? plain : rich);
    }
  }
  const raw = markdown || plain;
  if (raw) {
    const normalized = normalizeMarkdown(raw);
    if (normalized !== raw || (markdown && (markdown !== plain || hasBookmark))) return normalized;
  }
  if (!force) return null;
  return markdown || (html ? htmlToMarkdown(html) : plain);
}

function canInsertAt(source, from, to) {
  if (!source) return true;
  let mark = 'GPTPasteInsertionPoint';
  while (source.includes(mark)) mark += 'X';
  const probe = source.slice(0, from) + mark + source.slice(to);
  const slots = makeTokens(probe);
  const unquoted = protectMarkdown(probe, slots, false);
  if (!unquoted.includes(mark)) return false;
  return convertMath(unquoted, slots.prefix, () => '').includes(mark);
}

function tableContext(text, current, before, after) {
  if (text.includes('\n') || !tableLines([before, current, after]).has(1)) return text;
  const withBars = '| ' + text + ' |';
  return convertMath(withBars, makeTokens(withBars).prefix).slice(2, -2);
}

// Leave the caret outside a final generated block so Live Preview can draw it.
// Separate the first block from any preceding text on the insertion line.
function prepareInsertion(text, current, from) {
  if (!text || !/^`{3,}gpt-(?:flow|geometry|angle|gram|figure|widget|html)\b/m.test(text)) return text;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  if (/^`{3,}gpt-/.test(text) && current.slice(current.lastIndexOf('\n', from-1)+1, from).trim()) text = eol + text;
  if (/\n`{3,}[ \t]*$/.test(text)) text += eol;
  return text;
}

function handlePaste(event, cm) {
  const data = event.clipboardData;
  if (event.defaultPrevented || !data || data.files?.length || cm.state.readOnly ||
      cm.state.selection.ranges.length !== 1 || !cm.dom.closest('.markdown-source-view')) return false;
  const plain = data.getData('text/plain'), html = data.getData('text/html'), markdown = data.getData('text/markdown');
  if (!plain && !html && !markdown) return false;
  try {
    let text = pasteContent({ plain, html, markdown }, cm.dom.ownerDocument);
    const { from, to } = cm.state.selection.main;
    if (text === null || !canInsertAt(cm.state.doc.toString(), from, to)) return false;
    const line = cm.state.doc.lineAt(from);
    text = tableContext(text, line.text, line.number > 1 ? cm.state.doc.line(line.number - 1).text : '',
      line.number < cm.state.doc.lines ? cm.state.doc.line(line.number + 1).text : '');
    text = prepareInsertion(text, cm.state.doc.toString(), from);
    cm.dispatch({ ...cm.state.replaceSelection(text), userEvent: 'input.paste', scrollIntoView: true });
    event.preventDefault();
    return true;
  } catch (error) {
    console.error('GPT 讲义粘贴', error);
    return false;
  }
}

async function clipboardFormats(clipboard) {
  if (clipboard.read) {
    try {
      for (const item of await clipboard.read()) {
        const result = {};
        for (const [key, type] of [['html', 'text/html'], ['markdown', 'text/markdown'], ['plain', 'text/plain']]) {
          if (item.types.includes(type)) result[key] = await (await item.getType(type)).text();
        }
        if (Object.values(result).some(Boolean)) return result;
      }
    } catch { /* Some platforms only expose readText(). */ }
  }
  return { plain: await clipboard.readText() };
}

class GPTLecturePaste extends Plugin {
  onload() {
    this.registerEditorExtension(Prec.highest(EditorView.domEventHandlers({ paste: handlePaste })));
    for (const [language, render] of [
      ['gpt-flow', renderFlow], ['gpt-angle', renderAngle], ['gpt-gram', renderGram],
      ['gpt-figure', renderFigure], ['gpt-geometry', renderGeometry], ['gpt-html', renderHTMLFigure], ['gpt-widget', renderAnswerWidget]
    ]) this.registerMarkdownCodeBlockProcessor(language, render);
    this.addCommand({
      id: 'insert-html-figure', name: '插入 HTML 图表源码',
      editorCallback: (editor, view) => insertHTMLFigure(this, editor, view)
    });
    this.addCommand({
      id: 'format-selection', name: '整理选中内容',
      editorCallback: editor => {
        const selection = editor.getSelection();
        if (!selection) { new Notice('请先选中要整理的讲义内容。'); return; }
        const text = normalizeMarkdown(selection);
        if (text === selection) { new Notice('选区已是可用的 Markdown。'); return; }
        editor.replaceSelection(prepareInsertion(text, editor.getValue(), editor.posToOffset(editor.getCursor('from'))), 'input.paste');
      }
    });
    this.addCommand({
      id: 'paste', name: '从剪贴板粘贴 GPT 内容',
      editorCallback: async (editor, view) => {
        const content = editor.getValue(), from = editor.getCursor('from'), to = editor.getCursor('to');
        try {
          const doc = view.containerEl?.ownerDocument || document;
          const formats = await clipboardFormats(doc.defaultView.navigator.clipboard);
          if (this.app.workspace.activeEditor?.editor !== editor || editor.getValue() !== content ||
              editor.posToOffset(from) !== editor.posToOffset(editor.getCursor('from')) ||
              editor.posToOffset(to) !== editor.posToOffset(editor.getCursor('to'))) {
            new Notice('编辑位置已改变，请在目标位置再次粘贴。');
            return;
          }
          const text = canInsertAt(content, editor.posToOffset(from), editor.posToOffset(to))
            ? pasteContent(formats, doc, true) : formats.plain;
          if (text) editor.replaceSelection(prepareInsertion(text, content, editor.posToOffset(from)), 'input.paste');
          else new Notice('剪贴板中没有可插入的文本。图片可直接使用系统粘贴。');
        } catch { new Notice('当前无法读取剪贴板，请在笔记中使用系统粘贴。'); }
      }
    });
  }
}
module.exports = GPTLecturePaste;

