<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { notes, openNote, visits } from './store';
import type { Note } from './types';

const today = ref(new Date());
const selected = ref('');
const timer = setInterval(() => {
    const date = new Date();
    if (date.toDateString() !== today.value.toDateString()) {
        today.value = date;
        selected.value = '';
    }
}, 60000);
onBeforeUnmount(() => clearInterval(timer));

const days = computed(() => {
    const week = Array.from({ length: 7 }, (_, i) => {
        const date = new Date(today.value);
        date.setDate(date.getDate() - 6 + i);
        return {
            id: date.toDateString(),
            label: date.toLocaleDateString('en-US', { weekday: 'short' }),
            date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
            items: new Set<Note>(),
        };
    });
    const buckets = new Map(week.map((d) => [d.id, d.items]));
    const active = new Map(notes.value.map((n) => [n.id, n]));
    for (const visit of [...visits.value, ...notes.value]) {
        const note = active.get(visit.id);
        if (note && visit.opened) buckets.get(new Date(visit.opened).toDateString())?.add(note);
    }
    return week;
});
const peak = computed(() => Math.max(1, ...days.value.map((d) => d.items.size)));
const detail = computed(() => days.value.find((d) => d.id === selected.value));
</script>
<template>
    <section class="learningActivity">
        <div class="sectionHead">
            <h2>Learning Activity</h2>
            <small>Last 7 days</small>
        </div>
        <div class="paper learningPanel">
            <div class="activityBars">
                <button
                    v-for="(d, i) in days"
                    :key="d.id"
                    :aria-pressed="selected === d.id"
                    :aria-label="d.date + ' · ' + d.items.size + ' notes opened'"
                    :title="d.date"
                    @click="selected = selected === d.id ? '' : d.id"
                >
                    <strong>{{ d.items.size }}</strong>
                    <span><i :style="{ height: (100 * d.items.size) / peak + '%' }" /></span>
                    <small>{{ i === 6 ? 'Today' : d.label }}</small>
                </button>
            </div>
            <div class="activityDetail" v-if="detail">
                <small
                    >{{ detail.date }} · {{ detail.items.size ? 'Notes opened' : 'No notes opened' }}</small
                >
                <button v-for="n in detail.items" :key="n.id" @click="openNote(n, $event)">
                    <I :name="n.icon" :size="15" /><span class="truncate">{{ n.name }}</span>
                </button>
            </div>
            <small v-else class="block mt-3">Distinct notes opened each day</small>
        </div>
    </section>
</template>
