<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { ratings, type Rating } from './types';
import { ui, go } from './store';
import { clockText, due, duration, interval, newSession, rate, sources, timer } from './study';

const cards = due.value.slice();
const index = ref(0);
const current = computed(() => cards[index.value]);
const revealed = ref(false);
const session = ref(newSession('Review'));
const heading = ref<HTMLElement>();
const answer = ref<HTMLElement>();
function focusCard() {
    nextTick(() => heading.value?.focus());
}
function reveal() {
    revealed.value = true;
    nextTick(() => answer.value?.focus());
}
function score(rating: Rating) {
    if (!revealed.value || !current.value) return;
    rate(current.value, rating, session.value);
    revealed.value = false;
    index.value++;
    focusCard();
}
function shortcut(e: KeyboardEvent) {
    if (
        ui.dialog ||
        ui.menu ||
        ui.drawer ||
        e.defaultPrevented ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.repeat ||
        (e.target as Element).closest('input,textarea,select,[contenteditable]')
    )
        return;
    if (!current.value) return;
    if (e.code === 'Space' && !revealed.value && !(e.target as Element).closest('button')) {
        e.preventDefault();
        reveal();
    } else if (revealed.value && /^[1-4]$/.test(e.key)) {
        e.preventDefault();
        score(ratings[Number(e.key) - 1]);
    }
}
onMounted(() => {
    focusCard();
    window.addEventListener('keydown', shortcut);
});
onUnmounted(() => window.removeEventListener('keydown', shortcut));
</script>
<template>
    <section class="reviewSession">
        <div class="pageHead">
            <h1 class="grow">Card review</h1>
            <small v-if="timer" class="studyCount" role="timer">{{ clockText }}</small>
            <button class="btn" @click="go('Study')">{{ current ? 'End review' : 'Back to Study' }}</button>
        </div>
        <template v-if="current">
            <div class="flex items-center gap-3 mt-7 mb-3">
                <span class="truncate grow">{{ sources.get(current.note_id)?.name }}</span>
                <small class="shrink-0">Card {{ index + 1 }} of {{ cards.length }}</small>
            </div>
            <progress :max="cards.length" :value="index" aria-label="Cards reviewed"></progress>
            <div class="paper recall" :key="current.id">
                <small>Question</small>
                <h2 ref="heading" tabindex="-1">{{ current.front }}</h2>
                <template v-if="revealed">
                    <hr />
                    <small>Answer</small>
                    <p tabindex="-1" ref="answer">{{ current.back }}</p>
                </template>
            </div>
            <button v-if="!revealed" class="primary mx-auto" @click="reveal">
                Show answer <span v-if="!ui.mobile">· Space</span>
            </button>
            <template v-else>
                <p class="text-center mb-3">How well did you remember?</p>
                <div class="ratingGrid">
                    <button v-for="(rating, i) in ratings" :key="rating" class="btn" @click="score(rating)">
                        <span
                            >{{ rating }} <kbd v-if="!ui.mobile">{{ i + 1 }}</kbd></span
                        >
                        <small>{{
                            interval(current, rating) ? interval(current, rating) + 'd' : '10m'
                        }}</small>
                    </button>
                </div>
            </template>
        </template>
        <div v-else class="paper recall mt-7">
            <I name="CircleCheck" :size="34" class="studyCount" />
            <h2 ref="heading" tabindex="-1">{{ index ? 'Review complete' : 'All caught up' }}</h2>
            <p v-if="index">
                {{ index }} {{ index === 1 ? 'card' : 'cards' }} reviewed in {{ duration(session.seconds) }}
            </p>
            <div v-if="index" class="ratingGrid w-full">
                <div v-for="rating in ratings" :key="rating">
                    <strong>{{ session[rating.toLowerCase()] }}</strong><br /><small>{{ rating }}</small>
                </div>
            </div>
            <p v-if="session.again">Cards marked Again return in 10 minutes.</p>
            <button class="primary" @click="go('Study')">Done</button>
        </div>
    </section>
</template>
