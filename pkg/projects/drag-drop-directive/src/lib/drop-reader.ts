/** A readable file and its path relative to the drop, including the top-level folder. */
export interface DroppedFile {
    file: File;
    relativePath: string;
}

/** One skipped item or incomplete directory. Paths are empty for unidentified items. */
export interface DropError {
    relativePath: string;
    reason: 'item' | 'file' | 'directory' | 'batch-limit';
}

const MAX_DIRECTORY_BATCHES = 1000;

interface HandleItem extends DataTransferItem {
    getAsFileSystemHandle?(): Promise<FileSystemHandle | null>;
}

interface Source {
    handle?: Promise<FileSystemHandle | null>;
    entry?: FileSystemEntry;
    file?: File;
}

function tryRead<T>(read: () => T | undefined | null): T | undefined {
    try {
        return read() ?? undefined;
    } catch {
        // Some browsers throw instead of returning null for unavailable items.
        return undefined;
    }
}

/** Capture all three representations before the browser clears the drag store. */
function snapshot(transfer: DataTransfer): Source[] {
    const files = Array.from(transfer.files ?? []);
    const items: HandleItem[] = Array.from(transfer.items ?? []).filter((item) => item.kind === 'file');
    const sources = items.map((item, index) => ({
        // Attach the rejection handler now, even if we are reading an earlier folder.
        handle: tryRead(() => item.getAsFileSystemHandle?.())?.catch(() => null),
        entry: tryRead(() => item.webkitGetAsEntry?.()),
        file:
            tryRead(() => item.getAsFile?.()) ??
            (items.length === files.length ? files[index] : undefined),
    }));
    if (files.length && !sources.some((s) => s.handle || s.entry || s.file)) {
        return files.map((file) => ({ file }));
    }
    return sources;
}

type Node = FileSystemEntry | FileSystemHandle;

function kindOf(node: Node): 'directory' | 'file' | 'item' {
    if ('kind' in node) return node.kind;
    return node.isDirectory ? 'directory' : node.isFile ? 'file' : 'item';
}

function getFile(node: Node): Promise<File> {
    if ('kind' in node) return (node as FileSystemFileHandle).getFile();
    return new Promise((resolve, reject) => (node as FileSystemFileEntry).file(resolve, reject));
}

export async function readDrop(transfer: DataTransfer, cancelled: () => boolean) {
    const entries: DroppedFile[] = [];
    const errors: DropError[] = [];

    async function visit(node: Node, relativePath: string, fallback?: FileSystemEntry): Promise<void> {
        const kind = kindOf(node);
        let started = false;
        try {
            if (kind === 'file') {
                entries.push({ file: await getFile(node), relativePath });
                return;
            }
            if (kind !== 'directory') {
                errors.push({ relativePath, reason: 'item' });
                return;
            }
            if ('kind' in node) {
                for await (const child of (node as FileSystemDirectoryHandle).values()) {
                    if (cancelled()) return;
                    started = true;
                    await visit(child, `${relativePath}/${child.name}`);
                }
                return;
            }

            const reader = (node as FileSystemDirectoryEntry).createReader();
            for (let batch = 0; batch < MAX_DIRECTORY_BATCHES; batch++) {
                if (cancelled()) return;
                const children = await new Promise<FileSystemEntry[]>((resolve, reject) =>
                    reader.readEntries(resolve, reject)
                );
                if (!children.length) return;
                for (const child of children) {
                    if (cancelled()) return;
                    await visit(child, `${relativePath}/${child.name}`);
                }
            }
            errors.push({ relativePath, reason: 'batch-limit' });
        } catch {
            // Retrying a partially read directory would duplicate its earlier children.
            if (fallback && !started && !cancelled()) {
                await visit(fallback, relativePath);
            } else {
                errors.push({ relativePath, reason: kind });
            }
        }
    }

    for (const { handle, entry, file } of snapshot(transfer)) {
        if (cancelled()) break;
        const resolved = handle && (await handle);
        if (cancelled()) break;
        if (resolved) {
            await visit(resolved, resolved.name, entry);
        } else if (entry) {
            await visit(entry, entry.name);
        } else if (file) {
            entries.push({ file, relativePath: file.webkitRelativePath || file.name });
        } else {
            errors.push({ relativePath: '', reason: 'item' });
        }
    }
    return { entries, errors };
}
