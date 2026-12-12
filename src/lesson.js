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
