<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ui, db, go, modal, notes, prefs, openNote } from './store';
import {
    deck,
    due,
    now,
    history,
    sources,
    timer,
    clockText,
    remaining,
    startTimer,
    toggleTimer,
    finishTimer,
    cancelTimer,
    duration,
    breakReady,
} from './study';
import Review from './Review.vue';
import { download } from './repository';

const minutes = ref(25);
const source = ref('');
const expanded = ref('');
const limit = ref(10);
const visible = computed(() => deck.value.filter((c) => !source.value || c.note_id === source.value));
function exportCards() {
    const field = (text: string) => '"' + text.replaceAll('"', '""').replaceAll('\r\n', '\n') + '"';
    const rows = visible.value.map((c) => field(c.front) + '\t' + field(c.back));
    download('NodeMD-Anki.txt', ['#separator:tab', '#html:false', ...rows].join('\n'));
}
const linked = computed(() => new Set(deck.value.map((c) => c.note_id)));
watch(linked, (ids) => {
    if (source.value && !ids.has(source.value)) source.value = '';
});
const validMinutes = computed(
    () => Number.isInteger(minutes.value) && minutes.value >= 1 && minutes.value <= 120,
);
const upcoming = computed(() => deck.value.find((c) => c.due > now.value));
const timerSpace = computed(() => db.spaces.find((s) => s.id === timer.value?.session.space));
const today = computed(() => new Date(now.value).toDateString());
const totals = computed(() => {
    let seconds = 0,
        reviews = 0;
    for (const s of history.value) {
        if (new Date(s.ended).toDateString() !== today.value) continue;
        seconds += s.kind === 'Focus' ? s.seconds : 0;
        reviews += s.again + s.hard + s.good + s.easy;
    }
    return { seconds, reviews };
});
function date(time: number) {
    return new Date(time).toLocaleString('en', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
}
function dueLabel(time: number) {
    if (!time) return 'New';
    if (time <= now.value) return 'Due now';
    const mins = Math.ceil((time - now.value) / 60000);
    if (mins < 60) return 'In ' + mins + ' min';
    if (!ui.mobile) return date(time);
    return new Date(time).toDateString() === today.value
        ? new Date(time).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })
        : new Date(time).toLocaleDateString('en', { month: 'short', day: 'numeric' });
}
</script>
<template>
    <div class="scroll">
        <div class="page studyPage">
            <Review v-if="ui.id === 'review'" />
            <template v-else>
                <div class="pageHead">
                    <h1 class="grow">Study</h1>
                    <button
                        class="primary"
                        @click="notes.length ? modal('New flashcard', source) : modal('New note')"
                    >
                        <I name="Plus" />{{ notes.length ? 'New flashcard' : 'New note' }}
                    </button>
                </div>
                <p class="mt-2">
                    Today · {{ totals.reviews }} {{ totals.reviews === 1 ? 'card' : 'cards' }} reviewed ·
                    {{ Math.floor(totals.seconds / 60) }} min focused
                </p>
                <div class="studyGrid">
                    <section class="paper studyHero">
                        <svg class="cardStack" viewBox="0 0 180 150" fill="none" aria-hidden="true">
                            <g stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
                                <rect
                                    x="51"
                                    y="28"
                                    width="104"
                                    height="81"
                                    rx="10"
                                    transform="rotate(18 103 68)"
                                    fill="currentColor"
                                    opacity=".22"
                                />
                                <rect
                                    x="41"
                                    y="29"
                                    width="104"
                                    height="81"
                                    rx="10"
                                    transform="rotate(6 93 70)"
                                    fill="var(--active)"
                                />
                                <g transform="rotate(-10 78 80)">
                                    <rect x="24" y="40" width="108" height="82" rx="10" fill="var(--bg)" />
                                    <path d="M46 83 68 64 90 82 110 60M68 64l6 35 16-17" />
                                    <g fill="currentColor">
                                        <circle cx="46" cy="83" r="4" />
                                        <circle cx="68" cy="64" r="5" />
                                        <circle cx="90" cy="82" r="4" />
                                        <circle cx="110" cy="60" r="4" />
                                    </g>
                                    <circle cx="74" cy="99" r="4" fill="var(--bg)" />
                                </g>
                            </g>
                        </svg>
                        <div class="studyCount flex items-center gap-2 font-medium">
                            <I name="Layers" />Spaced repetition
                        </div>
                        <h2>
                            {{
                                !deck.length
                                    ? 'Build your first deck'
                                    : due.length
                                      ? due.length + (due.length === 1 ? ' card due' : ' cards due')
                                      : 'All caught up'
                            }}
                        </h2>
                        <p v-if="!deck.length">
                            {{
                                notes.length
                                    ? 'Turn a note into a question and answer.'
                                    : 'Create a note to start making flashcards.'
                            }}
                        </p>
                        <p v-else-if="due.length">
                            {{ due.filter((c) => !c.reviews).length }} new ·
                            {{ due.filter((c) => c.reviews).length }} to revisit
                        </p>
                        <p v-else-if="upcoming">Next review · {{ date(upcoming.due) }}</p>
                        <button v-if="due.length" class="primary" @click="go('Study', 'review')">
                            Start review <I name="ArrowRight" />
                        </button>
                        <button
                            v-else-if="!deck.length"
                            class="btn"
                            @click="notes.length ? modal('New flashcard') : modal('New note')"
                        >
                            {{ notes.length ? 'Create a card' : 'Create a note' }} <I name="ArrowRight" />
                        </button>
                        <button v-else class="btn" @click="go('All Notes')">
                            Browse notes <I name="ArrowRight" />
                        </button>
                    </section>
                    <section class="paper focusTimer">
                        <h2><I name="Clock3" />{{ timer?.break ? 'Short break' : 'Focus session' }}</h2>
                        <small v-if="timer && timer.session.space !== prefs.space" class="truncate w-full">{{
                            timerSpace?.name
                        }}</small>
                        <div class="timerRing">
                            <svg viewBox="0 0 100 100" aria-hidden="true">
                                <circle cx="50" cy="50" r="46" stroke="var(--sub)" />
                                <circle
                                    cx="50"
                                    cy="50"
                                    r="46"
                                    stroke="var(--accent)"
                                    pathLength="100"
                                    stroke-dasharray="100"
                                    :stroke-dashoffset="timer ? 100 * (1 - remaining / timer.total) : 0"
                                />
                            </svg>
                            <template v-if="timer">
                                <strong role="timer">{{ clockText }}</strong>
                                <small>{{
                                    !timer.deadline ? 'Paused' : timer.break ? 'Rest' : 'Focusing'
                                }}</small>
                            </template>
                            <template v-else>
                                <input
                                    aria-label="Focus minutes"
                                    type="number"
                                    v-model.number="minutes"
                                    min="1"
                                    max="120"
                                    required
                                />
                                <small>{{ validMinutes ? 'minutes' : '1–120 min' }}</small>
                            </template>
                        </div>
                        <div v-if="timer" class="flex items-center gap-2">
                            <button class="btn" @click="toggleTimer">
                                <I :name="timer.deadline ? 'Pause' : 'Play'" :size="14" />{{
                                    timer.deadline ? 'Pause' : 'Resume'
                                }}
                            </button>
                            <button class="btn" @click="finishTimer">Finish</button>
                            <Btn icon="X" label="Discard timer" @click="cancelTimer()" />
                        </div>
                        <div v-else class="flex flex-wrap gap-2 justify-center">
                            <button class="btn" :disabled="!validMinutes" @click="startTimer(minutes)">
                                <I name="Play" :size="15" />Start focus
                            </button>
                            <button
                                v-if="breakReady === prefs.space"
                                class="link"
                                @click="startTimer(5, true)"
                            >
                                5 min break
                            </button>
                        </div>
                    </section>
                    <section class="cardLibrary">
                        <div class="sectionHead">
                            <h2>
                                Flashcards <small>{{ visible.length }}</small>
                            </h2>
                            <Btn
                                v-if="visible.length"
                                class="ml-auto"
                                icon="Download"
                                label="Export cards for Anki"
                                @click="exportCards"
                            />
                            <select
                                v-if="deck.length"
                                v-model="source"
                                aria-label="Filter by note"
                                @change="limit = 10"
                            >
                                <option value="">All notes</option>
                                <option
                                    v-for="n in notes.filter((n) => linked.has(n.id))"
                                    :key="n.id"
                                    :value="n.id"
                                >
                                    {{ n.name }}
                                </option>
                            </select>
                        </div>
                        <div class="paper">
                            <p v-if="!deck.length" class="p-5">
                                Rate each answer to schedule its next review. Difficult cards return sooner.
                            </p>
                            <article v-for="card in visible.slice(0, limit)" :key="card.id" class="cardRow">
                                <div class="flex items-center gap-1">
                                    <button
                                        class="cardPrompt"
                                        :aria-expanded="expanded === card.id"
                                        @click="expanded = expanded === card.id ? '' : card.id"
                                    >
                                        <span class="line-clamp-2 w-full">{{ card.front }}</span>
                                        <small class="truncate w-full">{{
                                            sources.get(card.note_id)?.name
                                        }}</small>
                                    </button>
                                    <small
                                        :title="card.due ? date(card.due) : 'New'"
                                        :class="{ studyCount: card.due <= now }"
                                        class="dueLabel"
                                        >{{ dueLabel(card.due) }}</small
                                    >
                                    <Btn
                                        icon="SquarePen"
                                        label="Edit flashcard"
                                        @click="modal('Edit flashcard', card)"
                                    />
                                    <Btn
                                        icon="Trash2"
                                        label="Delete flashcard"
                                        @click="modal('Delete flashcard', card)"
                                    />
                                </div>
                                <div v-if="expanded === card.id" class="cardDetails">
                                    <strong>{{ card.front }}</strong>
                                    <p>{{ card.back }}</p>
                                    <div class="flex flex-wrap gap-2 justify-between">
                                        <small>{{ card.reviews }} reviews · {{ card.rating }}</small>
                                        <button class="link" @click="openNote(sources.get(card.note_id))">
                                            Open note <I name="ArrowUpRight" :size="14" />
                                        </button>
                                    </div>
                                </div>
                            </article>
                        </div>
                        <button class="link mt-3" v-if="limit < visible.length" @click="limit += 10">
                            Show more
                        </button>
                    </section>
                    <section>
                        <div class="sectionHead"><h2>Recent sessions</h2></div>
                        <p v-if="!history.length" class="paper p-5">
                            Completed focus sessions and card reviews will appear here.
                        </p>
                        <div class="paper" v-else>
                            <div class="sessionRow" v-for="s in history.slice(0, 5)" :key="s.id">
                                <I :name="s.kind === 'Focus' ? 'Clock3' : 'Layers'" class="studyCount" />
                                <div class="grow">
                                    {{
                                        s.kind === 'Focus'
                                            ? 'Focus'
                                            : 'Review · ' + (s.again + s.hard + s.good + s.easy)
                                    }}
                                    <small class="block">{{ date(s.ended) }}</small>
                                </div>
                                <span>{{ duration(s.seconds) }}</span>
                            </div>
                        </div>
                    </section>
                </div>
            </template>
        </div>
    </div>
</template>
