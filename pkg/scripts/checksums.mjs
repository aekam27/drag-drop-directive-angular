import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const { name, version } = JSON.parse(readFileSync('projects/drag-drop-directive/package.json'));
const files = [`${name}-${version}.tgz`, 'drag-drop-demo.html'];
const checksums = files.map((file) => {
    const hash = createHash('sha256')
        .update(readFileSync('dist/' + file))
        .digest('hex');
    return hash + '  ' + file;
});
writeFileSync('dist/SHA256SUMS', checksums.join('\n') + '\n');
