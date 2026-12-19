<script setup lang="ts">
import { states, type Note } from './types';
import { status } from './store';
defineProps<{ n: Note }>();
</script>
<template>
    <label class="badge" :class="'s' + states.indexOf(n.status)" @click.stop
        ><I
            :size="14"
            :name="
                ['Circle', 'CircleDashed', 'BookOpenCheck', 'CircleCheck', 'CircleAlert'][
                    states.indexOf(n.status)
                ]
            "
        />{{ n.status
        }}<select
            aria-label="Learning status"
            :value="n.status"
            @change="status(n, ($event.target as HTMLSelectElement).value)"
        >
            <option v-for="s in states">{{ s }}</option>
        </select></label
    >
</template>
