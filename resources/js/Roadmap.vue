<script setup lang="ts">
import { computed } from 'vue';
import { notes, cats, within, edges, find, openNote, router, go } from './store';
import { states } from './types';
import { progress } from './learning';
const filters = computed(() => router.currentRoute.value.query);
function updateFilters(category: string, status: string) {
    router.replace({
        path: '/Learning Roadmap',
        query: { category: category || undefined, status: status || undefined },
    });
}
const category = computed<string>({
    get: () => cats.value.find((c) => c.id === filters.value.category)?.id || '',
    set: (id: string) => updateFilters(id, status.value),
});
const status = computed<string>({
    get: () => states.find((s) => s === filters.value.status) || '',
    set: (name: string) => updateFilters(category.value, name),
});
const scope = computed(() => notes.value.filter((n) => within(n, category.value)));
const total = computed(() => progress(scope.value));
const needs = (id: string) =>
    edges.value.filter((e) => e.from === id && e.type === 'Prerequisite').map((e) => find(e.to));
const route = computed(() => {
    const levels = new Map<string, number>(),
        stack = new Set<string>(),
        cycles = new Set<string>();
    function visit(id: string) {
        if (stack.has(id)) {
            const path = [...stack];
            for (const k of path.slice(path.indexOf(id))) cycles.add(k);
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
    for (const n of scope.value.filter((n) => !status.value || status.value === n.status))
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
            <div class="pageHead">
                <h1 class="grow">Learning Roadmap</h1>
                <button class="btn" @click="go('Graph View')"><I name="Waypoints" />Graph View</button>
            </div>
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
                <button class="link" v-if="status || category" @click="updateFilters('', '')">
                    Clear filters
                </button>
            </div>
            <div class="roadSummary paper" v-if="scope.length">
                <div class="flex flex-wrap items-center gap-2">
                    <strong class="grow">{{
                        cats.find((c) => c.id === category)?.name || 'Space progress'
                    }}</strong>
                    <small>{{ total.done }} of {{ total.count }} understood</small>
                    <strong>{{ total.percent }}%</strong>
                </div>
                <progress aria-label="Notes understood" :max="total.count" :value="total.done" />
            </div>
            <button class="primary !whitespace-normal" v-if="next" @click="openNote(next)">
                Continue learning · {{ next.name }}<I name="ArrowRight" />
            </button>
            <p class="error" v-if="route.cycles.size">
                Circular prerequisites detected. Review the highlighted paths.
            </p>
            <p v-if="!Object.keys(route.groups).length">
                {{
                    !notes.length
                        ? 'Create a note to start your roadmap.'
                        : 'No matching notes. Change your filters.'
                }}
            </p>
            <details class="road" open v-for="(group, level) in route.groups">
                <summary>
                    Step {{ level }}
                    <small>{{
                        status
                            ? group.length + (group.length === 1 ? ' note' : ' notes')
                            : progress(group).done + ' of ' + group.length + ' understood'
                    }}</small>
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
