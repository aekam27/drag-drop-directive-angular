import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { DDDirective } from './drag-drop.directive';

@Component({
    imports: [DDDirective],
    template: `<div
        dragDrop
        [dragDropDisabled]="disabled"
        (droppedFiles)="onDropped($event)"
    ></div>`,
})
class HostComponent {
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
        file: (_success: (f: File) => void, failure: (e: Error) => void) =>
            failure(new Error('nope')),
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
            readEntries: (_success: unknown, failure: (e: Error) => void) =>
                failure(new Error('nope')),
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
        directive = fixture.debugElement
            .query(By.directive(DDDirective))
            .injector.get(DDDirective);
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

            expect(fixture.componentInstance.droppedFileList.map((f) => f.name)).toEqual([
                'inner.txt',
            ]);
        });

        it('descends into nested directories', async () => {
            const deep = makeFile('deep.txt');
            const child = directoryEntry('child', [[fileEntry(deep)]]);
            const parent = directoryEntry('parent', [[child]]);

            await directive.onDrop(dropEvent({ entries: [parent] }));

            expect(fixture.componentInstance.droppedFileList.map((f) => f.name)).toEqual([
                'deep.txt',
            ]);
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
            spyOn(console, 'error');
            const good = makeFile('good.txt');

            await directive.onDrop(
                dropEvent({ entries: [unreadableFileEntry('bad.txt'), fileEntry(good)] })
            );

            expect(fixture.componentInstance.droppedFileList.map((f) => f.name)).toEqual([
                'good.txt',
            ]);
        });

        it('skips a directory that cannot be read and keeps the rest', async () => {
            spyOn(console, 'error');
            const good = makeFile('good.txt');

            await directive.onDrop(
                dropEvent({ entries: [unreadableDirectoryEntry('bad'), fileEntry(good)] })
            );

            expect(fixture.componentInstance.droppedFileList.map((f) => f.name)).toEqual([
                'good.txt',
            ]);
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
});
