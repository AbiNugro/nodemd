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
    afterSave,
    exportFolder,
    notify,
} from './store';
import { repository } from './repository';
import { uid, type Item, type Attachment } from './types';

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
export function dropInto(c: Item) {
    const n = [...cats.value, ...notes.value].find((i) => i.id === ui.drag);
    if (n && n !== c && !within(c, n.id)) {
        n.parent = c.id;
        if (!prefs.expanded.includes(c.id)) prefs.expanded.push(c.id);
        ui.drag = '';
        afterSave('Moved into ' + c.name);
    }
}
