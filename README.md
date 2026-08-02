# drag-drop-directive

[![CI](https://github.com/aekam27/drag-drop-directive-angular/actions/workflows/ci.yml/badge.svg)](https://github.com/aekam27/drag-drop-directive-angular/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/drag-drop-directive.svg)](https://www.npmjs.com/package/drag-drop-directive)

An Angular directive that turns any element into a drop zone for file uploads —
including whole directories, flattened into a list of files.

## Requirements

Angular 20 or newer. The directive is standalone, so it works with both
standalone components and NgModule-based applications.

## Installation

```bash
npm install drag-drop-directive
```

Import it where you use it:

```ts
import { DDDirective } from 'drag-drop-directive';

@Component({
    selector: 'app-example',
    imports: [DDDirective],
    template: `<div dragDrop (droppedFiles)="handleDroppedFiles($event)"></div>`,
})
export class ExampleComponent {
    handleDroppedFiles(files: File[]): void {
        console.log(files);
    }
}
```

In an NgModule application, add it to `imports` rather than `declarations`:

```ts
@NgModule({
    imports: [DDDirective],
})
export class YourModule {}
```

## Usage

Add the `dragDrop` attribute to any element and listen for `droppedFiles`:

```html
<div dragDrop (droppedFiles)="handleDroppedFiles($event)">
    Drop files or folders here
</div>
```

Drop a folder and you get every file inside it, at any depth, as a flat
`File[]`. Files that cannot be read are skipped rather than failing the whole
drop.

## API

### Outputs

| Output | Type | Description |
| --- | --- | --- |
| `droppedFiles` | `EventEmitter<File[]>` | Emits the dropped files, directories flattened. Not emitted when a drop yields no readable files. |

### Inputs

| Input | Type | Default | Description |
| --- | --- | --- | --- |
| `idleBackgroundColor` | `string` | `rgba(247, 247, 247, 0.8)` | Host background while idle. |
| `activeBackgroundColor` | `string` | `rgb(247, 247, 247)` | Host background while a drag is over the zone. |
| `dragDropDisabled` | `boolean` | `false` | Ignore drags entirely. |

```html
<div
    dragDrop
    idleBackgroundColor="transparent"
    activeBackgroundColor="#eef6ff"
    [dragDropDisabled]="uploading"
    (droppedFiles)="handleDroppedFiles($event)"
></div>
```

## How directory reading works

Directories are only reachable through `DataTransferItem.webkitGetAsEntry()`.
`DataTransfer.files` is a flat list of `File` objects that carries no way to
look inside a folder. The directive reads from `dataTransfer.items` when the
entry API is available and falls back to the flat list otherwise, so a drop
still works in browsers without it — just without directory support.

Directory readers return entries in bounded batches and signal the end with an
empty batch, so the directive drains the reader in a loop instead of reading
once.

## Development

```bash
cd pkg
npm install
npm run build
npm test
```

## License

MIT
