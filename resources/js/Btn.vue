<script setup lang="ts">
defineProps<{ icon: string; label: string }>();
</script>
<template>
    <button type="button" class="iconBtn" :aria-label="label" :title="label">
        <I :name="icon" /><slot />
    </button>
</template>
