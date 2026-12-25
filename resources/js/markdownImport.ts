import { blank, type Item } from './types';
import { supported } from './attachments';

export type ImportSource = File | FileSystemEntry;
export interface ImportEntry {
    path: string;
    file?: File;
}

const markdown = /\.(md|markdown)$/i;
const noteTitle = (file: File) => file.name.replace(markdown, '').trim();

export class ImportError extends Error {}

async function readZip(file: File) {
    const { unzipSync } = await import('fflate');
    const limit = 32 * 1024 * 1024;
    const sizes = new Map<string, number>();
    const entries: ImportEntry[] = [];
    let total = 0,
        skipped = 0;
    const tooLarge = () =>
        new ImportError('Choose a ZIP with at most 2,000 entries and 32 MB before and after extraction.');
    if (file.size > limit) throw tooLarge();
    try {
        const contents = unzipSync(new Uint8Array(await file.arrayBuffer()), {
            filter({ name, originalSize, size, compression }) {
                total += originalSize;
                if (sizes.size >= 2000 || total > limit) throw tooLarge();
                const parts = name.replace(/\/$/, '').split('/');
                if (
                    sizes.has(name) ||
                    parts.length > 100 ||
                    /[\\:\p{Cc}]/u.test(name) ||
                    parts.some((part) => !part.trim() || part === '.' || part === '..' || part.length > 255)
                ) {
                    throw new ImportError('The ZIP contains an invalid or duplicate path.');
                }
                if (!compression && size !== originalSize) throw new Error();
                sizes.set(name, originalSize);
                if (parts.includes('__MACOSX') || parts.at(-1).startsWith('._')) return false;
                if (name.endsWith('/') || markdown.test(name) || supported(parts.at(-1))) return true;
                skipped++;
                return false;
            },
        });
        const parents = new Set<string>();
        for (const path of Object.keys(contents)) {
            const parts = path.replace(/\/$/, '').split('/');
            parts.pop();
            if (parts.length) parents.add(parts.join('/') + '/');
        }
        for (const [path, bytes] of Object.entries(contents)) {
            if (bytes.length !== sizes.get(path)) throw new Error();
            if (path.endsWith('/')) {
                if (!parents.has(path)) entries.push({ path });
                continue;
            }
            const entry = new File([bytes as Uint8Array<ArrayBuffer>], path.split('/').pop());
            if (noteTitle(entry)) entries.push({ path, file: entry });
            else skipped++;
        }
        return { entries, skipped };
    } catch (error) {
        if (error instanceof ImportError) throw error;
        throw new ImportError('Could not read ZIP. Choose a valid, unencrypted archive.');
    }
}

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
        const archive = !path.includes('/') && /\.zip$/i.test(path);
        if (!archive && !markdown.test(source.name) && !supported(source.name)) {
            skipped++;
            return;
        }
        const file =
            source instanceof File
                ? source
                : await new Promise<File>((resolve, reject) =>
                      (source as FileSystemFileEntry).file(resolve, reject),
                  );
        if (archive) {
            const result = await readZip(file);
            entries.push(...result.entries);
            skipped += result.skipped;
        } else if (noteTitle(file)) entries.push({ path, file });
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
