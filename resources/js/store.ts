import { reactive, computed, watch, ref } from 'vue';
import { createRouter, createWebHashHistory } from 'vue-router';
import { nav, blank, uid, type Note, type Item, type Workspace } from './types';
import {
    account,
    repository,
    download,
    downloadAttachment,
    archiveFolder,
    Conflict,
    type Visit,
} from './repository';
import type { Attachment } from './types';
import { checkpoint, readDrafts, draftError, protectedLocally } from './drafts';
import { linkDestinations, outgoingLinks } from './links';
export const router = createRouter({
    history: createWebHashHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }],
});
export const emptyWorkspace = (): Workspace => ({
    notes: [],
    spaces: [],
    categories: [],
    tags: [],
    edges: [],
    cards: [],
    sessions: [],
    documents: [],
    attachments: [],
});
export const db = reactive(emptyWorkspace());
export const visits = ref<Visit[]>([]);
export const prefs = reactive({
    name: '',
    space: '',
    defaultSpace: '',
    startup: 'Home',
    last: '',
    restore: true,
    theme: 'Light',
    width: 256,
    hidden: false,
    density: 'Comfortable',
    font: 'Inter Variable',
    size: 14,
    accent: '#5954e8',
    reduce: false,
    mode: 'Read',
    autosave: true,
    hideToolbar: false,
    hideGuide: false,
    visitedGraph: false,
    numbers: true,
    wrap: true,
    tab: 2,
    editorSize: 15,
    spell: false,
    sync: true,
    reading: 17,
    readingFont: 'Inter Variable',
    content: 780,
    spacing: 1.8,
    progress: true,
    toc: false,
    layout: 'Force-directed',
    labels: true,
    groups: false,
    color: 'Category',
    nodeSize: 22,
    lines: true,
    tabs: [] as string[],
    pins: [] as string[],
    expanded: [] as string[],
    recent: [] as string[],
    view: 'List',
    fileSort: 'Original',
    fileOrder: [] as string[],
});
export const ui = reactive({
    page: 'Home',
    id: '',
    drawer: false,
    focus: false,
    dialog: '',
    payload: null as any,
    menu: null as any,
    toast: '',
    undo: null as any,
    saved: 'Saved',
    error: '',
    conflict: false,
    mode: 'Read',
    panel: '',
    setting: 'General',
    local: '',
    mobile: innerWidth < 768,
    tablet: innerWidth < 1024,
    drag: '',
    draggedFiles: [] as (Item | Attachment)[],
});
const scheme = matchMedia('(prefers-color-scheme:dark)'),
    system = ref(scheme.matches);
scheme.onchange = (e) => (system.value = e.matches);
export const dark = computed(() => prefs.theme === 'Dark' || (prefs.theme === 'System' && system.value));
export const theme = () => (prefs.theme = dark.value ? 'Light' : 'Dark');
export const sidebar = () => (ui.tablet ? (ui.drawer = !ui.drawer) : (prefs.hidden = !prefs.hidden));
export const space = computed(() => db.spaces.find((s) => s.id === prefs.space) || db.spaces[0]);
export const cats = computed(() => db.categories.filter((c) => !c.deleted && c.space === prefs.space));
export const notes = computed(() => db.notes.filter((n) => !n.deleted && n.space === prefs.space));
export const recent = computed(() => notes.value.filter((n) => n.opened).sort((a, b) => b.opened - a.opened));
export const favs = computed(() => notes.value.filter((n) => n.favorite));
export const find = (id: string) => db.notes.find((n) => n.id === id && !n.deleted);
export const cat = (id: string) => db.categories.find((c) => c.id === id);
export const current = computed(() => (ui.page === 'Note' ? find(ui.id) : undefined));
export const path = (id: string) => {
    const a: Item[] = [];
    let c = cat(id);
    while (c && !a.includes(c)) {
        a.unshift(c);
        c = cat(c.parent);
    }
    return a;
};
export const categoryPath = (id: string) =>
    path(id)
        .map((c) => c.name)
        .join(' / ');
