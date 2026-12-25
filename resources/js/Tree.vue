<script setup lang="ts">
import { ui, prefs, db, cats, notes, toggle, modal, openNote, actions, getAttachment } from './store';
import { imageFile } from './attachments';
import { folderActions as show, dropInto as drop, ordered } from './files';
defineProps<{ parent: string }>();
</script>
<template>
    <template v-for="c in ordered(cats.filter((k) => k.parent === parent))" :key="c.id">
        <div
            class="treeRow min-w-36"
            :data-category="c.id"
            draggable="true"
            @dragstart.stop="ui.drag = c.id"
            @dragover.prevent
            @drop.stop.prevent="drop(c)"
            @contextmenu="show($event, c)"
            :class="{ active: c.id === ui.id }"
        >
            <button
                class="grow min-w-0"
                :aria-expanded="prefs.expanded.includes(c.id)"
                @click="toggle(prefs.expanded, c.id)"
            >
                <I :name="prefs.expanded.includes(c.id) ? 'ChevronDown' : 'ChevronRight'" :size="13" /><I
                    :name="c.icon"
                    :style="{ color: c.color }"
                /><span class="truncate" :title="c.name">{{ c.name }}</span>
            </button>
            <Btn icon="Ellipsis" :label="c.name + ' actions'" @click="show($event, c)" />
        </div>
        <div class="branch" v-if="prefs.expanded.includes(c.id)">
            <Tree :parent="c.id" />
            <div
                class="treeRow min-w-36"
                v-for="n in ordered(notes.filter((n) => n.parent === c.id))"
                :key="n.id"
                draggable="true"
                @dragstart.stop="ui.drag = n.id"
                :class="{ active: n.id === ui.id }"
                @contextmenu="actions($event, n)"
            >
                <button class="grow min-w-0" @click="openNote(n, $event)">
                    <I name="FileText" :size="15" /><span class="truncate" :title="n.name">{{
                        n.name
                    }}</span></button
                ><Btn icon="Ellipsis" label="Note actions" @click="actions($event, n)" />
            </div>
            <div
                class="treeRow min-w-36"
                v-for="file in ordered(db.attachments.filter((a) => a.parent === c.id))"
                :key="file.id"
                draggable="true"
                @dragstart.stop="ui.drag = file.id"
            >
                <button class="grow min-w-0" :title="'Download ' + file.name" @click="getAttachment(file)">
                    <I :name="imageFile.test(file.name) ? 'Image' : 'Download'" :size="15" />
                    <span class="truncate">{{ file.name }}</span>
                </button>
            </div>
            <button
                v-if="
                    !notes.some((n) => n.parent === c.id) &&
                    !cats.some((k) => k.parent === c.id) &&
                    !db.attachments.some((a) => a.parent === c.id)
                "
                @click="modal('New note', c)"
            >
                <I name="Plus" />Add note
            </button>
        </div>
    </template>
</template>
