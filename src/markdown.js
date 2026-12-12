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
