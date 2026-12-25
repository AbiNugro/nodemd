<script setup lang="ts">
import { computed, ref, watch, nextTick, onMounted, defineAsyncComponent } from 'vue';
import {
    current,
    db,
    go,
    notes,
    ui,
    prefs,
    space,
    cat,
    words,
    minutes,
    connections,
    age,
    modal,
    save,
    rename,
    openNote,
    resolve,
    isWikiPath,
    copy,
    dark,
    router,
    resize,
    actions,
    getAttachment,
    localAttachment,
    notify,
} from './store';
import { repository } from './repository';
import { imageFile } from './attachments';
import { render, diagrams } from './markdown';
import Connections from './Connections.vue';
const Editor = defineAsyncComponent(() => import('./Editor.vue'));
function assist() {
    const selection = window.getSelection();
    const text =
        selection &&
        content.value?.contains(selection.anchorNode) &&
        content.value.contains(selection.focusNode)
            ? selection.toString()
            : '';
    modal('Learning assistant', { note: n, text });
}
const n = current.value,
    editor = ref(),
    panel = ref<HTMLElement>(),
    container = ref<HTMLElement>(),
    content = ref<HTMLElement>(),
    ratio = ref(50),
    wide = ref(false),
    progress = ref(0),
    active = ref(''),
    outline = ref<any[]>([]),
    preview = ref<any>();
const html = computed(() => (ui.mode === 'Edit' ? '' : render(n))),
    index = computed(() => notes.value.indexOf(n));
const links = computed(() => connections(n.id));
const backlinks = computed(
    () => links.value.filter((e) => e.type === 'Internal link' && e.to === n.id).length,
);
function showLinks() {
    ui.focus = false;
    ui.panel = ui.panel === 'Connections' ? '' : 'Connections';
}
let syncing = '',
    reset;
