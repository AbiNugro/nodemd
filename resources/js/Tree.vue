<script setup lang="ts">
import {
    ui,
    prefs,
    db,
    cats,
    notes,
    toggle,
    modal,
    menu,
    go,
    openNote,
    actions,
    trash,
    within,
    afterSave,
    exportFolder,
    getAttachment,
    notify,
} from './store';
import { repository } from './repository';
import { imageFile } from './attachments';
import { uid, type Item, type Attachment } from './types';
defineProps<{ parent: string }>();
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
function show(e: MouseEvent, c: Item) {
    menu(e, [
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
function drop(c: Item) {
    const n = [...cats.value, ...notes.value].find((i) => i.id === ui.drag);
    if (n && n !== c && !within(c, n.id)) {
        n.parent = c.id;
        if (!prefs.expanded.includes(c.id)) prefs.expanded.push(c.id);
        ui.drag = '';
        afterSave('Moved into ' + c.name);
    }
}
</script>
<template>
    <template v-for="c in cats.filter((k) => k.parent === parent)" :key="c.id">
        <div
            class="treeRow min-w-36"
            :data-category="c.id"
            draggable="true"
            @dragstart.stop="ui.drag = c.id"
            @dragover.prevent
            @drop.stop.prevent="drop(c)"
            @contextmenu="show($event, c)"
            :class="{ active: c.id === ui.id }"
        >
            <button
                class="grow min-w-0"
                :aria-expanded="prefs.expanded.includes(c.id)"
                @click="toggle(prefs.expanded, c.id)"
            >
                <I :name="prefs.expanded.includes(c.id) ? 'ChevronDown' : 'ChevronRight'" :size="13" /><I
                    :name="c.icon"
                    :style="{ color: c.color }"
                /><span class="truncate" :title="c.name">{{ c.name }}</span>
            </button>
            <Btn icon="Ellipsis" :label="c.name + ' actions'" @click="show($event, c)" />
        </div>
        <div class="branch" v-if="prefs.expanded.includes(c.id)">
            <Tree :parent="c.id" />
            <div
                class="treeRow min-w-36"
                v-for="n in notes.filter((n) => n.parent === c.id)"
                draggable="true"
                @dragstart.stop="ui.drag = n.id"
                :class="{ active: n.id === ui.id }"
                @contextmenu="actions($event, n)"
            >
                <button class="grow min-w-0" @click="openNote(n, $event)">
                    <I name="FileText" :size="15" /><span class="truncate" :title="n.name">{{
                        n.name
                    }}</span></button
                ><Btn icon="Ellipsis" label="Note actions" @click="actions($event, n)" />
            </div>
            <div
                class="treeRow min-w-36"
                v-for="file in db.attachments.filter((a) => a.parent === c.id)"
                :key="file.id"
            >
                <button class="grow min-w-0" :title="'Download ' + file.name" @click="getAttachment(file)">
                    <I :name="imageFile.test(file.name) ? 'Image' : 'Download'" :size="15" />
                    <span class="truncate">{{ file.name }}</span>
                </button>
            </div>
            <button
                v-if="
                    !notes.some((n) => n.parent === c.id) &&
                    !cats.some((k) => k.parent === c.id) &&
                    !db.attachments.some((a) => a.parent === c.id)
                "
                @click="modal('New note', c)"
            >
                <I name="Plus" />Add note
            </button>
        </div>
    </template>
</template>
