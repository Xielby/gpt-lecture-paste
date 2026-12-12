/*!
 * MIT License
 * 
 * Copyright (c) 2026 Bingyan Liu
 * 
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction, including
 * without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the
 * following conditions:
 * 
 * The above copyright notice and this permission notice shall be included in all copies or substantial
 * portions of the Software.
 * 
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
 * LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO
 * EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
 * IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
 * USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
"use strict";
// Protect literal Markdown before repairing text exported by chat clients.
function makeTokens(input) {
  let prefix = 'GPTPasteSlot';
  while (input.includes(prefix)) prefix += 'X';
  const values = [];
  const pattern = new RegExp(prefix + '(\\d+)Q', 'g');
  return {
    prefix,
    put(value) { values.push(value); return prefix + (values.length - 1) + 'Q'; },
    restore(text) { return text.replace(pattern, (_, n) => values[Number(n)]); }
  };
}

function hasTransportEscapes(source) {
  const blankMarkers = source.match(/^\\\r?$/gm) || [];
  const escapedStructure = /(?:^|\n)\\(?:#{1,6}|\||-)\s|\\\*\\\*/.test(source);
  return (blankMarkers.length >= 1 && escapedStructure && /\\\r?\n/.test(source)) ||
    (escapedStructure && /\\{3,4}[(\[]/.test(source));
}

function fenceInfo(line) {
  const body = line.replace(/^(?:[ \t]*>[ \t]?)+/, '');
  return body.match(/^[ \t]*(?:(?:[-+*]|\d+[.)])[ \t]+)?(`{3,}|~{3,})(.*)$/);
}

function protectMarkdown(text, tokens, transport) {
  const lines = text.split('\n');
  if (transport) {
    const wrappedLines = lines.filter(line => line.endsWith('\\')).length >= Math.ceil(lines.length * 0.6);
    for (let i = 0; i < lines.length; i++) {
      if (wrappedLines) lines[i] = lines[i].replace(/\\$/, '');
      lines[i] = lines[i].replace(/^(\s*)((?:\\`){3,})/, (_, indent, run) => indent + run.replace(/\\/g, ''));
    }
  }
  const out = [];
  for (let i = 0; i < lines.length;) {
    const start = i;
    const line = lines[i++];
    if (start === 0 && line === '---' && lines.slice(i).some(v => /^(---|\.\.\.)\s*$/.test(v))) {
      while (i < lines.length && !/^(---|\.\.\.)\s*$/.test(lines[i++])) { /* YAML */ }
      out.push(tokens.put(lines.slice(start, i).join('\n')));
      continue;
    }
    const fence = fenceInfo(line);
    if (fence && !(fence[1][0] === '`' && fence[2].includes('`'))) {
      while (i < lines.length) {
        const end = fenceInfo(lines[i++]);
        if (end && end[1][0] === fence[1][0] && end[1].length >= fence[1].length && !end[2].trim()) break;
      }
      out.push(tokens.put(lines.slice(start, i).join('\n')));
    } else if (/^( {4}|\t)\S/.test(line) && (!start || !lines[start - 1].trim())) {
      while (i < lines.length && /^( {4}|\t)/.test(lines[i])) i++;
      out.push(tokens.put(lines.slice(start, i).join('\n')));
    } else {
      out.push(line);
    }
  }
  // A code span closes only on a run of the same length.
  return out.join('\n').replace(/(?<![\\`])(`+)(?!`)([\s\S]*?)(?<!`)\1(?!`)/g, span => tokens.put(span))
    .replace(/!?\[\[[^\]\n]+\]\]|\]\((?:\\.|[^()\n]|\((?:\\.|[^()\n])*\))*\)/g, link => tokens.put(link));
}

function unescapeMarkup(text) {
  return text.replace(/^([ \t]*)\\(#{1,6}(?=\s)|[-+>](?=\s)|\|)/gm, '$1$2')
    .replace(/^([ \t]*\d+)\\([.)])(?=\s)/gm, '$1$2')
    .replace(/\\([*`])/g, '$1').replace(/\\?&#(?:x20|32);/gi, ' ');
}

function tableLines(lines) {
  const table = new Set();
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*\|.*\|\s*$/.test(lines[i])) table.add(i);
    if (i && /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i])) {
      table.add(i - 1);
      while (++i < lines.length && lines[i].trim() && lines[i].includes('|')) table.add(i);
      i--;
    }
  }
  return table;
}

