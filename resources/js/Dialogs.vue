<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, reactive, computed, defineAsyncComponent, nextTick } from 'vue';
import {
    ui,
    db,
    prefs,
    emptyWorkspace,
    cats,
    cat,
    categoryPath,
    within,
    addTags,
    afterSave,
    openNote,
    go,
    switchSpace,
    rename,
    updatePaths,
    status,
    save,
} from './store';
import { blank, note, states, types, uid } from './types';
import Search from './Search.vue';
import Versions from './Versions.vue';
import Recovery from './Recovery.vue';
import CardForm from './CardForm.vue';
import { cancelTimer } from './study';
import { moveFiles } from './files';
import { supported } from './attachments';
const Import = defineAsyncComponent(() => import('./Import.vue'));
const PdfImport = defineAsyncComponent(() => import('./PdfImport.vue'));
const Assistant = defineAsyncComponent(() => import('./Assistant.vue'));
const d = ui.dialog,
    p = ui.payload,
    dialog = ref<HTMLDialogElement>(),
    error = ref(''),
    previous = document.activeElement as HTMLElement;
const renaming = d === 'Rename' || d === 'Rename attachment',
    edit = d.startsWith('Edit '),
    danger = /^(Delete|Clear|Replace)/.test(d),
    details = /^(New|Edit) (category|space|tag)$/.test(d);
