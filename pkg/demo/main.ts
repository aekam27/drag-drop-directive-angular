import { Component, computed, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { DDDirective, type DropError, type DroppedFile } from 'drag-drop-directive';

@Component({
    selector: 'drop-demo',
    imports: [DDDirective],
    templateUrl: './demo.html',
    styleUrl: './demo.css',
})
class DropDemo {
    readonly files = signal<DroppedFile[]>([]);
    readonly errors = signal<DropError[]>([]);
    readonly enabled = signal(true);
    readonly total = computed(() => this.size(this.files().reduce((n, item) => n + item.file.size, 0)));

    add(entries: DroppedFile[]): void {
        this.errors.set([]);
        this.files.update((rows) => [...rows, ...entries]);
    }

    choose(input: HTMLInputElement): void {
        const files = Array.from(input.files ?? []);
        if (files.length && this.enabled()) {
            this.add(
                files.map((file) => ({ file, relativePath: file.webkitRelativePath || file.name }))
            );
        }
        input.value = '';
    }

    sample(zone: HTMLElement): void {
        const dataTransfer = new DataTransfer();
        for (const [name, text] of [
            ['Field notes.txt', 'Visit the garden before sunrise.'],
            ['Colors.csv', 'color,hex\nviolet,#5848bd\norange,#ff944e'],
            ['Readme.md', '# Sample files\n\nThese files were generated in your browser.'],
        ]) {
            dataTransfer.items.add(new File([text], name, { type: 'text/plain' }));
        }
        zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
    }

    remove(index: number): void {
        this.files.update((rows) => rows.filter((_, i) => i !== index));
    }

    clear(): void {
        this.files.set([]);
        this.errors.set([]);
    }

    size(bytes: number): string {
        if (bytes < 1024) return bytes + ' B';
        const power = Math.min(4, Math.floor(Math.log(bytes) / Math.log(1024)));
        return (bytes / 1024 ** power).toFixed(1) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][power];
    }
}

bootstrapApplication(DropDemo).catch((error) => console.error(error));
