<script setup lang="ts">
import { ref, computed } from 'vue';
import { prefs, db, ui, openNote, notify, switchSpace, addTags } from './store';
import { note, states } from './types';
const files = ref<File[]>([]),
    space = ref(prefs.space),
    category = ref(''),
    tags = ref(''),
    status = ref(states[0]),
    error = ref(''),
    policy = ref('Keep both'),
    progress = ref(0),
    busy = ref(false);
function add(list: FileList) {
    error.value = '';
    for (const f of list) {
        if (!/^.+\.md$/i.test(f.name)) {
            error.value = 'Only .md files are supported.';
            continue;
        }
        files.value.push(f);
    }
}
const existing = (name: string) =>
    db.notes.find(
        (n) => !n.deleted && n.space === space.value && n.parent === category.value && n.name === name,
    );
async function run() {
    if (busy.value) return;
    busy.value = true;
    progress.value = 0;
    error.value = '';
    try {
        const staged = [];
        for (const f of files.value) {
            const body = await f.text();
            if (body.includes('\0')) throw Error();
            staged.push({ body, name: f.name.slice(0, -3) });
            progress.value++;
        }
        let last,
            count = 0;
        for (const f of staged) {
            let name = f.name,
                n = existing(name);
            if (n && policy.value === 'Skip') continue;
            if (n && policy.value === 'Keep both') {
                let i = 2;
                while (existing(name)) name = f.name + ' (' + i++ + ')';
                n = null;
            }
            if (!n) {
                n = note(name, space.value, category.value);
                db.notes.push(n);
            }
            Object.assign(n, {
                body: f.body,
                status: status.value,
                tags: addTags(tags.value),
                updated: Date.now(),
            });
            last = n;
            count++;
        }
        ui.dialog = '';
        if (last) {
            prefs.space = space.value;
            openNote(last);
        }
        notify(count + ' Markdown files imported');
    } catch {
        error.value = 'Could not read Markdown. Check the file encoding and try again.';
    } finally {
        busy.value = false;
    }
}
</script>
<template>
    <label class="drop" @dragover.prevent @drop.prevent="add($event.dataTransfer.files)"
        ><I name="FileUp" :size="28" />Drop Markdown files here or browse<input
            aria-label="Browse files"
            type="file"
            multiple
            accept=".md"
            @change="add(($event.target as HTMLInputElement).files)"
    /></label>
    <div v-if="files.length" class="max-h-36 overflow-auto">
        <div v-for="(f, i) in files" class="row">
            <span class="truncate grow">{{ f.name }}</span><small>{{ (f.size / 1024).toFixed(1) }} KB</small
            ><Btn icon="X" label="Remove file" @click="files.splice(i, 1)" />
        </div>
    </div>
    <label
        >Space<select v-model="space" @change="category = ''">
            <option v-for="s in db.spaces" :value="s.id">{{ s.name }}</option>
        </select></label
    >
    <label
        >Category<select v-model="category">
            <option value="">None</option>
            <option v-for="c in db.categories.filter((c) => c.space === space && !c.deleted)" :value="c.id">
                {{ c.name }}
            </option>
        </select></label
    >
    <label>Tags<input v-model="tags" placeholder="Separate with commas" /></label>
    <div class="bar">
        <label
            >Learning status<select v-model="status">
                <option v-for="s in states">{{ s }}</option>
            </select></label
        ><label
            >Duplicate names<select v-model="policy">
                <option>Keep both</option>
                <option>Replace existing</option>
                <option>Skip</option>
            </select></label
        >
    </div>
    <p v-if="files.some((f) => existing(f.name.slice(0, -3)))">A note with this name already exists.</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <progress v-if="busy" :max="files.length" :value="progress" />
    <div class="flex justify-end gap-2">
        <button type="button" class="btn" @click="ui.dialog = ''">Cancel</button
        ><button type="button" class="primary" :disabled="!files.length || busy" @click="run">
            Import {{ files.length || '' }}
        </button>
    </div>
</template>
