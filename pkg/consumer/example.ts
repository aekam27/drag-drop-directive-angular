import { Component, NgModule } from '@angular/core';
import { DDDirective, type DropError, type DroppedFile } from 'drag-drop-directive';

@Component({
    standalone: true,
    imports: [DDDirective],
    template: `<div
        dragDrop
        [dragDropDisabled]="disabled"
        idleBackgroundColor="transparent"
        activeBackgroundColor="#efefef"
        (droppedFiles)="files = $event"
        (droppedEntries)="paths = $event"
        (dropErrors)="errors = $event"
    ></div>`,
})
export class ConsumerComponent {
    disabled = false;
    files: File[] = [];
    paths: DroppedFile[] = [];
    errors: DropError[] = [];
}

@Component({
    standalone: false,
    template: `<div dragDrop dragDropDisabled (droppedFiles)="files = $event"></div>`,
})
class ModuleConsumer {
    files: File[] = [];
}

@NgModule({ imports: [DDDirective], declarations: [ModuleConsumer] })
export class ConsumerModule {}

export function labels(entries: DroppedFile[], errors: DropError[]): string[] {
    return [...entries.map((e) => e.relativePath), ...errors.map((e) => e.reason)];
}
