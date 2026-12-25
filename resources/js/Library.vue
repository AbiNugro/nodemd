<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue';
import {
    ui,
    prefs,
    db,
    notes,
    cats,
    cat,
    categoryPath,
    exportFolder,
    within,
    age,
    connections,
    openNote,
    actions,
    go,
    modal,
    menu,
    trash,
    summary,
    switchSpace,
    recent,
    getAttachment,
    copy,
} from './store';
import { attachmentLink } from './attachments';
import { states, type Note } from './types';
import { archive } from './repository';
const page = ui.page,
    spaces = page === 'Manage Spaces',
    tags = page === 'Tags',
    bin = page === 'Trash',
    history = page === 'Recent';
const attachments = computed(() =>
    page === 'Category' || page === 'All Notes'
        ? db.attachments.filter(
              (a) =>
                  a.space === prefs.space &&
                  a.parent === category.value &&
                  a.name.toLowerCase().includes(query.value.toLowerCase()),
          )
        : [],
);
const query = ref(''),
    category = ref(page === 'Category' ? ui.id : ''),
    tag = ref(page === 'Tag' ? db.tags.find((t) => t.id === ui.id)?.name || '' : ''),
    state = ref(''),
    favorite = ref(false),
    orphan = ref(false),
    filters = ref(false),
    sort = ref('Recently updated'),
    created = ref(''),
    updated = ref(''),
    selected = ref<Note[]>([]);
