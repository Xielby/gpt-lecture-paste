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
