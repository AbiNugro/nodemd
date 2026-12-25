import {
    ui,
    prefs,
    db,
    cats,
    notes,
    modal,
    menu,
    go,
    trash,
    within,
    updatePaths,
    afterSave,
    exportFolder,
    notify,
} from './store';
import { computed } from 'vue';
import { repository } from './repository';
import { uid, type Item, type Attachment } from './types';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const ranks = computed(() => new Map(prefs.fileOrder.map((id, i) => [id, i])));
export function ordered<T extends Attachment | Item>(items: T[]) {
    if (prefs.fileSort === 'Original') return items;
    const rank = (item: T) => ranks.value.get(item.id) ?? Infinity;
    return [...items].sort((a, b) =>
        prefs.fileSort === 'Manual'
            ? rank(a) - rank(b)
            : collator.compare(a.name, b.name) * (prefs.fileSort === 'Name Z–A' ? -1 : 1),
    );
}
export function fileGroup(item: Item | Attachment) {
    return 'body' in item ? 'note' : 'icon' in item ? 'folder' : 'attachment';
}
export function reorder(group: (Item | Attachment)[], index: number, offset: number) {
    const ids = group.map((item) => item.id);
    const target = index + offset;
    if (!group[target] || fileGroup(group[index]) !== fileGroup(group[target])) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    const retained = new Set([...db.categories, ...db.notes, ...db.attachments].map((item) => item.id));
    for (const id of ids) retained.delete(id);
    prefs.fileOrder = [...prefs.fileOrder.filter((id) => retained.has(id)), ...ids];
}
async function duplicate(c: Item) {
    const attachments: Attachment[] = [];
    try {
        for (const item of db.attachments.filter((a) => within(a, c.id))) {
            attachments.push({ ...item, id: uid(), file: await repository.attachment(item) });
        }
        if (cats.value.includes(c)) duplicateFolder(c, attachments);
    } catch {
        notify('Could not copy all attachments. Reconnect and retry.');
    }
}
function duplicateFolder(c: Item, attachments: Attachment[], parent = c.parent, suffix = ' copy') {
    const clone = { ...c, id: uid(), parent, name: c.name + suffix };
    db.categories.push(clone);
    notes.value
        .filter((n) => n.parent === c.id)
        .forEach((n) => db.notes.push({ ...n, id: uid(), tags: [...n.tags], parent: clone.id }));
    for (const item of attachments.filter((a) => a.parent === c.id))
        db.attachments.push({ ...item, parent: clone.id });
    cats.value.filter((k) => k.parent === c.id).forEach((k) => duplicateFolder(k, attachments, clone.id, ''));
}
export function folderActions(e: MouseEvent, c: Item) {
    menu(e, [
        ['FolderOpen', 'Browse folder', () => go('Files', c.id)],
        ['Folder', 'Open category', () => go('Category', c.id)],
        ['FilePlus', 'Add note', () => modal('New note', c)],
        ['FolderPlus', 'Add subcategory', () => modal('New category', c)],
        ['Upload', 'Import Markdown', () => modal('Import Markdown', { category: c.id })],
        ['Download', 'Export folder as ZIP', () => exportFolder(c)],
        ['SquarePen', 'Rename, icon & color', () => modal('Edit category', c)],
        ['Copy', 'Duplicate', () => duplicate(c)],
        ['FolderInput', 'Move', () => modal('Move', [c])],
        ['Trash2', 'Move to Trash', () => trash([c])],
    ]);
}
export function moveFiles(items: (Item | Attachment)[], parent: string) {
    const target = cats.value.find((c) => c.id === parent);
    if (parent && !target) return 'Destination folder not found.';
    const ids = new Set(items.map((item) => item.id));
    if (target && items.some((item) => item.id === parent || within(target, item.id)))
        return 'A folder cannot be moved inside itself.';
    const siblings = [...cats.value, ...notes.value, ...db.attachments].filter(
        (item) => item.space === prefs.space && item.parent === parent && !ids.has(item.id),
    );
    const key = (item: Item | Attachment) => fileGroup(item) + '/' + item.name.toLowerCase();
    const names = new Set(siblings.map(key));
    for (const item of items) {
        if (item.space !== prefs.space) return 'Choose files from the current space.';
        if (names.has(key(item))) return 'Name already in use: ' + item.name;
        names.add(key(item));
    }
    updatePaths(prefs.space, () => {
        for (const item of items) item.parent = parent;
    });
    if (parent && !prefs.expanded.includes(parent)) prefs.expanded.push(parent);
    afterSave('Moved to ' + (target?.name || 'Files'));
}
export function dropInto(c: Item) {
    const selection = ui.draggedFiles;
    ui.draggedFiles = [];
    const item = [...cats.value, ...notes.value, ...db.attachments].find((i) => i.id === ui.drag);
    ui.drag = '';
    if (!item || item.parent === c.id) return;
    const error = moveFiles(selection.includes(item) ? selection : [item], c.id);
    if (error) notify(error);
}
