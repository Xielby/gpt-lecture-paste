import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const runtime = await readFile(new URL('../main.js', import.meta.url), 'utf8');
const api = { module: {}, require: () => ({ Plugin: class {} }) };
runInNewContext(runtime, api);
const { pasteContent, normalizeMarkdown, complementPair, prepareInsertion, canInsertAt, clipboardFormats } = api;

test('native plain text restores rows, subscripts and literal sets', () => {
  const raw = '\\\\[ T\\_{i}=\\begin{pmatrix}4\\\\\\2\\end{pmatrix}, \\\\{0,1\\\\} \\\\]';
  assert.equal(normalizeMarkdown(raw), '$$\nT_{i}=\\begin{pmatrix}4\\\\2\\end{pmatrix}, \\{0,1\\}\n$$');
  const literal = '$\\text{file\\_name} + T_1$';
  assert.equal(normalizeMarkdown(literal), literal);
});

test('complement plots require two opposite memberships for the same vectors', () => {
  const copied = '**情况一：**\\(a\\in b^{\\perp}\\)\n\n\\(b^Ha=0\\)\n\n**情况二：**\\(a\\notin b^\\perp\\)\n\n\\(b^Ha\\ne0\\)';
  const converted = pasteContent({ plain: copied });
  assert.match(converted, /^\x60{3}gpt-flow/);
  const columns = converted.split('\n||\n');
  assert.equal(complementPair(columns)[0].inPlane, true);
  assert.equal(complementPair(columns)[1].inPlane, false);
  assert.equal(complementPair([columns[0], columns[0]]), null);
  assert.equal(complementPair([columns[0], columns[1].replace('b^','c^')]), null);
  assert.equal(normalizeMarkdown(converted), converted);
  assert.equal(prepareInsertion(converted, 'intro', 5), '\n'+converted+'\n');
});

test('plain Markdown, clipboard.readText and Markdown flavor give the same chain', async () => {
  const text = '**知识链二：向量**\n\n\\(x\\)\\(y\\)\n\n**下一步**\n\n\\(z\\)\n\n这里是普通正文。';
  const plain = await clipboardFormats({ read: async () => { throw Error('Unavailable'); }, readText: async () => text });
  const converted = pasteContent(plain);
  assert.equal(pasteContent({ markdown: text, plain: 'fallback' }), converted);
  assert.match(converted, /\$x\$\n\n↓\n\n\$y\$/);
  assert.match(converted, /\x60{3}\n\n这里是普通正文。$/);
});

test('ordinary prose, code, YAML, tables and unpaired cases stay intact', () => {
  const code = '\x60\x60\x60js\nlet input = "\\(z\\)";\n\x60\x60\x60';
  const examples = ['---\ntitle: "\\(t\\)"\n---\n'+code, '一般笔记', '情况一：$x$\n\n一段话。', '价格 $10 到 $20', '\x60\\(x\\)\x60', '| A | B |\n|---|---|\n| $a$ | $b$ |'];
  for (const text of examples) {
    assert.equal(normalizeMarkdown(text), text);
    assert.equal(pasteContent({plain:text}), null);
  }
  assert.equal(canInsertAt(code, 12, 12), false);
  assert.equal(canInsertAt('$$\nx+y\n$$', 4, 4), false);
});

test('Answer Bridge content bypasses subject-specific transformations and preserves encoded widgets', () => {
  const raw='<!-- single-answer:v1 -->\n\n## Test\n\n$z$\n\n\x60\x60\x60gpt-widget\nv1\nYWJj\n\x60\x60\x60\n';
  const result=pasteContent({plain:raw,html:'<div class="grid">ignored</div>'});
  assert.equal(result,raw.split('\n\n').slice(1).join('\n\n'));
  assert.equal(prepareInsertion(result,'',0),result);
});
