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
    // ChatGPT escapes a Markdown subscript whose argument starts with a
    // brace, and doubles the slash in a literal set brace. Do not rewrite
    // ordinary TeX or intentional escapes inside \text{...}.
    if (slashCount === 2) {
      tex = tex.replace(/(?<!\\)\\_(?=\{|\\[A-Za-z])/g, '_')
        .replace(/(?<!\\)\\\\([{}])/g, '\\$1');
    }
    // In the plain-text flavor of a native copy, a matrix row separator can
    // acquire a third slash. Keep real TeX commands such as \\ \alpha intact.
    if (slashCount === 2 && /\\begin\{(?:[pbBvV]?matrix|aligned|cases|array)\}/.test(body)) {
      tex = tex.replace(/(?<!\\)\\{3}(?=\s|[0-9+&(-]|[a-zA-Z](?![a-zA-Z]))/g, '\\\\')
        .replace(/(?<!\\)\\{5}(?=[a-zA-Z]{2,})/g, '\\\\\\');
    }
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
  else if (work.includes('\\\\(') || work.includes('\\\\[')) {
    work = work.replace(/&#(?:x20|32);(\*\*)/gi, '$1 ').replace(/(\*\*)&#(?:x20|32);/gi, ' $1');
  }
  work = convertMath(work, tokens.prefix);
  work = restoreLectureLayouts(work);
  work = restoreCopiedLayouts(work, tokens.prefix);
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

// The native Copy button can flatten a card to a run of ordinary paragraphs.
// Keep real markup, code, tables and multiline TeX outside the inference rules.
function layoutRows(source, prefix) {
  const rows = [];
  let fence = null, mathStart = null;
  for (const match of source.matchAll(/^.+$/gm)) {
    let text = match[0].trim();
    if (!text) continue;
    const start = match.index, end = start + match[0].length;
    const delimiter = fenceInfo(text)?.[1];
    if (fence || delimiter) {
      if (!fence) fence = delimiter;
      else if (delimiter?.startsWith(fence) && text === delimiter) fence = null;
      text = '';
    } else if (text === '$$') {
      if (mathStart === null) mathStart = rows.length;
      else {
        // A single-line display may be a matrix inside a comparison. Keep
        // multiline proofs opaque so that their interior is never reformatted.
        if (rows.length === mathStart + 2) {
          const tex = source.slice(rows[mathStart].end, start).trim();
          if (tex && !tex.includes(prefix) && !/[\n$\x60%]/.test(tex)) {
            rows[mathStart].display = '$$'+tex+'$$';
          }
        }
        mathStart = null;
      }
      text = '';
    } else if (mathStart !== null || text.includes(prefix) || /^(?:[>|<]|[-*+]\s|\d+[.)]\s|#{1,6}\s(?!\*\*知识链))/.test(text) ||
               /(?:\x60|!\[|\]\(|\[\[|^~{3})/.test(text)) {
      text = '';
    }
    rows.push({ text, start, end });
  }
  return rows;
}

const chainLabel = /^(?:#{1,6}\s*)?(?:\*\*)?(?:知识链|推导链|逻辑链|证明链|思维链路|流程图|证明流程|知识脉络|推导流程|流程概览|[Ff]lowchart|[Pp]roof outline)\s*[一二三四五六七八九十\d]*\s*[:：][^\n]{1,65}$/;
const cardLabel = /^\*\*[^*\n]{1,48}\*\*$/;
const caseLabel = /^(?:\*\*)?(?:情况|情形|条件|已知条件|方案|方法|Case\s*)[一二三四五六七八九十甲乙丙丁A-D0-9]+(?:[：:]|\*\*)/i;
const flowArrow = /^(?:↓|⬇️?|⇓|→|⟶)(?:\s|$)/;
const singleEquation = /^\$[^$\n]+\$$/;

function readableRow(row) {
  if (!row?.text || /^#/.test(row.text)) return false;
  const words = row.text.replace(/\$[^$]*\$/g, 'x').replaceAll('**', '');
  return words.length <= 50 && !/[。！？；!?;：:]$/.test(words);
}

function flowBlock(groups) {
  return fencedBlock('gpt-flow', groups.join('\n\n'));
}

// Separate adjacent inline equations, but keep prose containing math intact.
function chainLines(line) {
  const joined = /^([^$。！？]{0,45})(\$[^$\n]+\$(?:\s*\$[^$\n]+\$)*)$/.exec(line);
  if (joined) return [joined[1].trim(), ...joined[2].match(/\$[^$\n]+\$/g)].filter(Boolean);
  return [line];
}

function readChain(rows, start) {
  const title = rows[start].text.replace(/^#{1,6}\s*/, '');
  const body = [];
  let end = start + 1;
  while (end < rows.length && end - start < 25) {
    const row = rows[end];
    if (chainLabel.test(row.text) || caseLabel.test(row.text) || !readableRow(row)) break;
    if (cardLabel.test(row.text) && !rows[end+1]?.text.startsWith('$')) break;
    body.push(...chainLines(row.text));
    end++;
  }
  if (body.length < 2 || !body.some(line => singleEquation.test(line) || flowArrow.test(line))) return;
  const groups = [title];
  let group = title;
  for (const [i, line] of body.entries()) {
    if (flowArrow.test(line)) {
      if (i && i + 1 < body.length) groups.push(line.replace(flowArrow, '↓ '));
      group = '';
      continue;
    }
    const prior = body[i-1];
    const label = cardLabel.test(line);
    const newStep = label || /^(?:额外|进一步|当|令 |若 |得到|由此|因此)/.test(line) ||
      (singleEquation.test(line) && (i === 1 || (i > 1 && cardLabel.test(body[i-2]) &&
        singleEquation.test(body[i+1]))) && !cardLabel.test(prior)) ||
      (singleEquation.test(line) && prior && !singleEquation.test(prior) && !cardLabel.test(prior) &&
       !/^(?:额外|进一步|当|令 |若 |得到|由此|因此|一定)/.test(prior));
    if (group && newStep) {
      groups.push('↓');
      group = '';
    }
    if (group) {
      group += '\n' + line;
      groups[groups.length-1] = group;
    } else {
      group = line;
      groups.push(group);
    }
  }
  return { end, block: flowBlock(groups) };
}

function readArrowSequence(rows, start) {
  if (!readableRow(rows[start]) || !flowArrow.test(rows[start+1]?.text)) return;
  const groups = [rows[start].text];
  let end = start + 1;
  while (flowArrow.test(rows[end]?.text) && readableRow(rows[end+1]) && !flowArrow.test(rows[end+1].text)) {
    groups.push(rows[end].text.replace(flowArrow, '↓ ').trim(), rows[end+1].text);
    end += 2;
  }
  if (groups.length >= 5) return { end, block: flowBlock(groups) };
}

// A case ends at the next case, at its own bold verdict, or at a paragraph break
// with a separate explanation. Require two cases and a formula in each one.
function readCases(rows, start) {
  const columns = [];
  let end = start;
  while (caseLabel.test(rows[end]?.text) && columns.length < 4) {
    const lines = [rows[end++].text];
    while (lines.length < 7 && rows[end]?.text) {
      const line = rows[end].text;
      if (caseLabel.test(line) || chainLabel.test(line) || line.startsWith('#') || line.length > 180) break;
      if (cardLabel.test(line) && !/[。.!！]\*\*$/.test(line)) break;
      if (/^(?:以.{1,16}为例|综上|总结|注意|从图|由图|当\s*\$|因此[，,])/.test(line)) break;
      if (lines.length > 1 && /[。！？!]\s*$/.test(lines.at(-1)) && !cardLabel.test(line)) break;
      lines.push(line);
      end++;
      if (cardLabel.test(line)) break;
    }
    if (lines.length < 2 || !lines.some(line => line.includes('$'))) return;
    columns.push(lines.join('\n'));
  }
  if (columns.length < 2 || caseLabel.test(rows[end]?.text)) return;
  if (columns.length === 2 && columns.every(col => col.startsWith('**已知条件')) && cardLabel.test(rows[end]?.text)) {
    const last = columns[1].split('\n'), length = columns[0].split('\n').length;
    if (last.length === length+2 && singleEquation.test(last.at(-1)) && !last.at(-2).includes('$')) {
      const result = last.splice(length).join('\n');
      return { end:end+1, block:flowBlock([columns[0]+'\n||\n'+last.join('\n'), '↓', result, '↓', rows[end].text]) };
    }
  }
  return { end, block: flowBlock([columns.join('\n||\n')]) };
}

// A repeated title, formula(s), caption pattern is a useful fallback when a
// clipboard provides only Markdown. Leave unrelated headings in the note.
function readComparison(rows, start) {
  const columns = [];
  let end = start, acceptedEnd = start, signature;
  while (cardLabel.test(rows[end]?.text) && columns.length < 4) {
    const lines = [rows[end++].text];
    const display = rows[end]?.display;
    if (display) { lines.push(display); end += 3; }
    while (lines.length < 5 && singleEquation.test(rows[end]?.text)) lines.push(rows[end++].text);
    const caption = rows[end]?.text;
    if (lines.length < 2 || !caption || /[$*#]|[：:]$/.test(caption) || caption.length > 42) break;
    const shape = Boolean(display)+'/'+lines.length;
    if (signature && signature !== shape) break;
    signature = shape;
    columns.push([...lines, caption].join('\n'));
    acceptedEnd = ++end;
  }
  if (columns.length < 2) return;
  return { end:acceptedEnd, block:flowBlock([columns.join('\n||\n')]) };
}

function readMapping(rows, start) {
  const [label, domain, map, target, codomain] = rows.slice(start,start+5).map(row => row.text);
  if (label !== '**定义域**' || !/^\*\*(?:陪域|值域)\*\*$/.test(target) ||
      ![domain,map,codomain].every(value => singleEquation.test(value))) return;
  return { end:start+5, block:flowBlock([label+'\n'+domain,'↓ '+map,target+'\n'+codomain]) };
}

function readDecomposition(rows, start) {
  const values = rows.slice(start,start+7).map(row => row.text);
  const sum = rows[start+7]?.display;
  if (!sum || !sum.includes('=') || !sum.includes('+')) return;
  if (![1,2,4,5].every(i => singleEquation.test(values[i])) ||
      ![3,6].every(i => /^属于\s*\$[^$]+\$$/.test(values[i]))) return;
  return { end:start+10, block:flowBlock([values[0], values.slice(1,4).join('\n')+'\n||\n'+values.slice(4).join('\n'), sum]) };
}

function readOverview(rows, start) {
  const groups = [];
  let end = start;
  while (end < rows.length && end - start < 24 && readableRow(rows[end])) {
    const line = rows[end].text;
    if (chainLabel.test(line) || caseLabel.test(line)) break;
    if (cardLabel.test(line)) groups.push([line]);
    else if (groups.length) groups.at(-1).push(line);
    else break;
    end++;
  }
  if (groups.length < 3 || groups.some(group => group.length < 2)) return;
  // A row in a hierarchy can lose the bold styling on its inner labels.
  // Keep the paired labels/descriptions together without assuming a dependency.
  const blocks = groups.map(group => {
    if (group.length < 4 || group.length % 2 || group.some(line => line.length > 32)) return group.join('\n');
    const pairs = [];
    for (let i = 0; i < group.length; i += 2) pairs.push(group.slice(i, i+2).join('\n'));
    return pairs.join('\n||\n');
  });
  return { end, block: flowBlock(blocks) };
}

// Example of a flattened process: $x$第一次… / $Px$ / 第二次… / $P^2x$.
// Match the alternating annotations and equations, not a particular matrix.
function readNumberedSteps(rows, start) {
  const first = /^(\$[^$]+\$)\s*(第[一1](?:次|步)[^$]{1,60})$/.exec(rows[start].text);
  if (!first || !singleEquation.test(rows[start+1]?.text)) return;
  const groups = [first[1], '↓ '+first[2], rows[start+1].text];
  let end = start+2;
  while (/^第[二三四五六七八九2-9](?:次|步)[^$]{1,60}$/.test(rows[end]?.text) && singleEquation.test(rows[end+1]?.text)) {
    groups.push('↓ '+rows[end].text, rows[end+1].text);
    end += 2;
  }
  if (groups.length < 5) return;
  if (/^\$\\boxed\{.+\}\$$/.test(rows[end]?.text)) groups.push('↓', rows[end++].text);
  return { end, block: flowBlock(groups) };
}

function restoreCopiedLayouts(source, prefix) {
  if (!/知识链|流程|推导链|逻辑链|证明链|知识脉络|[↓⇓⬇⟶→]|情况|情形|方案|已知条件|知识结构|知识框架|Householder|斜投影|[Ff]lowchart|[Pp]roof outline|[Cc]ase\s|第[一1](?:次|步)|\*\*|原向量/.test(source)) return source;
  const rows = layoutRows(source, prefix);
  const result = [];
  let cursor = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row.text) continue;
    let layout;
    if (chainLabel.test(row.text)) layout = readChain(rows, i);
    else if (caseLabel.test(row.text)) layout = readCases(rows, i);
    else if (/(?:知识结构|知识框架|知识脉络)(?:如下|为)?[：:]$/.test(rows[i-1]?.text)) layout = readOverview(rows, i);
    else if (/^\$[^$]+\$\s*第[一1]/.test(row.text)) layout = readNumberedSteps(rows, i);
    else if (/Householder|斜投影/i.test(row.text)) layout = readGeometry(rows, i, source);
    else if (flowArrow.test(rows[i+1]?.text)) layout = readArrowSequence(rows, i);
    else if (row.text === '**定义域**') layout = readMapping(rows, i);
    else if (/^原向量\s*\$[^$]+\$$/.test(row.text)) layout = readDecomposition(rows, i);
    else if (cardLabel.test(row.text)) layout = readComparison(rows, i);
    if (!layout) continue;
    result.push(source.slice(cursor, row.start), layout.block);
    cursor = rows[layout.end-1].end;
    i = layout.end-1;
  }
  if (!result.length) return source;
  result.push(source.slice(cursor));
  return result.join('');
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
  const selector = '.katex-display,.katex,mjx-container,math,[data-tex],[data-latex],[data-math],[data-math-source],script[type^="math/tex"]';
  for (const el of root.querySelectorAll(selector)) {
    if (!root.contains(el) || el.closest('pre,code')) continue;
    const math = el.matches('math') ? el : el.querySelector('math');
    const tex = el.getAttribute('data-math-source') || el.getAttribute('data-tex') || el.getAttribute('data-latex') || el.getAttribute('data-math') ||
      el.querySelector('annotation[encoding="application/x-tex" i],annotation[encoding="application/tex" i]')?.textContent ||
      math?.getAttribute('alttext') || (el.localName === 'script' && el.textContent);
    if (!tex || !tex.trim()) continue;
    const outer = el.closest('.katex-display') || el;
    const display = outer.matches('.katex-display,[display="true"],[display="block"],[data-math-type="block"],[data-math-display="true"]') ||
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
  // Ophel marks the heading with data-gh-inline-bookmark and the control with a class.
  const bookmarks = root.querySelectorAll('.gh-inline-bookmark:not(pre *, code *)');
  for (const bookmark of bookmarks) bookmark.remove();
  // Use the inert template's document while cleaning the imported tree.
  const inert = root.ownerDocument, slots = makeTokens(html + root.textContent);
  const nativeCopy = !!root.querySelector('[data-math-source]') ||
    (!!root.querySelector('div > div > div') && /知识链|流程图|证明流程|知识脉络|推导流程|[Ff]lowchart|[Pp]roof outline/.test(root.textContent));
  let recognized = bookmarks.length + markMath(root, inert);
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
    if (!root.contains(el) || el.textContent.includes(slots.prefix)) continue;
    if (nativeCopy && el.localName === 'div' && !isLayout(el)) {
      const card = nativeCard(el);
      if (card) block(el, card);
      continue;
    }
    if (!isLayout(el)) continue;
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

// A copied ChatGPT card has anonymous DIV wrappers. The siblings are still
// ordered, and a row of column wrappers is distinct from a stack of paragraphs.
function cardText(node) {
  if (node.nodeType === 3) return node.nodeValue;
  if (node.nodeType !== 1) return '';
  if (node.hasAttribute('data-gpt-tex')) {
    const delimiter = node.hasAttribute('data-gpt-display') ? '$$' : '$';
    const tex = node.getAttribute('data-gpt-tex').replace(/\r?\n/g, ' ');
    return delimiter + tex + delimiter;
  }
  if (node.localName === 'br') return '\n';
  const content = Array.from(node.childNodes, cardText).join('');
  if (!content.trim()) return '';
  if (node.matches('strong,b')) return '**' + content + '**';
  return node.matches('div,p,label') ? '\n' + content.trim() + '\n' : content;
}

function cardLines(node) {
  return cardText(node).split('\n').map(line => line.trim()).filter(Boolean);
}

function columnGroup(element) {
  if (element?.localName !== 'div' || element.children.length < 2 || element.children.length > 4) return;
  if ([...element.childNodes].some(child => child.nodeType === 3 && child.textContent.trim())) return;
  const columns = Array.from(element.children);
  if (!columns.every(column => column.localName === 'div' &&
      column.children.length === 1 && column.firstElementChild.localName === 'div')) return;
  const labels = columns.map(column => cardLines(column).join('\n'));
  if (labels.every(Boolean)) return labels.join('\n||\n');
}

function nativeCard(el) {
  if (el.attributes.length || el.closest('pre,code,table,li,blockquote,figure') ||
      !el.querySelector('div') ||
      el.querySelector(':not(div,span,strong,b,p,label,br),[style],[class]')) return;
  const children = Array.from(el.childNodes).filter(node => node.nodeType === 1 || node.textContent.trim());
  if (children.length < 2 || children.length > 30) return;
  const lines = cardLines(el);
  if (lines.length < 2 || lines.length > 50 || lines.some(line => line.includes('\x60') || line === '||')) return;
  const plain = lines.join('\n');
  const legacy = restoreLectureLayouts(plain);
  if (legacy !== plain) return legacy;
  if (!el.querySelector('[data-gpt-tex]') && !chainLabel.test(lines[0])) return;
  if (reflectionData(lines) || isProjectionControl(lines[0]) || /^\$[^$]+\$\s*第[一1]/.test(lines[0])) {
    return restoreCopiedLayouts(plain, makeTokens(plain).prefix);
  }
  if (el.querySelector('label')) return;
  const columns = columnGroup(el);
  if (columns) return flowBlock([columns]);
  const groups = [];
  let split = false;
  for (const child of children) {
    const group = columnGroup(child);
    if (group) split = true;
    const part = group || cardLines(child).join('\n');
    if (part) groups.push(part);
  }
  if (groups.length < 2) return;
  const preceding = el.previousElementSibling;
  const heading = preceding?.matches('h1,h2,h3,h4,h5,h6') && preceding.textContent.trim();
  if (chainLabel.test(groups[0]) ||
      (heading && /逻辑图|流程图|推导流程|知识脉络|[Ff]lowchart|[Pp]roof outline/.test(heading) &&
       groups.length >= 3 && groups.filter(line => line.includes('$')).length >= 2)) {
    // Keep equations inside the same nested container together.
    if (chainLabel.test(groups[0]) && singleEquation.test(groups[1])) groups.splice(0, 2, groups[0]+'\n'+groups[1]);
    for (let i = 1; i < groups.length-1; i++) {
      if (/^[^$\n*]{1,36}$/.test(groups[i]) && singleEquation.test(groups[i+1])) {
        groups.splice(i, 2, groups[i]+'\n'+groups[i+1]);
      }
    }
    if (groups.some(line => flowArrow.test(line))) return flowBlock(groups.map(line => line.replace(flowArrow, '↓ ')));
    return flowBlock([groups.join('\n\n↓\n\n')]);
  }
  if (split) {
    // A trailing caption belongs to the whole comparison, not to the last column.
    if (groups.length === 2 && groups[0].includes('\n||\n') && !groups[1].includes('\n')) {
      return flowBlock([groups[0]]) + '\n\n' + groups[1];
    }
    if (groups.some(group => /^(\*\*)?(?:已知条件|已知一|条件一)/.test(group))) {
      return flowBlock([groups.join('\n\n↓\n\n')]);
    }
    return flowBlock(groups);
  }
  const structured = groups.filter(group => group.includes('\n'));
  if (structured.length >= 2 && structured.every(group => group.startsWith('**'))) {
    if (groups.length === 3 && singleEquation.test(groups[1])) return flowBlock([groups[0], '↓ '+groups[1], groups[2]]);
    return flowBlock(groups);
  }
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

// Draw only relationships that are explicit in the copied math. Both cases must
// refer to the same vector and the same normal, with opposite membership.
function complementPair(columns) {
  if (columns.length !== 2) return null;
  const pair = [];
  for (const column of columns) {
    const lines = column.split('\n');
    let relation;
    for (const [line, text] of lines.slice(0, 2).entries()) {
      const math = text.replace(/\s|\\(?:mathbf|boldsymbol|vec|,|;|!)|[{}]/g, '');
      const match = /\$([a-zA-Zα-ω])(\\notin|\\not\\in|\\in|∈|∉)([a-zA-Zα-ω])(?:\^\\perp|\^?⊥)\$/.exec(math);
      if (!match) continue;
      relation = { line, vector: match[1], normal: match[3], inPlane: ['\\in','∈'].includes(match[2]) };
      break;
    }
    if (!relation || relation.vector === relation.normal) return null;
    pair.push(relation);
  }
  const [first, second] = pair;
  if (first.vector !== second.vector || first.normal !== second.normal || first.inPlane === second.inPlane) return null;
  return pair;
}

function plotLabel(svg, text, x, y, color) {
  const label = addSvg(svg, 'text', { x, y, fill: color, 'font-size': 15, 'font-family': 'system-ui, sans-serif' });
  label.textContent = text;
  return label;
}

function plotArrow(svg, color, width = 3) {
  const path = addSvg(svg, 'path', { fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linejoin': 'miter' });
  return (x, y, dx, dy) => {
    const length = Math.hypot(dx, dy);
    if (length < 0.01) { path.removeAttribute('d'); return; }
    const scale = Math.min(0.35, 9 / length);
    const ax = dx * scale, ay = dy * scale;
    const tx = x + dx, ty = y + dy;
    const left = [tx - ax + ay/2, ty - ay - ax/2];
    const right = [tx - ax - ay/2, ty - ay + ax/2];
    path.setAttribute('d', 'M'+x+' '+y+' L'+tx+' '+ty+' M'+left.join(' ')+' L'+tx+' '+ty+' L'+right.join(' '));
  };
}

function drawComplement(card, { vector, normal, inPlane }) {
  const blue = '#5189de', green = '#0b9b74', orange = '#df7906';
  const svg = addSvg(card, 'svg', {
    viewBox: '0 0 222 193', class: 'gpt-lecture-plane', role: 'img',
    'aria-label': vector + (inPlane ? ' 位于 ' : ' 不在 ') + normal + ' 的正交补平面' + (inPlane ? '内' : '上')
  });
  addSvg(svg, 'polygon', {
    points: '11,123 103,80 209,121 113,166',
    fill: blue, 'fill-opacity': 0.14, stroke: blue, 'stroke-opacity': 0.74, 'stroke-width': 1.3
  });
  addSvg(svg, 'path', { d:'M103 123 V15', stroke:green, 'stroke-width':2.8, 'stroke-dasharray':'5 4' });
  plotLabel(svg, normal, 113, 21, green);
  plotLabel(svg, normal+'⊥', inPlane ? 148 : 154, inPlane ? 108 : 150, blue);
  const arrow = plotArrow(svg, orange, 3.3);
  if (inPlane) {
    arrow(103, 123, 64, 12);
    plotLabel(svg, vector, 174, 141, orange);
  } else {
    arrow(103, 123, 76, -92);
    plotLabel(svg, vector, 185, 33, orange);
  }
}

// Only rebuild a reflection when both copied column vectors confirm the model.
function reflectionData(lines) {
  if (lines.length !== 7 || !/Householder/i.test(lines[0]) || !/镜像|反射/.test(lines[0]) ||
      !/滑块/.test(lines[6]) || !/^-?\d+(?:\.\d+)?$/.test(lines[3])) return null;
  const vector = /\$([^$]*)\\begin\{pmatrix\}\s*(-?\d+(?:\.\d+)?)\s*\\\\\s*(-?\d+(?:\.\d+)?)\s*\\end\{pmatrix\}\$/;
  const a = vector.exec(lines[4]), b = vector.exec(lines[5]);
  if (!a || !b || Number(a[2]) !== Number(lines[3]) || Number(a[2]) !== -Number(b[2]) ||
      Number(a[3]) !== Number(b[3])) return null;
  const x = Number(a[2]), y = Number(a[3]);
  if (!Number.isFinite(x + y) || Math.max(Math.abs(x), Math.abs(y)) > 1000) return null;
  return { x, y, a, b };
}

function isProjectionControl(text) {
  return /^(?:\*\*)?(?:普通投影[（(]斜投影[）)]|斜投影)\s*(?:\*\*)?\s*正交投影(?:\*\*)?$/.test(text);
}

function readGeometry(rows, start, source) {
  const lines = rows.slice(start, start+7).map(row => row.text);
  if (reflectionData(lines)) {
    return { end: start+7, block: fencedBlock('gpt-geometry', lines.join('\n')) };
  }
  if (!isProjectionControl(lines[0])) return;
  const region = source.slice(rows[start].start, rows[start].start + 500);
  const match = /^[^\n]+\n\s*(\$\$[^$]+\$\$|\$[^$\n]+\$)\s*\n\s*((?:普通投影|斜投影)[：:][^\n]+)(?=\n|$)/.exec(region);
  if (!match || !/\\alpha\s*=\s*\\beta\s*\+\s*\\gamma/.test(match[1]) ||
      !/P\s*\\alpha\s*=\s*\\beta/.test(match[1]) || !/沿\s*M\s*方向.*L/.test(match[2])) return;
  let end = start + 1;
  while (end < rows.length && rows[end].end <= rows[start].start + match[0].length) end++;
  return { end, block: fencedBlock('gpt-geometry', match[0]) };
}

function drawReflection(card, lines, data) {
  const { x, y, a, b } = data;
  inlineContent(addEl(card, 'div'), lines[0]);
  addEl(card, 'div', 'gpt-lecture-caption', lines[1]);
  const range = Math.max(4, Math.ceil(Math.abs(x)), Math.ceil(Math.abs(y)));
  const scale = 76 / range;
  const svg = addSvg(card, 'svg', { viewBox: '0 0 310 206', class: 'gpt-lecture-plot', role: 'img' });
  const axis = addSvg(svg, 'g', { stroke:'currentColor', 'stroke-opacity':0.32, 'stroke-width':1 });
  addSvg(axis, 'path', { d:'M34 103 H276 M155 12 V194' });
  plotLabel(svg, 'u', 280, 108, 'currentColor');
  plotLabel(svg, 'u⊥', 164, 18, 'currentColor');
  const guide = addSvg(svg, 'path', { stroke:'currentColor', 'stroke-dasharray':'4 4', 'stroke-opacity':0.45 });
  const original = plotArrow(svg, '#db790c'), mirrored = plotArrow(svg, '#4489dd');
  const left = plotLabel(svg, 'x', 0, 0, '#db790c'), right = plotLabel(svg, 'Hx', 0, 0, '#4489dd');
  const label = addEl(card, 'label', 'gpt-lecture-header');
  addEl(label, 'span', '', lines[2]);
  const current = addEl(label, 'output', 'gpt-lecture-value');
  const slider = addEl(card, 'input', 'gpt-lecture-slider');
  slider.type = 'range';
  slider.min = String(-range);
  slider.max = String(range);
  slider.step = 'any';
  slider.value = String(x);
  slider.setAttribute('aria-label', lines[2]);
  const readout = addEl(card, 'div', 'gpt-lecture-stats');
  const before = addEl(readout, 'div'), after = addEl(readout, 'div');
  const caption = addEl(card, 'div', 'gpt-lecture-caption');
  inlineContent(caption, lines[6]);
  function update(r) {
    const dx = r * scale, dy = -y * scale;
    current.value = String(r);
    original(155, 103, dx, dy);
    mirrored(155, 103, -dx, dy);
    guide.setAttribute('d', 'M'+(155-dx)+' '+(103+dy)+' h'+(2*dx));
    left.setAttribute('x', 155+dx+(dx>=0?6:-15));
    right.setAttribute('x', 155-dx+(dx>=0?-29:6));
    for (const name of [left,right]) name.setAttribute('y', 103+dy+3);
    svg.setAttribute('aria-label', 'x = (' + r + ', ' + y + '), Hx = (' + (-r) + ', ' + y + ')');
    for (const [element, line, match, value] of [[before,lines[4],a,r], [after,lines[5],b,-r]]) {
      element.replaceChildren();
      const tex = match[1]+'\\begin{pmatrix}'+value+'\\\\'+y+'\\end{pmatrix}';
      inlineContent(element, line.replace(match[0], () => '$'+tex+'$'));
    }
    return finishRenderMath();
  }
  slider.addEventListener('input', () => update(Math.round(Number(slider.value)*100)/100));
  return update(x);
}

function drawProjection(card, source) {
  const lines = source.trim().split('\n');
  const actions = addEl(card, 'div', 'gpt-lecture-actions');
  const oblique = addEl(actions, 'button', '', '普通投影（斜投影）');
  const perpendicular = addEl(actions, 'button', '', '正交投影');
  const svg = addSvg(card, 'svg', { viewBox:'0 0 340 181', class:'gpt-lecture-plot', role:'img' });
  addSvg(svg, 'path', { d:'M16 146 H315', stroke:'currentColor', 'stroke-opacity':0.45 });
  const direction = addSvg(svg, 'path', { stroke:'#0b9b74', 'stroke-dasharray':'4 3', 'stroke-width':1.6 });
  plotLabel(svg, 'L', 319, 150, 'currentColor');
  const m = plotLabel(svg, 'M', 0, 18, '#0b9b74');
  plotArrow(svg,'#df7906')(65,146,168,-101);
  plotLabel(svg, 'α', 243, 40, '#df7906');
  const base = plotArrow(svg,'#4489dd'), remainder = plotArrow(svg,'#0b9b74');
  const beta = plotLabel(svg, 'β', 0, 166, '#4489dd'), gamma = plotLabel(svg, 'γ', 0, 91, '#0b9b74');
  const rightAngle = addSvg(svg, 'path', { d:'M221 146 v-12 h12', fill:'none', stroke:'currentColor' });
  const explanation = lines.pop();
  inlineContent(addEl(card, 'div', 'gpt-lecture-cell-formula'), lines.slice(1).join('\n').trim());
  const caption = addEl(card, 'div', 'gpt-lecture-caption');
  function select(orthogonal) {
    const shift = orthogonal ? 0 : 69;
    const foot = 233 - shift;
    direction.setAttribute('d', 'M65 146 l'+(shift*1.22)+' -123');
    base(65,146,foot-65,0);
    remainder(foot,146,shift,-101);
    m.setAttribute('x', 58+shift*1.22);
    beta.setAttribute('x', foot-8);
    gamma.setAttribute('x', (foot+233)/2+12);
    rightAngle.setAttribute('visibility', orthogonal ? 'visible' : 'hidden');
    oblique.setAttribute('aria-pressed', String(!orthogonal));
    perpendicular.setAttribute('aria-pressed', String(orthogonal));
    caption.textContent = orthogonal ? '正交投影沿垂直于 L 的方向投影，β 与 γ 正交。' : explanation;
    svg.setAttribute('aria-label', caption.textContent);
  }
  oblique.addEventListener('click', () => select(false));
  perpendicular.addEventListener('click', () => select(true));
  select(false);
}

async function renderGeometry(source, el) {
  await loadMathJax();
  const lines = source.trim().split('\n');
  const data = reflectionData(lines);
  const card = addEl(el, 'div', 'gpt-lecture-widget');
  if (data) return drawReflection(card, lines, data);
  if (isProjectionControl(lines[0]) && lines.length >= 3) drawProjection(card, source);
  else inlineContent(card, source);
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

const AnswerCodec = (() => {
  const header='<!-- single-answer:v1 -->';
  const max=32*1024*1024;
  function bytesToBase64(bytes){
    let parts=[];
    for(let i=0;i<bytes.length;i+=32768)parts.push(String.fromCharCode(...bytes.subarray(i,i+32768)));
    return btoa(parts.join(''));
  }
  function fromBase64(text){
    if(text.length>max*1.4)throw new Error('内容超过本地导入上限');
    return Uint8Array.from(atob(text),c=>c.charCodeAt(0));
  }
  function fence(lang,body){
    const mark=String.fromCharCode(96);
    let size=3;
    for(const m of body.matchAll(/\x60+/g))size=Math.max(size,m[0].length+1);
    const line=mark.repeat(size);
    return line+lang+'\n'+body.replace(/\n$/,'')+'\n'+line;
  }
  async function encode(data){
    const json=JSON.stringify(data);
    if(json.length>max||new Blob([json]).size>max)throw new Error('组件超过 32 MB，请分段复制');
    const stream=new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes=new Uint8Array(await new Response(stream).arrayBuffer());
    return 'v1\n'+bytesToBase64(bytes).match(/.{1,144}/g).join('\n');
  }
  async function decode(raw){
    if(!/^v1\s/.test(raw))throw new Error('未知的组件版本');
    const bytes=fromBase64(raw.slice(2).replace(/\s/g,''));
    const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    let total=0, chunks=[];
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      total+=value.length;if(total>max){await reader.cancel();throw new Error('组件解压后超过 32 MB')}
      chunks.push(value);
    }
    const data=JSON.parse(await new Blob(chunks).text());
    if(!data||typeof data.html!=='string')throw new Error('组件内容不完整');
    return data;
  }
  const block=async data=>fence('gpt-widget',await encode(data));
  return {header,bytesToBase64,fromBase64,max,fence,encode,decode,block};
})();

const AnswerWidget=(()=>{
  const embedded="<!doctype html><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src 'self' about:; img-src data:; font-src data:; media-src data:; base-uri 'none'; form-action 'none'; connect-src 'none'\"><style>\nbody{margin:0;background:white;color:#202020;font:15px/1.55 system-ui}*{box-sizing:border-box}main{display:flow-root;max-width:100%;overflow:auto}iframe{display:block;width:100%;border:none}img,svg{max-width:100%}svg[viewBox]{height:auto}math{font-size:1.1em}button,[data-key]{cursor:pointer}p{margin:8px}table{border-collapse:collapse}summary{cursor:pointer}\n</style><main></main><script>/*! @license DOMPurify 3.5.1 | (c) Cure53 and other contributors | Released under the Apache license 2.0 and Mozilla Public License 2.0 | github.com/cure53/DOMPurify/blob/3.5.1/LICENSE */\n(function(e,t){typeof exports==`object`&&typeof module<`u`?module.exports=t():typeof define==`function`&&define.amd?define([],t):(e=typeof globalThis<`u`?globalThis:e||self,e.DOMPurify=t())})(this,function(){\"use strict\";function e(e,t){this.v=e,this.k=t}function t(e,t){(t==null||t>e.length)&&(t=e.length);for(var n=0,r=Array(t);n<t;n++)r[n]=e[n];return r}function n(e,t){var n=e==null?null:typeof Symbol<`u`&&e[Symbol.iterator]||e[`@@iterator`];if(Array.isArray(e)&&(n==null||n===(typeof Symbol<`u`&&[][Symbol.iterator])||n===[][`@@iterator`]))return e;if(n!=null){var r,i,a,o,s=[],c=!0,l=!1;try{if(a=(n=n.call(e)).next,t===0){if(Object(n)!==n)return;c=!1}else for(;!(c=(r=a.call(n)).done)&&(s.push(r.value),s.length!==t);c=!0);}catch(e){l=!0,i=e}finally{try{if(!c&&n.return!=null&&(o=n.return(),Object(o)!==o))return}finally{if(l)throw i}}return s}}function r(){throw TypeError(`Invalid attempt to destructure non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.`)}\n/*! regenerator-runtime -- Copyright (c) 2014-present, Facebook, Inc. -- license (MIT): https://github.com/babel/babel/blob/main/packages/babel-helpers/LICENSE */\nfunction i(e,t){return n(e,t)||a(e,t)||r()}function a(e,n){if(e){if(typeof e==`string`)return t(e,n);var r={}.toString.call(e).slice(8,-1);return r===`Object`&&e.constructor&&(r=e.constructor.name),r===`Map`||r===`Set`?Array.from(e):r===`Arguments`||/^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(r)?t(e,n):void 0}}function o(t){var n,r;function i(n,r){try{var o=t[n](r),s=o.value,c=s instanceof e;Promise.resolve(c?s.v:s).then(function(e){if(c){var r=n===`return`&&s.k?n:`next`;if(!s.k||e.done)return i(r,e);e=t[r](e).value}a(!!o.done,e)},function(e){i(`throw`,e)})}catch(e){a(2,e)}}function a(e,t){e===2?n.reject(t):n.resolve({value:t,done:e}),(n=n.next)?i(n.key,n.arg):r=null}this._invoke=function(e,t){return new Promise(function(a,o){var s={key:e,arg:t,resolve:a,reject:o,next:null};r?r=r.next=s:(n=r=s,i(e,t))})},typeof t.return!=`function`&&(this.return=void 0)}o.prototype[typeof Symbol==`function`&&Symbol.asyncIterator||`@@asyncIterator`]=function(){return this},o.prototype.next=function(e){return this._invoke(`next`,e)},o.prototype.throw=function(e){return this._invoke(`throw`,e)},o.prototype.return=function(e){return this._invoke(`return`,e)};let s=Object.entries,c=Object.keys,l=Object.setPrototypeOf,u=Object.isFrozen,d=Object.getPrototypeOf,f=Object.getOwnPropertyDescriptor,p=Object.freeze,m=Object.seal,h=Object.create,g=typeof Reflect<`u`&&Reflect,_=g.apply,ee=g.construct;p||(p=function(e){return e}),m||(m=function(e){return e}),_||(_=function(e,t){var n=[...arguments].slice(2);return e.apply(t,n)}),ee||(ee=function(e){return new e(...[...arguments].slice(1))});let v=D(Array.prototype.forEach),te=D(Array.prototype.lastIndexOf),ne=D(Array.prototype.pop),re=D(Array.prototype.push),ie=D(Array.prototype.slice),ae=D(Array.prototype.splice),y=Array.isArray,oe=O(Set),se=D(Set.prototype.add),ce=D(Set.prototype.has),le=D(Set.prototype.delete),ue=O(Map),de=D(Map.prototype.get),fe=D(Map.prototype.set),b=D(String.prototype.toLowerCase),pe=D(String.prototype.toString),me=D(String.prototype.match),he=D(String.prototype.replace),ge=D(String.prototype.indexOf),_e=D(String.prototype.trim),ve=D(Number.prototype.toString),ye=D(Boolean.prototype.toString),x=typeof BigInt>`u`?null:D(BigInt.prototype.toString),S=typeof Symbol>`u`?null:D(Symbol.prototype.toString),C=D(Object.prototype.hasOwnProperty),w=D(Object.prototype.toString),be=RegExp.prototype.test,T=function(e,t){return e instanceof RegExp&&(e.lastIndex=0),_(be,e,[t])},E=O(TypeError);function D(e){return function(t){var n=[...arguments].slice(1);return _(e,t,n)}}function O(e){return function(){return ee(e,[...arguments])}}function k(e,t){let n=arguments.length>2&&arguments[2]!==void 0?arguments[2]:b;if(l&&l(e,null),!y(t))return e;let r=t.length;for(;r--;){let i=t[r];if(typeof i==`string`){let e=n(i);e!==i&&(u(t)||(t[r]=e),i=e)}e[i]=!0}return e}function xe(e){for(let t=0;t<e.length;t++)C(e,t)||(e[t]=null);return e}function Se(e){let t=h(null);for(let r of s(e)){var n=i(r,2);let a=n[0],o=n[1];C(e,a)&&(t[a]=y(o)?xe(o):o&&typeof o==`object`&&o.constructor===Object?Se(o):o)}return t}function Ce(e){let t=h(null),n=c(e),r=n.length;for(;r--;)t[n[r]]=e[n[r]];return t}function we(e){switch(typeof e){case`string`:return e;case`number`:return ve(e);case`boolean`:return ye(e);case`bigint`:return x?x(e):`0`;case`symbol`:return S?S(e):`Symbol()`;case`undefined`:return w(e);case`function`:case`object`:{if(e===null)return w(e);let t=e,n=A(t,`toString`);if(typeof n==`function`){let e=n(t);return typeof e==`string`?e:w(e)}return w(e)}default:return w(e)}}function A(e,t){for(;e!==null;){let n=f(e,t);if(n){if(n.get)return D(n.get);if(typeof n.value==`function`)return D(n.value)}e=d(e)}function n(){return null}return n}function Te(e,t){for(;e!==null;){let n=f(e,t);if(n)return n.get?D(n.get):null;e=d(e)}return null}function Ee(e){if(!e)return!1;try{return T(e,``),!0}catch(e){return!1}}let De=p(/* @__PURE__ */ `a.abbr.acronym.address.area.article.aside.audio.b.bdi.bdo.big.blink.blockquote.body.br.button.canvas.caption.center.cite.code.col.colgroup.content.data.datalist.dd.decorator.del.details.dfn.dialog.dir.div.dl.dt.element.em.fieldset.figcaption.figure.font.footer.form.h1.h2.h3.h4.h5.h6.head.header.hgroup.hr.html.i.img.input.ins.kbd.label.legend.li.main.map.mark.marquee.menu.menuitem.meter.nav.nobr.ol.optgroup.option.output.p.picture.pre.progress.q.rp.rt.ruby.s.samp.search.section.select.shadow.slot.small.source.spacer.span.strike.strong.style.sub.summary.sup.table.tbody.td.template.textarea.tfoot.th.thead.time.tr.track.tt.u.ul.var.video.wbr`.split(`.`)),Oe=p(/* @__PURE__ */ `svg.a.altglyph.altglyphdef.altglyphitem.animatecolor.animatemotion.animatetransform.circle.clippath.defs.desc.ellipse.filter.font.g.glyph.glyphref.hkern.image.line.lineargradient.marker.mask.metadata.mpath.path.pattern.polygon.polyline.radialgradient.rect.stop.style.switch.symbol.text.textpath.title.tref.tspan.view.vkern`.split(`.`)),ke=p([`feBlend`,`feColorMatrix`,`feComponentTransfer`,`feComposite`,`feConvolveMatrix`,`feDiffuseLighting`,`feDisplacementMap`,`feDistantLight`,`feDropShadow`,`feFlood`,`feFuncA`,`feFuncB`,`feFuncG`,`feFuncR`,`feGaussianBlur`,`feImage`,`feMerge`,`feMergeNode`,`feMorphology`,`feOffset`,`fePointLight`,`feSpecularLighting`,`feSpotLight`,`feTile`,`feTurbulence`]),Ae=p([`animate`,`color-profile`,`cursor`,`discard`,`font-face`,`font-face-format`,`font-face-name`,`font-face-src`,`font-face-uri`,`foreignobject`,`hatch`,`hatchpath`,`mesh`,`meshgradient`,`meshpatch`,`meshrow`,`missing-glyph`,`script`,`set`,`solidcolor`,`unknown`,`use`]),je=p(/* @__PURE__ */ `math.menclose.merror.mfenced.mfrac.mglyph.mi.mlabeledtr.mmultiscripts.mn.mo.mover.mpadded.mphantom.mroot.mrow.ms.mspace.msqrt.mstyle.msub.msup.msubsup.mtable.mtd.mtext.mtr.munder.munderover.mprescripts`.split(`.`)),Me=p([`maction`,`maligngroup`,`malignmark`,`mlongdiv`,`mscarries`,`mscarry`,`msgroup`,`mstack`,`msline`,`msrow`,`semantics`,`annotation`,`annotation-xml`,`mprescripts`,`none`]),Ne=p([`#text`]),Pe=p(/* @__PURE__ */ `accept.action.align.alt.autocapitalize.autocomplete.autopictureinpicture.autoplay.background.bgcolor.border.capture.cellpadding.cellspacing.checked.cite.class.clear.color.cols.colspan.command.commandfor.controls.controlslist.coords.crossorigin.datetime.decoding.default.dir.disabled.disablepictureinpicture.disableremoteplayback.download.draggable.enctype.enterkeyhint.exportparts.face.for.headers.height.hidden.high.href.hreflang.id.inert.inputmode.integrity.ismap.kind.label.lang.list.loading.loop.low.max.maxlength.media.method.min.minlength.multiple.muted.name.nonce.noshade.novalidate.nowrap.open.optimum.part.pattern.placeholder.playsinline.popover.popovertarget.popovertargetaction.poster.preload.pubdate.radiogroup.readonly.rel.required.rev.reversed.role.rows.rowspan.spellcheck.scope.selected.shape.size.sizes.slot.span.srclang.start.src.srcset.step.style.summary.tabindex.title.translate.type.usemap.valign.value.width.wrap.xmlns`.split(`.`)),Fe=p(/* @__PURE__ */ `accent-height.accumulate.additive.alignment-baseline.amplitude.ascent.attributename.attributetype.azimuth.basefrequency.baseline-shift.begin.bias.by.class.clip.clippathunits.clip-path.clip-rule.color.color-interpolation.color-interpolation-filters.color-profile.color-rendering.cx.cy.d.dx.dy.diffuseconstant.direction.display.divisor.dominant-baseline.dur.edgemode.elevation.end.exponent.fill.fill-opacity.fill-rule.filter.filterunits.flood-color.flood-opacity.font-family.font-size.font-size-adjust.font-stretch.font-style.font-variant.font-weight.fx.fy.g1.g2.glyph-name.glyphref.gradientunits.gradienttransform.height.href.id.image-rendering.in.in2.intercept.k.k1.k2.k3.k4.kerning.keypoints.keysplines.keytimes.lang.lengthadjust.letter-spacing.kernelmatrix.kernelunitlength.lighting-color.local.marker-end.marker-mid.marker-start.markerheight.markerunits.markerwidth.maskcontentunits.maskunits.max.mask.mask-type.media.method.mode.min.name.numoctaves.offset.operator.opacity.order.orient.orientation.origin.overflow.paint-order.path.pathlength.patterncontentunits.patterntransform.patternunits.pointer-events.points.preservealpha.preserveaspectratio.primitiveunits.r.rx.ry.radius.refx.refy.repeatcount.repeatdur.restart.result.rotate.scale.seed.shape-rendering.slope.specularconstant.specularexponent.spreadmethod.startoffset.stddeviation.stitchtiles.stop-color.stop-opacity.stroke-dasharray.stroke-dashoffset.stroke-linecap.stroke-linejoin.stroke-miterlimit.stroke-opacity.stroke.stroke-width.style.surfacescale.systemlanguage.tabindex.tablevalues.targetx.targety.transform.transform-origin.text-anchor.text-decoration.text-orientation.text-rendering.textlength.type.u1.u2.unicode.values.vector-effect.viewbox.visibility.version.vert-adv-y.vert-origin-x.vert-origin-y.width.word-spacing.wrap.writing-mode.xchannelselector.ychannelselector.x.x1.x2.xmlns.y.y1.y2.z.zoomandpan`.split(`.`)),Ie=p(/* @__PURE__ */ `accent.accentunder.align.bevelled.close.columnalign.columnlines.columnspacing.columnspan.denomalign.depth.dir.display.displaystyle.encoding.fence.frame.height.href.id.largeop.length.linethickness.lquote.lspace.mathbackground.mathcolor.mathsize.mathvariant.maxsize.minsize.movablelimits.notation.numalign.open.rowalign.rowlines.rowspacing.rowspan.rspace.rquote.scriptlevel.scriptminsize.scriptsizemultiplier.selection.separator.separators.stretchy.subscriptshift.supscriptshift.symmetric.voffset.width.xmlns`.split(`.`)),Le=p([`xlink:href`,`xml:id`,`xlink:title`,`xml:space`,`xmlns:xlink`]),Re=m(/{{[\\w\\W]*|^[\\w\\W]*}}/g),ze=m(/<%[\\w\\W]*|^[\\w\\W]*%>/g),Be=m(/\\${[\\w\\W]*/g),Ve=m(/{{|}}|\\${|<%|%>/),He=m(/[^\\t\\n\\f\\r ]/),Ue=m(/\\u0000/g),We=m(/^data-[\\-\\w.\\u00B7-\\uFFFF]+$/),Ge=m(/^aria-[\\-\\w]+$/),Ke=m(/^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|matrix):|[^a-z]|[a-z+.\\-]+(?:[^a-z+.\\-:]|$))/i),qe=m(/^(?:\\w+script|data):/i),Je=m(/[\\u0000-\\u0020\\u00A0\\u1680\\u180E\\u2000-\\u2029\\u205F\\u3000]/g),Ye=m(/^html$/i),Xe=m(/^[a-z][.\\w]*(-[.\\w]+)+$/i),Ze=m(/<[/\\w!]/g),Qe=m(/<[/\\w]/g),$e=m(/<[/\\w]|^-?>|--!?>|<!-$/g),et=m(/<\\/no(script|embed|frames)/i),tt=m(/\\/>/i),nt=m(/((--!?|])>)|<\\/(style|script|title|xmp|textarea|noscript|iframe|noembed|noframes)/i),rt=m(/^[\\r\\n\\t ]+/),j={element:1,text:3,processingInstruction:7,comment:8,document:9,documentFragment:11},it=p(k({},[`style`,`script`,`xmp`,`iframe`,`noembed`,`noframes`,`plaintext`,`noscript`])),at=p(k({},[`textarea`,`title`])),ot=p(k({},[`area`,`base`,`basefont`,`bgsound`,`br`,`col`,`embed`,`frame`,`hr`,`img`,`input`,`keygen`,`link`,`meta`,`param`,`source`,`track`,`wbr`])),st=function(){return typeof window>`u`?null:window},ct=function(e,t){if(typeof e!=`object`||typeof e.createPolicy!=`function`)return null;let n=null,r=`data-tt-policy-suffix`;t&&t.hasAttribute(r)&&(n=t.getAttribute(r));let i=`dompurify`+(n?`#`+n:``);try{return e.createPolicy(i,{createHTML(e){return e},createScriptURL(e){return e}})}catch(e){return console.warn(`TrustedTypes policy `+i+` could not be created.`),null}},lt=function(){return{afterSanitizeAttributes:[],afterSanitizeElements:[],afterSanitizeShadowDOM:[],beforeSanitizeAttributes:[],beforeSanitizeElements:[],beforeSanitizeShadowDOM:[],uponSanitizeAttribute:[],uponSanitizeElement:[],uponSanitizeShadowNode:[]}},M=function(e,t,n,r){return C(e,t)&&y(e[t])?k(r.base?Ce(r.base):{},e[t],r.transform):n},ut=function(e,t,n){let r=C(e,t)?e[t]:void 0;return r&&typeof r==`object`?Se(r):n};function dt(){let e=arguments.length>0&&arguments[0]!==void 0?arguments[0]:st(),t=e=>dt(e);if(t.version=`3.5.1`,t.removed=[],!e||!e.document||e.document.nodeType!==j.document||!e.Element)return t.isSupported=!1,t;let n=e.document,r=n,i=r.currentScript,a=e.HTMLTemplateElement,o=e.Node,c=e.Element,l=e.NodeFilter,u=e.DOMParser,d=e.MutationObserver,f=e.trustedTypes,g=c.prototype,_=A(g,`remove`),ee=A(g,`removeChild`),ve=A(g,`removeAttributeNode`),ye=A(g,`nextSibling`),x=A(g,`childNodes`),S=A(g,`parentNode`),w=A(g,`shadowRoot`),be=A(g,`attributes`),D=o&&o.prototype?A(o.prototype,`nodeType`):null,O=o&&o.prototype?A(o.prototype,`nodeName`):null,xe=o&&o.prototype?A(o.prototype,`ownerDocument`):null,N=function(e){return D?D(e):e.nodeType},P=function(e){return O?O(e):e.nodeName},ft=Te(g,`namespaceURI`),pt=function(e){return ft?ft(e):e.namespaceURI},mt=function(e){return N(e)===j.element?be(e):null};if(typeof a==`function`){let e=n.createElement(`template`);e.content&&e.content.ownerDocument&&(n=e.content.ownerDocument)}let F,I=``,ht,gt=!1,_t=0,vt=function(){if(_t>0)throw E(`A configured TRUSTED_TYPES_POLICY callback (createHTML or createScriptURL) must not call DOMPurify.sanitize, as that causes infinite recursion. Do not pass a policy whose callbacks wrap DOMPurify as TRUSTED_TYPES_POLICY; see the \"DOMPurify and Trusted Types\" section of the README.`)},yt=function(e){vt(),_t++;try{return F.createHTML(e)}finally{_t--}},bt=function(e){return F&&Zt?yt(e):e},xt=function(e){vt(),_t++;try{return F.createScriptURL(e)}finally{_t--}},St=function(){return gt||(ht=ct(f,i),gt=!0),ht},Ct=n,wt=Ct.implementation,Tt=Ct.createNodeIterator,Et=Ct.createDocumentFragment,Dt=Ct.getElementsByTagName,Ot=r.importNode,L=lt();t.isSupported=typeof s==`function`&&typeof S==`function`&&wt&&wt.createHTMLDocument!==void 0;let kt=Re,At=ze,jt=Be,Mt=We,Nt=Ge,Pt=qe,Ft=Je,It=Xe,Lt=Ke,R=null,Rt=k({},[...De,...Oe,...ke,...je,...Ne]),z=null,zt=k({},[...Pe,...Fe,...Ie,...Le]),B=null,Bt=null,Vt=null,V=Object.seal(h(null,{tagCheck:{writable:!0,configurable:!1,enumerable:!0,value:null},attributeCheck:{writable:!0,configurable:!1,enumerable:!0,value:null}})),Ht=!0,Ut=!0,Wt=!1,Gt=!0,H=!1,U=!0,W=!1,Kt=!1,qt=null,Jt=null,Yt=!1,G=!1,Xt=!1,Zt=!1,Qt=!0,$t=!1,en=`user-content-`,tn=!0,nn=!1,K=null,q=null,J=!1,Y=null,rn=k({},/* @__PURE__ */ `annotation-xml.audio.colgroup.desc.foreignobject.head.iframe.math.mi.mn.mo.ms.mtext.noembed.noframes.noscript.plaintext.script.selectedcontent.style.svg.template.thead.title.video.xmp`.split(`.`)),an=null,on=k({},[`audio`,`video`,`img`,`source`,`image`,`track`]),sn=null,cn=k({},[`alt`,`class`,`for`,`id`,`label`,`name`,`pattern`,`placeholder`,`role`,`summary`,`title`,`value`,`style`,`xmlns`]),ln=`http://www.w3.org/1998/Math/MathML`,un=`http://www.w3.org/2000/svg`,X=`http://www.w3.org/1999/xhtml`,dn=X,fn=!1,pn=null,mn=k({},[ln,un,X],pe),hn=p(k({},[`mi`,`mo`,`mn`,`ms`,`mtext`])),gn=null,_n=p(k({},[`annotation-xml`])),vn=null,yn=p(h(null)),bn=k({},[`title`,`style`,`font`,`a`,`script`]),xn=null,Sn=[`application/xhtml+xml`,`text/html`],Z=null,Cn=null,wn=null,Tn=n.createElement(`form`),En=function(e){return e instanceof RegExp||e instanceof Function},Dn=function(){let e=arguments.length>0&&arguments[0]!==void 0?arguments[0]:{};e&&typeof e==`object`||(e={}),e=Se(e),xn=Sn.indexOf(e.PARSER_MEDIA_TYPE)===-1?`text/html`:e.PARSER_MEDIA_TYPE,Z=xn===`application/xhtml+xml`?pe:b,R=M(e,`ALLOWED_TAGS`,Rt,{transform:Z}),z=M(e,`ALLOWED_ATTR`,zt,{transform:Z}),pn=M(e,`ALLOWED_NAMESPACES`,mn,{transform:pe}),sn=M(e,`ADD_URI_SAFE_ATTR`,cn,{transform:Z,base:cn}),an=M(e,`ADD_DATA_URI_TAGS`,on,{transform:Z,base:on}),Y=M(e,`FORBID_CONTENTS`,rn,{transform:Z}),Bt=M(e,`FORBID_TAGS`,h(null),{transform:Z}),Vt=M(e,`FORBID_ATTR`,h(null),{transform:Z}),J=C(e,`USE_PROFILES`)?e.USE_PROFILES&&typeof e.USE_PROFILES==`object`?Se(e.USE_PROFILES):e.USE_PROFILES:!1,Ht=e.ALLOW_ARIA_ATTR!==!1,Ut=e.ALLOW_DATA_ATTR!==!1,Wt=e.ALLOW_UNKNOWN_PROTOCOLS||!1,Gt=e.ALLOW_SELF_CLOSE_IN_ATTR!==!1,H=e.SAFE_FOR_TEMPLATES||!1,U=e.SAFE_FOR_XML!==!1,W=e.WHOLE_DOCUMENT||!1,G=e.RETURN_DOM||!1,Xt=e.RETURN_DOM_FRAGMENT||!1,Zt=e.RETURN_TRUSTED_TYPE||!1,Yt=e.FORCE_BODY||!1,Qt=e.SANITIZE_DOM!==!1,$t=e.SANITIZE_NAMED_PROPS||!1,tn=e.KEEP_CONTENT!==!1,nn=e.IN_PLACE||!1,Lt=Ee(e.ALLOWED_URI_REGEXP)?e.ALLOWED_URI_REGEXP:Ke,dn=typeof e.NAMESPACE==`string`?e.NAMESPACE:X,gn=ut(e,`MATHML_TEXT_INTEGRATION_POINTS`,hn),vn=ut(e,`HTML_INTEGRATION_POINTS`,_n);let t=ut(e,`CUSTOM_ELEMENT_HANDLING`,yn);if(B=h(null),C(t,`tagNameCheck`)&&En(t.tagNameCheck)&&(B.tagNameCheck=t.tagNameCheck),C(t,`attributeNameCheck`)&&En(t.attributeNameCheck)&&(B.attributeNameCheck=t.attributeNameCheck),C(t,`allowCustomizedBuiltInElements`)&&typeof t.allowCustomizedBuiltInElements==`boolean`&&(B.allowCustomizedBuiltInElements=t.allowCustomizedBuiltInElements),m(B),H&&(Ut=!1),Xt&&(G=!0),J&&((C(e,`ALLOWED_TAGS`)||C(e,`ALLOWED_ATTR`))&&typeof console<`u`&&typeof console.warn==`function`&&console.warn(`DOMPurify: USE_PROFILES overrides ALLOWED_TAGS and ALLOWED_ATTR. Do not use these options together.`),R=k({},Ne),z=h(null),J.html===!0&&(k(R,De),k(z,Pe)),J.svg===!0&&(k(R,Oe),k(z,Fe),k(z,Le)),J.svgFilters===!0&&(k(R,ke),k(z,Fe),k(z,Le)),J.mathMl===!0&&(k(R,je),k(z,Ie),k(z,Le))),V.tagCheck=null,V.attributeCheck=null,C(e,`ADD_TAGS`)&&(typeof e.ADD_TAGS==`function`?V.tagCheck=e.ADD_TAGS:y(e.ADD_TAGS)&&(R===Rt&&(R=Ce(R)),k(R,e.ADD_TAGS,Z))),C(e,`ADD_ATTR`)&&(typeof e.ADD_ATTR==`function`?V.attributeCheck=e.ADD_ATTR:y(e.ADD_ATTR)&&(z===zt&&(z=Ce(z)),k(z,e.ADD_ATTR,Z))),C(e,`ADD_FORBID_CONTENTS`)&&y(e.ADD_FORBID_CONTENTS)&&(Y===rn&&(Y=Ce(Y)),k(Y,e.ADD_FORBID_CONTENTS,Z)),tn&&(R[`#text`]=!0),W&&k(R,[`html`,`head`,`body`]),R.table&&(R.tbody=!0,delete Bt.tbody),e.TRUSTED_TYPES_POLICY){if(typeof e.TRUSTED_TYPES_POLICY.createHTML!=`function`)throw E(`TRUSTED_TYPES_POLICY configuration option must provide a \"createHTML\" hook.`);if(typeof e.TRUSTED_TYPES_POLICY.createScriptURL!=`function`)throw E(`TRUSTED_TYPES_POLICY configuration option must provide a \"createScriptURL\" hook.`);let t=F;F=e.TRUSTED_TYPES_POLICY;try{I=yt(``)}catch(e){throw F=t,e}}else e.TRUSTED_TYPES_POLICY===null?(F=void 0,I=``):(F===void 0&&(F=St()),F&&typeof I==`string`&&(I=yt(``)));Cn=p(e)},On=k({},[...Oe,...ke,...Ae]),kn=k({},[...je,...Me]),An=function(e,t,n){return t===X?e===`svg`:t===ln?e===`svg`&&(n===`annotation-xml`||gn[n]):!!On[e]},jn=function(e,t,n){return t===X?e===`math`:t===un?e===`math`&&vn[n]:!!kn[e]},Mn=function(e,t,n){return t===un&&!vn[n]||t===ln&&!gn[n]?!1:!kn[e]&&(bn[e]||!On[e])},Nn=function(e){let t=pt(e),n=b(P(e)),r=S(e),i=dn,a=`template`;return r&&N(r)===j.element&&(i=pt(r),a=b(P(r))),pn[t]?t===un?An(n,i,a):t===ln?jn(n,i,a):t===X?Mn(n,i,a):xn===`application/xhtml+xml`:!1},Q=function(e){re(t.removed,{element:e}),Yn(e);try{S(e).removeChild(e)}catch(t){if(_(e),!S(e))throw E(`a node selected for removal could not be detached from its tree and cannot be safely returned; refusing to sanitize in place`)}},Pn=function(e,t,n){try{ve(e,t)}catch(t){try{e.removeAttribute(n)}catch(e){}}},Fn=function(e){zn(e);let t=x(e);t&&v(ie(t),t=>{try{ee(e,t)}catch(e){}}),N(e)===j.element&&Ln(e,!1)},In=function(e,n,r){if(!r)try{r=n.getAttributeNode(e)}catch(e){r=null}if(re(t.removed,{attribute:r||null,from:n}),r)Pn(n,r,e);else try{n.removeAttribute(e)}catch(e){}if(e===`is`){if(G||Xt)try{Q(n)}catch(e){}else try{n.setAttribute(e,``)}catch(e){}}},Ln=function(e,t){let n=be(e);if(n)for(let r=n.length-1;r>=0;--r){let i=n[r],a=i&&i.name;typeof a==`string`&&!(t&&z[Z(a)])&&Pn(e,i,a)}},Rn=function(e,t){let n=arguments.length>2&&arguments[2]!==void 0&&arguments[2],r=[e];for(;r.length>0;){let e=r.pop();if(t(e)===!1)continue;if(n&&N(e)===j.element){let t=w(e);sr(t)&&r.push(t)}let i=x(e);if(i)for(let e=i.length-1;e>=0;--e)r.push(i[e])}},zn=function(e){Rn(e,e=>{N(e)===j.element&&Ln(e,!0)})},Bn=function(e){let t=[];return Rn(e,e=>{t.push(e)},!0),t},Vn=function(e){let t=null;return d&&v(e,e=>{N(e)===j.element&&Z(P(e))===`selectedcontent`&&(t=t||new d(()=>void 0),t.observe(e,{childList:!0}))}),t},Hn=function(e){v(e.takeRecords(),e=>{v(e.addedNodes,zn),v(e.removedNodes,zn)}),e.disconnect()},Un=function(e,t){let n=oe();v(Bn(e),e=>{N(e)===j.element&&se(n,e)}),v(t,e=>{N(e)===j.element&&!ce(n,e)&&Ln(e,!0)})},Wn=function(e,n){let r=!1;return v(t.removed,t=>{t.element&&(r=r||t.element===e,zn(t.element))}),Un(e,n),r},Gn=function(e,t){Fn(e),Wn(e,t)},Kn=function(e,t){let n=K,r=null,i=()=>(r||(r=oe(),v(t,e=>{se(r,e)})),r);for(let t=0;;t++){let r=Bn(e),a=[e],o=!1;if(v(r,e=>{N(e)===j.documentFragment?re(a,e):!o&&!ce(n,e)&&(o=ce(i(),e))}),!o)return;if(t>=8)throw E(`the tree kept changing during in-place sanitization; refusing to return it`);v(a,(t,n)=>{qn(t,n>0,e,i())})}},qn=function(e,t,n,r){let i=$n(e),a;for(;a=i.nextNode();)ce(r,a)&&!ce(K,a)&&(t&&$(L.uponSanitizeShadowNode,a,null),Cr(a,n))},Jn=function(e){if(!K)return;se(K,e);let t=de(q,e);if(t!==void 0){if(t>=8)throw E(`the tree kept changing during in-place sanitization; refusing to return it`);fe(q,e,t+1)}},Yn=function(e){K&&(le(K,e),de(q,e)===void 0&&fe(q,e,0))},Xn=function(e,t){return U?e===`patchsrc`||e===`for`&&t!==`label`&&t!==`output`:!1},Zn=function(e){U&&Rn(e,e=>{let t=N(e);if(t===j.processingInstruction||t===j.comment&&T(Qe,e.data)){try{_(e)}catch(e){}return!1}if(t===j.element){let t=e,n=Z(P(e));try{t.hasAttribute&&t.hasAttribute(`patchsrc`)&&t.removeAttribute(`patchsrc`),t.hasAttribute&&t.hasAttribute(`for`)&&Xn(`for`,n)&&t.removeAttribute(`for`)}catch(e){}}return!0})},Qn=function(e){let t=null,r=null;if(Yt)e=`<remove></remove>`+e;else{let t=me(e,rt);r=t&&t[0]}xn===`application/xhtml+xml`&&dn===X&&(e=`<html xmlns=\"http://www.w3.org/1999/xhtml\"><head></head><body>`+e+`</body></html>`);let i=F?yt(e):e;if(dn===X)try{t=new u().parseFromString(i,xn)}catch(e){}if(!t||!t.documentElement){t=wt.createDocument(dn,`template`,null);try{t.documentElement.innerHTML=fn?I:i}catch(e){}}let a=t.body||t.documentElement;return e&&r&&a.insertBefore(n.createTextNode(r),a.childNodes[0]||null),dn===X?Dt.call(t,W?`html`:`body`)[0]:W?t.documentElement:a},$n=function(e){let t=arguments.length>1&&arguments[1]!==void 0&&arguments[1],n=xe?xe(e):e.ownerDocument;return Tt.call(n||e,e,(t?0:l.SHOW_ELEMENT)|l.SHOW_COMMENT|l.SHOW_TEXT|l.SHOW_PROCESSING_INSTRUCTION|l.SHOW_CDATA_SECTION,null)},er=function(e){return e=he(e,kt,` `),e=he(e,At,` `),e=he(e,jt,` `),e},tr=function(e){var t;ir(e);let n=(t=e.querySelectorAll)==null?void 0:t.call(e,`template`);n&&v(n,e=>{sr(e.content)&&tr(e.content)})},nr=k({},[`caption`,`colgroup`,`col`,`thead`,`tbody`,`tfoot`,`tr`,`td`,`th`,`style`,`script`,`template`]),rr=function(e){var t;if(xn===`application/xhtml+xml`)return;let n=(t=e.querySelectorAll)==null?void 0:t.call(e,`table,tbody,thead,tfoot,tr,colgroup`);n&&n.length!==0&&v(n,t=>{v(ie(x(t)),n=>{let r=N(n);if(!(r===j.text?T(He,n.data):r===j.element&&!nr[b(P(n))]))return;let i=t;for(;i&&b(P(i))!==`table`;)i=i===e?null:S(i);let a=i&&i!==e?S(i):null;if(a)try{a.insertBefore(n,i)}catch(e){}})})},ir=function(e){rr(e),e.normalize();let t=$n(e,!0),n=null,r=t.nextNode();for(;r;){let e=r.data;if(T(Ue,e)&&(e=he(e,Ue,``),r.data=e),T(Ve,e)&&(e=er(e),r.data=e),e&&N(r)===j.text){if(n){let t=n.data,r=t[t.length-1]+e[0];T(Ve,r)&&(n.data=er(t+e[0]))}n=r}r=t.nextNode()}},ar=function(e){let t=O?O(e):null;return typeof t!=`string`||Z(t)!==`form`?!1:typeof e.nodeName!=`string`||typeof e.textContent!=`string`||typeof e.removeChild!=`function`||e.attributes!==be(e)||typeof e.removeAttribute!=`function`||typeof e.removeAttributeNode!=`function`||typeof e.getAttributeNode!=`function`||typeof e.setAttribute!=`function`||typeof e.namespaceURI!=`string`||typeof e.insertBefore!=`function`||typeof e.hasChildNodes!=`function`||e.nodeType!==D(e)||e.childNodes!==x(e)},or=function(e){if(!D||typeof e!=`object`||!e)return null;try{let t=D(e);return typeof t==`number`?t:null}catch(e){return null}},sr=function(e){return or(e)===j.documentFragment},cr=function(e){return or(e)!==null};function $(e,n,r){e.length!==0&&v(e,e=>{e.call(t,n,r,Cn)})}let lr=function(e,t){let n=!!ot[t],r=!!it[t];return!n&&!r&&!at[t]||pt(e)!==X?!1:n?e.hasChildNodes():cr(e.firstElementChild)?!0:r&&typeof e.textContent==`string`&&T(Ze,e.textContent)},ur=function(e,t,n,r){return!!(U&&n===j.element&&(t!==`body`||S(e)!==r)&&e.hasChildNodes()&&!cr(e.firstElementChild)&&T(Ze,e.textContent)&&T(Ze,e.innerHTML)||U&&n===j.element&&lr(e,t)||n===j.processingInstruction||U&&n===j.comment&&T($e,e.data))},dr=function(e,t){return e instanceof RegExp?T(e,t):e instanceof Function&&!!e(t,...[...arguments].slice(2))},fr=function(e,t,n){if(!Bt[t]&&vr(t)&&dr(B.tagNameCheck,t))return!1;if(tn&&!Y[t]&&!Y[b(t)]){let t=S(e),r=x(e);if(r&&t&&e!==n){let n=r.length;for(let i=n-1;i>=0;--i)t.insertBefore(r[i],ye(e))}}return Q(e),!0},pr=function(e,t,n,r){return e.length===0?t:t===n||t===r?Ce(t):t},mr=function(e,t){return e===t||S(e)!==null?!1:(nn&&zn(e),Yn(e),!0)},hr=function(e,n){if(Jn(e),$(L.beforeSanitizeElements,e,null),mr(e,n))return!0;if(ar(e))return Q(e),!0;let r=Z(P(e)),i=N(e);if(R=pr(L.uponSanitizeElement,R,Rt,qt),$(L.uponSanitizeElement,e,{tagName:r,allowedTags:R}),mr(e,n))return!0;if(ur(e,r,i,n))return Q(e),!0;if((Bt[r]||!(V.tagCheck instanceof Function&&V.tagCheck(r))&&!R[r])&&fr(e,r,n))return!0;if(i===j.element&&!Nn(e)||(r===`noscript`||r===`noembed`||r===`noframes`)&&T(et,e.innerHTML))return Q(e),!0;if(H&&i===j.text){let n=e.textContent,r=er(n);n!==r&&(re(t.removed,{element:e.cloneNode()}),e.textContent=r)}return $(L.afterSanitizeElements,e,null),mr(e,n)},gr=function(e,t,r){if(Vt[t]||Xn(t,e)||Qt&&(t===`id`||t===`name`)&&(r in n||r in Tn))return!1;let i=z[t]||V.attributeCheck instanceof Function&&V.attributeCheck(t,e);if(Ut&&T(Mt,t)||Ht&&T(Nt,t))return!0;if(!i)return vr(e)&&dr(B.tagNameCheck,e)&&dr(B.attributeNameCheck,t,e)||t===`is`&&B.allowCustomizedBuiltInElements&&dr(B.tagNameCheck,r);if(sn[t])return!0;let a=he(r,Ft,``);return T(Lt,a)||(t===`src`||t===`xlink:href`||t===`href`)&&e!==`script`&&ge(r,`data:`)===0&&an[e]||Wt&&!T(Pt,a)?!0:!r},_r=k({},[`annotation-xml`,`color-profile`,`font-face`,`font-face-format`,`font-face-name`,`font-face-src`,`font-face-uri`,`missing-glyph`]),vr=function(e){return!_r[b(e)]&&T(It,e)},yr=function(e,t,n,r){if(F&&typeof f==`object`&&typeof f.getAttributeType==`function`&&!n)switch(f.getAttributeType(e,t)){case`TrustedHTML`:return yt(r);case`TrustedScriptURL`:return xt(r)}return r},br=function(e,t,n,r){try{return n?e.setAttributeNS(n,t,r):e.setAttribute(t,r),!ar(e)||(Q(e),!1)}catch(n){return In(t,e),!1}},xr=function(e,t){return U&&T(nt,t)?!0:b(e)===`attributename`&&ge(t,`href`)!==-1},Sr=function(e,n){if($(L.beforeSanitizeAttributes,e,null),mr(e,n))return;let r=mt(e);if(!r||ar(e))return;z=pr(L.uponSanitizeAttribute,z,zt,Jt);let i={attrName:``,attrValue:``,keepAttr:!0,allowedAttributes:z,forceKeepAttr:void 0},a=r.length,o=Z(P(e));for(;a--;){let n=r[a];if(!n)continue;let s=n.name,c=n.namespaceURI,l=n.value,u=Z(s),d=l,f=s===`value`?d:_e(d),p=!1;i.attrName=u,i.attrValue=f,i.keepAttr=!0,i.forceKeepAttr=void 0,$(L.uponSanitizeAttribute,e,i),f=i.attrValue,$t&&(u===`id`||u===`name`)&&ge(f,en)!==0&&(In(s,e,n),f=en+f,p=!0),xr(s,f)?In(s,e,n):i.forceKeepAttr||(i.keepAttr?!Gt&&T(tt,f)?In(s,e,n):(H&&(f=er(f)),gr(o,u,f)?(f=yr(o,u,c,f),f!==d&&br(e,s,c,f)&&p&&ne(t.removed)):In(s,e,n)):In(s,e,n))}$(L.afterSanitizeAttributes,e,null),mr(e,n)},Cr=function(e,t){hr(e,t),Sr(e,t),sr(e.content)&&wr(e.content)},wr=function(e){let t=null,n=$n(e);for($(L.beforeSanitizeShadowDOM,e,null);t=n.nextNode();)if($(L.uponSanitizeShadowNode,t,null),Cr(t,e),N(t)===j.element){let e=w(t);sr(e)&&(Tr(e),wr(e))}H&&ir(e),$(L.afterSanitizeShadowDOM,e,null)},Tr=function(e){let t=[{node:e,shadow:null}];for(;t.length>0;){let e=t.pop();if(e.shadow){wr(e.shadow);continue}let n=e.node,r=N(n)===j.element,i=x(n);if(i)for(let e=i.length-1;e>=0;--e)t.push({node:i[e],shadow:null});if(r){let e=O?O(n):null;if(typeof e==`string`&&Z(e)===`template`){let e=n.content;sr(e)&&t.push({node:e,shadow:null})}}if(r){let e=w(n);sr(e)&&t.push({node:null,shadow:e},{node:e,shadow:null})}}},Er=function(e){let n=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{},i=null,a=null,o=null,s=null;if(fn=!e,fn&&(e=`<!-->`),typeof e!=`string`&&!cr(e)&&(e=we(e),typeof e!=`string`))throw E(`dirty is not a string, aborting`);if(!t.isSupported)return e;Kt?(R=qt,z=Jt):Dn(n),wn=Cn,t.removed=[];let c=nn&&typeof e!=`string`&&cr(e),l=[],u=K,d=q;if(c){Zn(e),l=Bn(e);let t=P(e);if(typeof t==`string`){let n=Z(t);if(!R[n]||Bt[n])throw Gn(e,l),E(`root node is forbidden and cannot be sanitized in-place`)}if(ar(e))throw Gn(e,l),E(`root node is clobbered and cannot be sanitized in-place`);K=oe(),q=ue()}else if(cr(e)){i=Qn(`<!---->`);let t=i.ownerDocument;a=t.importNode(e,!0);let n=a.nodeType===j.element&&pt(a)===X;n&&t.body&&a.nodeName===`BODY`?(t.documentElement.replaceChild(a,t.body),i=a):n&&a.nodeName===`HTML`?(t.replaceChild(a,t.documentElement),i=a):i.appendChild(a),Tr(i)}else{if(!G&&!H&&!W&&e.indexOf(`<`)===-1)return bt(e);if(i=Qn(e),!i)return G?null:Zt?I:``}i&&Yt&&Q(i.firstChild);let f=c?e:i,p=null;try{c&&(p=Vn(l),Tr(e));let t=$n(f);for(;o=t.nextNode();)Cr(o,f);c&&Kn(e,l)}catch(t){throw c&&Gn(e,l),t}finally{p&&Hn(p),K=u,q=d}if(c){if(Wn(e,l))throw E(`a node selected for removal could not be safely returned; refusing to sanitize in place`);return H&&tr(e),e}if(G){if(H&&tr(i),Xt)for(s=Et.call(i.ownerDocument);i.firstChild;)s.appendChild(i.firstChild);else s=i;return(z.shadowroot||z.shadowrootmode)&&(s=Ot.call(r,s,!0)),s}H&&ir(i);let m=W?i.outerHTML:i.innerHTML;return W&&R[`!doctype`]&&i.ownerDocument&&i.ownerDocument.doctype&&i.ownerDocument.doctype.name&&T(Ye,i.ownerDocument.doctype.name)&&(m=`<!DOCTYPE `+i.ownerDocument.doctype.name+`>\n`+m),bt(m)};return t.sanitize=function(e){let n=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{},r=wn,i=R,a=z,o=t.removed;wn=null;try{return Er(e,n)}finally{wn=r,r&&(Kt||Dn(r),R=i,z=a,t.removed=o)}},t.setConfig=function(){let e=arguments.length>0&&arguments[0]!==void 0?arguments[0]:{};Dn(e),Kt=!0,qt=R,Jt=z},t.clearConfig=function(){Cn=null,Kt=!1,qt=null,Jt=null,F=ht,I=``},t.isValidAttribute=function(e,t,n){Cn||Dn({});let r=Z(e),i=Z(t);return typeof n==`string`&&(xr(t,n)||!Gt&&T(tt,n))?!1:gr(r,i,n)},t.addHook=function(e,t){typeof t==`function`&&C(L,e)&&re(L[e],t)},t.removeHook=function(e,t){if(C(L,e)){if(t!==void 0){let n=te(L[e],t);return n===-1?void 0:ae(L[e],n,1)[0]}return ne(L[e])}},t.removeHooks=function(e){C(L,e)&&(L[e]=[])},t.removeAllHooks=function(){L=lt()},t}return dt()});\n</script><script>(()=>{\n  'use strict';\n  const root=document.querySelector('main');\n  let loaded=false, active=null, current=0;\n  const tell=(kind,extra={})=>parent.postMessage({channel:'answer-bridge-v1',kind,...extra},'*');\n  function size(){tell('size',{height:Math.ceil(root.getBoundingClientRect().height)+3})}\n  new ResizeObserver(size).observe(root);\n  function adaptColors(node){\n    // Re-map only the neutral UI scale. Keep semantic colors, diagrams and media intact.\n    for(const el of node.querySelectorAll('[style]')){\n      for(const key of ['color','backgroundColor','borderColor','fill','stroke']){\n        const color=el.style?.[key]||'';\n        const rgb=/^rgba?\\((\\d+), (\\d+), (\\d+)(?:, ([\\d.]+))?\\)$/.exec(color);\n        if(!rgb)continue;\n        const [r,g,b]=rgb.slice(1,4).map(Number);\n        const alpha=rgb[4]===undefined?1:Number(rgb[4]);\n        if(!alpha)continue;\n        if(Math.max(r,g,b)-Math.min(r,g,b)>3)continue;\n        const darkBackground=el.closest('[data-original-dark]');\n        const inverse=alpha<1?255-r:darkBackground?\n          (r<40?255:r<80?245:r<135?140:r<200?93:13):\n          (r<50?236:r<128?183:r<175?127:r<238?65:r<254?47:33);\n        const pair=darkBackground?[inverse,r]:[r,inverse];\n        const value=v=>'rgba('+v+','+v+','+v+','+alpha+')';\n        const mapped='light-dark('+pair.map(value).join(',')+')';\n        if(CSS.supports('color',mapped))el.style[key]=mapped;\n      }\n    }\n  }\n  function show(html){\n    const fragment=DOMPurify.sanitize(html,{RETURN_DOM_FRAGMENT:true,USE_PROFILES:{html:true,svg:true,svgFilters:true,mathMl:true},\n      ADD_ATTR:['control','open','checked','selected','data-key','data-live','value','viewBox'],\n      FORBID_TAGS:['script','style','link','iframe','object','embed','form','base','meta','title','noscript','template','foreignobject']});\n    for(const n of fragment.querySelectorAll('*')){\n      for(const attr of Array.from(n.attributes)){\n        const k=attr.name, v=attr.value;\n        if(['srcset','poster','formaction','action','target','autofocus','contenteditable','name','download','ping','autoplay','accesskey'].includes(k))n.removeAttribute(k);\n        if(k==='src'&&!/^data:(?:image|audio|video)\\/[a-z0-9+.-]+;base64,/i.test(v))n.removeAttribute(k);\n        if((k==='href'||k==='xlink:href')&&!v.startsWith('#'))n.removeAttribute(k);\n      }\n      if(n.style&&/fixed|sticky/i.test(n.style.position))n.style.position='static';\n    }\n    adaptColors(fragment);\n    root.replaceChildren(fragment);size();\n  }\n  function live(data){\n    const box=document.createElement('iframe');\n    box.setAttribute('sandbox','allow-scripts');\n    box.title='独立交互组件';box.referrerPolicy='no-referrer';\n    box.style.height=Math.min(1400,Math.max(150,Number(data.height)||380))+'px';\n    active=box;\n    const policy=\"default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'\";\n    const report=function(saved){\n      let broken=false;\n      function issue(){\n        if(!broken)parent.postMessage({reported:'issue'},'*');broken=true;\n      }\n      window.addEventListener('securitypolicyviolation',issue);\n      window.addEventListener('unhandledrejection',issue);\n      window.addEventListener('error',issue);\n      window.addEventListener('DOMContentLoaded',()=>{\n        const report=()=>{\n          if(document.body)parent.postMessage({reported:'size',h:Math.ceil(document.body.getBoundingClientRect().height+16)},'*');\n        };\n        const controls=()=>Array.from(document.querySelectorAll('input[type=range],input[type=checkbox],input[type=radio],select')).slice(0,100);\n        const update=()=>{\n          const fields=controls().map(el=>el.type==='range'?Number(el.value):el.localName==='select'?el.selectedIndex:el.checked);\n          parent.postMessage({reported:'state',fields},'*');\n        };\n        if(Array.isArray(saved))controls().forEach((el,i)=>{\n          if(i>=saved.length)return;\n          const x=saved[i];\n          if(el.type==='range'&&Number.isFinite(x))el.value=String(x);\n          else if(el.localName==='select'&&Number.isInteger(x))el.selectedIndex=x;\n          else if(typeof x==='boolean')el.checked=x;\n          else return;\n          el.dispatchEvent(new Event('input',{bubbles:true}));\n          el.dispatchEvent(new Event('change',{bubbles:true}));\n        });\n        window.addEventListener('input',update);window.addEventListener('change',update);\n        if(document.body)new ResizeObserver(report).observe(document.body);\n        report();\n      });\n    };\n    const saved=Array.isArray(data.fields)?data.fields.slice(0,100).map(x=>typeof x==='boolean'||Number.isFinite(x)?x:null):[];\n    const code='<script>('+report.toString()+')('+JSON.stringify(saved)+');<'+'/script>';\n    box.srcdoc='<!doctype html><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"'+policy+'\">'+code+String(data.source).replace(/^\\s*<!doctype[^>]*>/i,'');\n    root.replaceChildren(box);size();\n  }\n  window.addEventListener('message',e=>{\n    if(active&&e.source===active.contentWindow){\n      if(e.data?.reported==='size'&&Number.isFinite(e.data.h)&&Math.abs(active.offsetHeight-e.data.h)>2){\n        active.style.height=Math.min(2200,Math.max(80,e.data.h))+'px';size();\n      }else if(e.data?.reported==='issue')tell('issue');\n      else if(e.data?.reported==='state'&&Array.isArray(e.data.fields))tell('state',{fields:e.data.fields.slice(0,100)});\n      return;\n    }\n    if(e.source===parent&&e.data?.channel==='answer-theme'){\n      document.documentElement.style.colorScheme=e.data.dark?'dark':'light';\n      document.body.style.backgroundColor=e.data.dark?'#212121':'#ffffff';\n      document.body.style.color=e.data.dark?'#ececec':'#171717';\n      return;\n    }\n    if(e.source!==parent||e.data?.channel!=='answer-show-v1'||loaded)return;\n    loaded=true;\n    const d=e.data.widget;\n    if(e.data.run&&typeof d.source==='string'){live(d);return}\n    show(d.html);\n    if(!Array.isArray(d.states)||!d.states.length)return;\n    const states=d.states;\n    function play(e){\n      const n=e.target.closest('[data-key]');\n      if(!n)return;\n      const key=n.dataset.key;\n      const range=n.matches('input[type=range]');\n      if(range&&e.type!=='change'||!range&&e.type==='change'&&!n.matches('select,input'))return;\n      const value=n.matches('[type=checkbox],[type=radio]')?String(n.checked):n.value;\n      const candidates=states.filter(s=>s.key===key);\n      const next=range?candidates.sort((a,b)=>Math.abs(a.value-value)-Math.abs(b.value-value))[0]:\n        candidates.find(s=>s.value===value&&s.from===current)||candidates.find(s=>s.value===value)||candidates[0];\n      if(!next||!next.html){tell('unrecorded');return}\n      current=next.id;show(next.html);\n    }\n    root.addEventListener('click',play);\n    root.addEventListener('change',play);\n    root.addEventListener('input',e=>{\n      if(!e.target.matches('input[type=range]'))return;\n      const n=e.target, key=n.dataset.key, value=+n.value;\n      const closest=states.filter(s=>s.key===key).sort((a,b)=>Math.abs(a.value-value)-Math.abs(b.value-value))[0];\n      if(!closest)return;\n      const holder=document.createElement('div');\n      const copy=DOMPurify.sanitize(closest.html,{RETURN_DOM_FRAGMENT:true,FORBID_TAGS:['style','script','iframe','form','object','embed','link','meta','base']});\n      holder.append(copy);\n      const all=Array.from(root.querySelectorAll('*')), target=Array.from(holder.querySelectorAll('*'));\n      if(all.length!==target.length)return;\n      // Keep the original range under the pointer until release.\n      for(let i=0;i<all.length;i++){\n        if(all[i]===n||all[i].localName!==target[i].localName)continue;\n        if(!all[i].children.length&&all[i].textContent!==target[i].textContent)all[i].textContent=target[i].textContent;\n        for(const k of ['d','x','y','x1','x2','y1','y2','cx','cy','transform','points','width','height','r','fill','stroke']){\n          if(target[i].hasAttribute(k))all[i].setAttribute(k,target[i].getAttribute(k));\n        }\n      }\n    });\n  });\n  tell('ready');\n})();\n\n</script>";
  const runtime=new WeakMap();
  function mount(holder,data,{onChange,plugin=false}={}){
    const doc=holder.ownerDocument, win=doc.defaultView;
    const make=(tag,classes,label)=>{
      const n=doc.createElement(tag);
      if(classes)n.className=classes;
      if(label)n.textContent=label;
      return n;
    };
    const card=make('div','ab-widget'), tools=make('div','ab-controls'),msg=make('span','ab-label');
    const hasSource=typeof data.source==='string'&&data.source.length>0;
    const recorded=data.states?.length||0;
    const warn=String(data.warning||'').trim();
    const title=String(data.title||'图示').slice(0,120);
    const original=warn||(hasSource?'附交互源码，确认来源可信后运行':recorded?'可回放 '+recorded+' 个已记录状态':'');
    if(warn)msg.classList.add('ab-warn');
    msg.textContent=original;
    const button=(name,cb)=>{
      const b=make('button','ab-tool',name);b.type='button';b.addEventListener('click',cb);tools.append(b);return b;
    };
    let frame=make('iframe','ab-frame');
    frame.setAttribute('sandbox','allow-scripts');
    frame.title=title;frame.referrerPolicy='no-referrer';frame.loading='lazy';
    frame.style.height=Math.max(50,Math.min(1600,Number(data.height)||220))+'px';
    tools.append(msg);card.append(tools,frame);holder.replaceChildren(card);
    let running=false;
    const reload=()=>{
      if(frame.hasAttribute('src')||frame.hasAttribute('srcdoc')){
        const fresh=frame.cloneNode(false);
        fresh.removeAttribute('src');fresh.removeAttribute('srcdoc');fresh.loading='eager';
        frame.replaceWith(fresh);frame=fresh;
      }
      if(embedded)frame.srcdoc=embedded;
      
    };
    function theme(){
      const dark=doc.body.classList.contains('theme-dark')||doc.documentElement.dataset.theme==='dark';
      frame.contentWindow?.postMessage({channel:'answer-theme',dark},'*');
    }
    const observer=new win.MutationObserver(theme);
    observer.observe(plugin?doc.body:doc.documentElement,{attributes:true,attributeFilter:[plugin?'class':'data-theme']});
    const receive=e=>{
      if(e.source!==frame.contentWindow||e.data?.channel!=='answer-bridge-v1')return;
      if(e.data.kind==='ready'){
        theme();frame.contentWindow.postMessage({channel:'answer-show-v1',widget:data,run:running},'*');
      }else if(e.data.kind==='size'&&Number.isFinite(e.data.height)){
        frame.style.height=Math.max(30,Math.min(3000,e.data.height))+'px';
      }else if(e.data.kind==='state'&&Array.isArray(e.data.fields)){
        data.fields=e.data.fields.slice(0,100).map(x=>typeof x==='boolean'||Number.isFinite(x)?x:null);
        data.modified=true;
      }else if(e.data.kind==='issue'){
        msg.textContent='组件运行报错或需要外部资源';msg.classList.add('ab-warn');tools.hidden=false;
      }else if(e.data.kind==='unrecorded')msg.textContent='此操作没有记录，可返回原回答补录';
    };
    win.addEventListener('message',receive);
    if(hasSource){
      const toggle=button('运行交互',()=>{
        running=!running;toggle.textContent=running?'返回预览':'运行交互';
        msg.textContent=running?'隔离运行中':original;reload();
      });
      button('源码',()=>{
        const a=make('a');a.href=URL.createObjectURL(new Blob([data.source],{type:'text/plain'}));
        a.download='交互源码.html.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000);
      });
    }
    if(recorded)button('复位',()=>{msg.textContent=original;reload()});
    if(onChange&&(warn||recorded||hasSource)){
      button('补充 HTML',()=>{
        const f=make('input');f.type='file';f.accept='.htm,.html,.txt,.svg';
        f.onchange=async()=>{
          const file=f.files?.[0];if(!file)return;
          if(file.size>8*1024*1024){msg.textContent='源码文件超过 8 MB';return}
          const source=await file.text();
          if(!/<[a-z!]/i.test(source)){msg.textContent='需要完整的 HTML 文件';return}
          onChange({...data,source,warning:''});
        };
        f.click();
      });
    }
    if(!plugin&&original)button('放大',async()=>{
      if(doc.fullscreenElement===card)await doc.exitFullscreen();else await card.requestFullscreen().catch(()=>{});
    });
    if(!tools.children.length||(!original&&tools.children.length===1))tools.hidden=true;
    runtime.set(card,{data,warn});
    reload();
    return ()=>{observer.disconnect();win.removeEventListener('message',receive);frame.remove()};
  }
  return {mount};
})();

async function renderAnswerWidget(source, el, ctx) {
  const child = new MarkdownRenderChild(el);
  ctx.addChild(child);
  let released = false;
  let dispose;
  child.register(() => { released = true; if (dispose) dispose(); });
  try {
    const data = await AnswerCodec.decode(source.trim());
    if (!released) dispose = AnswerWidget.mount(el, data, {plugin: true});
  } catch (err) {
    el.textContent = '无法读取这张图，请重新完整复制回答。' + String(err?.message || '');
  }
}
/*
dompurify 3.5.1

                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.

*/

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

