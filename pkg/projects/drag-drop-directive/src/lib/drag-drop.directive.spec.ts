import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { DDDirective } from './drag-drop.directive';
import type { DroppedFile } from './drop-reader';

@Component({
    imports: [DDDirective],
    template: `<div
        dragDrop
        [idleBackgroundColor]="idle()"
        [dragDropDisabled]="disabled"
        (droppedFiles)="onDropped($event)"
    ></div>`,
})
class HostComponent {
    idle = input('rgba(247, 247, 247, 0.8)');
    disabled = false;
    droppedFileList: File[] = [];

    onDropped(files: File[]): void {
        this.droppedFileList.push(...files);
    }
}

/** Builds a File with predictable contents. */
function makeFile(name: string): File {
    return new File([`contents of ${name}`], name, { type: 'text/plain' });
}

/** A FileSystemFileEntry that resolves to `file`. */
function fileEntry(file: File): FileSystemFileEntry {
    return {
        isFile: true,
        isDirectory: false,
        name: file.name,
        fullPath: `/${file.name}`,
        filesystem: null as never,
        getParent: () => undefined,
        file: (success: (f: File) => void) => success(file),
    } as unknown as FileSystemFileEntry;
}

/** A file entry whose read always fails. */
function unreadableFileEntry(name: string): FileSystemFileEntry {
    return {
        isFile: true,
        isDirectory: false,
        name,
        file: (_success: (f: File) => void, failure: (e: Error) => void) => failure(new Error('nope')),
    } as unknown as FileSystemFileEntry;
}

/**
 * A FileSystemDirectoryEntry whose reader hands back `batches` in order and
 * then an empty array, mirroring how the real API signals the end.
 */
function directoryEntry(name: string, batches: FileSystemEntry[][]): FileSystemDirectoryEntry {
    let call = 0;
    return {
        isFile: false,
        isDirectory: true,
        name,
        createReader: () => ({
            readEntries: (success: (entries: FileSystemEntry[]) => void) => {
                success(batches[call] ?? []);
                call++;
            },
        }),
    } as unknown as FileSystemDirectoryEntry;
}

/** A directory whose reader always fails. */
function unreadableDirectoryEntry(name: string): FileSystemDirectoryEntry {
    return {
        isFile: false,
        isDirectory: true,
        name,
        createReader: () => ({
            readEntries: (_success: unknown, failure: (e: Error) => void) => failure(new Error('nope')),
        }),
    } as unknown as FileSystemDirectoryEntry;
}

/**
 * Builds a drop event carrying `entries` as DataTransferItems, plus `files` as
 * the flat DataTransfer.files list.
 */
function dropEvent(options: { entries?: FileSystemEntry[]; files?: File[] }): DragEvent {
    const entries = options.entries ?? [];
    const files = options.files ?? [];

    const items = entries.map((entry) => ({
        kind: 'file',
        webkitGetAsEntry: () => entry,
    }));

    return {
        preventDefault: () => undefined,
        stopPropagation: () => undefined,
        dataTransfer: {
            items: Object.assign(items, { length: items.length }),
            files: Object.assign([...files], { length: files.length }),
        },
    } as unknown as DragEvent;
}

