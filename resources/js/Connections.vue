<script setup lang="ts">
import { connections, find, modal, openNote } from './store';
import type { Note } from './types';
defineProps<{ n: Note }>();
</script>
<template>
    <div class="relations">
        <div class="sectionHead">
            <h3>Connections</h3>
            <Btn icon="Plus" label="Add relationship" @click="modal('Add relationship', n)" />
        </div>
        <div v-for="e in connections(n.id)" class="row">
            <button
                class="grow min-w-0 flex-col !items-start"
                @click="openNote(find(e.from === n.id ? e.to : e.from), $event)"
            >
                <small
                    >{{
                        e.type === 'Internal link'
                            ? e.from === n.id
                                ? 'Outgoing link'
                                : 'Backlink'
                            : (e.from === n.id ? '→ ' : '← ') + e.type
                    }}
                    {{ e.description }}</small
                >{{ find(e.from === n.id ? e.to : e.from)?.name }}</button
            ><Btn
                v-if="e.type !== 'Internal link'"
                icon="X"
                label="Remove relationship"
                @click="modal('Delete relationship', e)"
            />
        </div>
        <p v-if="!connections(n.id).some((e) => e.type === 'Internal link' && e.to === n.id)">
            No backlinks yet. Link here from another note using [[{{ n.name }}]].
        </p>
        <button class="btn mt-3" @click="modal('Add relationship', n)">
            <I name="Link2" />Add relationship
        </button>
    </div>
</template>
