<script setup lang="ts">
import cytoscape from 'cytoscape';
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import {
    ui,
    prefs,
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
} from './store';
import { states, types, colors } from './types';
import Connections from './Connections.vue';
const canvas = ref<HTMLElement>(),
    selected = ref(ui.local),
    inspected = computed(() => find(selected.value)),
    mode = ref(ui.local ? 'Local' : 'Global'),
    center = ref(ui.local || notes.value[0]?.id),
    filters = ref(false),
    legend = ref(!ui.tablet && !ui.local),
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
const nodeColor = (n: (typeof notes.value)[number]) =>
    prefs.color === 'Category' ? cat(n.parent)?.color || prefs.accent : colors[states.indexOf(n.status)];
const filtered = computed(
    () =>
        !!(
            category.value ||
            tag.value ||
            status.value ||
            type.value ||
            !orphans.value ||
            mode.value !== 'Global'
        ),
);
function clearFilters() {
    category.value = tag.value = status.value = type.value = query.value = '';
    mode.value = 'Global';
    depth.value = 1;
    orphans.value = true;
    filters.value = listing.value = false;
}
const list = computed(() => {
    const matches = notes.value.filter(
        (n) =>
            within(n, category.value) &&
            (!tag.value || n.tags.includes(tag.value)) &&
            (!status.value || n.status === status.value),
    );
    const ids = new Set(matches.map((n) => n.id));
    const eligible = edges.value.filter(
        (e) => ids.has(e.from) && ids.has(e.to) && (!type.value || e.type === type.value),
    );
    const connected = new Set(eligible.flatMap((e) => [e.from, e.to]));
    const allowed = new Set([center.value]);
    if (mode.value === 'Local') {
        for (let i = 0; i < depth.value; i++) {
            const layer = eligible.filter((e) => allowed.has(e.from) || allowed.has(e.to));
            layer.forEach((e) => {
                allowed.add(e.from);
                allowed.add(e.to);
            });
        }
    }
    return matches.filter(
        (n) =>
            (mode.value !== 'Local' || allowed.has(n.id)) &&
            ((orphans.value && !type.value) || connected.has(n.id)),
    );
});
const links = computed(() => {
    const ids = new Set(list.value.map((n) => n.id));
    return edges.value.filter(
        (e) => (!type.value || e.type === type.value) && ids.has(e.from) && ids.has(e.to),
    );
});
const counts = computed(() => {
    const degree = new Map<string, number>();
    for (const e of links.value) for (const id of [e.from, e.to]) degree.set(id, (degree.get(id) || 0) + 1);
    return degree;
});
const entries = computed(() => {
    const keys = new Map<string, { name: string; color: string; count: number }>();
    for (const n of list.value) {
        const key = prefs.color === 'Status' ? n.status : n.parent;
        const item = keys.get(key) || {
            name: prefs.color === 'Status' ? n.status : cat(n.parent)?.name || 'Uncategorized',
            color: nodeColor(n),
            count: 0,
        };
        item.count++;
        keys.set(key, item);
    }
    return Array.from(keys.values());
});
const elements = computed(() => {
    const groups = prefs.groups ? cats.value.filter((c) => list.value.some((n) => n.parent === c.id)) : [];
    return [
        ...list.value.map((n) => ({
            data: {
                id: n.id,
                label: n.name,
                color: nodeColor(n),
                size: prefs.nodeSize + Math.min(24, (counts.value.get(n.id) || 0) * 3),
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
                data: { id: 'category:' + n.id, source: n.parent, target: n.id, type: 'Category' },
            })),
    ];
});
function highlight(id: string) {
    if (!cy || cy.destroyed()) return;
    cy.batch(() => {
        cy.elements().removeClass('dim lit adjacent');
        const node = id && cy.getElementById(id);
        if (node && node.length) {
            const hood = node.closedNeighborhood();
            cy.elements().difference(hood).addClass('dim');
            hood.edges().addClass('adjacent');
            node.addClass('lit');
        }
    });
}
function fit() {
    if (!cy.nodes().length) return;
    cy.stop(true);
    const box = cy.nodes().boundingBox({ includeLabels: false });
    const w = cy.width(),
        h = cy.height();
    const level = Math.max(
        cy.minZoom(),
        Math.min(1.4, Math.max(100, w - (ui.mobile ? 94 : 170)) / box.w, Math.max(100, h - 192) / box.h),
    );
    cy.viewport({
        zoom: level,
        pan: { x: w / 2 - (level * (box.x1 + box.x2)) / 2, y: h / 2 - (level * (box.y1 + box.y2)) / 2 },
    });
    placeLabels();
}
function layout() {
    if (!cy.nodes().length) return;
    const force = prefs.layout === 'Force-directed';
    cy.layout({
        name: force ? 'cose' : prefs.layout === 'Radial' ? 'concentric' : 'breadthfirst',
        animate: false,
        padding: 54,
        randomize: true,
        concentric: (n: cytoscape.NodeSingular) =>
            mode.value === 'Local' && n.id() === center.value ? 10000 : n.degree(),
        levelWidth: () => Math.max(2, Math.ceil(cy.nodes().maxDegree() / 2)),
        startAngle: Math.PI * 1.67,
        minNodeSpacing: 52,
        nodeRepulsion: () => 60000,
        idealEdgeLength: () => 115,
        nodeDimensionsIncludeLabels: true,
        spacingFactor: 1.35,
    } as any).run();
    if (force && cy.nodes().length > 2) {
        const bounds = cy.nodes().boundingBox({ includeLabels: false }),
            width = cy.width(),
            height = cy.height();
        const scaleX = Math.max(0.58, Math.min(2.3, (width * bounds.h) / (height * bounds.w)));
        cy.nodes().positions((node) => ({ x: node.position('x') * scaleX, y: node.position('y') }));
    }
    fit();
    const scale = Math.min(4.2, Math.max(0.85, 1 / cy.zoom()));
    cy.nodes().style({
        'font-size': 13 * scale,
        'font-family': 'system-ui',
        'min-zoomed-font-size': 8,
        'text-margin-y': 5 * scale,
    });
    cy.nodes().forEach((node) => {
        const size = node.data('size') * Math.sqrt(scale);
        node.style({ width: size, height: size });
    });
    cy.edges().style({ width: 1.55 * scale, 'font-size': 11 * scale, 'text-background-padding': 3 * scale });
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
        const r = node.renderedHeight() / 2;
        const width = Math.min(cy.width() - 12, node.data('label').length * height * 0.59 + 10);
        const left =
            ui.mobile && x > 0 && x < cy.width()
                ? Math.max(6, Math.min(cy.width() - width - 6, x - width / 2))
                : x - width / 2;
        const positions = [y + r + 4, y - r - height - 8];
        const top = positions.find(
            (t) =>
                !boxes.some(
                    ([l, b, right, bottom]) =>
                        l < left + width && right > left && b < t + height + 4 && bottom > t,
                ),
        );
        const visible =
            top !== undefined &&
            (!ui.mobile || list.value.length <= 14 || cy.zoom() > 0.62 || node.degree() >= 3);
        if (visible) boxes.push([left, top, left + width, top + height + 4]);
        const above = visible && top < y;
        node.style({
            'text-opacity': visible ? 1 : 0,
            'text-valign': above ? 'top' : 'bottom',
            'text-margin-y': (above ? -5 : 5) / cy.zoom(),
            'text-margin-x': (left + width / 2 - x) / cy.zoom(),
        });
    }
}
function draw() {
    if (!cy) return;
    preview.value = null;
    const css = getComputedStyle(document.documentElement);
    if (selected.value && !list.value.some((n) => n.id === selected.value)) selected.value = '';
    cy.stop(true);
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
                    'line-color': dark.value ? '#777889' : '#adb1c8',
                    color: css.getPropertyValue('--secondary'),
                    'text-background-color': css.getPropertyValue('--bg'),
                    'text-background-opacity': 0.96,
                    'text-background-shape': 'roundrectangle',
                    'font-family': 'system-ui',
                    'min-zoomed-font-size': 8,
                    'target-arrow-shape': 'triangle',
                    'target-arrow-color': '#a4a4b7',
                    opacity: prefs.lines ? 0.85 : 0,
                },
            },
            { selector: 'edge.wiki', style: { 'line-style': 'dashed' } },
            { selector: 'edge.membership', style: { 'line-style': 'dotted', 'target-arrow-shape': 'none' } },
            { selector: 'edge.prereq', style: { 'line-color': '#8d89dc' } },
            {
                selector: 'edge.explicit,edge.prereq',
                style: { label: prefs.labels && links.value.length <= 16 && !ui.mobile ? 'data(type)' : '' },
            },
            {
                selector: 'edge.adjacent',
                style: {
                    'line-color': prefs.accent,
                    'target-arrow-color': prefs.accent,
                    label: prefs.labels ? 'data(type)' : '',
                },
            },
            { selector: 'edge.membership.adjacent', style: { label: '' } },
            { selector: 'node.dim', style: { opacity: 0.18 } },
            { selector: 'edge.dim', style: { opacity: prefs.lines ? 0.13 : 0 } },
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
    preview.value = null;
    selected.value = id;
    nextTick(() => {
        if (cy.destroyed()) return;
        cy.resize();
        const node = cy.getElementById(id);
        if (!node.length) return;
        const level = Math.min(2, Math.max(cy.zoom(), 1.12));
        const pan = {
            x: cy.width() / 2 - node.position('x') * level,
            y: cy.height() / 2 - node.position('y') * level,
        };
        cy.stop(true);
        if (prefs.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches)
            cy.viewport({ zoom: level, pan });
        else cy.animate({ zoom: level, pan, duration: 180, easing: 'ease-out' });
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
    cy.on('mouseup touchend', () => {
        if (ui.mobile) placeLabels();
    });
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
        if (ui.mobile) return;
        const n = find(e.target.id()),
            r = canvas.value.getBoundingClientRect();
        preview.value = {
            title: n?.name || e.target.data('type') || e.target.data('label'),
            body: n
                ? summary(n)
                : e.target.isEdge()
                  ? e.target.source().data('label') + ' → ' + e.target.target().data('label')
                  : '',
            meta: n ? n.status + ' · ' + (counts.value.get(n.id) || 0) + ' connections' : '',
            x: Math.min(innerWidth - 285, r.left + e.renderedPosition.x + 16),
            y: Math.min(innerHeight - 145, r.top + e.renderedPosition.y + 12),
        };
        if (n) highlight(n.id);
    });
    cy.on('mouseout drag pan zoom', () => {
        if (!preview.value) return;
        preview.value = null;
        highlight(selected.value);
    });
    observer = new ResizeObserver(() => {
        cy.resize();
        if (!selected.value) fit();
        else {
            const position = cy.getElementById(selected.value).renderedPosition();
            if (
                position &&
                (position.x > cy.width() - 20 ||
                    position.x < 20 ||
                    position.y < 20 ||
                    position.y > cy.height() - 20)
            )
                focus(selected.value);
        }
    });
    observer.observe(canvas.value);
    draw();
});
watch(
    elements,
    (next, previous) => {
        const same =
            next.length === previous.length &&
            next.every(({ data }, i) => {
                const before = previous[i].data;
                if (data.id !== before.id) return false;
                if ('source' in data)
                    return (
                        'source' in before &&
                        data.source === before.source &&
                        data.target === before.target &&
                        data.type === before.type
                    );
                return 'label' in before && data.label === before.label && data.size === before.size;
            });
        if (!same) return draw();
        cy.batch(() => {
            for (const { data } of next)
                if ('color' in data) cy.getElementById(data.id).data('color', data.color);
        });
    },
    { flush: 'post' },
);
watch([dark, () => prefs.layout, () => prefs.labels, () => prefs.lines, () => ui.mobile], draw, {
    flush: 'post',
});
watch(
    () => ui.local,
    (id) => {
        if (!id) return;
        clearFilters();
        center.value = selected.value = id;
        mode.value = 'Local';
        ui.local = '';
    },
);
watch(selected, (id) => {
    preview.value = null;
    highlight(id);
    if (id) legend.value = false;
    if (id && ui.tablet) {
        filters.value = listing.value = false;
    }
});
watch(
    () => ui.tablet,
    (small) => (legend.value = !small),
);
onBeforeUnmount(() => {
    observer?.disconnect();
    cy?.destroy();
});
</script>
<template>
    <div class="flex flex-1 min-h-0">
        <div class="graph relative grow min-w-0" :class="{ legendOpen: legend && list.length }">
            <div
                ref="canvas"
                class="graphCanvas absolute inset-0"
                aria-label="Interactive knowledge graph"
            ></div>
            <div
                class="graphBar paper"
                @keydown.esc="
                    query = '';
                    filters = listing = false;
                "
            >
                <select
                    aria-label="Graph mode"
                    v-model="mode"
                    @change="
                        listing = false;
                        query = '';
                        if (ui.mobile) legend = false;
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
                    :class="{ active: filters || filtered }"
                    :aria-expanded="filters"
                    @click="
                        query = '';
                        filters = !filters;
                        listing = false;
                        if (ui.mobile) legend = false;
                    "
                /><Btn
                    icon="List"
                    label="Connections list"
                    :aria-expanded="listing"
                    @click="
                        query = '';
                        listing = !listing;
                        filters = false;
                        if (ui.mobile) legend = false;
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
                        filters = listing = false;
                        query = '';
                    "
                >
                    {{ n.name }}
                </button>
            </div>
            <div v-else-if="filters" class="controls paper">
                <div class="flex items-center justify-between">
                    <strong>Graph filters</strong
                    ><button class="link" @click="clearFilters">Reset filters</button>
                </div>
                <label v-if="mode === 'Local'"
                    >Center<select v-model="center" aria-label="Center note">
                        <option v-for="n in notes" :value="n.id">{{ n.name }}</option>
                    </select></label
                ><label
                    >Depth · {{ depth }}<input type="range" min="1" max="5" v-model.number="depth"
                /></label>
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
                    <i class="graphSwatch" :style="{ background: nodeColor(n) }" /><span class="truncate">{{
                        n.name
                    }}</span
                    ><small class="ml-auto">{{ counts.get(n.id) || 0 }}</small>
                </button>
            </div>
            <div v-if="!list.length" class="empty absolute inset-x-0 top-1/3">
                <I name="Waypoints" :size="32" />
                <h2>{{ notes.length ? 'No matching notes' : 'Start your knowledge graph' }}</h2>
                <button v-if="notes.length" class="btn" @click="clearFilters">Clear filters</button>
                <template v-else
                    ><p>Link your notes with [[ ]] to see how they connect.</p>
                    <button class="primary" @click="modal('New note')">New Note</button></template
                >
            </div>
            <div v-if="list.length" class="graphFoot paper">
                <Btn icon="ZoomIn" label="Zoom in" @click="zoom(1.25)" /><Btn
                    icon="ZoomOut"
                    label="Zoom out"
                    @click="zoom(0.8)"
                /><Btn icon="Scan" label="Fit to screen" @click="fit" /><Btn
                    icon="RotateCcw"
                    label="Reset positions"
                    @click="layout"
                />
                <button
                    class="graphLegendLabel"
                    aria-label="Toggle legend"
                    :class="{ active: legend }"
                    @click="
                        legend = !legend;
                        if (ui.mobile) {
                            filters = listing = false;
                            query = '';
                        }
                    "
                    :aria-expanded="legend"
                >
                    <I name="Info" /> Legend
                </button>
            </div>
            <div class="legend paper" v-if="legend && list.length">
                <div class="flex items-center justify-between">
                    <strong>Legend</strong><Btn icon="X" label="Close legend" @click="legend = false" />
                </div>
                <small
                    >{{ list.length }} {{ list.length === 1 ? 'note' : 'notes' }} · {{ links.length }}
                    {{ links.length === 1 ? 'connection' : 'connections' }}</small
                >
                <div class="legendColor">
                    <button
                        v-for="choice in ['Category', 'Status']"
                        :key="choice"
                        :aria-pressed="prefs.color === choice"
                        :class="{ active: prefs.color === choice }"
                        @click="prefs.color = choice"
                    >
                        {{ choice }}
                    </button>
                </div>
                <div v-for="i in entries" class="legendEntry">
                    <i :style="{ background: i.color }" /><span class="truncate">{{ i.name }}</span
                    ><small>{{ i.count }}</small>
                </div>
                <div class="legendLines" v-if="prefs.lines">
                    <span><i />Relationship</span>
                    <span><i class="wikiLine" />Internal link</span>
                    <span v-if="prefs.groups"><i class="categoryLine" />Category</span>
                </div>
                <small>Larger nodes have more links.</small>
            </div>
            <div class="previewTip" v-if="preview" :style="{ left: preview.x + 'px', top: preview.y + 'px' }">
                <b>{{ preview.title }}</b>
                <p class="line-clamp-3">{{ preview.body }}</p>
                <small v-if="preview.meta">{{ preview.meta }}</small>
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
            <button
                class="link my-3"
                @click="
                    center = selected;
                    mode = 'Local';
                    filters = false;
                    if (ui.tablet) selected = '';
                "
            >
                <I name="Waypoints" :size="16" />Explore local graph
            </button>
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
