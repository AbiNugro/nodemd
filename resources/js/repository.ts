import type { Workspace, PdfDocument, Item, Attachment } from './types';
import { supported } from './attachments';
import { markColors, ratings, states, types } from './types';
export const account = document.getElementById('app')!.dataset;
type Preferences = Record<string, unknown>;
export type Visit = { id: string; opened: number };
type Snapshot = {
    revision: number;
    data: Workspace | null;
    preferences: Preferences | null;
    visits?: Visit[];
};
let server: Snapshot;
let pending = Promise.resolve();
const collections = [
    'spaces',
    'categories',
    'tags',
    'notes',
    'edges',
    'cards',
    'sessions',
    'documents',
    'attachments',
] as const;

export class Conflict extends Error {}
async function request(patch?: string, path = '', options?: { method: 'POST'; signal: AbortSignal }) {
    const response = await fetch('/api/workspace' + path, {
        method: options?.method || (patch ? 'PATCH' : 'GET'),
        signal: options?.signal,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-CSRF-TOKEN': account.token!,
            'X-Account-Id': account.account!,
        },
        body: patch,
        keepalive: !options && !!patch && new Blob([patch]).size < 60000,
    });
    if ([401, 403, 419].includes(response.status))
        throw Error('Session changed. Export unsaved work before signing in again.');
    if (response.status === 409)
        throw new Conflict(
            'Another tab saved changes. Reload to review your drafts alongside the latest notes.',
        );
    if (response.status === 404) throw Error('This note or version is no longer available.');
    if (response.status === 413) throw Error('Upload too large. Try fewer or smaller files.');
    if (response.status === 422) throw Error((await response.json()).message);
    if (response.status === 429) throw Error('Too many requests. Try again in a minute.');
    if (!response.ok && options)
        throw Error('The AI service is unavailable. Check the model settings or use the local summary.');
    if (!response.ok) throw Error('Server unavailable. Retry or export your work.');
    return response.json();
}

// Compare against the last acknowledged version, never against a queued request.
async function sync(data: Workspace | null, preferences: Preferences, files: Map<string, string>) {
    const changes = {},
        remove = {};
    const activity: { id: string; opened: number; position: number }[] = [];
    if (data)
        for (const key of collections) {
            const before = new Map<string, string>();
            for (const item of server.data?.[key] || []) before.set(item.id, JSON.stringify(item));
            const changed = data[key].filter((item) => {
                const last = before.get(item.id);
                const different = last !== JSON.stringify(item);
                before.delete(item.id);
                if (different && last && key === 'notes' && 'opened' in item) {
                    const previous = JSON.parse(last);
                    previous.opened = item.opened;
                    previous.position = item.position;
                    if (JSON.stringify(previous) === JSON.stringify(item)) {
                        activity.push({ id: item.id, opened: item.opened, position: item.position ?? 0 });
                        return false;
                    }
                }
                return different;
            });
            if (key === 'documents' || key === 'attachments') {
                const saved = new Set(server.data?.[key].map((d) => d.id));
                for (const doc of changed as (PdfDocument | Attachment)[]) {
                    if (!saved.has(doc.id)) doc.file = files.get(doc.id);
                }
            }
            if (changed.length) changes[key] = changed;
            if (before.size) remove[key] = Array.from(before.keys());
        }
    const settings = Object.fromEntries(
        Object.entries(preferences).filter(
            ([key, value]) => JSON.stringify(value) !== JSON.stringify(server.preferences?.[key]),
        ),
    );
    if (!activity.length && ![changes, remove, settings].some((group) => Object.keys(group).length)) return;
    const result = await request(
        JSON.stringify({ revision: server.revision, changes, remove, activity, preferences: settings }),
    );
    for (const doc of data?.documents || []) delete doc.file;
    for (const item of data?.attachments || []) delete item.file;
    server = { revision: result.revision, data: data || server.data, preferences };
}
export const repository = {
    get revision() {
        return server.revision;
    },
    editedNotes(data: Workspace) {
        const saved = new Map(server.data?.notes.map((n) => [n.id, n]));
        return data.notes.filter((n) => {
            const original = saved.get(n.id);
            return !n.deleted && (!original || original.name !== n.name || original.body !== n.body);
        });
    },
    versions(note: string, version?: number) {
        return request(
            undefined,
            '/notes/' + encodeURIComponent(note) + '/versions' + (version ? '/' + version : ''),
        );
    },
    async load(): Promise<Snapshot> {
        server = await request();
        return structuredClone(server);
    },
    save(data: Workspace | null, preferences: Preferences) {
        const files = new Map<string, string>();
        const snapshot = JSON.parse(
            JSON.stringify({ data, preferences }, function (key, value) {
                if (key !== 'file') return value;
                files.set(this.id, value);
            }),
        );
        const task = pending.then(() => sync(snapshot.data, snapshot.preferences, files));
        pending = task.catch(() => {});
        return task;
    },
    async pdf(doc: PdfDocument): Promise<string> {
        return doc.file || (await request(undefined, '/documents/' + encodeURIComponent(doc.id))).file;
    },
    async attachment(item: Attachment): Promise<string> {
        return item.file || (await request(undefined, '/attachments/' + encodeURIComponent(item.id))).file;
    },
    async ask(source: string, question: string, signal: AbortSignal): Promise<string> {
        return (await request(JSON.stringify({ source, question }), '/assistant', { method: 'POST', signal }))
            .answer;
    },
    async backup(data: Workspace) {
        const snapshot = JSON.parse(JSON.stringify(data)) as Workspace;
        for (const doc of snapshot.documents) doc.file = await repository.pdf(doc);
        for (const item of snapshot.attachments) item.file = await repository.attachment(item);
        download('NodeMD.json', JSON.stringify(snapshot));
    },
    async browserBackup() {
        const { get } = await import('idb-keyval');
        const data = await get<Workspace>('nodemd-v1');
        if (!data) throw Error('No previous workspace found on this browser and address.');
        for (const n of data.notes)
            n.position = Math.round(Number(localStorage.getItem('reading-' + n.id)) || 0);
        return parseBackup(JSON.stringify(data));
    },
};
export function download(name: string, data: BlobPart) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data]));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function binary(data: string) {
    return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
}
export async function downloadAttachment(item: Attachment) {
    download(item.name, binary(await repository.attachment(item)).buffer);
}
async function downloadZip(filename: string, entries: Map<string, string | Uint8Array>) {
    const { zipSync, strToU8 } = await import('fflate');
    const files: Record<string, Uint8Array> = Object.create(null);
    for (const [path, body] of entries) files[path] = typeof body === 'string' ? strToU8(body) : body;
    download(filename + '.zip', zipSync(files).buffer as ArrayBuffer);
}

