import { blank, type Item } from './types';

export type ImportSource = File | FileSystemEntry;
export interface ImportEntry {
    path: string;
    file?: File;
}

const markdown = /\.(md|markdown)$/i;
const noteTitle = (file: File) => file.name.replace(markdown, '').trim();

// The browser only exposes the dragged entries during the drop event.
export function droppedSources(transfer: DataTransfer): ImportSource[] {
    const items = Array.from(transfer.items).filter((item) => item.kind === 'file');
    if (!items.length) return Array.from(transfer.files);
    return items.map((item) => item.webkitGetAsEntry?.() || item.getAsFile()).filter(Boolean);
}

export async function readSources(sources: ImportSource[]) {
    const entries: ImportEntry[] = [];
    let skipped = 0;
    async function visit(source: ImportSource, prefix = '') {
        const path = source instanceof File ? source.webkitRelativePath || source.name : prefix + source.name;
        if ('isDirectory' in source && source.isDirectory) {
            const reader = (source as FileSystemDirectoryEntry).createReader();
            let empty = true;
            while (true) {
                const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
                    reader.readEntries(resolve, reject),
                );
                if (!batch.length) break;
                empty = false;
                for (const child of batch) await visit(child, path + '/');
            }
            if (empty) entries.push({ path: path + '/' });
            return;
        }
        if (!markdown.test(source.name)) {
            skipped++;
            return;
        }
        const file =
            source instanceof File
                ? source
                : await new Promise<File>((resolve, reject) =>
                      (source as FileSystemFileEntry).file(resolve, reject),
                  );
        if (noteTitle(file)) entries.push({ path, file });
        else skipped++;
    }
    for (const source of sources) await visit(source);
    return { entries, skipped };
}

export function planImport(entries: ImportEntry[], categories: Item[], space: string, destination: string) {
    const folders = new Map(categories.map((c) => [c.parent + '/' + c.name, c.id]));
    const created: Item[] = [];
    const files: { file: File; parent: string; name: string }[] = [];
    for (const { path, file } of entries) {
        let parent = destination;
        for (const name of path.split('/').slice(0, -1)) {
            const key = parent + '/' + name;
            if (!folders.has(key)) {
                const folder = blank(name, undefined, undefined, space, parent);
                created.push(folder);
                folders.set(key, folder.id);
            }
            parent = folders.get(key);
        }
        if (file) files.push({ file, parent, name: noteTitle(file) });
    }
    return { created, files };
}
