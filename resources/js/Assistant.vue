<script setup lang="ts">
import { ref, onBeforeUnmount, watch } from 'vue';
import { account, repository } from './repository';
import { ui, copy } from './store';
import { appendMaterial, keySentences, materialCard } from './assistant';
import type { Note } from './types';
const { note, text }: { note: Note; text?: string } = ui.payload;
const original = text?.trim() || note.body;
const source = ref(original.slice(0, 16000));
const question = ref('');
const answer = ref('');
const kind = ref('');
const error = ref('');
const busy = ref(false);
const controller = new AbortController();
onBeforeUnmount(() => controller.abort());
watch([source, question], () => {
    answer.value = '';
    error.value = '';
});
function summarize() {
    answer.value = keySentences(source.value);
    kind.value = 'Key sentences';
    error.value = answer.value ? '' : 'Select a passage with readable text.';
}
async function ask() {
    if (busy.value || !question.value.trim() || !source.value.trim()) return;
    busy.value = true;
    answer.value = '';
    error.value = '';
    try {
        answer.value = await repository.ask(source.value, question.value, controller.signal);
        kind.value = 'AI answer';
    } catch (e) {
        error.value = e instanceof Error ? e.message : 'Could not reach the assistant.';
    } finally {
        busy.value = false;
    }
}
function append() {
    const quote = answer.value
        .split('\n')
        .map((line) => '> ' + line)
        .join('\n');
    if (appendMaterial(note, '### ' + kind.value + '\n\n' + quote)) ui.dialog = '';
    else error.value = 'The note is full. Copy the answer instead.';
}
</script>
<template>
    <form @submit.prevent="ask" class="assistantForm">
        <div class="flex items-center gap-2">
            <I name="Sparkles" class="studyCount" />
            <h2 class="grow">Learning assistant</h2>
            <Btn icon="X" label="Close" @click="ui.dialog = ''" />
        </div>
        <label
            >Source · {{ note.name }}
            <textarea
                rows="5"
                v-model="source"
                :disabled="busy"
                maxlength="16000"
                placeholder="Paste a passage to study"
            ></textarea>
        </label>
        <small v-if="original.length > 16000"
            >Showing the first 16,000 characters. Edit the passage to choose what to include.</small
        >
        <button type="button" class="btn" @click="summarize" :disabled="busy || !source.trim()">
            <I name="Text" />Summarize locally
        </button>
        <template v-if="account.model">
            <label
                >Ask AI
                <textarea
                    rows="2"
                    v-model="question"
                    maxlength="1000"
                    :disabled="busy"
                    placeholder="Which ideas are most important here?"
                ></textarea>
            </label>
            <div class="flex flex-wrap gap-2">
                <button
                    v-for="prompt in ['Explain in simple terms', 'Quiz me', 'Give an example']"
                    type="button"
                    :disabled="busy"
                    class="badge"
                    @click="question = prompt"
                >
                    {{ prompt }}
                </button>
            </div>
            <small
                >Send only the passage above and your question to {{ account.model }} at
                {{ account.provider }}. Check the answer before saving it.</small
            >
            <button class="primary" :disabled="busy || !question.trim() || !source.trim()">
                {{ busy ? 'Waiting for model…' : 'Send to AI' }}
            </button>
        </template>
        <details v-else>
            <summary>AI connection is off</summary>
            <p class="mt-2">
                Local summaries extract key sentences in your browser. To ask questions, configure
                NODEMD_AI_ENDPOINT with a Chat Completions URL, NODEMD_AI_MODEL and an optional NODEMD_AI_KEY
                on the server.
            </p>
        </details>
        <p role="alert" class="error" v-if="error">{{ error }}</p>
        <section v-if="answer" aria-live="polite" class="grid gap-3">
            <div class="flex items-center">
                <strong class="grow">{{ kind }}</strong
                ><Btn icon="Copy" label="Copy result" @click="copy(answer)" />
            </div>
            <p class="materialText">{{ answer }}</p>
            <div class="flex flex-wrap gap-2">
                <button
                    type="button"
                    class="btn"
                    @click="materialCard(note, answer, kind === 'AI answer' ? question : '')"
                >
                    <I name="Layers" />New flashcard
                </button>
                <button type="button" class="primary" @click="append">Add to note</button>
            </div>
        </section>
    </form>
</template>
