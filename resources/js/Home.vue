<script setup lang="ts">
import { computed } from 'vue';
import {
    db,
    space,
    notes,
    recent,
    favs,
    ui,
    go,
    openNote,
    cat,
    age,
    modal,
    actions,
    switchSpace,
    edges,
    summary,
    find,
    prefs,
} from './store';
import Cover from './Cover.vue';
import GettingStarted from './GettingStarted.vue';
const studying = computed(() =>
    [...new Set([...recent.value, ...notes.value])].filter((n) => n.status === 'Learning').slice(0, 3),
);
const date = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
});
function progress(id: string) {
    const a = db.notes.filter((n) => n.space === id && !n.deleted);
    return [
        a.length,
        Math.round((100 * a.filter((n) => n.status === 'Understood').length) / (a.length || 1)),
    ];
}
const points = [
    [67, 120],
    [34, 80],
    [127, 89],
    [109, 34],
    [50, 44],
    [76, 68],
    [158, 27],
    [196, 43],
    [135, 56],
    [24, 31],
    [141, 147],
    [194, 108],
    [232, 144],
    [279, 151],
    [284, 84],
    [270, 113],
    [197, 168],
    [160, 179],
    [305, 57],
    [252, 25],
    [233, 68],
    [238, 105],
    [300, 132],
    [97, 166],
];
const positions = computed(() =>
    Object.fromEntries(notes.value.slice(0, 24).map((n, i) => [n.id, points[i]])),
);
</script>
<template>
    <div class="scroll">
        <section v-if="!notes.length" class="startSpace">
            <div>
                <span class="tile" :style="{ color: space.color }"><I :name="space.icon" :size="30" /></span>
                <h1>{{ space.name }}</h1>
                <p>Start with a new note or import Markdown files from your device.</p>
                <div class="flex flex-wrap justify-center gap-3">
                    <button class="primary" @click="modal('New note')"><I name="Plus" />New Note</button>
                    <button class="btn" @click="modal('Import Markdown')">
                        <I name="Upload" />Import Markdown
                    </button>
                </div>
                <GettingStarted v-if="!prefs.hideGuide" />
            </div>
        </section>
        <div v-else class="page home">
            <div class="pageHead">
                <div class="grow">
                    <h1>Home</h1>
                    <p class="date">{{ date }}</p>
                </div>
                <button class="btn" @click="modal('Import Markdown')"><I name="Upload" />Import</button
                ><button class="primary desktop" @click="modal('New note')"><I name="Plus" />New Note</button>
            </div>
            <GettingStarted v-if="!prefs.hideGuide" />
            <div class="sectionHead">
                <h2>Continue Learning</h2>
                <button @click="go('Learning Roadmap')">
                    View roadmap<I name="ArrowRight" :size="15" />
                </button>
            </div>
            <div class="covers" v-if="studying.length">
                <article v-for="(n, i) in studying" @contextmenu="actions($event, n)">
                    <button class="cardLink" @click="openNote(n, $event)">
                        <Cover :index="i" />
                        <div class="body">
                            <small
                                ><I :name="n.icon" :size="14" />{{
                                    cat(n.parent)?.name || 'Uncategorized'
                                }}</small
                            >
                            <h3 class="truncate">{{ n.name }}</h3>
                            <p class="line-clamp-2">{{ summary(n) }}</p>
                        </div>
                    </button>
                    <div class="cardEnd">
                        <Status :n="n" /><small>{{ n.opened ? age(n.opened) : 'Not opened' }}</small>
                    </div>
                </article>
            </div>
            <button v-else class="btn" @click="go('All Notes')">Choose a note to start learning</button>
            <div class="homeGrid">
                <section>
                    <div class="sectionHead">
                        <h2>Recently Opened</h2>
                        <button @click="go('Recent')">View all<I name="ArrowRight" :size="15" /></button>
                    </div>
                    <div class="recentRow" v-for="n in recent.slice(0, 5)" @contextmenu="actions($event, n)">
                        <button class="grow min-w-0" @click="openNote(n, $event)">
                            <span class="tile" :style="{ color: cat(n.parent)?.color }"
                                ><I :name="n.icon" :size="18" /></span
                            ><span class="truncate">{{ n.name }}</span></button
                        ><small class="recentCat truncate">{{ cat(n.parent)?.name }}</small
                        ><small>{{ age(n.opened) }}</small
                        ><Btn icon="Ellipsis" label="Note actions" @click="actions($event, n)" />
                    </div>
                    <p v-if="!recent.length">Open a note to see it here.</p>
                </section>
                <section>
                    <div class="sectionHead">
                        <h2>Knowledge Graph</h2>
                        <Btn icon="ArrowUpRight" label="Open Graph View" @click="go('Graph View')" />
                    </div>
                    <button class="miniGraph" @click="go('Graph View')">
                        <svg viewBox="0 0 330 202" aria-hidden="true">
                            <template v-for="e in edges">
                                <line
                                    v-if="positions[e.from] && positions[e.to]"
                                    :x1="positions[e.from][0]"
                                    :y1="positions[e.from][1]"
                                    :x2="positions[e.to][0]"
                                    :y2="positions[e.to][1]"
                                    stroke="var(--muted)"
                                    opacity=".44"
                                />
                            </template>
                            <g
                                v-for="(p, id) in positions"
                                :transform="'translate(' + p + ')'"
                                :fill="cat(find(id)?.parent)?.color || 'var(--accent)'"
                            >
                                <circle
                                    :r="[2, 11, 20].includes(notes.indexOf(find(id))) ? 11 : 6"
                                    opacity=".17"
                                />
                                <circle :r="[2, 11, 20].includes(notes.indexOf(find(id))) ? 7 : 4" />
                            </g>
                        </svg>
                        <small>{{ notes.length }} notes <span>·</span> {{ edges.length }} connections</small>
                    </button>
                </section>
            </div>
            <div class="sectionHead">
                <h2>Favorites</h2>
                <button @click="go('Favorites')">View all<I name="ArrowRight" :size="15" /></button>
            </div>
            <div class="flex flex-wrap gap-3">
                <button class="btn" v-for="n in favs" @click="openNote(n, $event)">
                    <I name="Star" class="gold" />{{ n.name }}
                </button>
                <p v-if="!favs.length">Star notes to find them here.</p>
            </div>
            <div class="sectionHead">
                <h2>Learning Spaces</h2>
                <button @click="go('Manage Spaces')">Manage spaces<I name="ArrowRight" /></button>
            </div>
            <button class="spaceRow" v-for="s in db.spaces" @click="switchSpace(s.id)">
                <span class="tile" :style="{ color: s.color }"><I :name="s.icon" /></span>{{ s.name
                }}<small class="ml-auto">{{ progress(s.id)[0] }} notes</small
                ><progress :value="progress(s.id)[1]" max="100" /><small>{{ progress(s.id)[1] }}%</small>
            </button>
        </div>
    </div>
</template>
