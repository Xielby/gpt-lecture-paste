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