export function archive(notes: Workspace['notes']) {
    return downloadZip(
        'NodeMD',
        new Map(notes.map((n, i) => [i + 1 + '-' + n.name.replace(/[^\p{L}\d ._-]/gu, '_') + '.md', n.body])),
    );
}

function archiveName(name: string) {
    const safe = name.replace(/[<>:"/\\|?*\p{Cc}]/gu, '_').replace(/[. ]+$/, '') || '_';
    return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(safe) ? '_' + safe : safe;
}

export async function archiveFolder(
    root: Item | Set<string>,
    categories: Item[],
    notes: Workspace['notes'],
    attachments: Attachment[],
) {
    const entries = new Map<string, string | Uint8Array>();
    const used = new Set<string>();
    function uniquePath(parent: string, title: string, extension = '') {
        const base = parent + archiveName(title);
        let path = base + extension;
        for (let i = 2; used.has(path.toLowerCase()); i++) path = base + ' (' + i + ')' + extension;
        used.add(path.toLowerCase());
        return path;
    }

    const children = new Map<string, Item[]>();
    for (const folder of categories) {
        if (!children.has(folder.parent)) children.set(folder.parent, []);
        children.get(folder.parent).push(folder);
    }
    const paths = new Map<string, string>();
    function addFolder(folder: Item, parent: string) {
        const path = uniquePath(parent, folder.name) + '/';
        paths.set(folder.id, path);
        entries.set(path, '');
        for (const child of children.get(folder.id) || []) addFolder(child, path);
    }
    const selected = root instanceof Set ? root : new Set([root.id]);
    for (const folder of categories) if (selected.has(folder.id)) addFolder(folder, '');
    for (const note of notes) {
        const parent = selected.has(note.id) ? '' : paths.get(note.parent);
        if (parent !== undefined) entries.set(uniquePath(parent, note.name, '.' + (note.extension || 'md')), note.body);
    }
    for (const item of attachments) {
        const parent = selected.has(item.id) ? '' : paths.get(item.parent);
        if (parent === undefined) continue;
        const dot = item.name.lastIndexOf('.');
        entries.set(
            uniquePath(parent, item.name.slice(0, dot), item.name.slice(dot)),
            binary(await repository.attachment(item)),
        );
    }
    return downloadZip(root instanceof Set ? 'Selection' : archiveName(root.name), entries);
}

export function parseBackup(text: string): Workspace {
    const {
        spaces,
        notes,
        tags,
        edges,
        categories,
        cards = [],
        sessions = [],
        documents = [],
        attachments = [],
    } = JSON.parse(text) as Workspace;
    if (
        ![spaces, notes, tags, edges, categories, cards, sessions, documents, attachments].every(
            Array.isArray,
        )
    )
        throw Error();
    const ids = new Set<string>();
    for (const item of [
        ...spaces,
        ...notes,
        ...tags,
        ...categories,
        ...edges,
        ...cards,
        ...sessions,
        ...documents,
        ...attachments,
    ]) {
        if (typeof item.id !== 'string' || !/^[\w-]{1,80}$/.test(item.id) || ids.has(item.id)) throw Error();
        ids.add(item.id);
    }
    for (const i of [...spaces, ...notes, ...tags, ...categories]) {
        if (typeof i.name !== 'string' || typeof i.icon !== 'string' || !/^#[0-9a-f]{6}$/i.test(i.color))
            throw Error();
    }
    const folders = new Map(categories.map((c) => [c.id, c]));
    for (const i of [...notes, ...categories, ...attachments]) {
        if (!spaces.some((s) => s.id === i.space)) throw Error();
        const path = new Set<string>();
        let id = i.parent;
        while (id) {
            const parent = folders.get(id);
            if (path.has(id) || parent?.space !== i.space) throw Error();
            path.add(id);
            id = parent.parent;
        }
    }
    for (const n of notes)
        if (
            !Array.isArray(n.tags) ||
            n.tags.some((t) => typeof t !== 'string') ||
            typeof n.body !== 'string' ||
            (n.extension !== undefined &&
                (typeof n.extension !== 'string' || !/^(md|markdown)$/i.test(n.extension))) ||
            !states.includes(n.status)
        )
            throw Error();
    for (const e of edges) {
        const from = notes.find((n) => n.id === e.from),
            to = notes.find((n) => n.id === e.to);
        if (!from || !to || from.space !== to.space || from === to || !types.includes(e.type)) throw Error();
    }
    const count = (n: number, max = 2147483647) => Number.isInteger(n) && n >= 0 && n <= max;
    const time = (n: number) => count(n, 8640000000000000);
    const sources = new Set(notes.map((n) => n.id));
    for (const c of cards) {
        if (
            Object.keys(c).length !== 9 ||
            !sources.has(c.note_id) ||
            typeof c.front !== 'string' ||
            !c.front.trim() ||
            c.front.length > 2000 ||
            typeof c.back !== 'string' ||
            !c.back.trim() ||
            c.back.length > 32000 ||
            !time(c.due) ||
            !time(c.last_review) ||
            !count(c.reviews) ||
            !count(c.interval_days, 365) ||
            !['New', ...ratings].includes(c.rating)
        )
            throw Error();
    }
    for (const s of sessions) {
        if (
            Object.keys(s).length !== 10 ||
            !spaces.some((space) => space.id === s.space) ||
            !['Focus', 'Review'].includes(s.kind) ||
            !time(s.started) ||
            !time(s.ended) ||
            s.ended < s.started ||
            ![s.seconds, s.again, s.hard, s.good, s.easy].every((n) => count(n))
        )
            throw Error();
    }
    for (const doc of documents) {
        if (
            !sources.has(doc.note_id) ||
            typeof doc.filename !== 'string' ||
            !/\.pdf$/i.test(doc.filename) ||
            doc.filename.length > 255 ||
            !doc.file ||
            doc.file.length > 13981016 ||
            !Array.isArray(doc.annotations) ||
            doc.annotations.length > 1000
        )
            throw Error();
        const bytes = atob(doc.file);
        if (!bytes.startsWith('%PDF-') || !bytes.slice(-1024).includes('%%EOF') || bytes.length > 10485760)
            throw Error();
        for (const a of doc.annotations) {
            if (
                typeof a.id !== 'string' ||
                !/^[\w-]{1,80}$/.test(a.id) ||
                ids.has(a.id) ||
                !count(a.page, 1000000) ||
                !a.page ||
                !markColors.includes(a.color) ||
                typeof a.quote !== 'string' ||
                a.quote.length > 8000 ||
                typeof a.comment !== 'string' ||
                a.comment.length > 4000 ||
                !Array.isArray(a.rects) ||
                a.rects.length > 150 ||
                a.rects.some(
                    (r) =>
                        !Array.isArray(r) ||
                        r.length !== 4 ||
                        r.some((n) => !Number.isFinite(n) || n < 0 || n > 1),
                )
            )
                throw Error();
            ids.add(a.id);
        }
    }
    const paths = new Set<string>();
    for (const item of attachments) {
        const path = item.space + '/' + item.parent + '/' + item.name;
        if (
            typeof item.name !== 'string' ||
            !supported(item.name) ||
            typeof item.parent !== 'string' ||
            typeof item.file !== 'string' ||
            !item.file ||
            item.file.length > 13981016 ||
            atob(item.file).length > 10485760 ||
            paths.has(path)
        )
            throw Error();
        paths.add(path);
    }
    return { spaces, notes, tags, edges, categories, cards, sessions, documents, attachments };
}
