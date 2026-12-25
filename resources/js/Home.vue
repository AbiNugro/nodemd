<script setup lang="ts">
import { computed } from 'vue';
import { due } from './study';
import {
    db,
    space,
    notes,
    recent,
    favs,
    go,
    openNote,
    cat,
    age,
    modal,
    actions,
    switchSpace,
    edges,
    summary,
    prefs,
} from './store';
import Cover from './Cover.vue';
import GettingStarted from './GettingStarted.vue';
import LearningActivity from './LearningActivity.vue';
import LearningProgress from './LearningProgress.vue';
import { progress, roadmap } from './learning';
import { states, colors } from './types';
const review = computed(() =>
    notes.value.filter((n) => n.status === 'Needs Review').sort((a, b) => a.updated - b.updated),
);
const spaces = computed(() =>
    db.spaces.map((s) => ({ ...s, ...progress(db.notes.filter((n) => n.space === s.id && !n.deleted)) })),
);
const studying = computed(() => {
    const active = [...new Set([...recent.value, ...notes.value])].filter((n) => n.status === 'Learning');
    return active.length ? active.slice(0, 3) : recent.value.slice(0, 1);
});
const date = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
});
const positions = computed(() => {
    const degrees = new Map<string, number>();
    for (const e of edges.value) for (const id of [e.from, e.to]) degrees.set(id, (degrees.get(id) || 0) + 1);
    const sample = notes.value
        .map((n) => ({ n, degree: degrees.get(n.id) || 0 }))
        .sort((a, b) => b.degree - a.degree)
        .slice(0, 24);
    return Object.fromEntries(
        sample.map(({ n, degree }, i) => {
            const radius = Math.sqrt(i / Math.max(1, sample.length - 1));
            const angle = i * 2.4;
            const color =
                prefs.color === 'Status'
                    ? colors[states.indexOf(n.status)]
                    : cat(n.parent)?.color || prefs.accent;
            return [
                n.id,
                {
                    x: 165 + 142 * radius * Math.cos(angle),
                    y: 101 + 80 * radius * Math.sin(angle),
                    r: 5 + Math.min(5, degree),
                    color,
                },
            ];
        }),
    );
});
const previewEdges = computed(() =>
    edges.value.filter((e) => positions.value[e.from] && positions.value[e.to]),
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
                    <button class="primary desktop" @click="modal('New note')">
                        <I name="Plus" />New Note
                    </button>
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
            <div class="dashboard" :key="space.id">
                <section class="continueLearning">
                    <div class="sectionHead">
                        <h2>Continue Learning</h2>
                        <button @click="go('Learning Roadmap')">
                            View roadmap<I name="ArrowRight" :size="15" />
                        </button>
                    </div>
                    <div class="covers" :class="{ single: studying.length === 1 }" v-if="studying.length">
                        <article
                            v-for="(n, i) in studying.slice(0, 2)"
                            :key="n.id"
                            @contextmenu="actions($event, n)"
                        >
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
                    <button v-else class="btn" @click="go('All Notes')">
                        Choose a note to start learning
                    </button>
                    <div v-if="studying[2]" class="recentRow">
                        <button class="grow min-w-0" @click="openNote(studying[2], $event)">
                            <I :name="studying[2].icon" /><span class="truncate">{{ studying[2].name }}</span>
                        </button>
                        <Status :n="studying[2]" />
                    </div>
                </section>
                <LearningProgress />
                <section class="reviewQueue">
                    <div class="sectionHead">
                        <h2>
                            Review Today
                            <small v-if="review.length || due.length">{{ review.length + due.length }}</small>
                        </h2>
                        <button v-if="review.length" @click="roadmap('Needs Review')">
                            View all<I name="ArrowRight" :size="15" />
                        </button>
                        <button v-else-if="!due.length" @click="go('Study')">
                            Study<I name="ArrowRight" :size="15" />
                        </button>
                    </div>
                    <div v-if="review.length || due.length" class="paper reviewList">
                        <div class="recentRow" v-if="due.length">
                            <button class="grow min-w-0" @click="go('Study', 'review')">
                                <span class="tile studyCount"><I name="Layers" /></span>
                                <span
                                    >{{ due.length }}
                                    {{ due.length === 1 ? 'flashcard' : 'flashcards' }} due</span
                                >
                                <I name="ArrowRight" class="ml-auto" :size="16" />
                            </button>
                        </div>
                        <div v-for="n in review.slice(0, 3)" :key="n.id" class="recentRow">
                            <button class="grow min-w-0" @click="openNote(n, $event)">
                                <span class="tile" :style="{ color: cat(n.parent)?.color || 'var(--accent)' }"
                                    ><I :name="n.icon"
                                /></span>
                                <span class="min-w-0"
                                    ><span class="block truncate">{{ n.name }}</span
                                    ><small class="block truncate"
                                        >{{ cat(n.parent)?.name || 'Uncategorized' }} ·
                                        {{ n.opened ? age(n.opened) : 'Not opened' }}</small
                                    ></span
                                >
                            </button>
                            <Status :n="n" />
                        </div>
                    </div>
                    <div v-else class="paper reviewEmpty">
                        <I name="CircleCheck" :size="22" />
                        <div>
                            <strong>All caught up</strong>
                            <p>Mark a note as Needs Review to bring it here.</p>
                        </div>
                    </div>
                </section>
                <LearningActivity />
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
                            <line
                                v-for="e in previewEdges"
                                :key="e.id"
                                :x1="positions[e.from].x"
                                :y1="positions[e.from].y"
                                :x2="positions[e.to].x"
                                :y2="positions[e.to].y"
                                :stroke-dasharray="e.type === 'Internal link' ? '4 3' : undefined"
                                stroke="var(--muted)"
                                opacity=".5"
                            />
                            <g
                                v-for="(p, id) in positions"
                                :key="id"
                                :transform="'translate(' + p.x + ',' + p.y + ')'"
                                :fill="p.color"
                            >
                                <circle :r="p.r + 4" opacity=".17" />
                                <circle :r="p.r" />
                            </g>
                        </svg>
                        <small
                            >{{ notes.length > 24 ? '24 of ' : '' }}{{ notes.length }}
                            {{ notes.length === 1 ? 'note' : 'notes' }} <span>·</span>
                            {{ previewEdges.length }}
                            {{ previewEdges.length === 1 ? 'connection' : 'connections' }}</small
                        >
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
            <button class="spaceRow" v-for="s in spaces" :key="s.id" @click="switchSpace(s.id)">
                <span class="tile" :style="{ color: s.color }"><I :name="s.icon" /></span>{{ s.name
                }}<small class="ml-auto">{{ s.count }} {{ s.count === 1 ? 'note' : 'notes' }}</small
                ><progress :aria-label="s.name + ' understood'" :value="s.percent" max="100" /><small
                    >{{ s.percent }}%</small
                >
            </button>
        </div>
    </div>
</template>