const form = reactive({
    ...blank('', d.endsWith('space') ? 'Book' : 'Folder', '#5954e8', prefs.space),
    ...(details && edit ? p : {}),
    name: (edit && details) || renaming ? p.name : typeof p === 'string' ? p : '',
    parent: d === 'Move' ? p[0].parent : cat(p?.id)?.id || '',
    tags: d === 'Edit tags' ? p[0].tags.join(', ') : '',
    status: d === 'Learning status' ? p[0].status : states[0],
    type: types[0],
    target: '',
    query: '',
});
const close = () => (ui.dialog = '');
onMounted(() => {
    dialog.value.showModal();
    const autofocus = dialog.value.querySelector<HTMLElement>('[autofocus]');
    (autofocus || dialog.value.querySelector<HTMLElement>('input:not([type=color]),select'))?.focus();
});
onBeforeUnmount(() => {
    dialog.value?.close();
    previous?.focus({ preventScroll: true });
});
const targets = computed(() =>
    db.notes.filter(
        (n) =>
            !n.deleted &&
            n.space === prefs.space &&
            n !== p &&
            n.name.toLowerCase().includes(form.query.toLowerCase()),
    ),
);
function submit() {
    const name = form.name.trim(),
        { icon, color, description, parent } = form;
    if ((details || renaming || d === 'New note') && !name) {
        error.value = 'Enter a name.';
        return;
    }
    if (details) {
        const items = d.endsWith('space') ? db.spaces : d.endsWith('tag') ? db.tags : db.categories;
        if (
            items.some(
                (i) =>
                    i !== p &&
                    !i.deleted &&
                    i.name === name &&
                    (items !== db.categories ||
                        (i.space === prefs.space && i.parent === (edit ? p.parent : parent))),
            )
        ) {
            error.value = 'Name already in use.';
            return;
        }
        if (edit) {
            if (items === db.tags)
                for (const n of db.notes) n.tags = n.tags.map((t) => (t === p.name ? name : t));
            const apply = () => Object.assign(p, { name, icon, color, description });
            if (items === db.categories && p.name !== name) updatePaths(p.space, apply);
            else apply();
        } else {
            const item = { ...blank(name, icon, color, prefs.space, parent), description };
            items.push(item);
            if (items === db.spaces) {
                if (items.length === 1) prefs.defaultSpace = item.id;
                switchSpace(item.id);
                if (items.length === 1) nextTick(save);
            }
            if (parent && !prefs.expanded.includes(parent)) prefs.expanded.push(parent);
        }
    } else if (d === 'New note') {
        if (
            db.notes.some(
                (n) => !n.deleted && n.name === name && n.space === prefs.space && n.parent === parent,
            )
        ) {
            error.value = 'A note with this name already exists in this category.';
            return;
        }
        const n = { ...note(name, prefs.space, parent), tags: addTags(form.tags), status: form.status };
        db.notes.push(n);
        openNote(n);
        routerReady();
    } else if (d === 'Rename attachment') {
        const extension = p.name.slice(p.name.lastIndexOf('.'));
        if (
            !supported(name) ||
            !name.toLowerCase().endsWith(extension.toLowerCase()) ||
            /[<>:"|?*]/.test(name)
        ) {
            error.value = 'Enter a valid filename ending in ' + extension + '.';
            return;
        }
        if (
            db.attachments.some(
                (a) =>
                    a.id !== p.id &&
                    a.space === p.space &&
                    a.parent === p.parent &&
                    a.name.toLowerCase() === name.toLowerCase(),
            )
        ) {
            error.value = 'Name already in use.';
            return;
        }
        updatePaths(p.space, () => (p.name = name));
    } else if (d === 'Rename') rename(p, name);
    else if (d === 'Move') {
        const reason = moveFiles(p, parent);
        if (reason) {
            error.value = reason;
            return;
        }
    } else if (d === 'Learning status') p.forEach((n) => status(n, form.status));
    else if (d === 'Edit tags' || d === 'Add tags')
        p.forEach((n) => (n.tags = [...new Set([...(edit ? [] : n.tags), ...addTags(form.tags)])]));
    else if (d === 'Add relationship') {
        if (
            !form.target ||
            db.edges.some((e) => e.from === p.id && e.to === form.target && e.type === form.type)
        ) {
            error.value = 'Choose a new relationship and a target note.';
            return;
        }
        db.edges.push({ id: uid(), from: p.id, to: form.target, type: form.type, description });
    } else if (d === 'Delete tag') {
        db.tags = db.tags.filter((t) => t !== p);
        db.notes.forEach((n) => (n.tags = n.tags.filter((t) => t !== p.name)));
    } else if (d === 'Delete relationship') db.edges = db.edges.filter((e) => e.id !== p.id);
    else if (d === 'Delete flashcard') db.cards = db.cards.filter((card) => card.id !== p.id);
    else if (d === 'Delete PDF') db.documents = db.documents.filter((doc) => doc.id !== p.id);
    else if (d === 'Delete attachment') db.attachments = db.attachments.filter((item) => item.id !== p.id);
    else if (d === 'Delete space' || d === 'Delete permanently') {
        const remove = (i) =>
            d === 'Delete space' ? i.space === p.id : p.some((o) => o.id === i.id || within(i, o.id));
        db.notes = db.notes.filter((i) => !remove(i));
        const remaining = new Set(db.notes.map((n) => n.id));
        db.cards = db.cards.filter((card) => remaining.has(card.note_id));
        db.documents = db.documents.filter((doc) => remaining.has(doc.note_id));
        db.attachments = db.attachments.filter((i) => !remove(i));
        db.categories = db.categories.filter((i) => !remove(i));
        db.edges = db.edges.filter(
            (e) => db.notes.some((n) => n.id === e.from) && db.notes.some((n) => n.id === e.to),
        );
        prefs.tabs = prefs.tabs.filter((id) => db.notes.some((n) => n.id === id));
        if (d === 'Delete space') {
            db.sessions = db.sessions.filter((session) => session.space !== p.id);
            cancelTimer(p.id);
            db.spaces = db.spaces.filter((i) => i !== p);
            const nextSpace = db.spaces[0]?.id ?? '';
            if (prefs.defaultSpace === p.id) prefs.defaultSpace = nextSpace;
            if (prefs.space === p.id) switchSpace(nextSpace);
        }
    } else if (danger) {
        cancelTimer();
        Object.assign(db, d === 'Replace workspace' ? p : emptyWorkspace());
        prefs.tabs = [];
        prefs.pins = [];
        prefs.recent = [];
        prefs.expanded = [];
        prefs.fileOrder = [];
        prefs.defaultSpace = db.spaces[0]?.id ?? '';
        switchSpace(prefs.defaultSpace);
        nextTick(save);
    }
    close();
    if (d !== 'Rename' && d !== 'Move')
        afterSave(
            d === 'New note'
                ? 'Note created'
                : d === 'New space'
                  ? 'Learning space created'
                  : d === 'New category'
                    ? 'Category created'
                    : d === 'Add relationship'
                      ? 'Relationship added'
                      : danger
                        ? 'Done'
                        : 'Changes applied',
        );
}
import { router } from './store';
function routerReady() {
    const off = router.afterEach(() => {
        off();
        ui.mode = 'Edit';
        ui.panel = '';
    });
}
</script>
<template>
    <dialog
        ref="dialog"
        :role="danger ? 'alertdialog' : 'dialog'"
        :aria-label="d"
        :class="{ palette: d === 'Search', historyDialog: d === 'Version history' || d === 'Recover drafts' }"
        @cancel.prevent="close"
        @click.self="close"
    >
        <Search v-if="d === 'Search'" />
        <Versions v-else-if="d === 'Version history'" :n="p" />
        <Recovery v-else-if="d === 'Recover drafts'" />
        <PdfImport v-else-if="d === 'Import PDF'" />
        <Assistant v-else-if="d === 'Learning assistant'" />
        <CardForm v-else-if="d === 'New flashcard' || d === 'Edit flashcard'" />
        <form v-else @submit.prevent="submit">
            <div class="flex items-center justify-between">
                <h2>{{ d }}</h2>
                <Btn icon="X" label="Close" @click="close" />
            </div>
            <template v-if="d === 'Choose note'"
                ><button type="button" class="btn" v-for="i in p" @click="openNote(i)">
                    {{ i.name }} · {{ cat(i.parent)?.name || 'Uncategorized' }}
                </button></template
            >
            <Import v-else-if="d === 'Import Markdown'" />
            <template v-else-if="d === 'Keyboard shortcuts'"
                ><div class="row" v-for="(key, a) in shortcuts">
                    {{ a }}<kbd>{{ key }}</kbd>
                </div></template
            >
            <template v-else>
                <p v-if="danger">
                    This will permanently
                    {{
                        d === 'Replace workspace'
                            ? 'replace your account workspace'
                            : d.toLowerCase().replace(' permanently', '')
                    }}
                    {{ p?.name || '' }}.
                    <template v-if="d === 'Delete permanently'"
                        >Linked flashcards and PDFs will also be deleted.</template
                    >
                    <template v-if="d === 'Delete space'"
                        >This includes its PDFs, flashcards and study history.</template
                    >
                    This action cannot be undone.
                </p>
                <label v-if="details || d === 'New note' || renaming"
                    >{{ d === 'New note' ? 'Note title' : 'Name'
                    }}<input
                        autofocus
                        required
                        v-model="form.name"
                        :maxlength="d === 'Rename attachment' ? 255 : 150"
                /></label>
                <template v-if="details"
                    ><label v-if="d.endsWith('space')">Description<input v-model="form.description" /></label>
                    <div class="bar">
                        <button
                            v-if="!d.endsWith('tag')"
                            type="button"
                            class="iconBtn"
                            v-for="i in [
                                'Folder',
                                'Book',
                                'Globe',
                                'BrainCircuit',
                                'Layers',
                                'Atom',
                                'CodeXml',
                                'Cpu',
                                'GraduationCap',
                                'Lightbulb',
                                'ChartSpline',
                                'Languages',
                            ]"
                            :aria-label="i"
                            :class="{ active: i === form.icon }"
                            @click="form.icon = i"
                        >
                            <I :name="i" :style="{ color: form.color }" />
                        </button>
                    </div>
                    <label>Color<input type="color" v-model="form.color" /></label
                ></template>
                <label v-if="['Move', 'New note', 'New category'].includes(d)"
                    >Parent category<select v-model="form.parent">
                        <option value="">None</option>
                        <option
                            v-for="c in cats.filter(
                                (c) => d !== 'Move' || !p.some((i) => c === i || within(c, i.id)),
                            )"
                            :value="c.id"
                        >
                            {{ categoryPath(c.id) }}
                        </option>
                    </select></label
                >
                <label v-if="['New note', 'Edit tags', 'Add tags'].includes(d)"
                    >Tags<input v-model="form.tags" placeholder="Separate with commas"
                /></label>
                <label v-if="['New note', 'Learning status'].includes(d)"
                    >Learning status<select v-model="form.status">
                        <option v-for="s in states">{{ s }}</option>
                    </select></label
                >
                <template v-if="d === 'Add relationship'"
                    ><strong>{{ p.name }}</strong
                    ><label
                        >Relationship type<select v-model="form.type">
                            <option v-for="t in types">{{ t }}</option>
                        </select></label
                    ><label>Search notes<input v-model="form.query" @input="form.target = ''" /></label
                    ><label
                        >Target note<select required v-model="form.target">
                            <option value="">Select note</option>
                            <option v-for="n in targets" :value="n.id">
                                {{ n.name }} · {{ cat(n.parent)?.name }}
                            </option>
                        </select></label
                    ><label>Description<input v-model="form.description" /></label
                ></template>
                <p class="error" role="alert" v-if="error">{{ error }}</p>
                <div class="flex justify-end gap-2">
                    <button type="button" class="btn" @click="close">Cancel</button
                    ><button class="primary" :class="{ destructive: danger }">
                        {{
                            danger
                                ? 'Confirm'
                                : d.startsWith('New')
                                  ? 'Create'
                                  : d === 'Move'
                                    ? 'Move'
                                    : 'Save'
                        }}
                    </button>
                </div>
            </template>
        </form>
    </dialog>
</template>
<script lang="ts">
export const shortcuts = {
    'Command palette': 'Ctrl K',
    'Global search': 'Ctrl Shift F',
    'Save workspace': 'Ctrl S',
    'Bold / Italic': 'Ctrl B / I',
    'Toggle Read / Edit': 'Ctrl Enter',
    'Toggle sidebar': 'Ctrl Shift E',
    'Graph View': 'Ctrl Shift G',
    'New note': 'Alt N',
    'Find and replace': 'Ctrl F',
    'Close overlay': 'Esc',
};
</script>
