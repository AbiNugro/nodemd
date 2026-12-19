<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue';
import {
    prefs,
    db,
    ui,
    modal,
    go,
    openNote,
    recent,
    cat,
    theme,
    sidebar,
    current,
    switchSpace,
} from './store';
import { nav } from './types';
const input = ref(''),
    query = ref(''),
    index = ref(0),
    results = ref<HTMLElement>();
let timer;
watch(input, (s) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
        query.value = s.trim().toLowerCase();
        index.value = 0;
    }, 100);
});
const items = computed(() => {
    const q = query.value,
        rows: { name: string; icon: string; run: () => void; detail: string }[] = [];
    const add = (name: string, icon: string, run: () => void, detail = '', body = '') => {
        const pos = body.toLowerCase().indexOf(q);
        if (!q || pos >= 0 || (name + ' ' + detail).toLowerCase().includes(q))
            rows.push({
                name,
                icon,
                run,
                detail: detail + (q && pos >= 0 ? ' · ' + body.slice(Math.max(0, pos - 22), pos + 60) : ''),
            });
    };
    if (!q) for (const t of prefs.recent) add(t, 'History', () => (input.value = t));
    for (const n of q ? db.notes.filter((n) => !n.deleted) : recent.value.slice(0, 4))
        add(
            n.name,
            n.icon,
            () => openNote(n),
            [db.spaces.find((s) => s.id === n.space)?.name, cat(n.parent)?.name, n.status, ...n.tags]
                .filter(Boolean)
                .join(' / '),
            n.body,
        );
    for (const c of ['New note', 'New category', 'Import Markdown'])
        add(c, c === 'Import Markdown' ? 'Upload' : 'Plus', () => modal(c));
    for (const [name, icon] of Object.entries({ ...nav, Settings: 'Settings' }))
        add(name, icon, () => go(name));
    add('Toggle dark mode', 'Moon', theme);
    add('Toggle sidebar', 'PanelLeft', sidebar);
    if (current.value) add('Toggle focus mode', 'Maximize', () => (ui.focus = !ui.focus));
    if (q) {
        for (const c of db.categories.filter((i) => !i.deleted))
            add(c.name, c.icon, () => go('Category', c.id), 'Category');
        for (const s of db.spaces) add(s.name, s.icon, () => switchSpace(s.id), 'Space');
        for (const t of db.tags) add(t.name, 'Tag', () => go('Tag', t.id), 'Tag');
    }
    return rows.slice(0, 100);
});
function run(i: number) {
    clearTimeout(timer);
    if (input.value.trim().toLowerCase() !== query.value) {
        query.value = input.value.trim().toLowerCase();
        i = 0;
    }
    const a = items.value[i];
    if (!a) return;
    if (a.icon !== 'History') {
        ui.dialog = '';
        if (query.value) prefs.recent = [...new Set([query.value, ...prefs.recent])].slice(0, 4);
    }
    a.run();
}
function move(by: number) {
    index.value = (index.value + by + items.value.length) % (items.value.length || 1);
    nextTick(() => results.value.children[index.value]?.scrollIntoView({ block: 'nearest' }));
}
function parts(s: string) {
    const k = query.value ? s.toLowerCase().indexOf(query.value) : -1;
    return k < 0 ? [s] : [s.slice(0, k), s.slice(k, k + query.value.length), s.slice(k + query.value.length)];
}
</script>
<template>
    <div @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)">
        <div class="flex items-center px-4">
            <I name="Search" /><input
                autofocus
                aria-label="Search workspace"
                type="search"
                placeholder="Search notes, spaces, tags or commands…"
                v-model="input"
                @keydown.enter.prevent="run(index)"
            /><Btn icon="X" label="Close" @click="ui.dialog = ''" />
        </div>
        <div ref="results" class="results">
            <button v-for="(item, i) in items" :class="{ active: i === index }" @click="run(i)">
                <I :name="item.icon" /><span class="min-w-0 truncate"
                    ><component v-for="(part, k) in parts(item.name)" :is="k === 1 ? 'mark' : 'span'">{{
                        part
                    }}</component
                    ><small class="truncate"
                        ><component v-for="(part, k) in parts(item.detail)" :is="k === 1 ? 'mark' : 'span'">{{
                            part
                        }}</component></small
                    ></span
                >
            </button>
            <div class="empty" v-if="!items.length">
                <I name="Search" />No results. Try a different title or command.
            </div>
        </div>
    </div>
</template>
