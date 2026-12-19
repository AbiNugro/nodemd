<script setup lang="ts">
import cytoscape from 'cytoscape';
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import {
    ui,
    prefs,
    space,
    notes,
    db,
    edges,
    cat,
    cats,
    within,
    find,
    summary,
    openNote,
    modal,
    actions,
    go,
    dark,
    connections,
} from './store';
import { states, types, colors } from './types';
import Connections from './Connections.vue';
const canvas = ref<HTMLElement>(),
    selected = ref(ui.local),
    inspected = computed(() => find(selected.value)),
    mode = ref(ui.local ? 'Local' : 'Global'),
    center = ref(ui.local || notes.value[0]?.id),
    filters = ref(false),
    legend = ref(false),
    listing = ref(false),
    preview = ref<any>(),
    query = ref(''),
    category = ref(''),
    tag = ref(''),
    status = ref(''),
    type = ref(''),
    depth = ref(1),
    orphans = ref(true);
let cy: cytoscape.Core, observer: ResizeObserver;
ui.local = '';
const list = computed(() => {
    const allowed = new Set([center.value]);
    for (let i = 0; i < depth.value; i++) {
        const layer = edges.value.filter((e) => allowed.has(e.from) || allowed.has(e.to));
        layer.forEach((e) => {
            allowed.add(e.from);
            allowed.add(e.to);
        });
    }
    return notes.value.filter(
        (n) =>
            (mode.value !== 'Local' || allowed.has(n.id)) &&
            within(n, category.value) &&
            (!tag.value || n.tags.includes(tag.value)) &&
            (!status.value || n.status === status.value) &&
            (orphans.value || connections(n.id).length) &&
            (!type.value || connections(n.id).some((e) => e.type === type.value)),
    );
});
const links = computed(() =>
    edges.value.filter(
        (e) =>
            (!type.value || e.type === type.value) &&
            list.value.some((n) => n.id === e.from) &&
            list.value.some((n) => n.id === e.to),
    ),
);
const elements = computed(() => {
    const groups = prefs.groups ? cats.value.filter((c) => list.value.some((n) => n.parent === c.id)) : [];
    return [
        ...list.value.map((n) => ({
            data: {
                id: n.id,
                label: n.name,
                color:
                    prefs.color === 'Category'
                        ? cat(n.parent)?.color || prefs.accent
                        : colors[states.indexOf(n.status)],
                size: prefs.nodeSize + Math.min(22, connections(n.id).length * 3),
            },
        })),
        ...groups.map((c) => ({
            classes: 'group',
            data: { id: c.id, label: c.name, color: c.color, size: 42 },
        })),
        ...links.value.map((e) => ({
            classes: e.type === 'Internal link' ? 'wiki' : e.type === 'Prerequisite' ? 'prereq' : 'explicit',
            data: { id: e.id, source: e.from, target: e.to, type: e.type },
        })),
        ...list.value
            .filter((n) => groups.some((c) => c.id === n.parent))
            .map((n) => ({
                classes: 'membership',
                data: { id: 'in' + n.id, source: n.parent, target: n.id, type: 'Category' },
            })),
    ];
});
function highlight(id: string) {
    cy.elements().removeClass('dim lit');
    const node = cy.getElementById(id || 'none');
    if (node.length) {
        const hood = node.closedNeighborhood();
        cy.elements().difference(hood).addClass('dim');
        node.addClass('lit');
    }
}
function layout() {
    const force = prefs.layout === 'Force-directed';
    cy.layout({
        name: force ? 'cose' : prefs.layout === 'Radial' ? 'circle' : 'breadthfirst',
        animate: false,
        padding: 54,
        randomize: true,
        nodeRepulsion: () => 60000,
        idealEdgeLength: () => 115,
        nodeDimensionsIncludeLabels: true,
        spacingFactor: 1.35,
    } as any).run();
    if (force && cy.nodes().length > 2) {
        const bounds = cy.nodes().boundingBox({ includeLabels: false }),
            width = cy.width(),
            height = cy.height();
        const scaleX = Math.max(1, Math.min(2.3, (width * bounds.h) / (height * bounds.w)));
        cy.nodes().positions((node) => ({ x: node.position('x') * scaleX, y: node.position('y') }));
        cy.fit(undefined, ui.mobile ? 32 : 76);
    }
    const scale = Math.min(3.2, Math.max(0.85, 1 / cy.zoom()));
    cy.nodes().style({
        'font-size': 12 * scale,
        'font-family': 'system-ui',
        'min-zoomed-font-size': 8,
        'text-margin-y': 5 * scale,
    });
    cy.nodes().forEach((node) => {
        const size = node.data('size') * Math.sqrt(scale);
        node.style({ width: size, height: size });
    });
    cy.edges().style('width', 1.35 * scale);
    placeLabels();
}
function placeLabels() {
    if (!prefs.labels) return;
    const boxes: number[][] = cy.nodes().map((node) => {
        const { x, y } = node.renderedPosition(),
            r = node.renderedWidth() / 2;
        return [x - r, y - r, x + r, y + r];
    });
    const nodes = cy
        .nodes()
        .toArray()
        .sort((a, b) => b.degree() - a.degree());
    for (const node of nodes) {
        const { x, y } = node.renderedPosition(),
            font = node.renderedStyle('font-size'),
            height = Math.max(11, parseFloat(font) || 12);
        const text = node.data('label'),
            w = text.length * height * 0.32 + 6,
            top = y + node.renderedHeight() / 2 + 3;
        const fits =
            (!ui.mobile || cy.zoom() > 0.62 || node.degree() >= 3) &&
            !boxes.some(([l, t, r, b]) => l < x + w && r > x - w && t < top + height + 4 && b > top);
        if (fits) boxes.push([x - w, top, x + w, top + height + 4]);
        node.style('text-opacity', fits ? 1 : 0);
    }
}
function draw() {
    if (!cy) return;
    preview.value = null;
    const css = getComputedStyle(document.documentElement);
    cy.elements().remove();
    cy.add(elements.value);
    cy.style()
        .fromJson([
            {
                selector: 'node',
                style: {
                    width: 'data(size)',
                    height: 'data(size)',
                    'background-color': 'data(color)',
                    label: prefs.labels ? 'data(label)' : '',
                    color: css.getPropertyValue('--ink'),
                    'text-valign': 'bottom',
                    'text-margin-y': 6,
                    'font-size': 16,
                    'font-family': 'Inter Variable',
                    'min-zoomed-font-size': 8,
                    'text-outline-width': 3,
                    'text-outline-color': css.getPropertyValue('--bg'),
                },
            },
            { selector: 'node.group', style: { shape: 'round-rectangle' } },
            {
                selector: 'edge',
                style: {
                    'curve-style': 'bezier',
                    width: 1.6,
                    'line-color': dark.value ? '#777889' : '#b9bbcd',
                    'target-arrow-shape': 'triangle',
                    'target-arrow-color': '#a4a4b7',
                    opacity: prefs.lines ? 0.85 : 0,
                },
            },
            { selector: 'edge.wiki', style: { 'line-style': 'dashed' } },
            { selector: 'edge.membership', style: { 'line-style': 'dotted', 'target-arrow-shape': 'none' } },
            { selector: 'edge.prereq', style: { 'line-color': '#8d89dc' } },
            { selector: '.dim', style: { opacity: 0.13 } },
            {
                selector: 'node.lit',
                style: {
                    'border-width': 4,
                    'border-color': prefs.accent,
                    'border-opacity': 0.5,
                    'border-position': 'outside',
                },
            },
        ])
        .update();
    layout();
    highlight(selected.value);
}
function focus(id: string) {
    if (!id || !cy.getElementById(id).length) return;
    selected.value = id;
    nextTick(() => {
        cy.resize();
        cy.zoom(1.35);
        cy.center(cy.getElementById(id));
    });
}
function zoom(by: number) {
    cy.zoom({ level: cy.zoom() * by, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
}
onMounted(() => {
    cy = cytoscape({ container: canvas.value, minZoom: 0.1, maxZoom: 4 });
    let pending = false;
    cy.on('zoom', () => {
        if (!pending) {
            pending = true;
            requestAnimationFrame(() => {
                pending = false;
                if (!cy.destroyed()) placeLabels();
            });
        }
    });
    cy.on('dragfree', 'node', placeLabels);
    cy.on('tap', (e) => {
        if (e.target === cy) selected.value = '';
        else if (e.target.isNode()) {
            const id = e.target.id();
            if (find(id)) selected.value = id;
            else go('Category', id);
        }
    });
    cy.on('dbltap', 'node', (e) => {
        const n = find(e.target.id());
        if (n) openNote(n);
    });
    cy.on('cxttap', 'node', (e) => {
        const n = find(e.target.id());
        if (n && e.originalEvent) actions(e.originalEvent, n);
    });
    cy.on('mouseover', 'node,edge', (e) => {
        const n = find(e.target.id()),
            r = canvas.value.getBoundingClientRect();
        preview.value = {
            title: n?.name || e.target.data('type') || e.target.data('label'),
            body: n ? summary(n) : '',
            x: Math.min(innerWidth - 285, r.left + e.renderedPosition.x + 16),
            y: Math.min(innerHeight - 145, r.top + e.renderedPosition.y + 12),
        };
        if (n) highlight(n.id);
    });
    cy.on('mouseout drag pan zoom', () => {
        preview.value = null;
        highlight(selected.value);
    });
    observer = new ResizeObserver(() => cy.resize());
    observer.observe(canvas.value);
    draw();
});
watch([elements, dark, () => [prefs.layout, prefs.labels, prefs.lines]], draw, { flush: 'post' });
watch(selected, (id) => highlight(id));
onBeforeUnmount(() => {
    observer?.disconnect();
    cy?.destroy();
});
</script>
<template>
    <div class="flex flex-1 min-h-0">
        <div class="graph relative grow min-w-0">
            <div ref="canvas" class="absolute inset-0" aria-label="Interactive knowledge graph"></div>
            <div class="graphBar paper">
                <select
                    aria-label="Graph mode"
                    v-model="mode"
                    @change="
                        category = mode === 'Category' ? cats[0]?.id || '' : '';
                        filters = mode !== 'Global';
                    "
                >
                    <option>Global</option>
                    <option>Local</option>
                    <option>Category</option>
                </select>
                <input
                    aria-label="Search node"
                    type="search"
                    v-model="query"
                    placeholder="Find a node…"
                    @keydown.enter="
                        focus(list.find((n) => n.name.toLowerCase().includes(query.toLowerCase()))?.id || '');
                        query = '';
                    "
                />
                <Btn
                    icon="SlidersHorizontal"
                    label="Graph filters"
                    :class="{ active: filters }"
                    @click="
                        filters = !filters;
                        listing = false;
                    "
                /><Btn
                    icon="List"
                    label="Connections list"
                    @click="
                        listing = !listing;
                        filters = false;
                    "
                /><Btn
                    :icon="ui.focus ? 'Minimize' : 'Maximize'"
                    label="Fullscreen graph"
                    @click="ui.focus = !ui.focus"
                />
            </div>
            <div v-if="query" class="controls paper">
                <p v-if="!list.some((n) => n.name.toLowerCase().includes(query.toLowerCase()))">
                    No matching nodes
                </p>
                <button
                    v-for="n in list.filter((n) => n.name.toLowerCase().includes(query.toLowerCase()))"
                    @click="
                        focus(n.id);
                        query = '';
                    "
                >
                    {{ n.name }}
                </button>
            </div>
            <div v-else-if="filters" class="controls paper">
                <label v-if="mode === 'Local'"
                    >Center<select v-model="center">
                        <option v-for="n in notes" :value="n.id">{{ n.name }}</option></select
                    >Depth<input type="range" min="1" max="5" v-model.number="depth" />{{ depth }}</label
                >
                <label
                    >Layout<select v-model="prefs.layout">
                        <option>Force-directed</option>
                        <option>Hierarchical</option>
                        <option>Radial</option>
                    </select></label
                >
                <select aria-label="Category" v-model="category">
                    <option value="">All categories</option>
                    <option v-for="c in cats" :value="c.id">{{ c.name }}</option>
                </select>
                <select aria-label="Tag" v-model="tag">
                    <option value="">All tags</option>
                    <option v-for="t in db.tags">{{ t.name }}</option>
                </select>
                <select aria-label="Status" v-model="status">
                    <option value="">All statuses</option>
                    <option v-for="s in states">{{ s }}</option>
                </select>
                <select aria-label="Relationship type" v-model="type">
                    <option value="">All relationships</option>
                    <option v-for="t in [...types, 'Internal link']">{{ t }}</option>
                </select>
                <label
                    >Color by<select v-model="prefs.color">
                        <option>Category</option>
                        <option>Status</option>
                    </select></label
                >
                <label><input type="checkbox" v-model="orphans" /> Show orphan notes</label
                ><label><input type="checkbox" v-model="prefs.groups" /> Category nodes</label
                ><label><input type="checkbox" v-model="prefs.labels" /> Labels</label
                ><label><input type="checkbox" v-model="prefs.lines" /> Edges</label>
            </div>
            <div v-else-if="listing" class="controls paper">
                <h3>Connections</h3>
                <p v-if="!links.length">No connections. Select a note to add one.</p>
                <button
                    v-for="n in list"
                    class="text-left"
                    @click="
                        focus(n.id);
                        listing = false;
                    "
                >
                    {{ n.name }} · {{ connections(n.id).length }}
                </button>
            </div>
            <div v-if="!list.length" class="empty absolute inset-x-0 top-1/3">
                <h2>No matching notes</h2>
                <button class="btn" @click="modal('New note')">New Note</button>
            </div>
            <div class="graphFoot paper">
                <Btn icon="ZoomIn" label="Zoom in" @click="zoom(1.25)" /><Btn
                    icon="ZoomOut"
                    label="Zoom out"
                    @click="zoom(0.8)"
                /><Btn icon="Scan" label="Fit to screen" @click="cy.fit(undefined, 45)" /><Btn
                    icon="RotateCcw"
                    label="Reset positions"
                    @click="layout"
                /><Btn icon="Info" label="Toggle legend" @click="legend = !legend" />
            </div>
            <div class="legend paper" v-if="legend">
                <strong>{{ list.length }} notes · {{ links.length }} connections</strong>
                <p
                    v-for="i in prefs.color === 'Category'
                        ? cats.filter((c) => list.some((n) => n.parent === c.id))
                        : states.map((name, i) => ({ name, color: colors[i] }))"
                >
                    <i :style="{ background: i.color }" />{{ i.name }}
                </p>
                <small>Dashed · Internal link<br />Solid · Relationship</small>
            </div>
            <div class="previewTip" v-if="preview" :style="{ left: preview.x + 'px', top: preview.y + 'px' }">
                <b>{{ preview.title }}</b>
                <p class="line-clamp-3">{{ preview.body }}</p>
            </div>
        </div>
        <aside v-if="inspected" class="inspector scroll">
            <div class="flex items-center justify-between">
                <small>{{ cat(inspected.parent)?.name }}</small><Btn
                    icon="X"
                    label="Close inspector"
                    @click="selected = ''"
                />
            </div>
            <h2 class="my-3">{{ inspected.name }}</h2>
            <Status :n="inspected" />
            <p class="my-3">{{ summary(inspected) }}</p>
            <small>{{ inspected.tags.join(' · ') }}</small>
            <div class="bar">
                <button class="primary" @click="openNote(inspected)">Open Note</button
                ><Btn icon="Focus" label="Focus selected node" @click="focus(selected)" /><Btn
                    icon="Link2"
                    label="Add relationship"
                    @click="modal('Add relationship', inspected)"
                />
            </div>
            <Connections :n="inspected" />
        </aside>
    </div>
</template>
