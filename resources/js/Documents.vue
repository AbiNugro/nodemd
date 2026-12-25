<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue';
import { db, ui, notes, go, modal, openNote } from './store';
import { download, repository } from './repository';
import type { PdfDocument } from './types';

const PdfReader = defineAsyncComponent(() => import('./PdfReader.vue'));
const query = ref('');
const sources = computed(() => new Map(notes.value.map((n) => [n.id, n])));
const documents = computed(() => db.documents.filter((d) => sources.value.has(d.note_id)));
const active = computed(() => documents.value.find((d) => d.id === ui.id));
const results = computed(() =>
    documents.value.filter((d) =>
        [
            d.filename,
            sources.value.get(d.note_id).name,
            ...d.annotations.flatMap((a) => [a.quote, a.comment]),
        ].some((s) => s.toLowerCase().includes(query.value.toLowerCase().trim())),
    ),
);
const error = ref('');
async function original(doc: PdfDocument) {
    try {
        const data = await repository.pdf(doc);
        download(doc.filename, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
    } catch {
        error.value = 'Unable to download the PDF. Reconnect and retry.';
    }
}
</script>
<template>
    <PdfReader v-if="active" :doc="active" :note="sources.get(active.note_id)" />
    <div v-else class="scroll">
        <div class="page">
            <div class="pageHead">
                <h1 class="grow">PDFs</h1>
                <button class="primary" @click="modal('Import PDF')"><I name="FileUp" />Import PDF</button>
            </div>
            <p class="mt-2">Highlight passages and turn them into notes or flashcards.</p>
            <p v-if="error" class="error" role="alert">{{ error }}</p>
            <div v-if="!documents.length" class="paper recall mt-8">
                <I name="BookOpen" class="studyCount" :size="36" />
                <h2>Bring a reading into this space</h2>
                <p>Link your PDF to a note or create one when you import it.</p>
                <button class="btn" @click="modal('Import PDF')">Choose PDF</button>
            </div>
            <template v-else>
                <input
                    class="mt-6 mb-4 w-full"
                    type="search"
                    aria-label="Search PDFs"
                    placeholder="Search filenames, notes and annotations"
                    v-model="query"
                />
                <div class="paper">
                    <p v-if="!results.length" class="p-5">No matching documents.</p>
                    <div v-for="doc in results" class="sessionRow" :key="doc.id">
                        <button class="cardPrompt" @click="go('PDFs', doc.id)">
                            <span class="truncate w-full">{{ doc.filename }}</span>
                            <small class="truncate w-full"
                                >{{ sources.get(doc.note_id).name }} ·
                                {{ doc.annotations.length }} annotations</small
                            >
                        </button>
                        <Btn
                            icon="BookOpen"
                            label="Open linked note"
                            @click="openNote(sources.get(doc.note_id))"
                        />
                        <Btn icon="Download" label="Download PDF" @click="original(doc)" />
                        <Btn
                            icon="Trash2"
                            label="Delete PDF"
                            @click="modal('Delete PDF', { id: doc.id, name: doc.filename })"
                        />
                    </div>
                </div>
            </template>
        </div>
    </div>
</template>