export const within = (n: Pick<Item, 'parent'>, id: string) => !id || path(n.parent).some((c) => c.id === id);
export function localPath(source: Note, url: string) {
    if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(url)) return;
    let parts: string[];
    try {
        parts = url.split(/[?#]/, 1)[0].split('/').map(decodeURIComponent);
    } catch {
        return;
    }
    const name = parts.pop();
    if (!name || name.includes('/') || name.includes('\\')) return;
    let parent = url.startsWith('/') ? '' : source.parent;
    for (const segment of parts) {
        if (!segment || segment === '.') continue;
        if (segment === '..') {
            if (!parent) return;
            parent = cat(parent)?.parent;
        } else {
            parent = db.categories.find(
                (c) => !c.deleted && c.space === source.space && c.parent === parent && c.name === segment,
            )?.id;
        }
        if (parent === undefined) return;
    }
    return { parent, name };
}
export function localAttachment(source: Note, url: string) {
    const target = localPath(source, url);
    return (
        target &&
        db.attachments.find(
            (a) => a.space === source.space && a.parent === target.parent && a.name === target.name,
        )
    );
}
export async function getAttachment(item: Attachment) {
    try {
        await downloadAttachment(item);
    } catch {
        notify('Unable to download attachment. Reconnect and retry.');
    }
}
export const toggle = (arr: string[], id: string) =>
    arr.includes(id) ? arr.splice(arr.indexOf(id), 1) : arr.push(id);
export const age = (t: number) => {
    const m = Math.max(0, Math.floor((Date.now() - t) / 60000));
    return m < 1
        ? 'Just now'
        : m < 60
          ? m + 'm ago'
          : m < 1440
            ? Math.floor(m / 60) + 'h ago'
            : m < 2880
              ? 'Yesterday'
              : Math.floor(m / 1440) + 'd ago';
};
export const summary = (n: Note) =>
    n.body
        .split('\n')
        .find((l) => /^[\p{L}*[]/u.test(l))
        ?.replace(/[*_\[\]]/g, '')
        ?.slice(0, 160) || 'Empty note';
export const words = (n: Note) => n.body.match(/\S+/g)?.length || 0;
export const minutes = (n: Note) => Math.max(1, Math.ceil(words(n) / 200)) + ' min read';
export const status = (n: Note, s: string) => {
    n.status = s;
    n.updated = Date.now();
    afterSave('Status changed to ' + s);
};
let timer,
    debounce,
    revision = 0;
export function notify(msg: string, undo?: () => void) {
    ui.toast = msg;
    ui.undo = undo;
    clearTimeout(timer);
    timer = setTimeout(() => (ui.toast = ''), 3500);
}
let dataDirty = false,
    leaving = false;
let confirmation = '';
export function afterSave(message: string) {
    confirmation = message;
}
async function flush(includeData: boolean) {
    clearTimeout(debounce);
    if (ui.conflict) return false;
    if (!navigator.onLine) {
        ui.saved = protectedLocally.value ? 'Saved locally' : 'Unsaved';
        ui.error = 'Offline. Reconnect to sync changes.';
        return false;
    }
    const r = ++revision;
    ui.saved = 'Saving…';
    try {
        await repository.save(includeData ? db : null, prefs);
        if (includeData) checkpoint(db);
        if (r === revision) {
            if (includeData) dataDirty = false;
            ui.saved = dataDirty ? 'Unsaved' : 'Saved';
            ui.error = '';
            if (includeData && confirmation) {
                notify(confirmation);
                confirmation = '';
            }
        }
        return true;
    } catch (error) {
        if (error instanceof Conflict) ui.conflict = true;
        ui.saved = protectedLocally.value ? 'Saved locally' : 'Save failed';
        ui.error = error instanceof Error ? error.message : 'Unable to save. Retry or export your workspace.';
        return false;
    }
}
export const save = () => flush(true);
export async function exportFolder(folder: Item | Set<string>) {
    try {
        await archiveFolder(folder, cats.value, notes.value, db.attachments);
    } catch {
        notify('Could not export this folder. Try a smaller subfolder or retry.');
    }
}
export async function exportWorkspace() {
    try {
        await repository.backup(db);
    } catch {
        notify('Could not download all files. Reconnect and retry the export.');
    }
}
export const reload = () => location.reload();
export async function signOut(discard = false) {
    if (!discard && !(await save())) return;
    leaving = true;
    document.querySelector<HTMLFormElement>('#logout')!.submit();
}
function schedule(changed: boolean) {
    if (leaving) return;
    dataDirty ||= changed;
    if (changed) checkpoint(db);
    revision++;
    ui.saved = protectedLocally.value && (ui.conflict || !navigator.onLine) ? 'Saved locally' : 'Unsaved';
    clearTimeout(debounce);
    if (!changed || prefs.autosave || !navigator.onLine)
        debounce = setTimeout(() => flush(prefs.autosave), 400);
}
export async function init() {
    const stored = await repository.load();
    Object.assign(prefs, stored.preferences || {}, { name: account.name! });
    if (stored.data) Object.assign(db, stored.data);
    visits.value = stored.visits ?? [];
    readDrafts(db);
    if (
        !prefs.restore &&
        performance
            .getEntriesByType('navigation')
            .some((e) => (e as PerformanceNavigationTiming).type === 'reload')
    )
        router.options.history.replace('/' + prefs.startup);
    if (!prefs.restore) {
        prefs.tabs = [];
        prefs.space = prefs.defaultSpace;
    }
    prefs.space = space.value?.id ?? '';
    if (!db.spaces.some((s) => s.id === prefs.defaultSpace)) prefs.defaultSpace = prefs.space;
    watch(prefs, () => schedule(false));
    watch(db, () => schedule(true));
    window.addEventListener('online', () => {
        if (!leaving && ui.error) void flush(prefs.autosave);
    });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && !leaving && ui.saved === 'Unsaved') void flush(prefs.autosave);
    });
    window.addEventListener('pagehide', () => {
        if (!leaving && ui.saved === 'Unsaved') void flush(prefs.autosave);
    });
    window.addEventListener('pageshow', (event) => {
        if (event.persisted) location.reload();
    });
    window.addEventListener('beforeunload', (e) => {
        if (
            !leaving &&
            (draftError.value || (dataDirty && !protectedLocally.value && (ui.error || !prefs.autosave)))
        ) {
            e.preventDefault();
            e.returnValue = true;
        }
    });
    router.afterEach((route) => {
        const [page, id = ''] = route.path
            .slice(1)
            .split('/')
            .map((s) => {
                try {
                    return decodeURIComponent(s);
                } catch {
                    return '';
                }
            });
        if (
            page &&
            ![...Object.keys(nav), 'Category', 'Tag', 'Manage Spaces', 'Settings', 'Note'].includes(page)
        ) {
            router.replace('/Home');
            return;
        }
        if (!page) {
            router.replace(space.value ? (prefs.restore && prefs.last) || '/' + prefs.startup : '/Home');
            return;
        }
        if (!space.value && !['Home', 'Settings'].includes(page)) {
            router.replace('/Home');
            return;
        }
        Object.assign(ui, {
            page,
            id,
            drawer: false,
            menu: null,
            dialog: '',
            focus: false,
            panel: '',
            mode: prefs.mode === 'Split' && ui.mobile ? 'Edit' : prefs.mode,
        });
        prefs.last = route.fullPath;
        if (page === 'Graph View') prefs.visitedGraph = true;
        const n = current.value;
        if (n) {
            prefs.space = n.space;
            if (n.opened) visits.value.push({ id: n.id, opened: n.opened });
            n.opened = Date.now();
            if (!prefs.tabs.includes(id)) prefs.tabs.push(id);
            if (prefs.toc) ui.panel = 'Outline';
            for (const c of path(n.parent)) if (!prefs.expanded.includes(c.id)) prefs.expanded.push(c.id);
        }
        if (page === 'Category' && cat(id)) prefs.space = cat(id).space;
        if (page === 'Files' && id) {
            const folder = cat(id);
            if (!folder || folder.deleted) return void router.replace('/Files');
            prefs.space = folder.space;
            for (const c of path(id)) if (!prefs.expanded.includes(c.id)) prefs.expanded.push(c.id);
        }
        if (page === 'PDFs' && id) {
            const source = find(db.documents.find((doc) => doc.id === id)?.note_id);
            if (source) prefs.space = source.space;
        }
        document.title = (n?.name || page) + ' · NodeMD';
    });
}
export function go(page: string, id = '') {
    ui.dialog = '';
    ui.menu = null;
    ui.drawer = false;
    router.push('/' + page + (id ? '/' + id : ''));
}
export function openNote(n: Note, e?: MouseEvent, fragment = '') {
    if (e?.ctrlKey || e?.metaKey) {
        if (!prefs.tabs.includes(n.id)) prefs.tabs.push(n.id);
        notify('Tab opened');
        return;
    }
    if (fragment) router.push({ path: '/Note/' + n.id, hash: '#' + fragment });
    else go('Note', n.id);
}
export function switchSpace(id: string) {
    prefs.space = id;
    ui.local = '';
    go('Home');
}
export function modal(name: string, payload: any = null) {
    if (!payload && ui.page === 'Files' && ['New note', 'New category'].includes(name)) payload = cat(ui.id);
    if (!space.value && ['New note', 'New category', 'Import Markdown', 'Search'].includes(name)) {
        name = 'New space';
        payload = null;
    }
    ui.menu = null;
    ui.dialog = name;
    ui.payload = payload;
    ui.drawer = false;
}
export function menu(e: MouseEvent, items: any[]) {
    e.preventDefault();
    e.stopPropagation();
    ui.menu = { trigger: document.activeElement, items, x: e.clientX || 12, y: e.clientY || 48 };
}
export function rename(n: Note, name: string) {
    if (!name.trim() || name === n.name) return;
    if (
        db.notes.some(
            (i) =>
                i !== n &&
                i.space === n.space &&
                i.parent === n.parent &&
                !i.deleted &&
                i.name.toLowerCase() === name.toLowerCase(),
        )
    ) {
        notify('Another note already uses that title');
        return;
    }
    updatePaths(n.space, () => (n.name = name));
    n.updated = Date.now();
    afterSave('Renamed and updated links');
}
function destinationPath(source: Note, target: Note | Attachment, original: string, wiki: boolean) {
    const absolute = original.startsWith('/');
    const from = absolute ? [] : path(source.parent);
    const to = path(target.parent);
    let common = 0;
    while (common < from.length && from[common]?.id === to[common]?.id) common++;
    const parents = to.slice(common).map((c) => c.name);
    const extension =
        'body' in target && /\.(md|markdown)$/i.test(original) ? '.' + (target.extension || 'md') : '';
    const parts = [...parents, target.name + extension].map((part) => {
        const encoded = encodeURIComponent(part).replaceAll('(', '%28').replaceAll(')', '%29');
        return wiki ? encoded.replaceAll('%20', ' ') : encoded;
    });
    const up = from.length - common;
    const dot = original.startsWith('./') || (wiki && !parents.length && !extension);
    const prefix = absolute ? '/' : up ? '../'.repeat(up) : dot ? './' : '';
    return prefix + parts.join('/');
}

