import assert from 'node:assert/strict';
import '@angular/compiler';
import { DDDirective } from 'drag-drop-directive';

const directive = new DDDirective();
const file = new File(['contents'], 'sample.txt');
let result;
directive.droppedEntries.subscribe((entries) => (result = entries));
await directive.onDrop({
    preventDefault() {},
    stopPropagation() {},
    dataTransfer: { files: [file] },
});
assert.deepEqual(result, [{ file, relativePath: file.name }]);
assert.equal(await result[0].file.text(), 'contents');
