<script setup lang="ts">
import { go, modal, ui } from './store';

function importWorkspace() {
    ui.setting = 'Workspace Data';
    go('Settings');
}
</script>

<template>
    <section class="scroll startSpace">
        <div>
            <span class="tile"><I name="Library" :size="30" /></span>
            <h1>Create your first learning space</h1>
            <p>A space keeps your notes, categories and connections together for one subject.</p>
            <button class="primary" @click="modal('New space')">
                <I name="Plus" />Create learning space
            </button>
            <button class="link" @click="importWorkspace">Import an existing workspace</button>
        </div>
    </section>
</template>

<style>
.top .brand {
    height: 100%;
    padding: 0 8px;
}
.startSpace {
    display: grid;
    min-height: 100%;
    place-items: center;
    text-align: center;
    padding: 30px 20px;
}
.startSpace.scroll {
    min-height: 0;
}
.startSpace > div {
    display: grid;
    justify-items: center;
    gap: 18px;
    max-width: 520px;
    min-width: 0;
}
.startSpace .tile {
    width: 64px;
    height: 64px;
    border-radius: 16px;
    color: var(--accent);
}
.startSpace h1 {
    font-size: clamp(1.85rem, 4vw, 2.2rem);
}
.startSpace p {
    max-width: 390px;
    line-height: 1.65;
    font-size: 1.05rem;
    margin-bottom: 8px;
}
.startSpace button {
    min-height: 44px;
    padding-inline: 18px;
}
.startSpace .link {
    margin-top: -10px;
}
</style>
