<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue';
import { db, prefs, notes, ui, afterSave, go } from './store';
import { uid, note } from './types';
import { loadPdf, readFile } from './pdf';
const source = ref<string>(ui.payload || '');
const file = ref<File>();
const busy = ref(false);
const error = ref('');
let disposed = false;
onBeforeUnmount(() => (disposed = true));
async function attach() {
    const selected = file.value;
    if (!selected || busy.value) return;
    error.value = '';
    if (!/\.pdf$/i.test(selected.name) || selected.name.length > 255 || selected.size > 10485760) {
        error.value = 'Choose a PDF up to 10 MB with a shorter filename.';
        return;
    }
    busy.value = true;
    try {
        const bytes = new Uint8Array(await selected.arrayBuffer());
        const decode = new TextDecoder();
        if (
            decode.decode(bytes.slice(0, 5)) !== '%PDF-' ||
            !decode.decode(bytes.slice(-1024)).includes('%%EOF')
        )
            throw Error();
        const loading = loadPdf(bytes);
        try {
            const pdf = await loading.promise;
            await pdf.getPage(1);
        } finally {
            await loading.destroy();
        }
        const data = await readFile(selected);
        if (disposed) return;
        let noteId = source.value;
        if (!noteId) {
            const title = selected.name.slice(0, -4).trim().slice(0, 140) || 'PDF notes';
            let name = title,
                i = 2;
            while (notes.value.some((n) => !n.parent && n.name === name)) name = title + ' (' + i++ + ')';
            const created = note(name, prefs.space);
            db.notes.push(created);
            noteId = created.id;
        }
        const doc = {
            id: uid(),
            note_id: noteId,
            filename: selected.name.slice(0, -4) + '.pdf',
            file: data,
            annotations: [],
        };
        db.documents.push(doc);
        afterSave('PDF attached');
        go('PDFs', doc.id);
    } catch {
        error.value = 'Could not open this PDF. Choose a readable file without a password.';
    } finally {
        busy.value = false;
    }
}
</script>
<template>
    <form @submit.prevent="attach">
        <div class="flex items-center justify-between">
            <h2>Import PDF</h2>
            <Btn icon="X" label="Close" @click="ui.dialog = ''" />
        </div>
        <label class="drop" @dragover.prevent @drop.prevent="file = $event.dataTransfer.files[0]">
            <I name="FileUp" :size="28" />{{ file?.name || 'Drop a PDF here or browse'
            }}<small>PDF · up to 10 MB</small>
            <input
                type="file"
                accept=".pdf,application/pdf"
                aria-label="Choose PDF"
                @change="file = ($event.target as HTMLInputElement).files[0]"
            />
        </label>
        <label
            >Linked note
            <select v-model="source" :disabled="busy">
                <option value="">Create a note from the file name</option>
                <option v-for="n in notes" :key="n.id" :value="n.id">{{ n.name }}</option>
            </select>
        </label>
        <p v-if="error" role="alert" class="error">{{ error }}</p>
        <button class="primary" :disabled="busy || !file">{{ busy ? 'Checking PDF…' : 'Open PDF' }}</button>
    </form>
</template>
