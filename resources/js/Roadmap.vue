<script setup lang="ts">
import { ref, computed } from 'vue';
import { notes, cats, within, edges, find, openNote } from './store';
import { states } from './types';
const category = ref(''),
    status = ref('');
const needs = (id: string) =>
    edges.value.filter((e) => e.from === id && e.type === 'Prerequisite').map((e) => find(e.to));
const route = computed(() => {
    const levels = new Map<string, number>(),
        stack = new Set<string>(),
        cycles = new Set<string>();
    function visit(id: string) {
        if (stack.has(id)) {
            for (const k of stack) cycles.add(k);
            return 0;
        }
        if (levels.has(id)) return levels.get(id);
        stack.add(id);
        const l = 1 + Math.max(0, ...needs(id).map((n) => visit(n.id)));
        stack.delete(id);
        levels.set(id, l);
        return l;
    }
    notes.value.forEach((n) => visit(n.id));
    const groups: Record<number, typeof notes.value> = {};
    for (const n of notes.value.filter(
        (n) => within(n, category.value) && (!status.value || status.value === n.status),
    ))
        (groups[levels.get(n.id)] ??= []).push(n);
    return { groups, cycles };
});
const next = computed(() =>
    Object.values(route.value.groups)
        .flat()
        .find((n) => n.status !== 'Understood' && needs(n.id).every((i) => i.status === 'Understood')),
);
</script>
<template>
    <div class="scroll">
        <div class="page">
            <h1>Learning Roadmap</h1>
            <p class="my-3">
                Follow prerequisite links at your own pace. Every note is available at any step.
            </p>
            <div class="bar">
                <select aria-label="Category" v-model="category">
                    <option value="">All categories</option>
                    <option v-for="c in cats" :value="c.id">{{ c.name }}</option></select
                ><select aria-label="Status" v-model="status">
                    <option value="">All statuses</option>
                    <option v-for="s in states">{{ s }}</option>
                </select>
            </div>
            <button class="primary !whitespace-normal" v-if="next" @click="openNote(next)">
                Continue learning · {{ next.name }}<I name="ArrowRight" />
            </button>
            <p class="error" v-if="route.cycles.size">
                Circular prerequisites detected. Review the highlighted paths.
            </p>
            <p v-if="!Object.keys(route.groups).length">No matching notes. Change your filters.</p>
            <details class="road" open v-for="(group, level) in route.groups">
                <summary>
                    Step {{ level }} <small>{{ group.length }} notes</small>
                </summary>
                <div class="row" v-for="n in group">
                    <div class="grow">
                        <button @click="openNote(n, $event)">{{ n.name }}</button><small
                            v-if="route.cycles.has(n.id)"
                            class="error"
                            >Circular path · </small
                        ><small>{{
                            needs(n.id).length
                                ? 'Prerequisites · ' +
                                  needs(n.id)
                                      .map((i) => i.name + (i.status === 'Understood' ? ' ✓' : ' (pending)'))
                                      .join(', ')
                                : 'No prerequisites'
                        }}</small>
                    </div>
                    <Status :n="n" />
                </div>
            </details>
        </div>
    </div>
</template>
