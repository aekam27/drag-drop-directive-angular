import {
    booleanAttribute,
    Directive,
    EventEmitter,
    HostBinding,
    HostListener,
    Input,
    OnDestroy,
    Output,
} from '@angular/core';

import { DropError, DroppedFile, readDrop } from './drop-reader';

/** Turns a host element into a file and folder drop zone. */
@Directive({
    selector: '[dragDrop]',
    standalone: true,
})
export class DDDirective implements OnDestroy {
    /** Emits one flat list per drop that contains readable files. */
    @Output() droppedFiles = new EventEmitter<File[]>();

    /** The same files in the same order, with relative paths. */
    @Output() droppedEntries = new EventEmitter<DroppedFile[]>();

    /** Reports skipped items, even when no files could be read. */
    @Output() dropErrors = new EventEmitter<DropError[]>();

    @Input() idleBackgroundColor = 'rgba(247, 247, 247, 0.8)';
    @Input() activeBackgroundColor = 'rgb(247, 247, 247)';

    private active = false;
    private disabled = false;
    private generation = 0;

    @Input({ transform: booleanAttribute })
    set dragDropDisabled(value: boolean) {
        this.disabled = value;
        if (value) {
            this.active = false;
            this.generation++;
        }
    }

    get dragDropDisabled(): boolean {
        return this.disabled;
    }

    @HostBinding('style.backgroundColor')
    get backgroundColor(): string {
        return this.active ? this.activeBackgroundColor : this.idleBackgroundColor;
    }

    @HostListener('dragover', ['$event'])
    onDragOver(evt: DragEvent): void {
        evt.preventDefault();
        evt.stopPropagation();
        this.active = !this.disabled;
    }

    @HostListener('dragleave', ['$event'])
    onDragLeave(evt: DragEvent): void {
        evt.preventDefault();
        evt.stopPropagation();
        if (
            evt.currentTarget instanceof Node &&
            evt.relatedTarget instanceof Node &&
            evt.currentTarget.contains(evt.relatedTarget)
        ) {
            return;
        }
        this.active = false;
    }

    @HostListener('drop', ['$event'])
    async onDrop(evt: DragEvent): Promise<void> {
        // Prevent navigation even when a drop is disabled.
        evt.preventDefault();
        evt.stopPropagation();
        this.active = false;
        if (this.disabled || !evt.dataTransfer) return;

        // Disabling or destroying the host cancels pending reads. Independent
        // drops on an enabled host still complete separately.
        const generation = this.generation;
        const cancelled = () => generation !== this.generation;
        const { entries, errors } = await readDrop(evt.dataTransfer, cancelled);
        if (cancelled()) return;

        if (entries.length) {
            this.droppedFiles.emit(entries.map((entry) => entry.file));
            this.droppedEntries.emit(entries);
        }
        if (errors.length) this.dropErrors.emit(errors);
    }

    ngOnDestroy(): void {
        this.generation++;
    }
}
