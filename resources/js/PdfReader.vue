<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import { TextLayer, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist';
import { markColors, uid, type Annotation, type Note, type PdfDocument } from './types';
import { afterSave, go, modal, notify, openNote, ui, save } from './store';
import { download, repository } from './repository';
import { appendMaterial, materialCard } from './assistant';
import { loadPdf } from './pdf';

const { doc, note } = defineProps<{ doc: PdfDocument; note: Note }>();
const frame = ref<HTMLElement>(),
    sheet = ref<HTMLElement>(),
    list = ref<HTMLElement>();
const page = ref(1),
    pages = ref(0),
    zoom = ref(1),
    width = ref(0);
const reading = ref(true),
    error = ref(''),
    selected = ref(''),
    pageText = ref('');
const draft = ref<Annotation>(),
    panel = ref(!ui.mobile),
    focusId = ref('');
const marks = computed(() => doc.annotations.filter((a) => a.page === page.value));
const ordered = computed(() => [...doc.annotations].sort((a, b) => a.page - b.page));
let loading: ReturnType<typeof loadPdf>, pdf: PDFDocumentProxy, renderTask: RenderTask, textLayer: TextLayer;
let revision = 0,
    disposed = false;
const observer = new ResizeObserver(() => (width.value = frame.value.clientWidth));
async function open() {
    error.value = '';
    reading.value = true;
    try {
        const file = await repository.pdf(doc);
        if (disposed) return;
        loading = loadPdf(Uint8Array.from(atob(file), (c) => c.charCodeAt(0)));
        pdf = await loading.promise;
        if (disposed) return;
        pages.value = pdf.numPages;
        await draw();
    } catch {
        error.value = 'Could not open this PDF. Reconnect and try again.';
        reading.value = false;
    }
}
async function draw() {
    if (!pdf || !width.value || disposed) return;
    const r = ++revision;
    renderTask?.cancel();
    textLayer?.cancel();
    reading.value = true;
    error.value = '';
    selected.value = '';
    pageText.value = '';
    try {
        const active = await pdf.getPage(page.value);
        if (disposed || r !== revision) return;
        const scale =
            (Math.min(900, Math.max(180, width.value - 32)) / active.getViewport({ scale: 1 }).width) *
            zoom.value;
        const viewport = active.getViewport({ scale });
        const ratio = Math.min(
            window.devicePixelRatio || 1,
            2,
            Math.sqrt(12000000 / (viewport.width * viewport.height)),
        );
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width * ratio);
        canvas.height = Math.ceil(viewport.height * ratio);
        const layer = document.createElement('div');
        layer.className = 'textLayer';
        layer.style.setProperty('--total-scale-factor', String(scale));
        Object.assign(sheet.value.style, { width: viewport.width + 'px', height: viewport.height + 'px' });
        sheet.value.replaceChildren(canvas, layer);
        renderTask = active.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
        const [, text] = await Promise.all([renderTask.promise, active.getTextContent()]);
        if (disposed || r !== revision) return;
        pageText.value = text.items
            .map((i) => ('str' in i ? i.str : ''))
            .join(' ')
            .trim();
        textLayer = new TextLayer({ container: layer, textContentSource: text, viewport });
        await textLayer.render();
        if (r === revision && !disposed) frame.value.scrollTo(0, 0);
    } catch {
        if (r === revision && !disposed) error.value = 'This page could not be rendered.';
    } finally {
        if (r === revision) reading.value = false;
    }
}
watch([page, zoom, width], draw);
function selection() {
    const s = window.getSelection();
    if (
        !s?.rangeCount ||
        s.isCollapsed ||
        !sheet.value?.contains(s.anchorNode) ||
        !sheet.value.contains(s.focusNode)
    )
        return;
    const range = s.getRangeAt(0);
    const bounds = sheet.value.getBoundingClientRect();
    const fraction = (n: number) => Math.min(1, Math.max(0, n));
    const rects = Array.from(range.getClientRects())
        .filter((r) => r.height && r.width)
        .map((r) => [
            fraction((r.left - bounds.left) / bounds.width),
            fraction((r.top - bounds.top) / bounds.height),
            fraction(r.width / bounds.width),
            fraction(r.height / bounds.height),
        ]);
    return { quote: s.toString().trim(), rects };
}
function checkSelection() {
    selected.value = selection()?.quote || '';
}
function edit(mark?: Annotation) {
    const current = selection();
    if (!mark && current && (current.quote.length > 8000 || current.rects.length > 150)) {
        notify('Select a shorter passage');
        return;
    }
    draft.value = mark
        ? { ...mark }
        : {
              id: uid(),
              page: page.value,
              quote: current?.quote || '',
              rects: current?.rects || [],
              comment: '',
              color: 'yellow',
          };
    window.getSelection()?.removeAllRanges();
    panel.value = true;
    nextTick(() => {
        list.value.scrollTop = 0;
        list.value.querySelector('textarea')?.focus();
    });
}
function commit() {
    const a = draft.value;
    if (!a || (!a.quote && !a.comment.trim())) return;
    const existing = doc.annotations.find((m) => m.id === a.id);
    if (existing) Object.assign(existing, a);
    else doc.annotations.push(a);
    draft.value = undefined;
    focusId.value = a.id;
    afterSave('Annotation saved');
}
function remove(a: Annotation) {
    doc.annotations = doc.annotations.filter((m) => m.id !== a.id);
    notify('Annotation removed', () => {
        doc.annotations.push(a);
    });
}
function passage(a: Annotation) {
    return [a.quote, a.comment].filter(Boolean).join('\n\n');
}
function markdown(a: Annotation) {
    return '> ' + passage(a).replaceAll('\n', '\n> ') + '\n>\n> — ' + doc.filename + ', p. ' + a.page;
}
function append(a: Annotation) {
    if (!appendMaterial(note, markdown(a))) notify('This note is full');
}
function jump(a: Annotation) {
    page.value = a.page;
    focusId.value = a.id;
    if (ui.mobile) panel.value = false;
    nextTick(scrollMark);
}
function scrollMark() {
    const a = marks.value.find((m) => m.id === focusId.value);
    if (a?.rects.length && !reading.value)
        frame.value.scrollTop = Math.max(0, a.rects[0][1] * sheet.value.offsetHeight - 60);
}
watch(reading, scrollMark);
function changePage(e: Event) {
    const input = e.target as HTMLInputElement;
    page.value = Math.min(pages.value, Math.max(1, Math.floor(Number(input.value) || 1)));
    input.value = String(page.value);
}
onMounted(() => {
    observer.observe(frame.value);
    document.addEventListener('selectionchange', checkSelection);
    open();
});
onBeforeUnmount(() => {
    disposed = true;
    observer.disconnect();
    document.removeEventListener('selectionchange', checkSelection);
    renderTask?.cancel();
    textLayer?.cancel();
    loading?.destroy();
});
</script>
<template>
    <div class="pdfToolbar">
        <Btn icon="ArrowLeft" label="All PDFs" @click="go('PDFs')" />
        <strong class="truncate grow">{{ doc.filename }}</strong>
        <button class="link" @click="openNote(note)"><I name="BookOpen" :size="15" />Linked note</button>
        <button class="link" @click="save">{{ ui.saved }}</button>
    </div>
    <div class="pdfToolbar pdfControls">
        <Btn icon="ChevronLeft" label="Previous page" :disabled="page <= 1" @click="page--" />
        <input
            aria-label="Page number"
            :value="page"
            type="number"
            min="1"
            :max="pages"
            :disabled="!pages"
            @change="changePage"
        />
        <small>/ {{ pages }}</small>
        <Btn icon="ChevronRight" label="Next page" :disabled="page >= pages" @click="page++" />
        <Btn icon="ZoomOut" label="Zoom out" :disabled="zoom <= 0.5" @click="zoom -= 0.25" />
        <button class="link" @click="zoom = 1" aria-label="Fit page width">
            {{ Math.round(zoom * 100) }}%
        </button>
        <Btn icon="ZoomIn" label="Zoom in" :disabled="zoom >= 3" @click="zoom += 0.25" />
        <div class="grow" />
        <button
            class="btn"
            :disabled="!pageText"
            @mousedown.prevent
            @click="modal('Learning assistant', { note, text: selected || pageText })"
        >
            <I name="Sparkles" :size="15" />Assistant
        </button>
        <button
            class="primary"
            :disabled="reading || !!error || !!draft || doc.annotations.length >= 1000"
            @mousedown.prevent
            @click="edit()"
        >
            <I name="SquarePen" :size="15" />{{ selected ? 'Highlight' : 'Page note' }}
        </button>
        <small v-if="doc.annotations.length >= 1000">Annotation limit reached</small>
        <Btn
            icon="PanelRight"
            label="Toggle annotations"
            :class="{ active: panel }"
            :aria-expanded="panel"
            @click="panel = !panel"
        />
    </div>
    <div class="pdfBody">
        <div class="pdfFrame" ref="frame">
            <div v-if="error" class="empty" role="alert">
                {{ error }} <button class="btn" @click="pdf ? draw() : open()">Retry</button>
            </div>
            <div v-if="reading" class="pdfLoading" role="status">Opening page…</div>
            <div v-show="!error" class="pdfPage">
                <div ref="sheet"></div>
                <div
                    v-for="a in marks"
                    :key="a.id"
                    :class="['pdfHighlight', a.color, { chosen: a.id === focusId }]"
                >
                    <span
                        v-for="r in a.rects"
                        :style="{
                            left: r[0] * 100 + '%',
                            top: r[1] * 100 + '%',
                            width: r[2] * 100 + '%',
                            height: r[3] * 100 + '%',
                        }"
                    ></span>
                </div>
            </div>
        </div>
        <section v-show="panel" class="pdfPanel" ref="list">
            <div class="flex gap-1 items-center mb-4">
                <h2 class="grow">
                    Annotations <small>{{ ordered.length }}</small>
                </h2>
                <Btn
                    v-if="ordered.length"
                    icon="Download"
                    label="Export annotations"
                    @click="download(doc.filename + '.md', ordered.map(markdown).join('\n\n'))"
                />
                <Btn icon="X" label="Close annotations" @click="panel = false" />
            </div>
            <form class="grid gap-3 mb-4" v-if="draft" @submit.prevent="commit">
                <small>Page {{ draft.page }}</small>
                <blockquote v-if="draft.quote" :class="['materialText', draft.color]">
                    {{ draft.quote }}
                </blockquote>
                <textarea
                    rows="4"
                    maxlength="4000"
                    aria-label="Annotation comment"
                    placeholder="Write your thoughts…"
                    v-model="draft.comment"
                ></textarea>
                <div class="flex gap-2">
                    <button
                        v-for="c in markColors"
                        :key="c"
                        type="button"
                        :class="['markColor', c]"
                        :aria-label="c"
                        :aria-pressed="draft.color === c"
                        @click="draft.color = c"
                    >
                        <I v-if="draft.color === c" name="Check" :size="16" />
                    </button>
                </div>
                <div class="flex gap-2">
                    <button class="primary" :disabled="!draft.quote && !draft.comment.trim()">
                        Save annotation
                    </button>
                    <button class="btn" type="button" @click="draft = undefined">Cancel</button>
                </div>
            </form>
            <p v-else-if="!ordered.length">
                Select text and choose Highlight, or add a page note for a diagram or scan.
            </p>
            <article v-for="a in ordered" :key="a.id" :class="a.color">
                <div class="flex items-center">
                    <button class="link grow" @click="jump(a)">
                        Page {{ a.page }} <I name="ArrowUpRight" :size="14" />
                    </button>
                    <Btn icon="SquarePen" label="Edit annotation" :disabled="!!draft" @click="edit(a)" />
                    <Btn icon="Trash2" label="Delete annotation" :disabled="!!draft" @click="remove(a)" />
                </div>
                <blockquote v-if="a.quote" class="materialText">{{ a.quote }}</blockquote>
                <p class="materialText">{{ a.comment }}</p>
                <div class="flex flex-wrap gap-2">
                    <button class="link" @click="append(a)">Add to note</button>
                    <button class="link" @click="materialCard(note, passage(a))">
                        <I name="Layers" :size="14" />Flashcard
                    </button>
                    <Btn
                        icon="Sparkles"
                        label="Ask about annotation"
                        @click="modal('Learning assistant', { note, text: passage(a) })"
                    />
                </div>
            </article>
        </section>
    </div>
</template>
