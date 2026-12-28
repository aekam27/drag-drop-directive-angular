# Changelog

## 1.1.0 · December 28, 2026

### Added

- The optional `droppedEntries` output pairs each `File` with its relative path. Existing `droppedFiles` listeners continue receiving a flat `File[]`.
- The optional `dropErrors` output identifies skipped files and incomplete folders without logging filenames to the console.
- A downloadable Angular demo runs offline with local files. It includes keyboard-accessible pickers, sample files and a switch to pause drops.

### Fixed

- Mixed folder and file drops no longer lose items when only some items support entry access. The directive captures each item before awaiting reads.
- File system handles support local HTML in Chrome. When handles are unavailable, the directive can still read legacy directory batches and plain files.
- Earlier batches survive a reader failure. Disabling or destroying a zone cancels pending reads. Crossing a child element keeps the highlight active, and custom idle colors apply from the first render.

### Development

- Rebuilt the lockfile and upgraded to Angular 22.3, zone.js 0.16.4 and GitHub Actions v7. The Angular CLI library builder replaces ng-packagr.
- The build uses TypeScript 6.0.3 per [Angular’s compatibility table](https://angular.dev/reference/versions). The TypeScript 7.0.2 check covers public declarations only.
- CI tests 39 cases in Chrome, exercises a 128-file drop with both browser APIs, audits workspace dependencies and compiles fresh Angular 20, 21 and 22 consumers from the tarball.

## 1.0.0

### Breaking

- **Angular 20 or newer is required** (peer range `>=20.0.0`, developed against
  22). Every Angular version up to and including 19.2.25 is covered by open
  security advisories with no patch on those lines.
- **`DDDirective` is standalone.** Add it to a component's or module's
  `imports` array. It can no longer go in `declarations`.

### Fixed

- **Dropping a directory never worked.** `onDrop` iterated
  `DataTransfer.files`, whose entries are `File` objects. `webkitGetAsEntry` —
  the only way to see inside a folder — exists on `DataTransferItem`, not on
  `File`, so the traversal branch was unreachable in a real browser and a
  dropped folder came through as a single unusable entry. The directive now
  reads `dataTransfer.items`, and falls back to the flat list where the entry
  API is unavailable.
- **`droppedFiles` emitted `FileSystemFileEntry` objects, not `File` objects**,
  despite being typed and documented as `EventEmitter<File[]>`. File entries are
  now resolved to real `File` objects via `entry.file()`.
- **Directories larger than one batch were silently truncated.**
  `FileSystemDirectoryReader.readEntries` returns a bounded batch — a hundred
  entries in Chrome — and must be called until it returns an empty one. It was
  called once, so only the first hundred entries of a large folder came through.
- A directory whose reader failed left `directoryFiles` unassigned and carried
  on; failures now skip that entry and leave the rest of the drop intact.

### Added

- `idleBackgroundColor`, `activeBackgroundColor` and `dragDropDisabled` inputs.
  The host background was previously hardcoded and always applied.
- GitHub Actions CI running build, tests and a production dependency audit.
- Dependabot configuration for npm and GitHub Actions.
- A committed `package-lock.json`, so installs are reproducible and CI can use
  `npm ci`.

### Changed

- Test suite rewritten: 17 tests covering directory descent, nested
  directories, batch draining, the flat-list fallback, read failures, the
  disabled state and host styling. The previous suite passed only because it
  monkey-patched `webkitGetAsEntry` onto `File` objects, which is what hid the
  directory bug.
- Workspace renamed from `pkg` to `drag-drop-directive-workspace`.
- `moduleResolution` moved off the deprecated `node10` to `module: "preserve"`,
  required by TypeScript 6.

### Security

- `@angular/core`, `@angular/common` and `@angular/compiler` 17.2 → 22.1,
  clearing all 16 open advisories. `npm audit --omit=dev` reports no known
  vulnerabilities.
- Three moderate advisories remain in `@angular/cli`'s bundled
  `@modelcontextprotocol/sdk`. They are dev-only, affect a CLI feature this
  project never invokes, and the only "fix" npm offers is downgrading the CLI
  below the Angular version in use. Waiting on an upstream release.
