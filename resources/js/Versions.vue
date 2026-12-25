<script setup lang="ts">
import { ref, onMounted, nextTick } from 'vue';
import { repository } from './repository';
import { db, ui, save, rename, afterSave } from './store';
import type { Note } from './types';

const { n } = defineProps<{ n: Note }>();
type Version = { id: number; archived_at: number; name: string };
const list = ref<Version[]>([]);
const selected = ref<Version & { body: string }>();
const busy = ref(false);
const error = ref('');
const date = (v: Version) => new Date(v.archived_at).toLocaleString();

async function load(id?: number) {
    busy.value = true;
    error.value = '';
    selected.value = undefined;
    try {
        if (!id) list.value = await repository.versions(n.id);
        const version = id || list.value[0]?.id;
        if (version) selected.value = await repository.versions(n.id, version);
    } catch (e) {
        error.value = e instanceof Error ? e.message : 'Could not load versions.';
    } finally {
        busy.value = false;
    }
}
onMounted(() => load());

async function restore() {
    const v = selected.value;
    if (!v || busy.value) return;
    if (
        v.name !== n.name &&
        db.notes.some(
            (other) =>
                other !== n &&
                other.space === n.space &&
                !other.deleted &&
                other.name.toLowerCase() === v.name.toLowerCase(),
        )
    ) {
        error.value = 'Another note uses this title. Rename it before restoring.';
        return;
    }
    busy.value = true;
    if (!(await save())) {
        error.value = 'Save your current changes before restoring a version.';
        busy.value = false;
        return;
    }
    rename(n, v.name);
    n.body = v.body;
    n.updated = Date.now();
    afterSave('Version restored');
    await nextTick();
    ui.dialog = '';
    await save();
}
</script>
<template>
    <section class="versionPane">
        <div class="flex items-center justify-between">
            <h2>Version history</h2>
            <Btn icon="X" label="Close" @click="ui.dialog = ''" />
        </div>
        <p v-if="error" role="alert" class="error">{{ error }}</p>
        <label v-if="list.length"
            >Previous versions
            <select
                :value="selected?.id"
                :disabled="busy"
                @change="load(Number(($event.target as HTMLSelectElement).value))"
            >
                <option v-for="v in list" :key="v.id" :value="v.id">{{ date(v) }} · {{ v.name }}</option>
            </select>
        </label>
        <p v-if="busy" role="status">Loading…</p>
        <template v-else-if="selected">
            <h3>{{ selected.name }}</h3>
            <pre>{{ selected.body || 'Empty note' }}</pre>
            <small
                >Restoring replaces the title and Markdown. Your current version stays in history. The last 30
                versions are kept.</small
            >
            <button
                class="primary justify-self-end"
                :disabled="selected.name === n.name && selected.body === n.body"
                @click="restore"
            >
                <I name="RotateCcw" />Restore version
            </button>
        </template>
        <button v-else-if="error" class="btn" @click="load()">Retry</button>
        <p v-else>When you change this note’s title or Markdown, the previous version will appear here.</p>
    </section>
</template>
