import {
    Directive,
    EventEmitter,
    HostBinding,
    HostListener,
    Input,
    Output,
} from '@angular/core';

/** Default host background, shown when nothing is being dragged over. */
const DEFAULT_IDLE_BACKGROUND = 'rgba(247, 247, 247, 0.8)';

/** Default host background while a drag is over the drop zone. */
const DEFAULT_ACTIVE_BACKGROUND = 'rgb(247, 247, 247)';

/**
 * A directory reader hands back at most a hundred entries per call, so reading
 * is capped to keep a misbehaving implementation from spinning forever.
 */
const MAX_DIRECTORY_BATCHES = 1000;

/**
 * Enables drag-and-drop file uploads on the host element, including whole
 * directories.
 *
 * ```html
 * <div dragDrop (droppedFiles)="onFiles($event)"></div>
 * ```
 */
@Directive({
    selector: '[dragDrop]',
})
export class DDDirective {
    /** Emits the files that were dropped, with directories flattened. */
    @Output() droppedFiles = new EventEmitter<File[]>();

    /** Host background while idle. */
    @Input() idleBackgroundColor = DEFAULT_IDLE_BACKGROUND;

    /** Host background while a drag is over the drop zone. */
    @Input() activeBackgroundColor = DEFAULT_ACTIVE_BACKGROUND;

    /** When true, drags are ignored and no event is emitted. */
    @Input() dragDropDisabled = false;

    @HostBinding('style.backgroundColor') backgroundColor = DEFAULT_IDLE_BACKGROUND;

    @HostListener('dragover', ['$event']) onDragOver(evt: DragEvent): void {
        evt.preventDefault();
        evt.stopPropagation();
        if (this.dragDropDisabled) {
            return;
        }
        this.backgroundColor = this.activeBackgroundColor;
    }

    @HostListener('dragleave', ['$event']) onDragLeave(evt: DragEvent): void {
        evt.preventDefault();
        evt.stopPropagation();
        this.backgroundColor = this.idleBackgroundColor;
    }

    @HostListener('drop', ['$event']) async onDrop(evt: DragEvent): Promise<void> {
        evt.preventDefault();
        evt.stopPropagation();
        this.backgroundColor = this.idleBackgroundColor;

        if (this.dragDropDisabled || !evt.dataTransfer) {
            return;
        }

        const files = await this.collectFiles(evt.dataTransfer);
        if (files.length > 0) {
            this.droppedFiles.emit(files);
        }
    }

    /**
     * Collects every dropped file, descending into directories.
     *
     * Directories are only visible through `DataTransferItem.webkitGetAsEntry`.
     * `DataTransfer.files` is a flat list of `File` objects with no such method,
     * so reading directories from it is not possible — a dropped folder simply
     * arrives as an unusable entry. Items are used when available, and the flat
     * list is the fallback for browsers or synthetic events without the entry
     * API.
     */
    private async collectFiles(dataTransfer: DataTransfer): Promise<File[]> {
        const entries = this.topLevelEntries(dataTransfer);
        if (entries.length === 0) {
            return Array.from(dataTransfer.files ?? []);
        }

        const collected: File[] = [];
        for (const entry of entries) {
            await this.collectEntry(entry, collected);
        }
        return collected;
    }

    private topLevelEntries(dataTransfer: DataTransfer): FileSystemEntry[] {
        const items = dataTransfer.items;
        if (!items) {
            return [];
        }

        const entries: FileSystemEntry[] = [];
        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (item.kind !== 'file') {
                continue;
            }
            const entry = item.webkitGetAsEntry?.();
            if (entry) {
                entries.push(entry);
            }
        }
        return entries;
    }

    private async collectEntry(entry: FileSystemEntry, out: File[]): Promise<void> {
        if (entry.isFile) {
            const file = await this.readFile(entry as FileSystemFileEntry);
            if (file) {
                out.push(file);
            }
            return;
        }

        if (entry.isDirectory) {
            const children = await this.readDirectory(entry as FileSystemDirectoryEntry);
            for (const child of children) {
                await this.collectEntry(child, out);
            }
        }
    }

    /** Resolves a file entry to the actual File, or null if it cannot be read. */
    private readFile(entry: FileSystemFileEntry): Promise<File | null> {
        return new Promise((resolve) => {
            entry.file(
                (file) => resolve(file),
                () => {
                    console.error(`dragDrop: could not read file ${entry.name}`);
                    resolve(null);
                }
            );
        });
    }

    /**
     * Reads every child of a directory.
     *
     * `readEntries` returns a bounded batch — a hundred entries in Chrome — and
     * signals the end with an empty one, so it has to be drained in a loop. A
     * single call silently truncates any directory larger than that batch.
     */
    private async readDirectory(entry: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
        const reader = entry.createReader();
        const all: FileSystemEntry[] = [];

        for (let batch = 0; batch < MAX_DIRECTORY_BATCHES; batch++) {
            const entries = await new Promise<FileSystemEntry[]>((resolve) => {
                reader.readEntries(
                    (results) => resolve(results),
                    () => {
                        console.error(`dragDrop: could not read directory ${entry.name}`);
                        resolve([]);
                    }
                );
            });

            if (entries.length === 0) {
                break;
            }
            all.push(...entries);
        }

        return all;
    }
}
