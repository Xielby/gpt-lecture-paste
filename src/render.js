function addEl(parent, tag, cls, text) {
  const el = parent.ownerDocument.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  parent.append(el);
  return el;
}

function addSvg(parent, tag, attrs) {
  const el = parent.ownerDocument.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent.append(el);
  return el;
}

function inlineContent(parent, text) {
  const doc = parent.ownerDocument, tokens = makeTokens(text), math = [];
  const marked = convertMath(text, tokens.prefix, (value, display) => {
    const token = tokens.put('');
    math.push({ token, tex: value.trim().slice(display ? 2 : 1, display ? -2 : -1).trim(), display });
    return token;
  });
  for (const part of marked.split(/(\*\*[\s\S]+?\*\*)/g)) {
    if (!part) continue;
    const bold = part.startsWith('**') && part.endsWith('**');
    const node = bold ? addEl(parent, 'strong') : parent;
    const content = bold ? part.slice(2, -2) : part;
    let from = 0;
    for (const match of content.matchAll(new RegExp(tokens.prefix + '(\\d+)Q', 'g'))) {
      node.append(doc.createTextNode(content.slice(from, match.index)));
      const m = math[Number(match[1])];
      node.append(renderMath(m.tex, m.display));
      from = match.index + match[0].length;
    }
    node.append(doc.createTextNode(content.slice(from)));
  }
}

async function renderFlow(source, el) {
  await loadMathJax();
  const flow = addEl(el, 'div', 'gpt-lecture-flow');
  for (const [index, group] of source.trim().split(/\n[ \t]*\n+/).entries()) {
    if (/^↓(?:\s|$)/.test(group)) {
      const edge = addEl(flow, 'div', 'gpt-lecture-edge');
      addEl(edge, 'span', 'gpt-lecture-arrow', '↓').setAttribute('aria-hidden', 'true');
      for (const line of group.slice(1).trim().split('\n').filter(Boolean)) inlineContent(addEl(edge, 'div'), line);
      continue;
    }
    const row = addEl(flow, 'div', 'gpt-lecture-row');
    const columns = group.split(/\n[ \t]*\|\|[ \t]*\n/);
    const planes = complementPair(columns);
    if (planes) row.classList.add('gpt-lecture-planes');
    for (const [columnIndex, column] of columns.entries()) {
      const card = addEl(row, 'div', 'gpt-lecture-card' + (index === 0 ? ' gpt-lecture-first' : ''));
      for (const [lineIndex, line] of column.split('\n').entries()) {
        inlineContent(addEl(card, 'div'), line);
        if (planes && lineIndex === planes[columnIndex].line) drawComplement(card, planes[columnIndex]);
      }
    }
  }
  await finishRenderMath();
}

function renderAngle(source, el) {
  const n = Number(source.trim()), initial = Number.isFinite(n) ? Math.max(0, Math.min(180, n)) : 60;
  const card = addEl(el, 'div', 'gpt-lecture-widget');
  const header = addEl(card, 'div', 'gpt-lecture-header');
  addEl(header, 'strong', '', '两个单位向量之间的夹角');
  const angle = addEl(header, 'output', 'gpt-lecture-value');
  const svg = addSvg(card, 'svg', { viewBox: '0 0 280 119', class: 'gpt-lecture-angle-plot', role: 'img' });
  addSvg(svg, 'path', { d: 'M25 100H255 M140 111V9', class: 'gpt-lecture-axis' });
  addSvg(svg, 'path', { d: 'M62 100A78 78 0 0 1 218 100', class: 'gpt-lecture-unit' });
  const arc = addSvg(svg, 'path', { class: 'gpt-lecture-arc' });
  addSvg(svg, 'path', { d: 'M140 100H218 M210 96L218 100L210 104', class: 'gpt-lecture-vector-u' });
  const vector = addSvg(svg, 'path', { class: 'gpt-lecture-vector-v' });
  const slider = addEl(card, 'input', 'gpt-lecture-slider');
  slider.type = 'range'; slider.min = '0'; slider.max = '180'; slider.step = '1'; slider.value = String(initial);
  slider.setAttribute('aria-label', '两个单位向量的夹角');
  const ticks = addEl(card, 'div', 'gpt-lecture-ticks');
  ['0°', '90°', '180°'].forEach(t => addEl(ticks, 'span', '', t));
  const stats = addEl(card, 'div', 'gpt-lecture-stats');
  const dot = addEl(stats, 'div');
  addEl(dot, 'span', '', '内积（单位向量）');
  const cosine = addEl(dot, 'strong');
  const rel = addEl(stats, 'div');
  addEl(rel, 'span', '', '向量关系');
  const relation = addEl(rel, 'strong');
  function update() {
    const deg = Number(slider.value), rad = deg * Math.PI / 180, x = Math.cos(rad), y = Math.sin(rad);
    angle.value = deg + '°';
    cosine.textContent = (deg === 90 ? 0 : x).toFixed(3);
    relation.textContent = deg === 0 ? '同向' : deg === 90 ? '正交' : deg === 180 ? '反向' : deg < 90 ? '锐角' : '钝角';
    svg.setAttribute('aria-label', angle.value + '，内积 ' + cosine.textContent);
    slider.setAttribute('aria-valuetext', angle.value);
    const px = 140 + 78*x, py = 100 - 78*y;
    vector.setAttribute('d', 'M140 100L'+px+' '+py+' M'+(px-8*x-4*y)+' '+(py+8*y-4*x)+'L'+px+' '+py+'L'+(px-8*x+4*y)+' '+(py+8*y+4*x));
    arc.setAttribute('d', deg ? 'M162 100A22 22 0 0 0 '+(140+22*x)+' '+(100-22*y) : '');
  }
  slider.addEventListener('input', update);
  update();
}

