<script setup lang="ts">
import { computed } from 'vue';
import { cats, notes, edges, prefs, ui, modal, go, openNote, recent, router } from './store';

function linkNotes() {
    const n = recent.value[0] || notes.value[0];
    if (!n) return modal('New note');
    const stop = router.afterEach(() => {
        stop();
        ui.mode = 'Edit';
        ui.panel = '';
    });
    openNote(n);
}
const steps = computed(() => [
    { title: 'Create a space', done: true },
    { title: 'Add a category', done: !!cats.value.length, action: () => modal('New category') },
    { title: 'Write a note', done: !!notes.value.length, action: () => modal('New note') },
    { title: 'Link notes with [[ ]]', done: !!edges.value.length, action: linkNotes },
    { title: 'Explore the graph', done: prefs.visitedGraph, action: () => go('Graph View') },
]);
const count = computed(() => steps.value.filter((s) => s.done).length);
</script>
<template>
    <section class="guide" aria-label="Getting started">
        <div class="flex items-center gap-3">
            <h2>Get started with NodeMD</h2>
            <small class="whitespace-nowrap">{{ count }} of 5</small>
            <Btn class="ml-auto" icon="X" label="Dismiss checklist" @click="prefs.hideGuide = true" />
        </div>
        <progress :value="count" max="5" aria-label="Getting started progress" />
        <div class="guideSteps">
            <template v-for="step in steps" :key="step.title">
                <span v-if="step.done"><I name="CircleCheck" :size="16" />{{ step.title }}</span>
                <button v-else @click="step.action"><I name="Circle" :size="16" />{{ step.title }}</button>
            </template>
        </div>
    </section>
</template>
<style>
.guide {
    margin-top: 22px;
    border: 1px solid var(--line);
    border-radius: 14px;
    padding: 12px 18px 15px;
    width: 100%;
    text-align: left;
}
.guide h2 {
    font-size: 1rem;
}
.guide progress {
    width: 100%;
    height: 5px;
    margin: 10px 0 12px;
    display: block;
    appearance: none;
    border: none;
    overflow: hidden;
    border-radius: 8px;
    background: var(--sub);
}
.guide progress::-webkit-progress-bar {
    background: var(--sub);
}
.guide progress::-webkit-progress-value {
    background: var(--accent);
    border-radius: 8px;
}
.guide progress::-moz-progress-bar {
    background: var(--accent);
    border-radius: 8px;
}
.guideSteps {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    font-size: 0.91rem;
}
.guideSteps > * {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 3px;
}
.guideSteps span {
    color: var(--muted);
}
.guideSteps span svg {
    color: var(--accent);
}
.guideSteps button svg {
    color: var(--muted);
}
.startSpace .guide {
    width: min(360px, 100%);
}
.startSpace .guideSteps {
    display: grid;
}
.startSpace .guide button {
    padding-inline: 3px;
    min-height: 32px;
}
@media (max-width: 767px) {
    .guide {
        padding: 10px 12px;
    }
    .guide .guideSteps {
        display: grid;
    }
    .guide .guideSteps button {
        min-height: 44px;
    }
}
</style>