function normalizeTex(body, slashCount, inTable) {
  const encoded = slashCount >= 2;
  // A Markdown table export may add its own escape to every bar, including the TeX norm command.
  const tableEscapes = inTable && (slashCount >= 3 ? /\\{5,}\|/.test(body) : /\\{2,}\|/.test(body));
  let tex = body.replace(/(\\*)\|/g, (full, slashes) => {
    if (!inTable && (!encoded || !slashes.length)) return full;
    let norm = slashes.length > 0;
    if (tableEscapes) norm = slashes.length >= (slashCount >= 3 ? 4 : 2);
    if (!inTable) return norm ? '\\|' : '|';
    return norm ? '\\Vert ' : '\\vert ';
  });
  if (encoded) {
    tex = tex.replace(/\\{2,}([_<>])/g, '$1')
      .replace(/\\{4,}/g, run => '\\'.repeat(run.length >= 8 ? 3 : 2));
    // Some copy buttons double every command as well as the delimiters.
    if (!/(?:^|[^\\])\\[A-Za-z]+/.test(body) && /\\\\[a-zA-Z]{2,}/.test(body)) {
      tex = tex.replace(/(?<!\\)\\\\(?=[A-Za-z]{2,})/g, '\\');
    }
  }
  return tex;
}

function formatDisplay(tex, before, after) {
  const quote = before.match(/^((?:[ \t]*>[ \t]?)+)/)?.[1] || '';
  const item = before.slice(quote.length).match(/^([ \t]*(?:[-+*]|\d+[.)])[ \t]+)/)?.[1] || '';
  const indent = item ? ' '.repeat(item.length) : before.slice(quote.length).match(/^[ \t]*/)[0];
  const continuation = quote + indent;
  const lines = tex.trim().split('\n').map(line => quote && line.startsWith(quote) ? line.slice(quote.length) : line);
  const leading = before.slice(quote.length + (item || indent).length).trim() ? '\n' + continuation : '';
  const trailing = after.trim() ? '\n' + continuation : '';
  return leading + '$$\n' + lines.map(line => continuation + line).join('\n') + '\n' + continuation + '$$' + trailing;
}

function escapedAt(text, index) {
  let n = 0;
  while (index > 0 && text[--index] === '\\') n++;
  return Boolean(n % 2);
}