function scroll(el: HTMLElement, source: string) {
    const value = el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight);
    if (source === 'reader') {
        progress.value = value;
        n.position = Math.max(0, Math.round(el.scrollTop));
        const top = el.getBoundingClientRect().top;
        active.value =
            outline.value.filter((h) => h.el.getBoundingClientRect().top <= top + 64).at(-1)?.id || '';
    }
    if (ui.mode !== 'Split' || !prefs.sync || (syncing && syncing !== source)) return;
    syncing = source;
    clearTimeout(reset);
    reset = setTimeout(() => (syncing = ''), 110);
    if (source === 'reader') editor.value?.scroll(value);
    else if (panel.value)
        panel.value.scrollTop = (panel.value.scrollHeight - panel.value.clientHeight) * value;
}
function headingKey(text: string) {
    return text
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
        .replace(/\s+/g, '-');
}
function jump(id: string) {
    if (!id) return;
    const el =
        content.value?.querySelector('#' + CSS.escape(id)) ||
        outline.value.find((h) => headingKey(h.text) === headingKey(id))?.el;
    el?.scrollIntoView({
        behavior:
            prefs.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
}
const images = new Map<string, Promise<string>>();
async function displayImage(el: HTMLImageElement) {
    const item = localAttachment(n, el.dataset.local);
    if (!item || !imageFile.test(item.name)) {
        el.removeAttribute('src');
        el.title = 'Image not found';
        return;
    }
    const type = item.name.split('.').pop().toLowerCase().replace(/^jpg$/, 'jpeg');
    try {
        if (!images.has(item.id)) images.set(item.id, repository.attachment(item));
        const data = await images.get(item.id);
        if (el.isConnected && localAttachment(n, el.dataset.local)?.id === item.id) {
            el.src = 'data:image/' + type + ';base64,' + data;
            el.title = item.name;
        }
    } catch {
        images.delete(item.id);
        el.title = 'Unable to load image';
    }
}
async function refresh() {
    await nextTick();
    if (!content.value) return;
    content.value.querySelectorAll<HTMLImageElement>('img[data-local]').forEach(displayImage);
    outline.value = Array.from(content.value.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6')).map(
        (el) => ({ el, id: el.id, text: el.textContent.slice(0, -1), level: +el.tagName[1] }),
    );
    await diagrams(content.value, dark.value);
}
onMounted(async () => {
    await refresh();
    if (router.currentRoute.value.hash) jump(router.currentRoute.value.hash.slice(1));
    else if (panel.value) panel.value.scrollTop = n.position || 0;
});
watch([html, () => ui.mode, dark], refresh);
watch(
    () => [
        n.parent,
        db.attachments.map((a) => a.id),
        db.categories.map((c) => [c.name, c.parent, c.deleted]),
    ],
    refresh,
);
function follow(key: string, e: MouseEvent, wikiLink: boolean) {
    preview.value = null;
    const target = resolve(key, n, wikiLink);
    let fragment = key.includes('#') ? key.slice(key.indexOf('#') + 1) : '';
    try {
        fragment = decodeURIComponent(fragment);
    } catch {
        notify('Invalid heading link.');
        return;
    }
    const plain = wikiLink && !isWikiPath(key);
    if (plain) {
        const title = key.split('#', 1)[0].trim().toLowerCase();
        const matches = notes.value.filter((i) => i.name.toLowerCase() === title);
        if (matches.length > 1) return modal('Choose note', matches);
    }
    if (key.startsWith('#') || target === n) jump(fragment);
    else if (target) openNote(target, e, fragment);
    else if (plain) modal('New note', key);
    else {
        const attachment = localAttachment(n, key);
        if (attachment) getAttachment(attachment);
        else notify('File not found in this space.');
    }
}
function click(e: MouseEvent) {
    const b = (e.target as Element).closest<HTMLElement>('button,a');
    if (!b) return;
    const key = b.dataset.wiki,
        action = b.dataset.action;
    if (key) follow(key, e, true);
    if (action === 'copy') {
        copy(b.parentElement.nextElementSibling.textContent);
        b.innerText = 'Copied';
        setTimeout(() => (b.innerText = 'Copy'), 1300);
    }
    if (action === 'wrap') b.parentElement.nextElementSibling.classList.toggle('wrapCode');
    if (action === 'heading') copy(location.href.split('#')[0] + '#/Note/' + n.id + '#' + b.parentElement.id);
    if (b.tagName === 'A') {
        e.preventDefault();
        const url = b.getAttribute('href') || '';
        if (/^https?:|^mailto:/i.test(url)) window.open(url, '_blank', 'noopener,noreferrer');
        else follow(url, e, false);
    }
}
function hover(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('button[data-wiki],a');
    const key = el?.dataset.wiki || el?.getAttribute('href');
    const t = key && resolve(key, n, !!el.dataset.wiki);
    preview.value = t
        ? { t, x: Math.min(innerWidth - 282, e.clientX), y: Math.min(innerHeight - 190, e.clientY + 16) }
        : null;
}
function drag(e: PointerEvent) {
    const r = container.value.getBoundingClientRect();
    resize(e, (x) => (ratio.value = Math.max(25, Math.min(75, (100 * (x - r.left)) / r.width))));
}
</script>
<template>
    <div class="docBar flex items-center gap-1">
        <button
            v-for="m in ui.mobile ? ['Read', 'Edit'] : ['Read', 'Edit', 'Split']"
            :class="{ active: m === ui.mode }"
            :aria-pressed="m === ui.mode"
            @click="ui.mode = m"
        >
            <I :name="m === 'Edit' ? 'SquarePen' : m === 'Read' ? 'BookOpen' : 'Columns2'" :size="15" />{{
                m
            }}
        </button>
        <div class="grow" />
        <button @click="save" title="Save · Ctrl S" class="saveState" aria-live="polite">
            <I
                :name="
                    ui.saved === 'Saved'
                        ? 'CloudCheck'
                        : ui.saved === 'Save failed'
                          ? 'CircleAlert'
                          : 'CircleDot'
                "
                :size="15"
            />{{ ui.saved }}
        </button>
        <Btn
            v-if="ui.mode !== 'Read'"
            :icon="prefs.hideToolbar ? 'Eye' : 'EyeOff'"
            :label="prefs.hideToolbar ? 'Show formatting toolbar' : 'Hide formatting toolbar'"
            @click="prefs.hideToolbar = !prefs.hideToolbar"
        />
        <Btn v-if="ui.mode === 'Edit'" icon="Waypoints" label="Connections" @click="showLinks" />
        <Btn
            v-if="!ui.mobile || ui.mode !== 'Edit'"
            icon="Expand"
            label="Full width"
            @click="wide = !wide"
        /><Btn v-if="ui.focus" icon="Minimize" label="Exit focus" @click="ui.focus = false" /><Btn
            v-else
            icon="List"
            label="Outline"
            @click="ui.panel = ui.panel === 'Outline' ? '' : 'Outline'"
        />
    </div>
    <div class="flex flex-1 min-h-0">
        <div ref="container" class="flex flex-1 min-w-0 relative">
            <Editor
                v-if="ui.mode !== 'Read'"
                ref="editor"
                :n="n"
                :style="{ width: ui.mode === 'Edit' ? '100%' : ratio + '%' }"
                @scroll="scroll($event, 'editor')"
            />
            <div v-if="ui.mode === 'Split'" class="divider" @pointerdown.prevent="drag" />
            <div
                v-if="ui.mode !== 'Edit'"
                class="scroll min-w-0 relative"
                ref="panel"
                @scroll="scroll(panel, 'reader')"
            >
                <div
                    v-if="prefs.progress"
                    class="readingProgress"
                    :style="{ transform: 'scaleX(' + progress + ')' }"
                />
                <div class="document" :style="{ maxWidth: wide ? 'none' : prefs.content + 84 + 'px' }">
                    <div class="bar">
                        <I
                            :name="n.icon"
                            :size="30"
                            :style="{ color: cat(n.parent)?.color || 'var(--accent)' }"
                        /><small>{{ cat(n.parent)?.name }}</small>
                    </div>
                    <h1
                        contenteditable="plaintext-only"
                        aria-label="Document title"
                        @keydown.ctrl.s="($event.target as HTMLElement).blur()"
                        @keydown.meta.s="($event.target as HTMLElement).blur()"
                        @keydown.enter.prevent="($event.target as HTMLElement).blur()"
                        @blur="
                            rename(n, ($event.target as HTMLElement).innerText.trim());
                            ($event.target as HTMLElement).innerText = n.name;
                        "
                    >
                        {{ n.name }}
                    </h1>
                    <div class="bar">
                        <Status :n="n" /><button class="link" @click="modal('Edit tags', [n])">
                            {{ n.tags.map((t) => '#' + t).join(' ') || '+ Tags' }}</button
                        ><small>{{ minutes(n) }} · Updated {{ age(n.updated) }}</small>
                    </div>
                    <div class="noteTools">
                        <button
                            class="connectionCount"
                            :aria-expanded="ui.panel === 'Connections'"
                            @click="showLinks"
                        >
                            <I name="Waypoints" :size="15" />{{ links.length }}
                            {{ links.length === 1 ? 'connection' : 'connections' }} <span>·</span
                            >{{ backlinks }}
                            {{ backlinks === 1 ? 'backlink' : 'backlinks' }}
                            <I name="ChevronRight" :size="14" />
                        </button>
                        <button class="connectionCount addFlashcard" @click="modal('New flashcard', n.id)">
                            <I name="Layers" :size="15" /> New flashcard
                        </button>
                        <button class="connectionCount" @click="modal('Import PDF', n.id)">
                            <I name="FileUp" :size="15" />Attach PDF
                        </button>
                        <button class="connectionCount" @mousedown.prevent @click="assist">
                            <I name="Sparkles" :size="15" />Learning assistant
                        </button>
                    </div>
                    <button
                        class="pdfAttachment"
                        v-for="doc in db.documents.filter((d) => d.note_id === n.id)"
                        :key="doc.id"
                        @click="go('PDFs', doc.id)"
                    >
                        <I name="FileText" /><span class="truncate">{{ doc.filename }}</span
                        ><small>{{ doc.annotations.length }} annotations</small
                        ><I name="ArrowUpRight" :size="14" />
                    </button>
                    <article
                        :key="String(dark)"
                        class="prose"
                        ref="content"
                        :style="{
                            fontSize: prefs.reading + 'px',
                            lineHeight: prefs.spacing,
                            fontFamily: prefs.readingFont,
                        }"
                        v-html="html"
                        @click="click"
                        @mouseover="hover"
                        @mouseleave="preview = null"
                    />
                    <Connections :n="n" />
                    <div class="flex justify-between gap-4 mt-10">
                        <button v-if="index" @click="openNote(notes[index - 1])">
                            <I name="ArrowLeft" />{{ notes[index - 1].name }}</button
                        ><button v-if="notes[index + 1]" class="ml-auto" @click="openNote(notes[index + 1])">
                            {{ notes[index + 1].name }}<I name="ArrowRight" />
                        </button>
                    </div>
                </div>
            </div>
        </div>
        <aside class="inspector scroll" v-if="ui.panel && !ui.focus">
            <div class="flex items-center justify-between mb-5">
                <select aria-label="Inspector tab" v-model="ui.panel">
                    <option>Outline</option>
                    <option>Properties</option>
                    <option>Connections</option></select
                ><Btn icon="X" label="Close inspector" @click="ui.panel = ''" />
            </div>
            <template v-if="ui.panel === 'Outline'"
                ><button
                    class="w-full p-2 text-left"
                    :style="{ paddingLeft: 10 * h.level + 'px' }"
                    v-for="h in outline"
                    :class="{ active: h.id === active }"
                    @click="
                        if (ui.mode === 'Edit') ui.mode = 'Read';
                        nextTick(() => jump(h.id));
                        if (ui.tablet) ui.panel = '';
                    "
                >
                    {{ h.text }}
                </button>
                <p v-if="!outline.length">Add Markdown headings to build your outline.</p></template
            >
            <template v-else
                ><div class="grid gap-4" v-if="ui.panel === 'Properties'">
                    <strong>{{ space.name }}</strong><button @click="modal('Move', [n])">
                        <I name="Folder" />{{ cat(n.parent)?.name || 'Uncategorized' }}</button
                    ><button @click="modal('Edit tags', [n])">
                        <I name="Tags" />{{ n.tags.join(', ') || 'Edit tags' }}
                    </button>
                    <div><Status :n="n" /></div>
                    <button @click="modal('Version history', n)"><I name="History" />Version history</button>
                    <small
                        >Created {{ new Date(n.created).toLocaleDateString() }}<br />Modified
                        {{ new Date(n.updated).toLocaleDateString() }}<br />{{ words(n) }} words ·
                        {{ minutes(n) }} · {{ connections(n.id).length }} connections</small
                    >
                </div>
                <Connections :n="n"
            /></template>
        </aside>
    </div>
    <div class="statusbar">
        <button @click="modal('Rename', n)" class="truncate">{{ n.name }}</button><small
            >{{ words(n) }} words · {{ n.body.length }} characters · {{ minutes(n) }}</small
        >
    </div>
    <div v-if="preview" class="previewTip" :style="{ left: preview.x + 'px', top: preview.y + 'px' }">
        <b>{{ preview.t.name }}</b>
        <p class="line-clamp-3">{{ preview.t.body }}</p>
        <small>{{ cat(preview.t.parent)?.name }} · {{ preview.t.status }}</small>
    </div>
</template>
