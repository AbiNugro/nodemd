<script setup lang="ts">
import { computed, ref, nextTick } from 'vue';
import { drafts, forgetDraft } from './drafts';
import { db, ui, save, openNote, rename, afterSave, space, cat, switchSpace } from './store';
import { blank, note } from './types';
import { repository, download } from './repository';

const draft = computed(() => drafts.value[0]);
const confirm = ref(false);
const busy = ref(false);
const index = ref(0);
const preview = computed(() => draft.value.notes[index.value]);
const copyOnly = computed(
    () => draft.value.revision !== repository.revision || repository.editedNotes(db).length > 0,
);
function dismiss() {
    forgetDraft(draft.value);
    index.value = 0;
    confirm.value = false;
    if (!drafts.value.length) ui.dialog = '';
}
async function recover() {
    const source = draft.value;
    const asCopies = copyOnly.value;
    busy.value = true;
    if (!space.value) {
        const recovered = blank('Recovered notes', 'Book');
        db.spaces.push(recovered);
        switchSpace(recovered.id);
    }
    const recovered = source.notes.map((d) => {
        const target = db.spaces.find((s) => s.id === d.space) || space.value;
        const existing = db.notes.find((n) => n.id === d.id && !n.deleted);
        const taken = (name: string) =>
            db.notes.some(
                (n) => n.space === target.id && !n.deleted && n.name.toLowerCase() === name.toLowerCase(),
            );
        if (!asCopies && existing && (existing.name === d.name || !taken(d.name))) {
            rename(existing, d.name);
            existing.body = d.body;
            existing.updated = Date.now();
            return existing;
        }
        let name = d.name;
        let count = 1;
        while (taken(name)) name = d.name.slice(0, 220) + ' (recovered ' + count++ + ')';
        const folder = cat(d.parent);
        const restored = note(
            name,
            target.id,
            folder && !folder.deleted && folder.space === target.id ? folder.id : '',
        );
        restored.body = d.body;
        db.notes.push(restored);
        return restored;
    });
    afterSave('Drafts recovered');
    await nextTick();
    if (await save()) forgetDraft(source);
    ui.dialog = '';
    openNote(recovered[index.value]);
}
</script>
<template>
    <section v-if="draft" class="versionPane">
        <div class="flex items-center justify-between">
            <h2>Recover drafts</h2>
            <Btn icon="X" label="Close" @click="ui.dialog = ''" />
        </div>
        <small>Local edits · {{ new Date(draft.time).toLocaleString() }}</small>
        <select v-model="index" aria-label="Preview draft">
            <option v-for="(n, i) in draft.notes" :key="n.id" :value="i">{{ n.name }}</option>
        </select>
        <pre>{{ preview.body || 'Empty note' }}</pre>
        <p v-if="confirm">Discard these local drafts permanently?</p>
        <p v-else>
            {{
                copyOnly
                    ? 'The workspace has changed. Your drafts will open as separate notes.'
                    : 'Restore the titles and Markdown of these notes. Previous saves remain in version history.'
            }}
        </p>
        <div class="flex flex-wrap gap-2 justify-end">
            <button v-if="confirm" class="btn" @click="confirm = false">Cancel</button>
            <button v-if="confirm" class="primary destructive" @click="dismiss">Discard drafts</button>
            <template v-else>
                <button class="btn danger mr-auto" :disabled="busy" @click="confirm = true">Discard</button>
                <button class="btn" @click="download(preview.name + '.md', preview.body)">
                    Download .md
                </button>
                <button class="primary" :disabled="busy" @click="recover">
                    {{ copyOnly ? 'Recover as copies' : 'Recover drafts' }} ({{ draft.notes.length }})
                </button>
            </template>
        </div>
    </section>
</template>