async function renderGram(source, el) {
  await loadMathJax();
  const [size = 4, first = 1, second = 2] = source.trim().split(/\s+/).map(Number);
  const n = Number.isInteger(size) && size >= 1 && size <= 8 ? size : 4;
  const card = addEl(el, 'div', 'gpt-lecture-widget');
  addEl(card, 'strong', '', 'Gram 矩阵的结构（以' + (n === 4 ? '四' : n) + '个向量为例，点击矩阵元素）');
  const wrap = addEl(card, 'div', 'gpt-lecture-gram');
  const table = addEl(wrap, 'table'), head = addEl(addEl(table, 'thead'), 'tr');
  addEl(head, 'th');
  function symbol(el, name, sub) {
    el.append(name); addEl(el, 'sub', '', sub); return el;
  }
  for (let j = 1; j <= n; j++) symbol(addEl(head, 'th'), 'α', j).scope = 'col';
  const body = addEl(table, 'tbody'), buttons = [];
  const formula = addEl(card, 'div', 'gpt-lecture-cell-formula');
  const explanation = addEl(card, 'div', 'gpt-lecture-caption');
  explanation.setAttribute('aria-live', 'polite');
  function select(i, j) {
    const diag = i === j;
    for (const { button, row, col } of buttons) button.setAttribute('aria-pressed', String(row === i && col === j));
    const tex = 'a_{'+i+j+'}=(\\alpha_{'+i+'},\\alpha_{'+j+'})' + (diag ? '=\\lVert\\alpha_{'+i+'}\\rVert^2' : '');
    formula.replaceChildren(renderMath(tex, true));
    explanation.textContent = diag ? '主对角线元素：记录这个向量的长度平方。' : '非对角线元素：记录两个向量之间的内积关系。如果两个向量正交，该元素就是零。';
    finishRenderMath();
  }
  for (let i = 1; i <= n; i++) {
    const row = addEl(body, 'tr');
    symbol(addEl(row, 'th'), 'α', i).scope = 'row';
    for (let j = 1; j <= n; j++) {
      const button = symbol(addEl(addEl(row, 'td'), 'button', i === j ? 'gpt-lecture-diagonal' : ''), 'a', ''+i+j);
      button.type = 'button'; button.setAttribute('aria-label', '第 '+i+' 行，第 '+j+' 列');
      buttons.push({ row: i, col: j, button });
      button.addEventListener('click', () => select(i, j));
    }
  }
  select(first >= 1 && first <= n ? first : 1, second >= 1 && second <= n ? second : 1);
}

async function renderFigure(source, el) {
  const doc = el.ownerDocument, tpl = doc.createElement('template');
  tpl.innerHTML = source;
  // Build in the inert document until SVG has been isolated as an image.
  const clean = tpl.content.ownerDocument.createElement('div');
  for (const child of tpl.content.childNodes) {
    const node = staticNode(child, clean.ownerDocument);
    if (node) clean.append(node);
  }
  for (const svg of clean.querySelectorAll('svg')) {
    if (!clean.contains(svg)) continue;
    if (!svg.style.color) svg.style.color = doc.defaultView.getComputedStyle(el).color;
    const img = clean.ownerDocument.createElement('img');
    img.alt = svg.querySelector('title')?.textContent || svg.getAttribute('aria-label') || '图示';
    const markup = new doc.defaultView.XMLSerializer().serializeToString(svg);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
    for (const key of ['width', 'height']) if (/^\d+$/.test(svg.getAttribute(key) || '')) img.setAttribute(key, svg.getAttribute(key));
    svg.replaceWith(img);
  }
  const box = addEl(el, 'div', 'gpt-lecture-figure');
  box.append(...Array.from(clean.childNodes));
  const annotations = Array.from(box.querySelectorAll('[data-gpt-tex]'));
  if (!annotations.length && !/[\\$]/.test(box.textContent)) return;
  await loadMathJax();
  const walker = doc.createTreeWalker(box, 4), texts = [];
  while (walker.nextNode()) {
    const text = walker.currentNode;
    if (!text.parentElement.closest('pre,code,[data-gpt-tex]') && /\\[(\[]|\$/.test(text.nodeValue)) texts.push(text);
  }
  for (const text of texts) {
    const span = doc.createElement('span');
    inlineContent(span, text.nodeValue);
    text.replaceWith(span);
  }
  for (const node of annotations) {
    node.replaceChildren(renderMath(node.getAttribute('data-gpt-tex'), node.hasAttribute('data-gpt-display')));
  }
  await finishRenderMath();
}
