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
