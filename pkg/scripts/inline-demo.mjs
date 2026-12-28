// Make the production Angular example usable offline, including from file://.
import { readFileSync, writeFileSync } from 'node:fs';

const read = (file) => readFileSync('dist/demo/' + file, 'utf8');
const html = read('browser/index.html');
const script = read('browser/main.js').replace(/<\/script/gi, '<\\/script');
const licenses = read('3rdpartylicenses.txt').replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const reference = '<script src="main.js" type="module"></script>';
if (!html.includes(reference)) throw new Error('Expected a single Angular entry point');
const demo = html.replace(
    reference,
    () =>
        `<script type="module">${script}</script><pre hidden id="third-party-licenses">${licenses}</pre>`
);
writeFileSync('dist/drag-drop-demo.html', demo);
