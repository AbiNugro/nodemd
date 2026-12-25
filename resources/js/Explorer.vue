<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
    actions,
    age,
    cats,
    copy,
    db,
    exportFolder,
    getAttachment,
    go,
    menu,
    modal,
    notes,
    openNote,
    prefs,
    trash,
    ui,
} from './store';
import { dropInto, folderActions, ordered, fileGroup, reorder } from './files';
import { attachmentLink, imageFile } from './attachments';
import type { Attachment, Item, Note } from './types';

type Entry = Item | Note | Attachment;
const folder = computed(() => cats.value.find((c) => c.id === ui.id));
const query = ref('');
const checked = ref<string[]>([]);
watch(query, () => (checked.value = []));
const entries = computed<Entry[]>(() => [
    ...cats.value,
    ...notes.value,
    ...db.attachments.filter((a) => a.space === prefs.space),
]);
const counts = computed(() => {
    const result = new Map<string, number>();
    for (const item of entries.value) result.set(item.parent, (result.get(item.parent) || 0) + 1);
    return result;
});
const manual = computed(() => prefs.fileSort === 'Manual' && !query.value.trim());
const visible = computed(() => {
    const matches = (item: Entry) =>
        item.parent === ui.id && filename(item).toLowerCase().includes(query.value.trim().toLowerCase());
    return [
        ...ordered(cats.value.filter(matches)),
        ...ordered(notes.value.filter(matches)),
        ...ordered(db.attachments.filter((a) => a.space === prefs.space && matches(a))),
    ];
});
const selected = computed(() => visible.value.filter((item) => checked.value.includes(item.id)));
const selectedNotes = computed(() => selected.value.filter((item): item is Note => 'body' in item));
const trashable = computed(() => selected.value.filter((item): item is Item => 'icon' in item));
watch(visible, (items) => {
    const ids = new Set(items.map((item) => item.id));
    checked.value = checked.value.filter((id) => ids.has(id));
});
function selectAll() {
    checked.value = checked.value.length === visible.value.length ? [] : visible.value.map((item) => item.id);
}
function isFolder(item: Entry): item is Item {
    return 'icon' in item && !('body' in item);
}
function filename(item: Entry) {
    return 'body' in item ? item.name + '.' + (item.extension || 'md') : item.name;
}
function detail(item: Entry) {
    if ('body' in item) return age(item.updated);
    if (!isFolder(item)) return 'Download';
    const count = counts.value.get(item.id) || 0;
    return count === 1 ? '1 item' : count + ' items';
}
function open(item: Entry, event: MouseEvent) {
    if ('body' in item) openNote(item, event);
    else if (isFolder(item)) go('Files', item.id);
    else getAttachment(item);
}
function options(item: Entry, event: MouseEvent) {
    if ('body' in item) actions(event, item);
    else if (isFolder(item)) folderActions(event, item);
    else
        menu(event, [
            ['Download', 'Download attachment', () => getAttachment(item)],
            ['SquarePen', 'Rename', () => modal('Rename attachment', item)],
            ['FolderInput', 'Move', () => modal('Move', [item])],
            ['Copy', 'Copy Markdown link', () => copy(attachmentLink(item.name))],
            ['Trash2', 'Delete attachment', () => modal('Delete attachment', item)],
        ]);
}
</script>
<template>
    <div class="scroll">
        <div class="page explorer">
            <div class="pageHead">
                <Btn
                    v-if="folder"
                    icon="ChevronLeft"
                    label="Up one folder"
                    @click="go('Files', folder.parent)"
                />
                <h1 class="min-w-0 grow truncate">{{ folder?.name || 'Files' }}</h1>
                <Btn
                    v-if="folder"
                    icon="Ellipsis"
                    label="Current folder actions"
                    @click="folderActions($event, folder)"
                />
            </div>
            <div class="bar my-5 flex-wrap">
                <button class="primary" @click="modal('New note', folder)">
                    <I name="FilePlus" />New note
                </button>
                <button class="btn" @click="modal('New category', folder)">
                    <I name="FolderPlus" />New folder
                </button>
                <button class="btn" @click="modal('Import Markdown')"><I name="Upload" />Import</button>
            </div>
            <div class="bar mb-3 flex-wrap">
                <input
                    class="min-w-0 grow"
                    aria-label="Filter this folder"
                    type="search"
                    placeholder="Filter this folder"
                    v-model="query"
                />
                <select aria-label="Sort files" v-model="prefs.fileSort">
                    <option v-for="sort in ['Original', 'Name A–Z', 'Name Z–A', 'Manual']">{{ sort }}</option>
                </select>
            </div>
            <div v-if="visible.length" class="bar mb-3 flex-wrap">
                <label class="flex items-center gap-2 px-2 py-1">
                    <input
                        type="checkbox"
                        aria-label="Select all visible items"
                        :checked="selected.length === visible.length"
                        :indeterminate="!!selected.length && selected.length !== visible.length"
                        @change="selectAll"
                    />
                    <small role="status">{{
                        selected.length ? selected.length + ' selected' : 'Select all'
                    }}</small>
                </label>
                <template v-if="selected.length">
                    <button class="btn" @click="modal('Move', [...selected])">
                        <I name="FolderInput" />Move
                    </button>
                    <button class="btn" @click="exportFolder(new Set(checked))">
                        <I name="Download" />Export ZIP
                    </button>
                    <template v-if="selectedNotes.length === selected.length">
                        <button class="btn" @click="modal('Add tags', [...selectedNotes])">Add tags</button>
                        <button class="btn" @click="modal('Learning status', [...selectedNotes])">
                            Learning status
                        </button>
                    </template>
                    <Btn
                        v-if="trashable.length === selected.length"
                        icon="Trash2"
                        label="Trash selected"
                        @click="trash(trashable)"
                    />
                    <Btn icon="X" label="Clear selection" @click="checked = []" />
                </template>
            </div>
            <ul v-if="visible.length" class="paper divide-y divide-(--line)">
                <li
                    v-for="(item, index) in visible"
                    :key="item.id"
                    class="flex items-center gap-2 px-2 py-1"
                    :data-category="isFolder(item) ? item.id : undefined"
                    :class="{ 'bg-(--active)': checked.includes(item.id) }"
                    draggable="true"
                    @dragstart.stop="
                        ui.drag = item.id;
                        ui.draggedFiles = selected;
                    "
                    @dragover.prevent
                    @drop.prevent="isFolder(item) && dropInto(item)"
                    @contextmenu="options(item, $event)"
                >
                    <input
                        type="checkbox"
                        :aria-label="'Select ' + filename(item)"
                        :value="item.id"
                        v-model="checked"
                    />
                    <button
                        class="min-w-0 grow gap-3 px-2 py-3"
                        :aria-label="filename(item)"
                        @click="open(item, $event)"
                    >
                        <I
                            :name="
                                isFolder(item)
                                    ? 'Folder'
                                    : 'body' in item
                                      ? 'FileText'
                                      : imageFile.test(item.name)
                                        ? 'Image'
                                        : 'Download'
                            "
                            :style="{ color: isFolder(item) ? item.color : 'var(--secondary)' }"
                            :size="18"
                        />
                        <span class="truncate" :title="filename(item)">{{ filename(item) }}</span>
                        <small v-if="!manual" class="ml-auto shrink-0">{{ detail(item) }}</small>
                    </button>
                    <template v-if="manual">
                        <Btn
                            icon="ChevronUp"
                            :label="'Move up ' + filename(item)"
                            :disabled="!index || fileGroup(visible[index - 1]) !== fileGroup(item)"
                            @click="reorder(visible, index, -1)"
                        />
                        <Btn
                            icon="ChevronDown"
                            :label="'Move down ' + filename(item)"
                            :disabled="
                                index === visible.length - 1 ||
                                fileGroup(visible[index + 1]) !== fileGroup(item)
                            "
                            @click="reorder(visible, index, 1)"
                        />
                    </template>
                    <Btn
                        icon="Ellipsis"
                        :label="'Options for ' + filename(item)"
                        @click="options(item, $event)"
                    />
                </li>
            </ul>
            <div v-else class="empty">
                <I :name="query ? 'Search' : 'FolderOpen'" :size="32" />
                <h2>{{ query ? 'No matching files' : 'This folder is empty' }}</h2>
                <button v-if="query" class="btn" @click="query = ''">Clear filter</button>
                <p v-else>Drop files, folders or ZIP archives here.</p>
            </div>
        </div>
    </div>
</template>
