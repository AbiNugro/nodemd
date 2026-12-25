<script setup lang="ts">
import { due } from './study';
import {
    ui,
    prefs,
    space,
    db,
    sidebar,
    modal,
    go,
    menu,
    switchSpace,
    favs,
    openNote,
    actions,
    resize,
    dark,
    theme,
    notes,
} from './store';
import { nav } from './types';
import Tree from './Tree.vue';
import { ref } from 'vue';
const favorites = ref(true),
    categories = ref(true);
function spaces(e: MouseEvent) {
    menu(e, [
        ...db.spaces.map((s) => [s.icon, s.name, () => switchSpace(s.id), s.color]),
        ['Plus', 'Create new space', () => modal('New space')],
        ['Settings', 'Manage spaces', () => go('Manage Spaces')],
    ]);
}
</script>
<template>
    <aside class="sidebar" :style="{ width: (ui.tablet ? 292 : prefs.width) + 'px' }">
        <div class="brand">
            <img src="/logo-nodemd.png" alt="" />NodeMD
            <div class="grow" />
            <Btn icon="PanelLeft" label="Toggle sidebar · Ctrl Shift E" @click="sidebar" />
        </div>
        <button class="switch" @click="spaces">
            <span class="tile" :style="{ color: space.color }"><I :name="space.icon" :size="19" /></span
            ><span class="truncate">{{ space.name }}</span
            ><I name="ChevronsUpDown" class="ml-auto" />
        </button>
        <div class="sideScroll">
            <div class="cluster">
                <button @click="modal('Search')"><I name="Search" />Search <kbd>Ctrl K</kbd></button>
                <div class="flex items-center">
                    <button @click="modal('New note')">
                        <I name="SquarePen" />New Note <kbd>Alt N</kbd>
                    </button>
                    <Btn icon="Upload" label="Import Markdown" @click="modal('Import Markdown')" />
                </div>
            </div>
            <nav class="cluster">
                <button
                    v-for="key in ['Home', 'Files', 'All Notes', 'Graph View', 'Learning Roadmap', 'Study', 'PDFs']"
                    :class="{ active: ui.page === key }"
                    :aria-current="ui.page === key ? 'page' : undefined"
                    @click="go(String(key))"
                >
                    <I :name="nav[key]" />{{ key
                    }}<small class="ml-auto" v-if="key === 'All Notes'">{{ notes.length }}</small>
                    <small class="ml-auto studyCount" v-if="key === 'Study' && due.length"
                        >{{ due.length }} due</small
                    >
                </button>
            </nav>
            <div class="groupTitle">
                <button
                    class="grow"
                    aria-label="Favorites"
                    :class="{ active: ui.page === 'Favorites' }"
                    @click="go('Favorites')"
                >
                    <I name="Star" :size="15" />Favorites <small class="ml-auto">{{ favs.length }}</small>
                </button>
                <Btn
                    v-if="favs.length"
                    :icon="favorites ? 'ChevronDown' : 'ChevronRight'"
                    label="Toggle favorite notes"
                    @click="favorites = !favorites"
                    :aria-expanded="favorites"
                />
            </div>
            <template v-if="favorites"
                ><button
                    class="sideRow"
                    v-for="n in favs"
                    @contextmenu="actions($event, n)"
                    @click="openNote(n, $event)"
                    :class="{ active: n.id === ui.id }"
                >
                    <I
                        :name="n.icon"
                        :style="{ color: db.categories.find((c) => c.id === n.parent)?.color }"
                    /><span class="truncate">{{ n.name }}</span>
                </button></template
            >
            <div class="groupTitle">
                <button @click="categories = !categories" :aria-expanded="categories">
                    <I :name="categories ? 'ChevronDown' : 'ChevronRight'" :size="14" />Categories</button
                ><Btn icon="Plus" label="New category" @click="modal('New category')" />
            </div>
            <Tree parent="" v-if="categories" />
            <nav class="cluster secondaryNav" aria-label="Library tools">
                <button
                    v-for="key in ['Recent', 'Tags', 'Trash']"
                    :class="{ active: ui.page === key }"
                    :aria-current="ui.page === key ? 'page' : undefined"
                    @click="go(key)"
                >
                    <I :name="nav[key]" />{{ key }}
                </button>
            </nav>
        </div>
        <footer>
            <button
                class="min-w-0 grow"
                @click="
                    ui.setting = 'General';
                    go('Settings');
                "
            >
                <span class="avatar">{{
                    prefs.name
                        .split(' ')
                        .slice(0, 2)
                        .map((t) => t[0])
                        .join('')
                }}</span><span class="truncate">{{ prefs.name }}</span></button
            ><Btn icon="CircleHelp" label="Keyboard shortcuts" @click="modal('Keyboard shortcuts')" /><Btn
                :icon="dark ? 'Sun' : 'Moon'"
                label="Switch theme"
                @click="theme"
            /><Btn icon="Settings" label="Settings" @click="go('Settings')" />
        </footer>
        <div
            v-if="!ui.tablet"
            class="handle"
            @pointerdown.prevent="resize($event, (x) => (prefs.width = Math.max(224, Math.min(x, 420))))"
        />
    </aside>
</template>
