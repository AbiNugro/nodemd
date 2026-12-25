<script setup lang="ts">
import { ref, computed, onBeforeUnmount } from 'vue';
import { prefs, db, ui, openNote, afterSave, notify, addTags, categoryPath } from './store';
import { note, states } from './types';
import { addAttachment, attachmentTypes, readAttachment, supported } from './attachments';
import {
    droppedSources,
    ImportError,
    planImport,
    readSources,
    type ImportEntry,
    type ImportSource,
} from './markdownImport';

const fileInput = ref<HTMLInputElement>(),
    folderInput = ref<HTMLInputElement>(),
    entries = ref<ImportEntry[]>([]),
    space = ref(prefs.space),
    category = ref<string>(ui.payload?.category ?? (['Category', 'Files'].includes(ui.page) ? ui.id : '')),
    tags = ref(''),
    status = ref(states[0]),
    error = ref(''),
    policy = ref('Keep both'),
    progress = ref(0),
    skipped = ref(0),
    scanning = ref(false),
    busy = ref(false);
const categories = computed(() => db.categories.filter((c) => c.space === space.value && !c.deleted));
const plan = computed(() => planImport(entries.value, categories.value, space.value, category.value));
const existing = computed(
    () =>
        new Map(
            db.notes
                .filter((n) => !n.deleted && n.space === space.value)
                .map((n) => [n.parent + '/' + n.name, n]),
        ),
);
const duplicates = computed(() => {
    const names = new Set(existing.value.keys());
    const assets = new Set(
        db.attachments.filter((a) => a.space === space.value).map((a) => a.parent + '/' + a.name),
    );
    return plan.value.files.some(({ parent, name, file }) => {
        const key = parent + '/' + name;
        const seen = supported(file.name) ? assets : names;
        if (seen.has(key)) return true;
        seen.add(key);
        return false;
    });
});
let disposed = false;
onBeforeUnmount(() => (disposed = true));
if (ui.payload?.sources) {
    add(ui.payload.sources);
    ui.payload = null;
}
async function add(sources: ImportSource[]) {
    if (busy.value || scanning.value) return;
    scanning.value = true;
    error.value = '';
    try {
        const result = await readSources(sources);
        if (!result.entries.length) {
            error.value = 'No Markdown files or supported attachments found.';
            return;
        }
        entries.value = entries.value.concat(result.entries);
        skipped.value += result.skipped;
    } catch (reason) {
        error.value =
            reason instanceof ImportError
                ? reason.message
                : 'Could not read the selection. Try browsing for the folder again.';
    } finally {
        scanning.value = false;
    }
}
function browse(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files.length) add(Array.from(input.files));
    input.value = '';
}
async function run() {
    const { files, created } = plan.value;
    if (!entries.value.length || busy.value || scanning.value) return;
    busy.value = true;
    progress.value = 0;
    error.value = '';
    try {
        const staged = [];
        const attachments = [];
        for (const { file, name, parent } of files) {
            if (supported(file.name)) {
                attachments.push(await readAttachment(file, space.value, parent));
                if (disposed) return;
                progress.value++;
                continue;
            }
            const body = await file.text();
            if (disposed) return;
            if (body.includes('\0') || body.length > 4_000_000) {
                error.value = file.name + ' must be plain text up to 4 million characters.';
                return;
            }
            staged.push({
                body,
                name,
                parent,
                extension: file.name.slice(file.name.lastIndexOf('.') + 1),
            });
            progress.value++;
        }
        const notes = new Map(existing.value);
        for (const folder of created) db.categories.push(folder);
        let last,
            count = 0;
        for (const item of attachments) {
            if (addAttachment(db.attachments, item, policy.value)) count++;
        }
        for (const f of staged) {
            const prefix = f.parent + '/';
            let name = f.name,
                n = notes.get(prefix + name);
            if (n && policy.value === 'Skip') continue;
            if (n && policy.value === 'Keep both') {
                let i = 2;
                while (notes.has(prefix + name)) name = f.name + ' (' + i++ + ')';
                n = null;
            }
            if (!n) {
                n = note(name, space.value, f.parent);
                db.notes.push(n);
                notes.set(prefix + name, n);
            }
            Object.assign(n, {
                body: f.body,
                extension: f.extension,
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
        if (count)
            afterSave(
                count +
                    (attachments.length ? '' : ' Markdown') +
                    (count === 1 ? ' file imported' : ' files imported'),
            );
        else if (created.length) afterSave('Folders imported');
        else notify('No files imported');
    } catch (reason) {
        error.value = reason instanceof Error ? reason.message : 'Could not read files. Try again.';
    } finally {
        busy.value = false;
    }
}
</script>
<template>
    <div
        class="drop grid gap-2 text-center"
        @dragover.prevent
        @drop.prevent="add(droppedSources($event.dataTransfer))"
    >
        <strong>Drop Markdown files, folders or ZIP archives here</strong>
        <small>Subfolders are kept as categories. Images and attachments up to 10 MB each.</small>
        <div class="flex flex-wrap justify-center gap-2">
            <button type="button" class="btn" :disabled="busy || scanning" @click="fileInput.click()">
                <I name="FileUp" />Browse files
            </button>
            <button type="button" class="btn" :disabled="busy || scanning" @click="folderInput.click()">
                <I name="FolderOpen" />Browse folder
            </button>
        </div>
        <input
            hidden
            ref="fileInput"
            aria-label="Markdown files"
            type="file"
            multiple
            :accept="'.md,.markdown,.zip,' + attachmentTypes"
            @change="browse"
        />
        <input
            hidden
            ref="folderInput"
            aria-label="Markdown folder"
            type="file"
            webkitdirectory
            @change="browse"
        />
    </div>
    <p v-if="scanning" role="status">Looking for Markdown files…</p>
    <div v-if="entries.length">
        <small role="status">
            {{ plan.files.length }}
            {{ plan.files.length === 1 ? 'file' : 'files' }}
            <template v-if="plan.created.length">
                · {{ plan.created.length }} new
                {{ plan.created.length === 1 ? 'category' : 'categories' }}</template
            >
            <template v-if="skipped"> · {{ skipped }} skipped</template>
        </small>
        <div class="max-h-36 overflow-auto">
            <div v-for="(entry, i) in entries" class="flex h-12 items-center gap-2 border-b border-(--line)">
                <span class="flex min-w-0 grow" :title="entry.path">
                    <template v-if="entry.file">
                        <small class="truncate self-center">{{
                            entry.path.slice(0, -entry.file.name.length)
                        }}</small>
                        <span class="truncate shrink-0 max-w-full">{{ entry.file.name }}</span>
                    </template>
                    <span v-else class="truncate">{{ entry.path }}</span>
                </span>
                <small class="shrink-0">{{
                    !entry.file
                        ? 'Empty folder'
                        : entry.file.size < 1024
                          ? entry.file.size + ' B'
                          : (entry.file.size / 1024).toFixed(1) + ' KB'
                }}</small>
                <Btn
                    icon="X"
                    :label="'Remove ' + entry.path"
                    :disabled="busy"
                    @click="entries.splice(i, 1)"
                />
            </div>
        </div>
    </div>
    <label
        >Space<select v-model="space" :disabled="busy" @change="category = ''">
            <option v-for="s in db.spaces" :value="s.id">{{ s.name }}</option>
        </select></label
    >
    <label
        >Category<select v-model="category" :disabled="busy">
            <option value="">None</option>
            <option v-for="c in categories" :value="c.id">
                {{ categoryPath(c.id) }}
            </option>
        </select></label
    >
    <label>Tags<input v-model="tags" :disabled="busy" placeholder="Separate with commas" /></label>
    <div class="bar">
        <label
            >Learning status<select v-model="status" :disabled="busy">
                <option v-for="s in states">{{ s }}</option>
            </select></label
        >
        <label
            >Duplicate names<select v-model="policy" :disabled="busy">
                <option>Keep both</option>
                <option>Replace existing</option>
                <option>Skip</option>
            </select></label
        >
    </div>
    <p v-if="duplicates">Some files share a name in the same category.</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <progress v-if="busy" aria-label="Reading Markdown" :max="plan.files.length" :value="progress" />
    <div class="flex justify-end gap-2">
        <button type="button" class="btn" @click="ui.dialog = ''">Cancel</button>
        <button type="button" class="primary" :disabled="!entries.length || busy || scanning" @click="run">
            Import {{ plan.files.length || (entries.length ? 'folders' : '') }}
        </button>
    </div>
</template>