function convertMath(text, tokenPrefix, protect) {
  const lines = text.split('\n');
  const tables = tableLines(lines);
  const open = /\\+[(\[]|\${1,2}/g;
  let last = 0, line = 0, lastLineAt = 0, lastInlineEnd = -1;
  const out = [];
  for (let match; (match = open.exec(text));) {
    const start = match.index, bodyStart = open.lastIndex, delimiter = match[0];
    const dollar = delimiter[0] === '$', display = dollar ? delimiter.length === 2 : delimiter.endsWith('[');
    if (dollar && (escapedAt(text, start) || (!display && /\s/.test(text[bodyStart] || ' ')))) continue;
    const width = dollar ? 0 : delimiter.length - 1;
    if (!dollar && ![1, 2, 4].includes(width)) continue;
    const close = dollar ? delimiter : '\\'.repeat(width) + (display ? ']' : ')');
    let end = text.indexOf(close, bodyStart);
    while (end >= 0 && (dollar ? escapedAt(text, end) || (!display && /\s/.test(text[end - 1])) : text[end - 1] === '\\')) {
      if (!display && text.slice(bodyStart, end).includes('\n')) { end = -1; break; }
      end = text.indexOf(close, end + close.length);
    }
    if (end < 0) continue;
    const body = text.slice(bodyStart, end);
    if (!body.trim() || (!display && body.includes('\n')) || body.includes(tokenPrefix)) continue;
    const stop = end + close.length;
    for (let p = text.indexOf('\n', lastLineAt); p >= 0 && p < start; p = text.indexOf('\n', p + 1)) {
      lastLineAt = p + 1;
      line++;
    }
    const inTable = tables.has(line);
    let replacement = text.slice(start, stop);
    if (!dollar || inTable) {
      const tex = normalizeTex(body, width, inTable).trim();
      if (display && !inTable) {
        const nextLine = text.indexOf('\n', stop);
        replacement = formatDisplay(tex, text.slice(lastLineAt, start), text.slice(stop, nextLine < 0 ? text.length : nextLine));
      } else {
        replacement = '$' + (display && inTable ? '\\displaystyle ' : '') + tex + '$';
      }
    }
    out.push(text.slice(last, start));
    if (!display && lastInlineEnd === start) out.push(' ');
    out.push(protect ? protect(replacement, display) : replacement);
    lastInlineEnd = display ? -1 : stop;
    last = stop;
    open.lastIndex = stop;
  }
  out.push(text.slice(last));
  return out.join('');
}

function normalizeMarkdown(source) {
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const text = source.replace(/\r\n/g, '\n');
  const transport = hasTransportEscapes(text);
  const tokens = makeTokens(text);
  let work = protectMarkdown(text, tokens, transport);
  if (transport) work = unescapeMarkup(work);
  work = convertMath(work, tokens.prefix);
  work = restoreLectureLayouts(work);
  return tokens.restore(work).replace(/\n/g, eol);
}

const lectureLayouts = [
  {
    "source": "**线性空间**\n已经定义向量加法和数乘\n引入内积运算\n**欧氏空间**\n实数域\n**酉空间**\n复数域\n根据内积建立几何性质\n**空间的度量**\n长度、距离、夹角、正交\nCauchy 不等式、三角不等式\n将向量之间的内积组织为矩阵\n**Gram 矩阵**\n判断向量组的线性相关性\n当向量组为一组基时\n**度量矩阵**\n用坐标计算内积、研究基变换",
    "replacement": "```gpt-flow\n**线性空间**\n已经定义向量加法和数乘\n\n↓ 引入内积运算\n\n**欧氏空间**\n实数域\n||\n**酉空间**\n复数域\n\n↓ 根据内积建立几何性质\n\n**空间的度量**\n长度、距离、夹角、正交\nCauchy 不等式、三角不等式\n\n↓ 将向量之间的内积组织为矩阵\n\n**Gram 矩阵**\n判断向量组的线性相关性\n\n↓ 当向量组为一组基时\n\n**度量矩阵**\n用坐标计算内积、研究基变换\n```"
  },
  {
    "source": "人为定义内积\n$(\\alpha,\\beta)=\\alpha^TA\\beta$\n对称性要求$A^T=A$\n正定性要求$\\alpha^TA\\alpha>0$\n**A 必须是实对称正定矩阵**",
    "replacement": "```gpt-flow\n人为定义内积\n$(\\alpha,\\beta)=\\alpha^TA\\beta$\n\n↓\n\n对称性要求$A^T=A$\n||\n正定性要求$\\alpha^TA\\alpha>0$\n\n↓\n\n**A 必须是实对称正定矩阵**\n```"
  },
  {
    "source": "内积的正定性\n构造向量，利用内积非负\n**Cauchy-Schwarz 不等式**\n$|(\\alpha,\\beta)|\\leq\\|\\alpha\\|\\|\\beta\\|$\n展开 $\\|\\alpha+\\beta\\|^2$\n利用 Cauchy 不等式放缩交叉项\n**三角不等式**\n$\\|\\alpha+\\beta\\|\\leq\\|\\alpha\\|+\\|\\beta\\|$",
    "replacement": "```gpt-flow\n内积的正定性\n\n↓ 构造向量，利用内积非负\n\n**Cauchy-Schwarz 不等式**\n$|(\\alpha,\\beta)|\\leq\\|\\alpha\\|\\|\\beta\\|$\n\n↓ 展开 $\\|\\alpha+\\beta\\|^2$\n利用 Cauchy 不等式放缩交叉项\n\n**三角不等式**\n$\\|\\alpha+\\beta\\|\\leq\\|\\alpha\\|+\\|\\beta\\|$\n```"
  },
  {
    "source": "两个单位向量之间的夹角\n## **60****°**\n0°\n90°\n180°\n内积（单位向量）\n# **0.500**\n向量关系\n## **锐角**",
    "replacement": "```gpt-angle\n60\n```"
  },
  {
    "source": "Gram 矩阵的结构（以四个向量为例，点击矩阵元素）\n$\\alpha_1$\n$\\alpha_2$\n$\\alpha_3$\n$\\alpha_4$\n$\\alpha_1$\n$a_{11}$\n$a_{12}$\n$a_{13}$\n$a_{14}$\n$\\alpha_2$\n$a_{21}$\n$a_{22}$\n$a_{23}$\n$a_{24}$\n$\\alpha_3$\n$a_{31}$\n$a_{32}$\n$a_{33}$\n$a_{34}$\n$\\alpha_4$\n$a_{41}$\n$a_{42}$\n$a_{43}$\n$a_{44}$\n$$\na_{12}=(\\alpha_1,\\alpha_2)\n$$\n非对角线元素：记录两个向量之间的内积关系。如果两个向量正交，该元素就是零。",
    "replacement": "```gpt-gram\n4 1 2\n```"
  },
  {
    "source": "向量组线性相关\n线性相关的定义\n存在非零系数向量 $x$\n$\\displaystyle\\sum_{i=1}^kx_i\\alpha_i=0$\n利用 Gram 矩阵定义及内积正定性\n$Ax=0$ 存在非零解\n$\\operatorname{rank}(A)<k$\n$A$ 不可逆\n**Gram 行列式等于零**\n$\\det A=0$",
    "replacement": "```gpt-flow\n向量组线性相关\n\n↓ 线性相关的定义\n\n存在非零系数向量 $x$\n$\\displaystyle\\sum_{i=1}^kx_i\\alpha_i=0$\n\n↓ 利用 Gram 矩阵定义及内积正定性\n\n$Ax=0$ 存在非零解\n$\\operatorname{rank}(A)<k$\n$A$ 不可逆\n\n↓\n\n**Gram 行列式等于零**\n$\\det A=0$\n```"
  },
  {
    "source": "**标准正交基**\n$$\nA=\\begin{pmatrix}1&0\\\\0&1\\end{pmatrix}\n$$\n$$\n(\\alpha,\\beta)=x^Ty\n$$\n**一般基**\n$$\nA=\\begin{pmatrix}1&1\\\\1&2\\end{pmatrix}\n$$\n$$\n(\\alpha,\\beta)=x^TAy\n$$",
    "replacement": "```gpt-figure\n<div style=\"display:flex;flex-wrap:wrap;gap:8px\">\n<div style=\"flex:1;text-align:center;padding:8px;border:1px solid var(--background-modifier-border);border-radius:8px\"><strong>标准正交基</strong><svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 180 110\" width=\"170\" height=\"104\"><path d=\"M20 84H163 M64 100V7\" fill=\"none\" stroke=\"#9a9ea4\" stroke-width=\"1\"/><path d=\"M64 84H122 M116 80L123 84L116 88\" fill=\"none\" stroke=\"#4882bc\" stroke-width=\"2.5\"/><path d=\"M64 84L64 26 l-4 7 m4 -7 l4 7\" fill=\"none\" stroke=\"#429079\" stroke-width=\"2.5\"/></svg><span data-gpt-tex=\"A=\\begin{pmatrix}1&amp;0\\\\0&amp;1\\end{pmatrix}\" data-gpt-display=\"\"></span><span data-gpt-tex=\"(\\alpha,\\beta)=x^Ty\" data-gpt-display=\"\"></span></div>\n<div style=\"flex:1;text-align:center;padding:8px;border:1px solid var(--background-modifier-border);border-radius:8px\"><strong>一般基</strong><svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 180 110\" width=\"170\" height=\"104\"><path d=\"M20 84H163 M64 100V7\" fill=\"none\" stroke=\"#9a9ea4\" stroke-width=\"1\"/><path d=\"M64 84H122 M116 80L123 84L116 88\" fill=\"none\" stroke=\"#4882bc\" stroke-width=\"2.5\"/><path d=\"M64 84L122 26 l-8 2 m8 -2 l-2 8\" fill=\"none\" stroke=\"#429079\" stroke-width=\"2.5\"/></svg><span data-gpt-tex=\"A=\\begin{pmatrix}1&amp;1\\\\1&amp;2\\end{pmatrix}\" data-gpt-display=\"\"></span><span data-gpt-tex=\"(\\alpha,\\beta)=x^TAy\" data-gpt-display=\"\"></span></div>\n</div>\n```"
  },
  {
    "source": "已知：新旧基之间的关系$\\mathcal E'=\\mathcal EC$同一个向量在两组基下的表示$\\mathcal Ex=\\mathcal E'x'$\n**得到坐标变换关系**\n$x=Cx',\\quad y=Cy'$\n同一对向量的内积不随基的改变而改变$x'^TBy'=x^TAy$代入坐标变换关系$x'^TBy'=x'^TC^TACy'$\n**最终结论**\n$B=C^TAC$",
    "replacement": "```gpt-flow\n已知：新旧基之间的关系$\\mathcal E'=\\mathcal EC$\n同一个向量在两组基下的表示$\\mathcal Ex=\\mathcal E'x'$\n\n↓\n\n**得到坐标变换关系**\n$x=Cx',\\quad y=Cy'$\n\n↓\n\n同一对向量的内积不随基的改变而改变$x'^TBy'=x^TAy$\n代入坐标变换关系$x'^TBy'=x'^TC^TACy'$\n\n↓\n\n**最终结论**\n$B=C^TAC$\n```"
  },
  {
    "source": "**1**\n**定义内积**\n正定性、齐次性、对称性、可加性。\n$(\\alpha,\\beta)=\\alpha^H B\\beta$这种定义成立的条件：B 为 Hermite 正定矩阵。\n**2**\n**利用内积定义几何量**\n$\\|\\alpha\\|=\\sqrt{(\\alpha,\\alpha)}$$d(\\alpha,\\beta)=\\|\\alpha-\\beta\\|$$\\alpha\\perp\\beta\\iff(\\alpha,\\beta)=0$\n**3**\n**两个核心不等式**\n$|(\\alpha,\\beta)|\\leq\\|\\alpha\\|\\|\\beta\\|$$\\|\\alpha+\\beta\\|\\leq\\|\\alpha\\|+\\|\\beta\\|$由内积正定性推出 Cauchy 不等式，再推出三角不等式。\n**4**\n**Gram 矩阵**\n$a_{ij}=(\\alpha_i,\\alpha_j)$$x^HAx=\\left\\|\\sum_i x_i\\alpha_i\\right\\|^2$利用这一核心等式，判断半正定、正定以及向量组的线性相关性。\n**5**\n**度量矩阵**\n$a_{ij}=(\\varepsilon_i,\\varepsilon_j)$$(\\alpha,\\beta)=x^HAy$本质上是由基构造的 Gram 矩阵，一定正定。\n**6**\n**基变换**\n$\\mathcal E'=\\mathcal EC$$x=Cx'$$B=C^HAC$由于向量的内积不变，因此可以推出度量矩阵的变换关系。",
    "replacement": "### 1. 定义内积\n\n正定性、齐次性、对称性、可加性。\n\n$(\\alpha,\\beta)=\\alpha^H B\\beta$\n\n这种定义成立的条件：B 为 Hermite 正定矩阵。\n\n### 2. 利用内积定义几何量\n\n$\\|\\alpha\\|=\\sqrt{(\\alpha,\\alpha)}$\n\n$d(\\alpha,\\beta)=\\|\\alpha-\\beta\\|$\n\n$\\alpha\\perp\\beta\\iff(\\alpha,\\beta)=0$\n\n### 3. 两个核心不等式\n\n$|(\\alpha,\\beta)|\\leq\\|\\alpha\\|\\|\\beta\\|$\n\n$\\|\\alpha+\\beta\\|\\leq\\|\\alpha\\|+\\|\\beta\\|$\n\n由内积正定性推出 Cauchy 不等式，再推出三角不等式。\n\n### 4. Gram 矩阵\n\n$a_{ij}=(\\alpha_i,\\alpha_j)$\n\n$x^HAx=\\left\\|\\sum_i x_i\\alpha_i\\right\\|^2$\n\n利用这一核心等式，判断半正定、正定以及向量组的线性相关性。\n\n### 5. 度量矩阵\n\n$a_{ij}=(\\varepsilon_i,\\varepsilon_j)$\n\n$(\\alpha,\\beta)=x^HAy$\n\n本质上是由基构造的 Gram 矩阵，一定正定。\n\n### 6. 基变换\n\n$\\mathcal E'=\\mathcal EC$\n\n$x=Cx'$\n\n$B=C^HAC$\n\n由于向量的内积不变，因此可以推出度量矩阵的变换关系。"
  }
];

function comparable(line) {
  return line.replace(/^\s*#{1,6}\s+/, '').replace(/\*\*|\$/g, '').replace(/\s+/g, '');
}

const layoutsByFirstLine = new Map(lectureLayouts.map(item => {
  const lines = item.source.split('\n').map(comparable);
  return [lines[0], {
    signature: lines.join(''), replacement: item.replacement,
    endsWithDisplayFence: item.source.trimEnd().endsWith('\n$$')
  }];
}));

function restoreLectureLayouts(text) {
  const lines = text.split('\n'), out = [];
  for (let i = 0; i < lines.length; i++) {
    const template = layoutsByFirstLine.get(comparable(lines[i]));
    if (template) {
      let j = i, signature = '';
      while (j < lines.length && signature.length < template.signature.length) {
        signature += comparable(lines[j++]);
        if (!template.signature.startsWith(signature)) break;
      }
      if (signature === template.signature) {
        if (template.endsWithDisplayFence && lines[j]?.trim() === '$$') j++;
        out.push(template.replacement);
        i = j - 1;
        continue;
      }
    }
    out.push(lines[i]);
  }
  return out.join('\n');
}

function fencedBlock(language, body) {
  let size = 3;
  for (const run of body.matchAll(/`+/g)) size = Math.max(size, run[0].length + 1);
  const fence = '`'.repeat(size);
  return fence + language + '\n' + body.replace(/\n$/, '') + '\n' + fence;
}

const svgNS = 'http://www.w3.org/2000/svg';
const htmlTags = new Set('div span p section article aside header footer figure figcaption strong b i em u s mark sub sup small h1 h2 h3 h4 h5 h6 br hr ul ol li blockquote pre code table thead tbody tfoot tr th td caption details summary a img'.split(' '));
const svgTags = new Set('svg g defs symbol use marker path circle ellipse rect line polyline polygon text tspan title desc clipPath linearGradient radialGradient stop pattern foreignObject'.split(' '));
const svgAttrs = new Set('id viewBox width height preserveAspectRatio d points transform x y x1 y1 x2 y2 cx cy r rx ry dx dy fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-opacity opacity text-anchor dominant-baseline font-size font-weight marker-start marker-mid marker-end markerWidth markerHeight markerUnits refX refY orient clip-path gradientUnits gradientTransform offset stop-color stop-opacity patternUnits patternTransform'.split(' '));
const layoutStyles = new Set('display flex flex-direction flex-wrap flex-grow flex-basis align-items align-self justify-content grid-template-columns grid-template-rows grid-column grid-row gap row-gap column-gap text-align font-size font-weight font-style line-height color background-color border border-width border-style border-color border-radius padding padding-left padding-right padding-top padding-bottom margin margin-left margin-right margin-top margin-bottom max-width width height aspect-ratio white-space vertical-align fill stroke stroke-width'.split(' '));

function cleanURL(raw, image = false) {
  if (!raw) return '';
  if (image && /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[A-Za-z0-9+/=\s]+$/i.test(raw)) return raw;
  try {
    const url = new URL(raw);
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch { return ''; }
}

function copyLayout(source, target) {
  const cls = source.classList;
  if (cls.contains('grid')) target.style.display = 'grid';
  if (cls.contains('flex')) target.style.display = 'flex';
  if (cls.contains('flex-col')) target.style.flexDirection = 'column';
  if (cls.contains('flex-wrap')) target.style.flexWrap = 'wrap';
  if (cls.contains('text-center')) target.style.textAlign = 'center';
  for (const name of cls) {
    const grid = name.match(/^grid-cols-([1-6])$/);
    if (grid) target.style.gridTemplateColumns = 'repeat(' + grid[1] + ', minmax(0, 1fr))';
    if (/^rounded(?:-|$)/.test(name)) target.style.borderRadius = '0.6em';
    if (name === 'border') target.style.border = '1px solid var(--background-modifier-border)';
    const space = name.match(/^(gap|p)-(\d{1,2})$/);
    if (space) target.style.setProperty(space[1] === 'gap' ? 'gap' : 'padding', Number(space[2]) / 4 + 'rem');
  }
  for (const key of Array.from(source.style || [])) {
    if (!layoutStyles.has(key)) continue;
    const value = source.style.getPropertyValue(key);
    if (/url\s*\(|image-set\s*\(|[\\@]/i.test(value)) continue;
    target.style.setProperty(key, value);
  }
}

// Rebuild each node from a small set of static HTML and SVG primitives.
// Used both at import and when reading a figure typed directly into a note.
function staticNode(source, doc) {
  if (source.nodeType === 3) return doc.createTextNode(source.nodeValue);
  if (source.nodeType !== 1) return null;
  const tag = source.localName, svg = source.namespaceURI === svgNS;
  if (svg && tag === 'style') {
    const style = doc.createElementNS(svgNS, 'style');
    style.textContent = source.textContent.replace(/@import[^;]+;/gi, '').replace(/url\((?!\s*['"]?#)[^)]*\)/gi, 'none');
    return style;
  }
  if (['script', 'style', 'link', 'object', 'embed', 'template', 'noscript'].includes(tag)) return null;
  if (tag === 'iframe' || tag === 'canvas') {
    const title = source.getAttribute('title') || source.getAttribute('aria-label') || source.textContent;
    const url = tag === 'iframe' && cleanURL(source.getAttribute('src'));
    if (!url) return title ? doc.createTextNode(title) : null;
    const link = doc.createElement('a');
    link.href = url;
    link.textContent = title || url;
    return link;
  }
  if (tag === 'input' || tag === 'textarea') return doc.createTextNode(source.getAttribute('value') || source.textContent || '');
  if (svg && !svgTags.has(tag)) return null;
  const el = svg ? doc.createElementNS(svgNS, tag) : doc.createElement(htmlTags.has(tag) ? tag : 'span');
  copyLayout(source, el);
  if (source.closest('svg') && source.hasAttribute('class')) el.setAttribute('class', source.getAttribute('class'));
  if (svg) {
    for (const attr of Array.from(source.attributes)) {
      if (svgAttrs.has(attr.name) && (!/url\s*\(/i.test(attr.value) || /^url\(#[\w:.-]+\)$/.test(attr.value))) {
        el.setAttribute(attr.name, attr.value);
      } else if (tag === 'use' && attr.localName === 'href' && /^#[\w:.-]+$/.test(attr.value)) {
        el.setAttribute('href', attr.value);
      }
    }
  } else {
    for (const name of ['title', 'alt', 'aria-label', 'colspan', 'rowspan', 'data-gpt-tex', 'data-gpt-display']) {
      if (source.hasAttribute(name)) el.setAttribute(name, source.getAttribute(name));
    }
    if (tag === 'a') {
      const url = cleanURL(source.getAttribute('href'));
      if (url) { el.href = url; el.rel = 'noopener noreferrer'; el.target = '_blank'; }
    } else if (tag === 'img') {
      const url = cleanURL(source.getAttribute('src'), true);
      if (!url) return doc.createTextNode(source.getAttribute('alt') || '');
      el.src = url;
    }
  }
  for (const child of source.childNodes) {
    const clean = staticNode(child, doc);
    if (clean) el.append(clean);
  }
  return el;
}

function markMath(root, doc) {
  let count = 0;
  const selector = '.katex-display,.katex,mjx-container,math,[data-tex],[data-latex],[data-math],script[type^="math/tex"]';
  for (const el of root.querySelectorAll(selector)) {
    if (!root.contains(el) || el.closest('pre,code')) continue;
    const math = el.matches('math') ? el : el.querySelector('math');
    const tex = el.getAttribute('data-tex') || el.getAttribute('data-latex') || el.getAttribute('data-math') ||
      el.querySelector('annotation[encoding="application/x-tex" i],annotation[encoding="application/tex" i]')?.textContent ||
      math?.getAttribute('alttext') || (el.localName === 'script' && el.textContent);
    if (!tex || !tex.trim()) continue;
    const outer = el.closest('.katex-display') || el;
    const display = outer.matches('.katex-display,[display="true"],[display="block"],[data-math-type="block"]') ||
      math?.getAttribute('display') === 'block' || /mode\s*=\s*display/i.test(el.getAttribute('type') || '');
    const mark = doc.createElement('span');
    mark.setAttribute('data-gpt-tex', tex.trim());
    if (display) mark.setAttribute('data-gpt-display', '');
    outer.replaceWith(mark);
    count++;
  }
  return count;
}

function isLayout(el) {
  if (el.closest('code,pre,.katex,math') || el.hasAttribute('data-message-author-role')) return false;
  if (el.matches('svg,figure')) return true;
  if (el.children.length < 2 || el.querySelector('article,pre,h1,h2')) return false;
  const display = el.style?.display;
  if (display === 'grid' || el.classList.contains('grid')) return true;
  const flex = display === 'flex' || el.classList.contains('flex') || display === 'inline-flex';
  if (flex && (el.style.flexDirection === 'column' || el.classList.contains('flex-col'))) {
    return !!(el.style.border || el.classList.contains('border'));
  }
  return flex && [...el.children].some(child => child.matches('div,section,article,figure,svg'));
}

function readRichHTML(html, doc, htmlToMarkdown) {
  const tpl = doc.createElement('template');
  tpl.innerHTML = html;
  const root = tpl.content;
  // Use the inert template's document while cleaning the imported tree.
  const inert = root.ownerDocument, slots = makeTokens(html + root.textContent);
  let recognized = markMath(root, inert);
  root.querySelectorAll('script,style,link,object,embed,button[aria-label*="copy" i],button[data-testid*="copy" i]').forEach(e => e.remove());
  function block(el, value) {
    const paragraph = inert.createElement('p');
    paragraph.textContent = slots.put(value);
    el.replaceWith(paragraph);
    recognized++;
  }
  for (const el of root.querySelectorAll('[data-mermaid-source],pre,.mermaid')) {
    if (!root.contains(el)) continue;
    const explicit = el.getAttribute('data-mermaid-source');
    if (!explicit && el.localName !== 'pre' && el.querySelector('svg')) continue;
    const code = el.querySelector('code') || el;
    const language = explicit || el.classList.contains('mermaid') ? 'mermaid' :
      (code.className + ' ' + el.className).match(/(?:language-|lang-)([\w+#.-]+)/)?.[1] || '';
    const body = explicit || code.textContent;
    if (body && (el.localName === 'pre' || explicit || /^\s*(?:graph|flowchart|sequenceDiagram|classDiagram|stateDiagram|gantt|pie|mindmap)\b/m.test(body))) {
      block(el, fencedBlock(language, body));
    }
  }
  for (const el of root.querySelectorAll('div,section,aside,figure,svg')) {
    if (!root.contains(el) || !isLayout(el) || el.textContent.includes(slots.prefix)) continue;
    const clean = staticNode(el, inert);
    if (clean && (clean.textContent.trim() || clean.matches('svg') || clean.querySelector('svg,img,[data-gpt-tex]'))) {
      block(el, fencedBlock('gpt-figure', clean.outerHTML));
    }
  }
  for (const el of root.querySelectorAll('[data-gpt-tex]')) {
    const inTable = !!el.closest('td,th');
    const tex = normalizeTex(el.getAttribute('data-gpt-tex'), 0, inTable);
    const display = el.hasAttribute('data-gpt-display');
    el.replaceWith(inert.createTextNode(slots.put(display && !inTable ? '\\[' + tex + '\\]' : '$' + (display && inTable ? '\\displaystyle ' : '') + tex + '$')));
  }
  const walker = inert.createTreeWalker(root, 4), nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (node.parentElement?.closest('code,pre,math,mjx-container')) continue;
    node.nodeValue = convertMath(node.nodeValue, slots.prefix, value => { recognized++; return slots.put(value); });
  }
  if (!recognized) return null;
  const wrapper = inert.createElement('div');
  wrapper.append(root);
  return slots.restore(htmlToMarkdown(wrapper.innerHTML));
}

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
    for (const column of group.split(/\n[ \t]*\|\|[ \t]*\n/)) {
      const card = addEl(row, 'div', 'gpt-lecture-card' + (index === 0 ? ' gpt-lecture-first' : ''));
      for (const line of column.split('\n')) inlineContent(addEl(card, 'div'), line);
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

const { Plugin, Notice, MarkdownRenderChild, htmlToMarkdown, renderMath, finishRenderMath, loadMathJax } = require('obsidian');
const { Prec } = require('@codemirror/state');
const { EditorView } = require('@codemirror/view');

function pasteContent({ plain = '', markdown = '', html = '' }, doc, force = false) {
  const ownCopy = html.includes('<!-- obsidian -->');
  if (ownCopy || hasTransportEscapes(plain)) {
    const normalized = normalizeMarkdown(plain);
    return force || normalized !== plain ? normalized : null;
  }
  if (html && /<(?:(?:pre|figure|svg|math|mjx-container)\b|[^>]*(?:data-(?:math|tex|latex|mermaid)|katex|grid|flex))|\\[(\[]|\$/.test(html)) {
    const rich = readRichHTML(html, doc, htmlToMarkdown);
    if (rich && (!markdown || /`{3,}gpt-figure\b/.test(rich))) {
      // A browser may use a single pre element as the carrier for an entire Markdown document.
      const isSource = /^`{3,}(?:markdown|md)?\n/.test(rich) && /^(?:\\?#{1,6}\s|\|.+\|\s*$)/m.test(plain) &&
        plain.trim() === rich.replace(/^`{3,}(?:markdown|md)?\n/, '').replace(/\n`{3,}\s*$/, '').trim();
      return normalizeMarkdown(isSource ? plain : rich);
    }
  }
  const raw = markdown || plain;
  if (raw) {
    const normalized = normalizeMarkdown(raw);
    if (normalized !== raw || (markdown && markdown !== plain)) return normalized;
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
      ['gpt-figure', renderFigure], ['gpt-html', renderHTMLFigure]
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
        editor.replaceSelection(text, 'input.paste');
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
          if (text) editor.replaceSelection(text, 'input.paste');
          else new Notice('剪贴板中没有可插入的文本。图片可直接使用系统粘贴。');
        } catch { new Notice('当前无法读取剪贴板，请在笔记中使用系统粘贴。'); }
      }
    });
  }
}
module.exports = GPTLecturePaste;

