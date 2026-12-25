<script setup lang="ts">
import { computed } from 'vue';
import { cats, notes, within, path } from './store';
import { states, colors } from './types';
import { progress, roadmap } from './learning';

const total = computed(() => progress(notes.value));
const segments = computed(() => {
    let offset = 0;
    return [3, 2, 1, 4, 0].map((index) => {
        const name = states[index];
        const count = notes.value.filter((n) => n.status === name).length;
        const length = (100 * count) / (total.value.count || 1);
        const start = offset;
        offset += length;
        return { name, count, color: colors[index], length, start };
    });
});
const categories = computed(() =>
    cats.value
        .map((c) => ({
            id: c.id,
            label: path(c.id)
                .map((p) => p.name)
                .join(' / '),
            color: c.color,
            ...progress(notes.value.filter((n) => within(n, c.id))),
        }))
        .filter((c) => c.count),
);
</script>
<template>
    <section class="progressPanel">
        <div class="sectionHead">
            <h2>Learning Progress</h2>
            <small>{{ total.count }} {{ total.count === 1 ? 'note' : 'notes' }}</small>
        </div>
        <div class="paper learningPanel">
            <div class="progressContent">
                <div class="progressRing">
                    <svg viewBox="0 0 112 112" aria-hidden="true">
                        <circle
                            v-for="s in segments"
                            :key="s.name"
                            cx="56"
                            cy="56"
                            r="48"
                            pathLength="100"
                            fill="none"
                            stroke-width="11"
                            :stroke="s.color"
                            :stroke-dasharray="s.length + ' ' + (100 - s.length)"
                            :stroke-dashoffset="-s.start"
                            transform="rotate(-90 56 56)"
                        />
                    </svg>
                    <div>
                        <strong>{{ total.percent }}%</strong><small>Understood</small>
                    </div>
                </div>
                <div class="progressKey">
                    <button
                        v-for="s in segments"
                        :key="s.name"
                        :disabled="!s.count"
                        :title="'View ' + s.name + ' in roadmap'"
                        @click="roadmap(s.name)"
                    >
                        <i :style="{ background: s.color }" />{{ s.name }}<strong>{{ s.count }}</strong>
                    </button>
                </div>
            </div>
            <details v-if="categories.length" class="categoryProgress">
                <summary>Progress by category</summary>
                <button v-for="c in categories" :key="c.id" @click="roadmap('', c.id)">
                    <span class="truncate">{{ c.label }}</span>
                    <small>{{ c.done }}/{{ c.count }}</small>
                    <strong>{{ c.percent }}%</strong>
                    <progress
                        :value="c.done"
                        :max="c.count"
                        :style="{ '--meter': c.color }"
                        :aria-label="c.label + ' understood'"
                    />
                </button>
            </details>
        </div>
    </section>
</template>
