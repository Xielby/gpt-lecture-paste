function htmlFigureSource(raw) {
  let source = raw.trim();
  const wrapped = /^([`~]{3,})(?:html?|svg)[^\S\n]*\r?\n([\s\S]*?)\r?\n\1\s*$/i.exec(source);
  if (wrapped) source = wrapped[2].trim();
  return /^(?:<!--[\s\S]*?-->\s*)*(?:<!doctype\s+html\b|<(?:html|head|body|main|section|article|div|figure|svg|style|canvas)\b)/i.test(source) ? source : '';
}

// Explicit HTML source blocks have their own opaque-origin frame. Normal code examples stay literal.
function renderHTMLFigure(source, el, ctx) {
  const doc = el.ownerDocument;
  const frame = addEl(el, 'iframe', 'gpt-lecture-html');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.title = 'HTML 图表';
  const child = new MarkdownRenderChild(el);
  ctx.addChild(child);
  const scope = 'gpt-lecture-height';
  child.registerDomEvent(doc.defaultView, 'message', event => {
    if (event.source !== frame.contentWindow || event.data?.type !== scope) return;
    const height = event.data.height;
    if (Number.isFinite(height)) frame.style.height = Math.max(60, Math.min(1800, height)) + 'px';
  });
  const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";
  // The policy precedes all pasted markup, even for a fragment with no head.
  const preface = '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+policy+'">'+
    '<style>html{color-scheme:light}body{font:16px/1.5 system-ui,sans-serif;color:#202124;background:white}img,svg,canvas{max-width:100%}</style>'+
    '<script>addEventListener("DOMContentLoaded",()=>{const report=()=>{const b=document.body,s=getComputedStyle(b);'+
    'parent.postMessage({type:"'+scope+'",height:Math.ceil(b.getBoundingClientRect().height+(parseFloat(s.marginTop)||0)+(parseFloat(s.marginBottom)||0))},"*")};'+
    'new ResizeObserver(report).observe(document.body);report()});<\/script>';
  frame.srcdoc = '<!doctype html>' + preface + source.replace(/^\s*<!doctype\s+html[^>]*>/i, '');
}

async function insertHTMLFigure(plugin, editor, view) {
  const initial = editor.getValue(), from = editor.getCursor('from'), to = editor.getCursor('to');
  const offset = editor.posToOffset(from), stop = editor.posToOffset(to);
  const selected = editor.getSelection(), doc = view.containerEl?.ownerDocument || document;
  let raw = selected;
  if (!raw) {
    try { raw = await doc.defaultView.navigator.clipboard.readText(); }
    catch { new Notice('请将 HTML 源码粘进笔记，选中源码，再运行此命令。'); return; }
  }
  const source = htmlFigureSource(raw);
  if (!source) { new Notice('请复制或选中图表的完整 HTML 源码。'); return; }
  if (plugin.app.workspace.activeEditor?.editor !== editor || editor.getValue() !== initial ||
      editor.posToOffset(editor.getCursor('from')) !== offset || editor.posToOffset(editor.getCursor('to')) !== stop) {
    new Notice('编辑位置已改变，请在目标位置再次插入。'); return;
  }
  const left = offset && initial[offset-1] !== '\n' ? '\n\n' : '';
  const right = stop < initial.length && initial[stop] !== '\n' ? '\n\n' : '';
  editor.replaceSelection(left + fencedBlock('gpt-html', source) + right, 'input.paste');
}
