<script setup lang="ts">
import {
    EditorView,
    keymap,
    lineNumbers,
    highlightActiveLine,
    drawSelection,
    showTooltip,
} from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { history, historyKeymap, defaultKeymap, undo, redo, indentWithTab } from '@codemirror/commands';
import { autocompletion, acceptCompletion, completionKeymap } from '@codemirror/autocomplete';
import { searchKeymap, openSearchPanel } from '@codemirror/search';
import { syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language';
import { oneDark } from '@codemirror/theme-one-dark';
import { ref, shallowRef, onMounted, onBeforeUnmount, watch } from 'vue';
import { prefs, notes, dark, cat, db, afterSave, menu, rename, ui, notify } from './store';
import { addAttachment, attachmentLink, attachmentTypes, readAttachment } from './attachments';
import { note, type Note } from './types';
const props = defineProps<{ n: Note }>(),
    host = ref<HTMLElement>(),
    emit = defineEmits(['scroll']);
let view: EditorView;
const picker = ref<HTMLInputElement>();
async function attach(files: File[]) {
    if (!files.length) return;
    try {
        const staged = await Promise.all(
            files.map((file) => readAttachment(file, props.n.space, props.n.parent)),
        );
        if (!host.value) return;
        for (const item of staged) addAttachment(db.attachments, item);
        view.dispatch(
            view.state.replaceSelection(staged.map((item) => attachmentLink(item.name)).join('\n')),
        );
        view.focus();
        afterSave(staged.length === 1 ? 'File attached' : 'Files attached');
    } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not attach files.');
    }
}
function chooseFiles() {
    attach(Array.from(picker.value.files));
    picker.value.value = '';
}
function insertFiles(event: ClipboardEvent | DragEvent) {
    const files = ('clipboardData' in event ? event.clipboardData : event.dataTransfer)?.files;
    if (!files?.length) return;
    event.preventDefault();
    event.stopPropagation();
    if ('clientX' in event) {
        const anchor = view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (anchor !== null) view.dispatch({ selection: { anchor } });
    }
    attach(Array.from(files));
}
const selectionBar = shallowRef<HTMLElement>();
const selectionTools = showTooltip.compute(['selection'], (state) => {
    const range = state.selection.main;
    if (range.empty) return null;
    return {
        pos: range.from,
        end: range.to,
        above: true,
        create() {
            const dom = document.createElement('div');
            dom.className = 'selectionBar';
            selectionBar.value = dom;
            return {
                dom,
                destroy() {
                    if (selectionBar.value === dom) selectionBar.value = undefined;
                },
            };
        },
    };
});
function titleChanged(e: Event) {
    const input = e.target as HTMLInputElement;
    rename(props.n, input.value.trim());
    input.value = props.n.name;
}
const tools = {
    Heading: ['## ', ''],
    Bold: ['**', '**'],
    Italic: ['_', '_'],
    Strikethrough: ['~~', '~~'],
    Code: ['`', '`'],
    SquareCode: ['\n```\n', '\n```\n'],
    Quote: ['> ', ''],
    List: ['- ', ''],
    ListOrdered: ['1. ', ''],
    ListChecks: ['- [ ] ', ''],
    Link2: ['[', '](https://)'],
    Waypoints: ['[[', ']]'],
    Image: ['![', '](https://)'],
    Table2: ['\n| A | B |\n|---|---|\n| ', ' | |\n'],
    Minus: ['\n---\n', ''],
};
const labels = {
    SquareCode: 'Code block',
    Waypoints: 'Internal link',
    Link2: 'Link',
    Minus: 'Divider',
    Table2: 'Table',
    ListChecks: 'Checklist',
    ListOrdered: 'Numbered list',
    Bold: 'Bold · Ctrl B',
    Italic: 'Italic · Ctrl I',
};
function overflow(e: MouseEvent) {
    menu(e, [
        ['FileUp', 'Attach files', () => picker.value.click()],
        ...Object.keys(tools).map((k) => [k, labels[k] || k, () => insert(k)]),
        ['Undo2', 'Undo', () => undo(view)],
        ['Redo2', 'Redo', () => redo(view)],
        ['Replace', 'Find and replace', () => openSearchPanel(view)],
    ]);
}
function insert(k: string) {
    const [a, b] = tools[k],
        s = view.state.selection.main,
        t = view.state.sliceDoc(s.from, s.to),
        start = s.from + a.length;
    view.dispatch({
        changes: { from: s.from, to: s.to, insert: a + t + b },
        selection: { anchor: start, head: start + t.length },
        scrollIntoView: true,
    });
    view.focus();
    return true;
}
function complete(ctx) {
    const m = ctx.matchBefore(/\[\[[^\]\n|]*/);
    if (!m) return null;
    const q = m.text.slice(2),
        matches = notes.value.filter(
            (n) => n.id !== props.n.id && n.name.toLowerCase().includes(q.toLowerCase()),
        );
    const end = ctx.pos + (ctx.state.sliceDoc(ctx.pos, ctx.pos + 2) === ']]' ? 2 : 0);
    const options: any[] = matches.map((n) => ({
        label: n.name,
        detail: cat(n.parent)?.name,
        apply: (v, _, from) => {
            const key = matches.filter((i) => i.name === n.name).length > 1 ? n.id + '|' + n.name : n.name;
            v.dispatch({
                changes: { from, to: end, insert: key + ']]' },
                selection: { anchor: from + key.length + 2 },
            });
        },
    }));
    if (q.trim() && !matches.length)
        options.push({
            label: 'Create “' + q + '”',
            apply: (v, _, from) => {
                db.notes.push(note(q, prefs.space, props.n.parent));
                v.dispatch({ changes: { from, to: end, insert: q + ']]' } });
                afterSave('Note created');
            },
        });
    return { from: m.from + 2, options, filter: false };
}
const theme = new Compartment();
onMounted(() => {
    view = new EditorView({
        parent: host.value,
        doc: props.n.body,
        extensions: [
            markdown(),
            selectionTools,
            history(),
            drawSelection(),
            highlightActiveLine(),
            syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
            theme.of(dark.value ? oneDark : []),
            EditorState.tabSize.of(prefs.tab),
            EditorState.lineSeparator.of(props.n.body.includes('\r\n') ? '\r\n' : '\n'),
            EditorView.contentAttributes.of({
                spellcheck: String(prefs.spell),
                'aria-label': 'Markdown editor',
            }),
            prefs.wrap ? EditorView.lineWrapping : [],
            prefs.numbers ? lineNumbers() : [],
            autocompletion({ override: [complete], activateOnTypingDelay: 30, interactionDelay: 0 }),
            keymap.of([
                { key: 'Mod-b', run: () => insert('Bold') },
                { key: 'Mod-i', run: () => insert('Italic') },
                { key: 'Enter', run: acceptCompletion },
                ...completionKeymap,
                ...searchKeymap,
                ...defaultKeymap,
                ...historyKeymap,
                indentWithTab,
            ]),
            EditorView.updateListener.of((u) => {
                if (u.docChanged) {
                    props.n.body = u.state.sliceDoc();
                    props.n.updated = Date.now();
                }
            }),
            EditorView.domEventHandlers({ scroll: () => emit('scroll', view.scrollDOM) }),
        ],
    });
    view.focus();
});
watch(dark, (d) => view.dispatch({ effects: theme.reconfigure(d ? oneDark : []) }));
watch(
    () => props.n.body,
    (b) => {
        if (view.state.sliceDoc() !== b)
            view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: b } });
    },
);
onBeforeUnmount(() => view?.destroy());
defineExpose({
    scroll: (ratio: number) => {
        const el = view?.scrollDOM;
        if (el) el.scrollTop = (el.scrollHeight - el.clientHeight) * ratio;
    },
});
</script>
<template>
    <div class="editor">
        <input
            ref="picker"
            hidden
            multiple
            type="file"
            aria-label="Choose attachments"
            :accept="attachmentTypes"
            @change="chooseFiles"
        />
        <div v-if="!prefs.hideToolbar" class="format" role="group" aria-label="Formatting">
            <Btn class="moreFormat" icon="Ellipsis" label="All formatting tools" @click="overflow" />
            <Btn icon="FileUp" label="Attach files" @click="picker.click()" /><Btn
                v-for="(_, k) in tools"
                :class="{ toolBreak: ['Code', 'Quote', 'Link2'].includes(k) }"
                :icon="k"
                :label="labels[k] || k"
                @click="insert(k)"
            /><Btn class="toolBreak" icon="Undo2" label="Undo" @click="undo(view)" /><Btn
                icon="Redo2"
                label="Redo"
                @click="redo(view)"
            /><Btn icon="Replace" label="Find and replace · Ctrl F" @click="openSearchPanel(view)" />
        </div>
        <input
            v-if="ui.mode === 'Edit'"
            class="editorTitle"
            aria-label="Note title"
            maxlength="255"
            :value="n.name"
            @keydown.enter.prevent="view.focus()"
            @keydown.ctrl.s="titleChanged"
            @keydown.meta.s="titleChanged"
            @keydown.esc.prevent.stop="
                ($event.target as HTMLInputElement).value = n.name;
                view.focus();
            "
            @blur="titleChanged"
        />
        <Teleport v-if="selectionBar" :to="selectionBar">
            <Btn
                v-for="k in ['Bold', 'Italic', 'Code', 'Link2', 'Waypoints']"
                :key="k"
                :icon="k"
                :label="labels[k] || k"
                @mousedown.prevent
                @click="insert(k)"
            />
        </Teleport>
        <div
            class="cmHost"
            ref="host"
            :style="{ fontSize: prefs.editorSize + 'px' }"
            @paste.capture="insertFiles"
            @dragover.prevent
            @drop.capture="insertFiles"
        />
        <small class="linkHint" v-if="!n.body && !prefs.hideGuide"
            >Type <kbd>[[</kbd> to link a note or create one.</small
        >
    </div>
</template>
