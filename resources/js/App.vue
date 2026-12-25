<script setup lang="ts">
import { defineAsyncComponent, watchEffect, onMounted, onUnmounted, ref, nextTick, watch } from 'vue';
import { nav } from './types';
import { droppedSources } from './markdownImport';
import { supported } from './attachments';
import { timer, clockText, runClock } from './study';
import { drafts, draftError, protectedLocally } from './drafts';
import {
    db,
    cat,
    ui,
    prefs,
    space,
    dark,
    sidebar,
    router,
    current,
    go,
    modal,
    actions,
    find,
    openNote,
    path,
    menu,
    toggle,
    save,
    exportWorkspace,
    reload,
    signOut,
    theme,
} from './store';
import Sidebar from './Sidebar.vue';
import Home from './Home.vue';
import FirstSpace from './FirstSpace.vue';
import Library from './Library.vue';
import Dialogs from './Dialogs.vue';
const Reader = defineAsyncComponent(() => import('./Reader.vue')),
    Explorer = defineAsyncComponent(() => import('./Explorer.vue')),
    Graph = defineAsyncComponent(() => import('./Graph.vue')),
    Study = defineAsyncComponent(() => import('./Study.vue')),
    Documents = defineAsyncComponent(() => import('./Documents.vue')),
    Settings = defineAsyncComponent(() => import('./Settings.vue')),
    Roadmap = defineAsyncComponent(() => import('./Roadmap.vue'));
const pop = ref<HTMLElement>(),
    tip = ref(''),
    dropTarget = ref(''),
    pos = ref({});
