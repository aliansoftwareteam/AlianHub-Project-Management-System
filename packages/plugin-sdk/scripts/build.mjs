import { readFile, writeFile } from 'node:fs/promises';

const SOURCE = new URL('../src/client.js', import.meta.url);
const TARGET = new URL('../dist/alianhub.js', import.meta.url);
const EXPORT = /^export (?=(?:async )?(?:function|class|const) (\w+))/gm;

const readText = async (url) => (await readFile(url, 'utf8')).replace(/\r\n/g, '\n');

const source = await readText(SOURCE);
const names = [...source.matchAll(EXPORT)].map((match) => match[1]);
const body = source.replace(EXPORT, '');
if (!names.length || /^(?:import|export)\b/m.test(body)) {
    throw new Error('src/client.js must have no imports and export with "export function", "export class" or "export const" only.');
}

const built = `/* @alianhub/plugin-sdk for a plain <script>. Generated from src/client.js by scripts/build.mjs. Do not edit. */
var AlianHub = (function () {
'use strict';

${body.trimEnd()}

return { ${names.join(', ')} };
}());
`;

if (!process.argv.includes('--check')) {
    await writeFile(TARGET, built);
} else if (await readText(TARGET).catch(() => '') !== built) {
    console.error('dist/alianhub.js is out of date. Run "npm run build" in packages/plugin-sdk.');
    process.exitCode = 1;
}