// Resolve both ends before a move. A selection can contain the source,
// the destination and their ancestors, so rewrite only after all paths change.
export function updatePaths(spaceId: string, change: () => void) {
    const sources = db.notes.filter((n) => n.space === spaceId && !n.deleted);
    const references = sources.map((source) => {
        const links = linkDestinations(source).flatMap((link) => {
            const target = resolve(link.key, source, link.wiki) || localAttachment(source, link.key);
            if (!target || link.key === target.id) return [];
            const plain = link.wiki && !isWikiPath(link.key);
            if (
                plain &&
                sources.some((n) => n !== target && n.name.toLowerCase() === target.name.toLowerCase())
            )
                return [];
            return [{ link, target, name: target.name, plain }];
        });
        return { source, links };
    });
    change();
    for (const { source, links } of references) {
        let body = '',
            cursor = 0;
        for (const { link, target, name, plain } of links) {
            const { key, wiki, start, end } = link;
            const current = 'body' in target ? resolve(key, source, wiki) : localAttachment(source, key);
            if (current === target && name === target.name) continue;
            const raw = source.body.slice(start, end);
            const original = raw.split(/[?#]/, 1)[0];
            const simple =
                plain &&
                !isWikiPath(target.name) &&
                !sources.some((n) => n !== target && n.name.toLowerCase() === target.name.toLowerCase());
            const next = simple ? target.name : destinationPath(source, target, original, wiki);
            body += source.body.slice(cursor, start) + next + raw.slice(original.length);
            cursor = end;
        }
        if (cursor) {
            source.body = body + source.body.slice(cursor);
            source.updated = Date.now();
        }
    }
}
export function isWikiPath(key: string) {
    const path = key.split(/[?#]/, 1)[0];
    return path.includes('/') || /\.(md|markdown)$/i.test(path);
}
export function resolve(key: string, source: Note, wikiLink = true) {
    const name = key.trim();
    if (wikiLink && !isWikiPath(name)) {
        const title = name.split('#', 1)[0];
        if (!title && name.startsWith('#')) return source;
        return db.notes.find(
            (n) =>
                !n.deleted &&
                n.space === source.space &&
                (n.id === title || n.name.toLowerCase() === title.toLowerCase()),
        );
    }
    const target = localPath(source, name);
    if (!target) return;
    const title = target.name.replace(/\.(md|markdown)$/i, '');
    if (!wikiLink && title === target.name && target.name.includes('.')) return;
    const matches = db.notes.filter(
        (n) =>
            !n.deleted &&
            n.space === source.space &&
            n.parent === target.parent &&
            n.name.toLowerCase() === title.toLowerCase(),
    );
    return matches.find((n) => n.name === title) || (matches.length === 1 ? matches[0] : undefined);
}
export const edges = computed(() => {
    const a = db.edges.filter(
        (e) => find(e.from)?.space === prefs.space && find(e.to)?.space === prefs.space,
    );
    for (const n of notes.value)
        for (const link of outgoingLinks(n)) {
            const t = resolve(link.key, n, link.wiki);
            if (
                t &&
                t !== n &&
                !a.some((e) => e.from === n.id && e.to === t.id && e.type === 'Internal link')
            )
                a.push({ id: n.id + '-' + t.id, from: n.id, to: t.id, type: 'Internal link' });
        }
    return a;
});
export const connections = (id: string) => edges.value.filter((e) => e.from === id || e.to === id);
export function trash(list: Item[], restore = false) {
    const group = [
        ...new Set(
            list.flatMap((n) => [n, ...[...db.categories, ...db.notes].filter((i) => within(i, n.id))]),
        ),
    ];
    const before = group.map((i) => i.deleted);
    group.forEach((i) => (i.deleted = restore ? 0 : Date.now()));
    if (restore) group.forEach((i) => path(i.parent).forEach((c) => (c.deleted = 0)));
    if (!restore && group.some((i) => i.id === ui.id)) go(ui.page === 'Files' ? 'Files' : 'All Notes');
    notify(restore ? 'Restored' : 'Moved to Trash', () => group.forEach((i, k) => (i.deleted = before[k])));
}
export function addTags(names: string) {
    const tags = [
        ...new Set(
            names
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean),
        ),
    ];
    for (const t of tags) if (!db.tags.some((i) => i.name === t)) db.tags.push(blank(t, 'Tag'));
    return tags;
}
export async function copy(s: string) {
    try {
        await navigator.clipboard.writeText(s);
        notify('Copied');
    } catch {
        notify('Clipboard unavailable');
    }
}
export function actions(e: MouseEvent, n: Note) {
    menu(e, [
        ...(ui.mobile && current.value === n
            ? [
                  ['Maximize', 'Focus mode', () => (ui.focus = true)],
                  ['PanelRight', 'Document properties', () => (ui.panel = 'Properties')],
              ]
            : []),
        ['FileText', 'Open note', () => openNote(n)],
        ['Star', n.favorite ? 'Remove favorite' : 'Add favorite', () => (n.favorite = !n.favorite)],
        ['SquarePen', 'Rename', () => modal('Rename', n)],
        ['History', 'Version history', () => modal('Version history', n)],
        ['Activity', 'Learning status', () => modal('Learning status', [n])],
        ['Layers', 'New flashcard', () => modal('New flashcard', n.id)],
        ['Sparkles', 'Learning assistant', () => modal('Learning assistant', { note: n })],
        ['FileUp', 'Attach PDF', () => modal('Import PDF', n.id)],
        ['Tags', 'Edit tags', () => modal('Edit tags', [n])],
        ['FolderInput', 'Move', () => modal('Move', [n])],
        [
            'Copy',
            'Duplicate',
            () => {
                db.notes.push({ ...n, id: uid(), tags: [...n.tags], name: n.name + ' copy' });
                afterSave('Note duplicated');
            },
        ],
        ['Link2', 'Add relationship', () => modal('Add relationship', n)],
        [
            'Waypoints',
            'Local graph',
            () => {
                ui.local = n.id;
                go('Graph View');
            },
        ],
        ['Copy', 'Copy Markdown', () => copy(n.body)],
        ['Download', 'Export Markdown', () => download(n.name + '.md', n.body)],
        [
            'Printer',
            'Print',
            () => {
                if (current.value !== n) openNote(n);
                ui.mode = 'Read';
                setTimeout(() => window.print(), 500);
            },
        ],
        ['Trash2', 'Move to Trash', () => trash([n])],
    ]);
}
export function resize(e: PointerEvent, fn: (x: number) => void) {
    const move = (ev: PointerEvent) => fn(ev.clientX);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', () => window.removeEventListener('pointermove', move), {
        once: true,
    });
}