function handleFiles(event: DragEvent) {
    const transfer = event.dataTransfer;
    if (!transfer?.types.includes('Files')) return;
    if (
        !ui.dialog &&
        (event.target as Element).closest('.cmHost') &&
        (event.type === 'dragover' ||
            (transfer.files.length && Array.from(transfer.files).every((f) => supported(f.name))))
    ) {
        dropTarget.value = '';
        return;
    }
    event.preventDefault();
    if (ui.dialog || !space.value) return;
    event.stopPropagation();
    const category =
        (event.target as Element).closest<HTMLElement>('[data-category]')?.dataset.category ??
        (['Category', 'Files'].includes(ui.page) ? cat(ui.id)?.id || '' : '');
    if (event.type === 'dragover') {
        transfer.dropEffect = 'copy';
        dropTarget.value = cat(category)?.name || space.value.name;
    } else {
        dropTarget.value = '';
        modal('Import Markdown', { category, sources: droppedSources(transfer) });
    }
}
watchEffect(() => {
    const d = document.documentElement;
    d.classList.toggle('dark', dark.value);
    d.classList.toggle('reduced', prefs.reduce);
    d.style.setProperty('--accent', dark.value && prefs.accent === '#5954e8' ? '#928eff' : prefs.accent);
    d.style.fontSize = prefs.size + 'px';
    d.style.fontFamily = prefs.font + ',system-ui,sans-serif';
});
function close(id: string) {
    toggle(prefs.tabs, id);
    if (prefs.pins.includes(id)) toggle(prefs.pins, id);
    if (ui.id === id) {
        const n = find(prefs.tabs.at(-1));
        n ? openNote(n) : go('Home');
    }
}
function tabs(e: MouseEvent, id: string) {
    menu(e, [
        [
            'Pin',
            prefs.pins.includes(id) ? 'Unpin' : 'Pin',
            () => {
                toggle(prefs.pins, id);
                prefs.tabs.sort((a, b) => +prefs.pins.includes(b) - +prefs.pins.includes(a));
            },
        ],
        [
            'X',
            'Close others',
            () => {
                prefs.tabs = [id];
                openNote(find(id));
            },
        ],
        [
            'X',
            'Close all',
            () => {
                prefs.tabs = [];
                prefs.pins = [];
                go('Home');
            },
        ],
    ]);
}
function key(e: KeyboardEvent) {
    if (ui.dialog || e.defaultPrevented) return;
    const k = e.key.toLowerCase(),
        ctrl = e.ctrlKey || e.metaKey;
    if (k === 'escape') {
        if (ui.menu) {
            ui.menu.trigger?.focus?.();
            ui.menu = null;
        } else if (ui.panel) ui.panel = '';
        else if (ui.drawer) ui.drawer = false;
        else ui.focus = false;
        return;
    }
    if (ctrl && k === 's') save();
    else if (ctrl && k === 'enter' && current.value) ui.mode = ui.mode === 'Read' ? 'Edit' : 'Read';
    else if (ctrl && k === 'k') modal('Search');
    else if ((e.target as Element).closest('input,textarea,select,[contenteditable]')) return;
    else if (ctrl && (k === 'k' || (e.shiftKey && k === 'f'))) modal('Search');
    else if (e.altKey && k === 'n') modal('New note');
    else if (space.value && ctrl && e.shiftKey && k === 'e') sidebar();
    else if (space.value && ctrl && e.shiftKey && k === 'g') go('Graph View');
    else return;
    e.preventDefault();
}
function resize() {
    ui.tablet = innerWidth < 1024;
    ui.mobile = innerWidth < 768;
    if (ui.mobile && ui.mode === 'Split') ui.mode = 'Edit';
    ui.menu = null;
}
function focus(e: FocusEvent) {
    const el = e.target as HTMLElement;
    tip.value = '';
    if (el.matches('button[title]:focus-visible') && !ui.dialog) {
        const r = el.getBoundingClientRect();
        tip.value = el.title;
        pos.value = {
            left: Math.min(r.left, innerWidth - 170) + 'px',
            top: (r.bottom > innerHeight - 44 ? r.top - 36 : r.bottom + 3) + 'px',
        };
    }
}
watch(
    () => ui.id,
    () =>
        nextTick(() =>
            document.querySelector('.tabs .active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
        ),
);
watch(
    () => ui.menu,
    async (m) => {
        if (m) {
            await nextTick();
            const p = pop.value;
            if (!p) return;
            p.style.left = Math.max(6, Math.min(m.x, innerWidth - p.offsetWidth - 8)) + 'px';
            p.style.top = Math.max(6, Math.min(m.y, innerHeight - p.offsetHeight - 8)) + 'px';
            p.querySelector('button')?.focus({ preventScroll: true });
        }
    },
);
let stopClock: () => void;
onMounted(() => {
    stopClock = runClock();
    window.addEventListener('keydown', key);
    window.addEventListener('resize', resize);
    window.addEventListener('focusin', focus);
});
onUnmounted(() => {
    stopClock();
    window.removeEventListener('keydown', key);
    window.removeEventListener('resize', resize);
    window.removeEventListener('focusin', focus);
});
</script>
<template>
    <div
        class="shell"
        @dragover.capture="handleFiles"
        @drop.capture="handleFiles"
        @dragleave="!$event.relatedTarget && (dropTarget = '')"
        @dragend="ui.drag = ''; ui.draggedFiles = []"
        @pointerdown.capture="
            tip = '';
            if (!pop?.contains($event.target as Node)) ui.menu = null;
        "
        :class="{ compact: prefs.density === 'Compact' }"
    >
        <div class="veil" v-if="space && ui.drawer && ui.tablet" @click="ui.drawer = false" />
        <Sidebar v-if="space && !ui.focus && (ui.tablet ? ui.drawer : !prefs.hidden)" />
        <main :inert="!!space && ui.drawer && ui.tablet && !ui.focus">
            <header v-if="!space" class="top firstTop">
                <button class="brand" aria-label="NodeMD home" @click="go('Home')">
                    <img src="/logo-nodemd.png" alt="" />NodeMD
                </button>
                <div class="grow" />
                <Btn :icon="dark ? 'Sun' : 'Moon'" label="Toggle theme" @click="theme" />
                <Btn
                    v-if="ui.page !== 'Settings'"
                    icon="Settings"
                    label="Settings"
                    @click="
                        ui.setting = 'General';
                        go('Settings');
                    "
                />
                <button v-else class="btn" @click="go('Home')">Back</button>
                <button v-if="ui.page !== 'Settings'" class="btn" @click="signOut()">Sign out</button>
            </header>
            <header v-else-if="!ui.focus" class="top">
                <Btn
                    v-if="ui.tablet || prefs.hidden"
                    :icon="ui.tablet ? 'Menu' : 'PanelLeft'"
                    label="Toggle sidebar · Ctrl Shift E"
                    @click="sidebar"
                />
                <Btn icon="ChevronLeft" label="Back" @click="router.back()" /><Btn
                    icon="ChevronRight"
                    label="Forward"
                    @click="router.forward()"
                />
                <div class="crumb flex items-center min-w-0">
                    <button class="desktop" @click="go(ui.page === 'Files' ? 'Files' : 'Home')">{{ space.name }}</button><span class="desktop"
                        >/</span
                    >
                    <template v-for="c in path(current?.parent || cat(ui.id)?.parent)" :key="c.id"
                        ><button class="desktop" @click="go(ui.page === 'Files' ? 'Files' : 'Category', c.id)">{{ c.name }}</button
                        ><span class="desktop">/</span></template
                    >
                    <strong class="truncate">{{
                        current?.name || (['Category', 'Files'].includes(ui.page) && cat(ui.id) ? cat(ui.id).name : ui.page)
                    }}</strong>
                </div>
                <div class="grow" />
                <button
                    v-if="timer && ui.page !== 'Study'"
                    class="timerLink"
                    @click="go('Study')"
                    :aria-label="'Study timer ' + clockText"
                >
                    <I :name="timer.deadline ? 'Clock3' : 'Pause'" :size="15" />{{ clockText }}
                </button>
                <Btn icon="Search" label="Search · Ctrl K" @click="modal('Search')" />
                <template v-if="current"
                    ><Btn
                        icon="Star"
                        label="Favorite"
                        :class="{ gold: current.favorite }"
                        @click="current.favorite = !current.favorite" /><Btn
                        v-if="!ui.mobile"
                        icon="Maximize"
                        label="Focus mode"
                        @click="ui.focus = true" /><Btn
                        v-if="!ui.mobile"
                        icon="PanelRight"
                        label="Document properties"
                        @click="ui.panel = ui.panel ? '' : 'Properties'" /><Btn
                        icon="Ellipsis"
                        label="More options"
                        @click="actions($event, current)"
                /></template>
                <template v-else
                    ><Btn :icon="dark ? 'Sun' : 'Moon'" label="Toggle theme" @click="theme" /><Btn
                        icon="Ellipsis"
                        label="More options"
                        @click="
                            menu($event, [
                                ['Settings', 'Settings', () => go('Settings')],
                                ['Keyboard', 'Keyboard shortcuts', () => modal('Keyboard shortcuts')],
                                ['Library', 'Manage spaces', () => go('Manage Spaces')],
                            ])
                        "
                /></template>
            </header>
            <div v-if="draftError" role="alert" class="error syncAlert">
                Local drafts unavailable. Save before leaving or download a backup.
                <button @click="exportWorkspace">Download backup</button>
            </div>
            <div v-if="drafts.length" class="syncAlert" role="status">
                Unsaved notes found on this device.
                <button @click="modal('Recover drafts')">Review drafts</button>
            </div>
            <div v-if="ui.error" role="alert" class="error syncAlert">
                {{
                    ui.conflict && !protectedLocally
                        ? 'Another tab saved changes. Download a backup before reloading.'
                        : ui.error
                }}
                <span v-if="protectedLocally">Note drafts saved locally.</span>
                <button v-if="!ui.conflict" @click="save">Retry</button>
                <button @click="exportWorkspace">Download backup</button>
                <button @click="reload">{{ ui.conflict ? 'Reload latest' : 'Reload' }}</button>
                <button @click="signOut(true)">Sign out without saving</button>
                <button
                    @click="
                        go('Settings');
                        ui.setting = 'Workspace Data';
                    "
                >
                    Workspace Data
                </button>
            </div>
            <div class="syncAlert" v-if="!current && !prefs.autosave && ui.saved === 'Unsaved'">
                <button @click="save">Save workspace · Ctrl S</button>
            </div>
            <div class="tabs flex" v-if="prefs.tabs.some(find) && !ui.focus">
                <template v-for="id in prefs.tabs" :key="id"
                    ><div
                        v-if="find(id)"
                        class="flex items-center"
                        :class="{ active: current?.id === id }"
                        draggable="true"
                        @dragstart="ui.drag = id"
                        @dragover.prevent
                        @drop.prevent="
                            prefs.tabs.includes(ui.drag) &&
                            prefs.tabs.splice(
                                prefs.tabs.indexOf(id),
                                0,
                                ...prefs.tabs.splice(prefs.tabs.indexOf(ui.drag), 1),
                            )
                        "
                        @contextmenu="tabs($event, id)"
                        @auxclick.middle="close(id)"
                    >
                        <button @click="openNote(find(id))">
                            <I :name="prefs.pins.includes(id) ? 'Pin' : 'FileText'" :size="14" /><span
                                class="truncate"
                                >{{ find(id).name }}</span
                            >{{ ui.saved !== 'Saved' && id === ui.id ? '•' : '' }}</button
                        ><Btn icon="X" label="Close tab" @click="close(id)" /></div
                ></template>
            </div>
            <FirstSpace v-if="!space && ui.page !== 'Settings'" />
            <Home v-else-if="ui.page === 'Home'" /><Reader v-else-if="current" :key="ui.id" /><Graph
                v-else-if="ui.page === 'Graph View'"
            /><Settings v-else-if="ui.page === 'Settings'" /><Roadmap
                v-else-if="ui.page === 'Learning Roadmap'"
            /><Study v-else-if="ui.page === 'Study'" :key="prefs.space + '/' + ui.id" />
            <Documents v-else-if="ui.page === 'PDFs'" :key="prefs.space + '/' + ui.id" />
            <Explorer v-else-if="ui.page === 'Files'" :key="prefs.space + '/' + ui.id" />
            <Library v-else :key="ui.page + ui.id" />
            <nav v-if="space && ui.mobile && !ui.focus && !current" class="bottom">
                <button
                    v-for="a in ['Home', 'All Notes', 'New', 'Graph View', 'More']"
                    :class="{ active: ui.page === a }"
                    @click="a === 'More' ? sidebar() : a === 'New' ? modal('New note', cat(ui.id)) : go(a)"
                >
                    <I :name="nav[a] || (a === 'New' ? 'Plus' : 'Menu')" :size="20" />{{
                        a === 'All Notes' ? 'Notes' : a.replace(' View', '')
                    }}
                </button>
            </nav>
        </main>
        <div
            class="popover"
            ref="pop"
            v-if="ui.menu"
            @keydown.down.prevent="($event.target as HTMLElement).nextElementSibling?.['focus']()"
            @keydown.up.prevent="($event.target as HTMLElement).previousElementSibling?.['focus']()"
        >
            <button
                v-for="a in ui.menu.items"
                @click="
                    ui.menu = null;
                    a[2]();
                "
            >
                <I :name="a[0]" :style="{ color: a[3] }" />{{ a[1] }}
            </button>
        </div>
        <Dialogs v-if="ui.dialog" :key="ui.dialog" />
        <div v-if="dropTarget" class="toast pointer-events-none" role="status">
            <I name="FileUp" />Drop to import Markdown into {{ dropTarget }}
        </div>
        <div class="toast" role="status" v-if="ui.toast && !dropTarget">
            {{ ui.toast
            }}<button
                v-if="ui.undo"
                @click="
                    ui.undo();
                    ui.toast = '';
                "
            >
                Undo
            </button>
        </div>
        <div class="tooltip" :style="pos" v-if="tip">{{ tip }}</div>
    </div>
</template>
