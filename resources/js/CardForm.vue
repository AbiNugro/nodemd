<script setup lang="ts">
import { computed, ref } from 'vue';
import { afterSave, cat, db, notes, ui } from './store';
import { uid, type Flashcard } from './types';

const card: Flashcard | undefined = ui.dialog === 'Edit flashcard' ? ui.payload : undefined;
const source = ref<string>(card?.note_id || ui.payload?.note_id || ui.payload || notes.value[0]?.id);
const note = computed(() => notes.value.find((n) => n.id === source.value));
const front = ref<string>(ui.payload?.front || '');
const back = ref<string>(ui.payload?.back || '');
const valid = computed(() => note.value && front.value.trim() && back.value.trim());
function submit() {
    if (!valid.value) return;
    const fields = { note_id: source.value, front: front.value.trim(), back: back.value.trim() };
    if (card) Object.assign(card, fields);
    else
        db.cards.push({
            ...fields,
            id: uid(),
            due: 0,
            interval_days: 0,
            reviews: 0,
            last_review: 0,
            rating: 'New',
        });
    ui.dialog = '';
    afterSave(card ? 'Flashcard updated' : 'Flashcard added to Study');
}
</script>
<template>
    <form @submit.prevent="submit">
        <div class="flex items-center justify-between">
            <h2>{{ ui.dialog }}</h2>
            <Btn icon="X" label="Close" @click="ui.dialog = ''" />
        </div>
        <label
            >Source note
            <select required v-model="source">
                <option v-for="n in notes" :key="n.id" :value="n.id">
                    {{ cat(n.parent)?.name ? cat(n.parent).name + ' / ' : '' }}{{ n.name }}
                </option>
            </select>
        </label>
        <label
            >Question
            <textarea
                autofocus
                required
                v-model="front"
                maxlength="2000"
                rows="2"
                placeholder="What do you want to remember?"
            ></textarea>
        </label>
        <label
            >Answer
            <textarea
                required
                v-model="back"
                maxlength="32000"
                rows="5"
                placeholder="Write the answer in your own words."
            ></textarea>
        </label>
        <button
            type="button"
            class="link"
            v-if="!back && note?.body.trim() && note.body.length <= 32000"
            @click="back = note.body"
        >
            <I name="FileText" :size="15" /> Use note content as answer
        </button>
        <div class="flex justify-end gap-2">
            <button type="button" class="btn" @click="ui.dialog = ''">Cancel</button>
            <button class="primary" :disabled="!valid">
                {{ card ? 'Save changes' : 'Create flashcard' }}
            </button>
        </div>
    </form>
</template>
