import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const modules = ['markdown', 'profiles', 'lesson', 'layouts', 'rich', 'render', 'geometry', 'html-figure', 'answer-widget', 'main'];
const sources = await Promise.all(
  modules.map(name => readFile(new URL('src/' + name + '.js', root), 'utf8'))
);
const license = (await readFile(new URL('LICENSE', root), 'utf8')).trimEnd();
const notice = '/*!\n' + license.split('\n').map(line => ' * ' + line).join('\n') + '\n */\n';
await writeFile(new URL('main.js', root), notice + '"use strict";\n' + sources.join('\n'), 'utf8');