const deleted = computed(() =>
    [...db.categories, ...db.notes].filter((n) => n.deleted && n.space === prefs.space),
);
const list = computed(() => {
    const a = (history ? recent.value : notes.value).filter(
        (n) =>
            n.name.toLowerCase().includes(query.value.toLowerCase()) &&
            within(n, category.value) &&
            (!tag.value || n.tags.includes(tag.value)) &&
            (!state.value || state.value === n.status) &&
            (!(favorite.value || page === 'Favorites') || n.favorite) &&
            (!orphan.value || !connections(n.id).length) &&
            n.created >= +new Date(created.value || 0) &&
            n.updated >= +new Date(updated.value || 0),
    );
    return history
        ? a
        : a.sort(
              (a, b) =>
                  ({
                      'Recently updated': b.updated - a.updated,
                      'Recently created': b.created - a.created,
                      'A–Z': a.name.localeCompare(b.name),
                      'Z–A': b.name.localeCompare(a.name),
                      'Learning status': states.indexOf(a.status) - states.indexOf(b.status),
                      'Most connected': connections(b.id).length - connections(a.id).length,
                  })[sort.value],
          );
});
const sheet = ref<HTMLDialogElement>();
const hasNoteFilters = computed(
    () => !!(tag.value || state.value || favorite.value || orphan.value || created.value || updated.value),
);
const exportRoot = computed(() => {
    if (page !== 'Category' || category.value !== ui.id || query.value || hasNoteFilters.value) return;
    return cats.value.find((c) => c.id === ui.id);
});
const exportLabel = computed(() => (exportRoot.value ? 'Export folder as ZIP' : 'Export results as ZIP'));
function exportResults() {
    if (exportRoot.value) return exportFolder(exportRoot.value);
    return archive(list.value);
}
const sheetOpen = ref(false);
async function toggleFilters() {
    if (!ui.mobile) {
        filters.value = !filters.value;
        return;
    }
    sheetOpen.value = true;
    await nextTick();
    sheet.value?.showModal();
}
const sortedBy = ['Recently updated', 'Recently created', 'A–Z', 'Z–A', 'Learning status', 'Most connected'];
const filtered = computed(() => !!category.value || hasNoteFilters.value || sort.value !== sortedBy[0]);
function resetFilters() {
    category.value = page === 'Category' ? ui.id : '';
    tag.value = page === 'Tag' ? db.tags.find((t) => t.id === ui.id)?.name || '' : '';
    state.value = created.value = updated.value = '';
    favorite.value = orphan.value = false;
    sort.value = sortedBy[0];
}
watch(
    () => ui.mobile,
    () => sheet.value?.close(),
);
function period(n: Note) {
    const d = (new Date().setHours(0, 0, 0, 0) - new Date(n.opened).setHours(0, 0, 0, 0)) / 86400000;
    return d < 1 ? 'Today' : d < 2 ? 'Yesterday' : d < 8 ? 'Previous 7 days' : 'Older';
}
</script>
<template>
    <div class="scroll">
        <div class="page">
            <div class="pageHead mb-6">
                <h1 class="grow">
                    {{ page === 'Category' ? cat(ui.id)?.name : page === 'Tag' ? '#' + tag : page }}
                </h1>
                <button class="primary" v-if="tags || spaces" @click="modal(tags ? 'New tag' : 'New space')">
                    <I name="Plus" />New {{ tags ? 'tag' : 'space' }}
                </button>
                <template v-else-if="bin"
                    ><button class="btn" :disabled="!deleted.length" @click="trash(deleted, true)">
                        Restore all</button
                    ><button
                        class="btn danger"
                        :disabled="!deleted.length"
                        @click="modal('Delete permanently', deleted)"
                    >
                        Empty trash
                    </button></template
                >
                <template v-else
                    ><Btn
                        v-if="ui.mobile"
                        icon="Ellipsis"
                        label="Library actions"
                        @click="
                            menu($event, [
                                ['Upload', 'Import Markdown', () => modal('Import Markdown')],
                                ['Download', exportLabel, exportResults],
                            ])
                        "
                    />
                    <button class="btn desktop" @click="modal('Import Markdown')">
                        <I name="Upload" />Import</button
                    ><button class="primary desktop" @click="modal('New note', cat(ui.id))">
                        <I name="Plus" />New Note
                    </button></template
                >
            </div>
            <template v-if="spaces || tags"
                ><div class="row" v-for="i in spaces ? db.spaces : db.tags">
                    <button class="grow min-w-0" @click="spaces ? switchSpace(i.id) : go('Tag', i.id)">
                        <I :name="i.icon" :style="{ color: i.color }" /><span
                            >{{ i.name }} <small>{{ i.description }}</small></span
                        ></button
                    ><small
                        >{{
                            spaces
                                ? db.notes.filter((n) => n.space === i.id && !n.deleted).length
                                : notes.filter((n) => n.tags.includes(i.name)).length
                        }}
                        notes</small
                    ><Btn
                        icon="SquarePen"
                        label="Edit"
                        @click="modal(spaces ? 'Edit space' : 'Edit tag', i)"
                    /><Btn
                        icon="Trash2"
                        label="Delete"
                        @click="modal(spaces ? 'Delete space' : 'Delete tag', i)"
                    /></div
            ></template>
            <template v-else-if="bin"
                ><div class="row" v-for="i in deleted">
                    <I :name="i.icon" /><span class="grow">{{ i.name }}</span
                    ><button @click="trash([i], true)">Restore</button
                    ><Btn
                        icon="Trash2"
                        label="Delete permanently"
                        @click="modal('Delete permanently', [i])"
                    /></div
            ></template>
            <template v-else-if="page !== 'Note'">
                <div class="bar libraryTools">
                    <input
                        type="search"
                        class="grow"
                        aria-label="Search notes"
                        placeholder="Search notes…"
                        v-model="query"
                    /><button
                        class="btn"
                        :class="{ active: filtered || (!ui.mobile && filters) }"
                        @click="toggleFilters"
                    >
                        <I name="SlidersHorizontal" />{{ ui.mobile ? 'Filters' : 'Filter' }}
                    </button>
                    <dialog
                        v-if="sheetOpen"
                        ref="sheet"
                        class="filterSheet"
                        aria-label="Sort and filter"
                        @close="sheetOpen = false"
                        @click.self="sheet.close()"
                        @keydown.stop
                    >
                        <div class="p-5">
                            <div class="flex items-center justify-between mb-4">
                                <h2>Sort and filter</h2>
                                <Btn icon="X" label="Close filters" @click="sheet.close()" />
                            </div>
                            <div id="libraryControls" class="sheetControls" />
                            <div class="flex justify-between gap-3 mt-5">
                                <button class="btn" @click="resetFilters">Reset</button>
                                <button class="primary" @click="sheet.close()">
                                    Show {{ list.length }} {{ list.length === 1 ? 'note' : 'notes' }}
                                </button>
                            </div>
                        </div>
                    </dialog>
                    <Teleport
                        v-if="!ui.mobile || sheetOpen"
                        to="#libraryControls"
                        :disabled="!ui.mobile"
                        defer
                    >
                        <select v-if="!history" aria-label="Sort" v-model="sort">
                            <option v-for="s in sortedBy">{{ s }}</option>
                        </select>
                        <div class="flex gap-1">
                            <Btn
                                v-for="(icon, key) in ui.mobile
                                    ? { List: 'List', Grid: 'LayoutGrid' }
                                    : { List: 'List', Grid: 'LayoutGrid', Table: 'Table2' }"
                                :icon="icon"
                                :label="key + ' view'"
                                :class="{ active: prefs.view === key }"
                                @click="prefs.view = key"
                            /></div
                    ></Teleport>
                    <Btn v-if="!ui.mobile" icon="Download" :label="exportLabel" @click="exportResults" />
                </div>
                <Teleport v-if="!ui.mobile || sheetOpen" to="#libraryControls" :disabled="!ui.mobile" defer>
                    <div class="bar" v-if="filters || ui.mobile">
                        <select aria-label="Category" v-model="category">
                            <option value="">All categories</option>
                            <option v-for="c in cats" :value="c.id">{{ categoryPath(c.id) }}</option></select
                        ><select aria-label="Tag" v-model="tag">
                            <option value="">All tags</option>
                            <option v-for="t in db.tags">{{ t.name }}</option></select
                        ><select aria-label="Status" v-model="state">
                            <option value="">All statuses</option>
                            <option v-for="s in states">{{ s }}</option></select
                        ><label><input type="checkbox" v-model="favorite" /> Favorites</label
                        ><label><input type="checkbox" v-model="orphan" /> Unlinked</label
                        ><label>Created since <input type="date" v-model="created" /></label
                        ><label>Updated since <input type="date" v-model="updated" /></label>
                        <button v-if="!ui.mobile" class="btn" @click="resetFilters">Reset</button>
                    </div></Teleport
                >
                <div class="bar" v-if="selected.length">
                    {{ selected.length }} selected<button class="btn" @click="selected = list">
                        Select all</button
                    ><button
                        v-for="a in ['Move', 'Add tags', 'Learning status']"
                        class="btn"
                        @click="
                            modal(a, [...selected]);
                            selected = [];
                        "
                    >
                        {{ a }}</button
                    ><Btn
                        icon="Trash2"
                        label="Trash selected"
                        @click="
                            trash(selected);
                            selected = [];
                        "
                    /><Btn icon="Download" label="Export selected" @click="archive(selected)" /><Btn
                        icon="X"
                        label="Clear selection"
                        @click="selected = []"
                    />
                </div>
                <div
                    :class="
                        prefs.view === 'Grid'
                            ? 'gridNotes'
                            : prefs.view === 'Table' && !ui.mobile
                              ? 'tableNotes'
                              : ''
                    "
                >
                    <div class="row" v-if="prefs.view === 'Table' && !ui.mobile">
                        <span class="grow">Title</span><small class="meta">Category & tags</small
                        ><small class="w-30">Status</small><small class="w-12">Links</small
                        ><small class="w-40">Updated</small>
                    </div>
                    <template v-for="(n, i) in list" :key="n.id">
                        <h3
                            class="mt-5 col-span-full"
                            v-if="history && (!i || period(n) !== period(list[i - 1]))"
                        >
                            {{ period(n) }}
                        </h3>
                        <div class="row noteRow" @contextmenu="actions($event, n)">
                            <input
                                type="checkbox"
                                :aria-label="'Select ' + n.name"
                                v-model="selected"
                                :value="n"
                            /><button class="grow min-w-0" @click="openNote(n, $event)">
                                <I :name="n.icon" :style="{ color: cat(n.parent)?.color }" /><span
                                    class="truncate"
                                    >{{ n.name }}</span
                                >
                            </button>
                            <p class="line-clamp-2" v-if="prefs.view === 'Grid'">{{ summary(n) }}</p>
                            <small class="meta truncate"
                                >{{ cat(n.parent)?.name || 'Uncategorized' }}<br />{{
                                    n.tags.map((t) => '#' + t).join(' ')
                                }}</small
                            >
                            <Status :n="n" /><small class="desktop flex items-center gap-1 w-12"
                                ><I name="Link2" :size="14" />{{ connections(n.id).length }}</small
                            ><small class="desktop w-20">{{ age(history ? n.opened : n.updated) }}</small>
                            <Btn
                                icon="Star"
                                label="Favorite"
                                :class="{ gold: n.favorite }"
                                @click="n.favorite = !n.favorite"
                            /><Btn icon="Ellipsis" label="Note actions" @click="actions($event, n)" /></div
                    ></template>
                </div>
            </template>
            <section v-if="attachments.length" class="mt-6">
                <h2>Attachments</h2>
                <div v-for="item in attachments" :key="item.id" class="sessionRow">
                    <button class="grow truncate text-left" @click="getAttachment(item)">
                        {{ item.name }}
                    </button>
                    <Btn icon="Copy" label="Copy Markdown link" @click="copy(attachmentLink(item.name))" />
                    <Btn icon="Download" label="Download attachment" @click="getAttachment(item)" />
                    <Btn icon="Trash2" label="Delete attachment" @click="modal('Delete attachment', item)" />
                </div>
            </section>
            <div
                class="empty"
                v-if="
                    !attachments.length &&
                    !spaces &&
                    !tags &&
                    (bin ? !deleted.length : !list.length || page === 'Note')
                "
            >
                <I :name="bin ? 'Trash2' : 'Files'" :size="32" />
                <h2>
                    {{
                        bin
                            ? 'Trash is empty'
                            : page === 'Note'
                              ? 'Document not found'
                              : page === 'Favorites'
                                ? 'No favorites found'
                                : 'No notes found'
                    }}
                </h2>
                <p>
                    {{
                        bin
                            ? 'Deleted notes and folders will appear here.'
                            : 'Browse your notes or create a new one.'
                    }}
                </p>
                <button class="btn" @click="go('All Notes')">All Notes</button>
            </div>
        </div>
    </div>
</template>