describe('DDDirective', () => {
    let fixture: ComponentFixture<HostComponent>;
    let directive: DDDirective;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [HostComponent],
        }).compileComponents();

        fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        directive = fixture.debugElement.query(By.directive(DDDirective)).injector.get(DDDirective);
    });

    describe('host styling', () => {
        it('applies the idle background on creation', () => {
            const host = fixture.debugElement.query(By.css('div')).nativeElement;
            expect(host.style.backgroundColor).toBe('rgba(247, 247, 247, 0.8)');
        });

        it('switches to the active background on dragover', () => {
            const host = fixture.debugElement.query(By.css('div')).nativeElement;
            host.dispatchEvent(new DragEvent('dragover', { bubbles: true }));
            fixture.detectChanges();
            expect(host.style.backgroundColor).toBe('rgb(247, 247, 247)');
        });

        it('restores the idle background on dragleave', () => {
            const host = fixture.debugElement.query(By.css('div')).nativeElement;
            host.dispatchEvent(new DragEvent('dragover', { bubbles: true }));
            fixture.detectChanges();
            host.dispatchEvent(new DragEvent('dragleave', { bubbles: true }));
            fixture.detectChanges();
            expect(host.style.backgroundColor).toBe('rgba(247, 247, 247, 0.8)');
        });

        it('honours custom colours', () => {
            directive.idleBackgroundColor = 'rgb(1, 2, 3)';
            directive.activeBackgroundColor = 'rgb(4, 5, 6)';

            directive.onDragOver(new DragEvent('dragover'));
            expect(directive.backgroundColor).toBe('rgb(4, 5, 6)');

            directive.onDragLeave(new DragEvent('dragleave'));
            expect(directive.backgroundColor).toBe('rgb(1, 2, 3)');
        });
    });

    describe('plain files', () => {
        it('emits files dropped as entries', async () => {
            const a = makeFile('a.txt');
            const b = makeFile('b.txt');

            await directive.onDrop(dropEvent({ entries: [fileEntry(a), fileEntry(b)] }));

            expect(fixture.componentInstance.droppedFileList).toEqual([a, b]);
        });

        it('falls back to DataTransfer.files when the entry API is unavailable', async () => {
            const a = makeFile('a.txt');

            await directive.onDrop(dropEvent({ files: [a] }));

            expect(fixture.componentInstance.droppedFileList).toEqual([a]);
        });

        it('emits real File objects, not FileSystemEntry objects', async () => {
            const a = makeFile('a.txt');

            await directive.onDrop(dropEvent({ entries: [fileEntry(a)] }));

            const [emitted] = fixture.componentInstance.droppedFileList;
            expect(emitted instanceof File).toBe(true);
            expect(emitted.name).toBe('a.txt');
        });
    });

    describe('directories', () => {
        it('descends into a dropped directory', async () => {
            const inner = makeFile('inner.txt');
            const dir = directoryEntry('folder', [[fileEntry(inner)]]);

            await directive.onDrop(dropEvent({ entries: [dir] }));

            expect(fixture.componentInstance.droppedFileList.map((f) => f.name)).toEqual(['inner.txt']);
        });

        it('descends into nested directories', async () => {
            const deep = makeFile('deep.txt');
            const child = directoryEntry('child', [[fileEntry(deep)]]);
            const parent = directoryEntry('parent', [[child]]);

            await directive.onDrop(dropEvent({ entries: [parent] }));

            expect(fixture.componentInstance.droppedFileList.map((f) => f.name)).toEqual(['deep.txt']);
        });

        // A single readEntries call returns at most ~100 entries. Reading once
        // silently drops everything past the first batch.
        it('drains every batch a directory reader returns', async () => {
            const firstBatch = Array.from({ length: 100 }, (_, i) => fileEntry(makeFile(`f${i}.txt`)));
            const secondBatch = [fileEntry(makeFile('f100.txt'))];
            const dir = directoryEntry('big', [firstBatch, secondBatch]);

            await directive.onDrop(dropEvent({ entries: [dir] }));

            expect(fixture.componentInstance.droppedFileList.length).toBe(101);
            expect(fixture.componentInstance.droppedFileList[100].name).toBe('f100.txt');
        });

        it('mixes loose files and directory contents', async () => {
            const loose = makeFile('loose.txt');
            const inner = makeFile('inner.txt');
            const dir = directoryEntry('folder', [[fileEntry(inner)]]);

            await directive.onDrop(dropEvent({ entries: [fileEntry(loose), dir] }));

            expect(fixture.componentInstance.droppedFileList.map((f) => f.name)).toEqual([
                'loose.txt',
                'inner.txt',
            ]);
        });
    });

    describe('failures', () => {
        it('skips a file that cannot be read and keeps the rest', async () => {
            const good = makeFile('good.txt');

            await directive.onDrop(
                dropEvent({ entries: [unreadableFileEntry('bad.txt'), fileEntry(good)] })
            );

            expect(fixture.componentInstance.droppedFileList.map((f) => f.name)).toEqual(['good.txt']);
        });

        it('skips a directory that cannot be read and keeps the rest', async () => {
            const good = makeFile('good.txt');

            await directive.onDrop(
                dropEvent({ entries: [unreadableDirectoryEntry('bad'), fileEntry(good)] })
            );

            expect(fixture.componentInstance.droppedFileList.map((f) => f.name)).toEqual(['good.txt']);
        });

        it('emits nothing when the drop yields no files', async () => {
            await directive.onDrop(dropEvent({}));

            expect(fixture.componentInstance.droppedFileList).toEqual([]);
        });

        it('emits nothing when there is no dataTransfer', async () => {
            await directive.onDrop({
                preventDefault: () => undefined,
                stopPropagation: () => undefined,
                dataTransfer: null,
            } as unknown as DragEvent);

            expect(fixture.componentInstance.droppedFileList).toEqual([]);
        });
    });

    describe('disabled', () => {
        it('ignores drops', async () => {
            directive.dragDropDisabled = true;

            await directive.onDrop(dropEvent({ entries: [fileEntry(makeFile('a.txt'))] }));

            expect(fixture.componentInstance.droppedFileList).toEqual([]);
        });

        it('does not change the background on dragover', () => {
            directive.dragDropDisabled = true;

            directive.onDragOver(new DragEvent('dragover'));

            expect(directive.backgroundColor).toBe('rgba(247, 247, 247, 0.8)');
        });
    });

    describe('browser drop lifecycle', () => {
        it('keeps loose files when another item is a directory and captures items before awaiting', async () => {
            const loose = makeFile('loose.txt');
            const child = makeFile('child.txt');
            const folder = directoryEntry('folder', [[fileEntry(child)]]);
            let readable = true;
            const event = dropEvent({ files: [makeFile('folder'), loose] });
            Object.defineProperty(event.dataTransfer!, 'items', {
                value: [
                    { kind: 'string' },
                    { kind: 'file', webkitGetAsEntry: () => folder },
                    {
                        kind: 'file',
                        webkitGetAsEntry: () => null,
                        getAsFile: () => (readable ? loose : null),
                    },
                ],
            });

            const done = directive.onDrop(event);
            readable = false;
            await done;
            expect(fixture.componentInstance.droppedFileList).toEqual([child, loose]);
        });

        it('uses the corresponding FileList slot when a file item lacks both accessors', async () => {
            const a = makeFile('a.txt');
            const b = makeFile('b.txt');
            const event = dropEvent({ files: [a, b] });
            Object.defineProperty(event.dataTransfer!, 'items', {
                value: [{ kind: 'file', webkitGetAsEntry: () => fileEntry(a) }, { kind: 'file' }],
            });
            await directive.onDrop(event);
            expect(fixture.componentInstance.droppedFileList).toEqual([a, b]);
        });

        it('continues after an entry accessor throws', async () => {
            const good = makeFile('good.txt');
            const event = dropEvent({});
            Object.defineProperty(event.dataTransfer!, 'items', {
                value: [
                    {
                        kind: 'file',
                        webkitGetAsEntry: () => {
                            throw new Error('denied');
                        },
                    },
                    { kind: 'file', getAsFile: () => good },
                ],
            });
            await directive.onDrop(event);
            expect(fixture.componentInstance.droppedFileList).toEqual([good]);
        });

        it('uses a custom idle color before the first drag', () => {
            fixture.componentRef.setInput('idle', 'transparent');
            fixture.detectChanges();
            const host = fixture.debugElement.query(By.css('div')).nativeElement;
            expect(host.style.backgroundColor).toBe('transparent');
        });

        it('keeps the highlight when the pointer crosses a child', () => {
            const host: HTMLElement = fixture.nativeElement.querySelector('div');
            const child = host.appendChild(document.createElement('span'));
            host.dispatchEvent(new DragEvent('dragover'));
            host.dispatchEvent(new DragEvent('dragleave', { relatedTarget: child }));
            expect(directive.backgroundColor).toBe(directive.activeBackgroundColor);
        });

        it('cancels a pending drop even if re-enabled before the reader finishes', async () => {
            const pending = directive.onDrop(dropEvent({ entries: [fileEntry(makeFile('a.txt'))] }));
            directive.dragDropDisabled = true;
            directive.dragDropDisabled = false;
            await pending;
            expect(fixture.componentInstance.droppedFileList).toEqual([]);
        });
    });

    describe('paths and partial failures', () => {
        it('distinguishes same-named files by their paths and keeps both outputs aligned', async () => {
            const a = makeFile('report.pdf');
            const b = makeFile('report.pdf');
            const root = directoryEntry('Root', [
                [directoryEntry('One', [[fileEntry(a)]])],
                [directoryEntry('Two', [[fileEntry(b)]])],
            ]);
            const events: DroppedFile[][] = [];
            directive.droppedEntries.subscribe((items) => events.push(items));
            await directive.onDrop(dropEvent({ entries: [root] }));
            expect(events.length).toBe(1);
            expect(events[0].map((item) => item.relativePath)).toEqual([
                'Root/One/report.pdf',
                'Root/Two/report.pdf',
            ]);
            expect(events[0][0].file).toBe(a);
            expect(events[0][1].file).toBe(b);
            expect(fixture.componentInstance.droppedFileList).toEqual([a, b]);
        });

        it('keeps a directory path supplied on a plain file', async () => {
            const file = makeFile('note.txt');
            Object.defineProperty(file, 'webkitRelativePath', { value: 'folder/note.txt' });
            const entries = spyOn(directive.droppedEntries, 'emit');
            await directive.onDrop(dropEvent({ files: [file] }));
            expect(entries).toHaveBeenCalledOnceWith([{ file, relativePath: 'folder/note.txt' }]);
        });

        it('reports partial errors once without swallowing readable siblings', async () => {
            const good = makeFile('readable.txt');
            const errors = spyOn(directive.dropErrors, 'emit');
            const root = directoryEntry('root', [
                [unreadableFileEntry('first'), fileEntry(good), unreadableDirectoryEntry('last')],
            ]);
            await directive.onDrop(dropEvent({ entries: [root] }));
            expect(errors).toHaveBeenCalledOnceWith([
                { relativePath: 'root/first', reason: 'file' },
                { relativePath: 'root/last', reason: 'directory' },
            ]);
            expect(fixture.componentInstance.droppedFileList).toEqual([good]);
        });

        it('handles synchronous file and reader exceptions', async () => {
            const bad = fileEntry(makeFile('bad.txt'));
            bad.file = () => {
                throw new Error('denied');
            };
            const dir = directoryEntry('broken', []);
            dir.createReader = () => {
                throw new Error('unavailable');
            };
            const errors = spyOn(directive.dropErrors, 'emit');
            const entries = spyOn(directive.droppedEntries, 'emit');
            const files = spyOn(directive.droppedFiles, 'emit');
            await directive.onDrop(dropEvent({ entries: [bad, dir] }));
            expect(errors).toHaveBeenCalledOnceWith([
                { relativePath: 'bad.txt', reason: 'file' },
                { relativePath: 'broken', reason: 'directory' },
            ]);
            expect(entries).not.toHaveBeenCalled();
            expect(files).not.toHaveBeenCalled();
        });

        it('preserves earlier batches after a late read failure', async () => {
            const file = makeFile('safe.txt');
            const dir = directoryEntry('folder', []);
            let calls = 0;
            dir.createReader = () => ({
                readEntries: (success) => {
                    if (++calls > 1) throw new Error('reader closed');
                    success([fileEntry(file)]);
                },
            });
            const errors = spyOn(directive.dropErrors, 'emit');
            await directive.onDrop(dropEvent({ entries: [dir] }));
            expect(errors).toHaveBeenCalledOnceWith([{ relativePath: 'folder', reason: 'directory' }]);
            expect(fixture.componentInstance.droppedFileList).toEqual([file]);
        });

        it('reports a non-terminating directory reader instead of looping indefinitely', async () => {
            const dir = directoryEntry('loop', []);
            const item = fileEntry(makeFile('repeat'));
            dir.createReader = () => ({ readEntries: (success) => success([item]) });
            const errors = spyOn(directive.dropErrors, 'emit');
            await directive.onDrop(dropEvent({ entries: [dir] }));
            expect(errors).toHaveBeenCalledOnceWith([{ relativePath: 'loop', reason: 'batch-limit' }]);
        });

        it('does not replace an empty folder with its FileList placeholder', async () => {
            const entries = spyOn(directive.droppedEntries, 'emit');
            const errors = spyOn(directive.dropErrors, 'emit');
            await directive.onDrop(
                dropEvent({
                    entries: [directoryEntry('empty', [])],
                    files: [makeFile('empty')],
                })
            );
            expect(entries).not.toHaveBeenCalled();
            expect(errors).not.toHaveBeenCalled();
            expect(fixture.componentInstance.droppedFileList).toEqual([]);
        });

        it('does not guess paths when the item and file counts disagree', async () => {
            const good = makeFile('ok.txt');
            const event = dropEvent({ files: [good] });
            Object.defineProperty(event.dataTransfer!, 'items', {
                value: [
                    { kind: 'file', webkitGetAsEntry: () => fileEntry(good) },
                    {
                        kind: 'file',
                        getAsFile: () => {
                            throw new Error('denied');
                        },
                    },
                ],
            });
            const errors = spyOn(directive.dropErrors, 'emit');
            await directive.onDrop(event);
            expect(errors).toHaveBeenCalledOnceWith([{ relativePath: '', reason: 'item' }]);
            expect(fixture.componentInstance.droppedFileList).toEqual([good]);
        });

        it('keeps two overlapping drops separate', async () => {
            const slow = fileEntry(makeFile('slow'));
            let finish!: FileCallback;
            slow.file = (callback) => {
                finish = callback;
            };
            const first = directive.onDrop(dropEvent({ entries: [slow] }));
            const fast = makeFile('fast');
            await directive.onDrop(dropEvent({ files: [fast] }));
            const late = makeFile('slow');
            finish(late);
            await first;
            expect(fixture.componentInstance.droppedFileList).toEqual([fast, late]);
        });

        it('discards all outputs after host destruction', async () => {
            const entries = spyOn(directive.droppedEntries, 'emit');
            const files = spyOn(directive.droppedFiles, 'emit');
            const errors = spyOn(directive.dropErrors, 'emit');
            const pending = directive.onDrop(
                dropEvent({
                    entries: [fileEntry(makeFile('first')), unreadableFileEntry('second')],
                })
            );
            fixture.destroy();
            await pending;
            expect(entries).not.toHaveBeenCalled();
            expect(files).not.toHaveBeenCalled();
            expect(errors).not.toHaveBeenCalled();
        });

        it('returns to idle immediately when disabled during a drag', () => {
            directive.onDragOver(new DragEvent('dragover'));
            directive.dragDropDisabled = true;
            expect(directive.backgroundColor).toBe(directive.idleBackgroundColor);
        });
    });

    describe('file system handles', () => {
        function fromItems(items: object[]): DragEvent {
            const event = dropEvent({});
            Object.defineProperty(event.dataTransfer!, 'items', {
                value: items.map((item) => ({ kind: 'file', ...item })),
            });
            return event;
        }

        function handle(file: File) {
            return { kind: 'file', name: file.name, getFile: async () => file };
        }

        it('requests every handle during the drop event and traverses nested directories', async () => {
            const inner = makeFile('inner.txt');
            const loose = makeFile('loose.txt');
            const folder = {
                kind: 'directory',
                name: 'folder',
                async *values() {
                    yield handle(inner);
                },
            };
            const getLoose = jasmine.createSpy().and.resolveTo(handle(loose));
            const event = fromItems([
                { getAsFileSystemHandle: async () => folder },
                { getAsFileSystemHandle: getLoose },
            ]);
            const output = spyOn(directive.droppedEntries, 'emit');
            const done = directive.onDrop(event);
            expect(getLoose).toHaveBeenCalledTimes(1);
            await done;
            expect(output).toHaveBeenCalledOnceWith([
                { relativePath: 'folder/inner.txt', file: inner },
                { relativePath: 'loose.txt', file: loose },
            ]);
        });

        it('falls back to the saved entry or file on rejected, missing or throwing handles', async () => {
            const a = makeFile('a.txt');
            const b = makeFile('b.txt');
            const c = makeFile('c.txt');
            const errors = spyOn(directive.dropErrors, 'emit');
            await directive.onDrop(
                fromItems([
                    {
                        getAsFileSystemHandle: async () => {
                            throw new Error('denied');
                        },
                        webkitGetAsEntry: () => fileEntry(a),
                    },
                    { getAsFileSystemHandle: async () => null, getAsFile: () => b },
                    {
                        getAsFileSystemHandle: () => {
                            throw new Error('unavailable');
                        },
                        getAsFile: () => c,
                    },
                ])
            );
            expect(fixture.componentInstance.droppedFileList).toEqual([a, b, c]);
            expect(errors).not.toHaveBeenCalled();
        });

        it('uses a captured entry if a handle cannot start reading', async () => {
            const file = makeFile('fallback.txt');
            const bad = {
                ...handle(file),
                getFile: async () => {
                    throw new Error('blocked');
                },
            };
            await directive.onDrop(
                fromItems([
                    {
                        getAsFileSystemHandle: async () => bad,
                        webkitGetAsEntry: () => fileEntry(file),
                    },
                ])
            );
            expect(fixture.componentInstance.droppedFileList).toEqual([file]);
        });

        it('does not restart a failed folder after emitting its first child', async () => {
            const file = makeFile('once.txt');
            const folder = {
                kind: 'directory',
                name: 'folder',
                async *values() {
                    yield handle(file);
                    throw new Error('closed');
                },
            };
            const errors = spyOn(directive.dropErrors, 'emit');
            await directive.onDrop(
                fromItems([
                    {
                        getAsFileSystemHandle: async () => folder,
                        webkitGetAsEntry: () => directoryEntry('folder', [[fileEntry(file)]]),
                    },
                ])
            );
            expect(errors).toHaveBeenCalledOnceWith([{ relativePath: 'folder', reason: 'directory' }]);
            expect(fixture.componentInstance.droppedFileList).toEqual([file]);
        });

        it('stops before reading files if disabled while resolving a handle', async () => {
            const getFile = jasmine.createSpy().and.resolveTo(makeFile('late'));
            const pending = directive.onDrop(
                fromItems([
                    {
                        getAsFileSystemHandle: async () => ({ kind: 'file', name: 'late', getFile }),
                    },
                ])
            );
            directive.dragDropDisabled = true;
            await pending;
            expect(getFile).not.toHaveBeenCalled();
        });
    });
});
