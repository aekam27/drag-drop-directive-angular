# drag-drop-directive

Turn an Angular element into a file and folder drop zone. Get a flat list of browser `File` objects, keep their relative paths when you need them, and report any files the browser could not read. The directive does not upload files.

[Download the offline demo](https://github.com/aekam27/drag-drop-directive-angular/releases/download/v1.1.0/drag-drop-demo.html) · [GitHub release](https://github.com/aekam27/drag-drop-directive-angular/releases/tag/v1.1.0) · [Changelog](https://github.com/aekam27/drag-drop-directive-angular/blob/main/CHANGELOG.md)

## Install 1.1.0

Use the GitHub release tarball with Angular 20 or newer. The example and packaged declarations are tested with Angular 20, 21 and 22.

```sh
npm install https://github.com/aekam27/drag-drop-directive-angular/releases/download/v1.1.0/drag-drop-directive-1.1.0.tgz
```

For an offline install, download the tarball first and run `npm install ./drag-drop-directive-1.1.0.tgz` in your Angular project. Use the GitHub asset for this version. A bare `npm install drag-drop-directive` selects the published npm registry version.

## Basic use

Import `DDDirective` and listen for `droppedFiles`. Use a file input alongside the drop zone so people can choose files with a keyboard or touch screen.

```ts
import { Component } from '@angular/core';
import { DDDirective } from 'drag-drop-directive';

@Component({
    selector: 'app-files',
    standalone: true,
    imports: [DDDirective],
    template: `
        <section dragDrop (droppedFiles)="files = $event">
            <label>
                Drop files or folders here, or choose files
                <input #picker type="file" multiple (change)="choose(picker)">
            </label>
        </section>
        <p aria-live="polite">{{ files.length }} files selected</p>
    `,
})
export class FilesComponent {
    files: File[] = [];

    choose(picker: HTMLInputElement): void {
        this.files = Array.from(picker.files ?? []);
        picker.value = '';
    }
}
```

For NgModule applications, put `DDDirective` in the module’s `imports` array. When upgrading from the original Angular 17 release, remove the directive from `declarations`.

## Paths and errors

Two files named `report.pdf` can have different paths, such as `Records/2025/report.pdf` and `Records/2026/report.pdf`. Listen for `droppedEntries` to keep them distinct.

```html
<div dragDrop
     idleBackgroundColor="transparent"
     activeBackgroundColor="#e6e1ff"
     [dragDropDisabled]="uploading"
     (droppedEntries)="add($event)"
     (dropErrors)="showErrors($event)">
    Drop files or folders here
</div>
```

| Output | Event value | When it fires |
| --- | --- | --- |
| `droppedFiles` | `File[]` | Once per drop containing readable files. Includes files inside nested folders. |
| `droppedEntries` | `DroppedFile[]` | The same files in the same order, each with `file` and `relativePath`. |
| `dropErrors` | `DropError[]` | Once when items were skipped or directories were incomplete, including drops with no readable files. |

`DroppedFile` and `DropError` are exported types. Each error has a `relativePath`, empty when the browser supplied no name, and a `reason` of `item`, `file`, `directory` or `batch-limit`. Both success outputs describe the same drop, so choose one for adding files to a queue. Use paths as display labels. Validate names, contents and destination paths independently in your upload service.

| Input | Default | Behavior |
| --- | --- | --- |
| `idleBackgroundColor` | `rgba(247, 247, 247, 0.8)` | Initial and resting background. |
| `activeBackgroundColor` | `rgb(247, 247, 247)` | Background during a drag. |
| `dragDropDisabled` | `false` | Stops accepting files, clears the highlight and cancels outstanding reads. A bare attribute enables the disabled state. |

## Browser behavior

The directive captures all items during the drop event. It prefers `getAsFileSystemHandle()`, falls back to `webkitGetAsEntry()` and uses plain files where necessary. Folder support depends on the browser exposing directory handles or entries. Legacy readers are drained in batches with a safety limit of 1,000 batches per directory. Files read before a failure are retained.

Results follow the order supplied by the browser. Separate drops can finish at different times. Empty folders produce no files. Destroying the host or disabling it before a read completes cancels the pending output.

Save the demo HTML and open it locally in a modern browser. You can try generated sample files, drop a folder, compare paths or pause the drop zone. If your browser restricts folder drops on local HTML, use **Choose folder**. All examples run on your device.

## License

MIT

## Development

Use Node 24.15 or newer in the 24.x line, or Node 22.22.3 or newer in the 22.x line, with Chrome installed. Run the following from the repo root. Set `CHROME_BIN` to the Chrome executable if your installation uses a custom location.

```sh
cd pkg
npm ci
npm audit
npm run build:release
npm run test:ci
npm run test:demo
for target in 20 21 22 ts7; do npm run test:consumer -- "$target"; done
(cd dist && shasum -a 256 -c SHA256SUMS)
```

The build creates the installable archive, self-contained demo and checksums in `pkg/dist`. Browser tests use generated files in a temporary directory. The consumer checks install the tarball into fresh projects outside this workspace and require access to the npm registry.

The library build uses TypeScript 6.0 because [Angular 22 requires a version below 6.1](https://angular.dev/reference/versions). The `ts7` target checks public declarations separately. It does not compile Angular templates with TypeScript 7.
