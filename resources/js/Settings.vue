<script setup lang="ts">
import { ref } from 'vue';
import { ui, prefs, db, modal, save, signOut, exportWorkspace } from './store';
import { shortcuts } from './Dialogs.vue';
import { parseBackup, repository, account } from './repository';
import { nav } from './types';
const fonts = ['Inter Variable', 'system-ui', 'Georgia', 'monospace'];
const settings = {
    General: {
        name: ['Display name'],
        ...(db.spaces.length ? { defaultSpace: ['Default space', db.spaces.map((s) => s.id)] } : {}),
        startup: ['Startup page', Object.keys(nav)],
        restore: ['Restore previous session'],
        hideGuide: ['Hide getting started checklist'],
    },
    Appearance: {
        theme: ['Theme', ['Light', 'Dark', 'System']],
        density: ['Sidebar density', ['Compact', 'Comfortable']],
        font: ['Interface font', fonts],
        size: ['Interface font size', 12, 18, 1],
        accent: ['Accent color'],
        reduce: ['Reduce motion'],
    },
    Editor: {
        mode: ['Default editor mode', ['Read', 'Edit', 'Split']],
        autosave: ['Auto save'],
        hideToolbar: ['Hide formatting toolbar'],
        numbers: ['Line numbers'],
        wrap: ['Word wrap'],
        tab: ['Tab size', 2, 8, 2],
        editorSize: ['Font size', 12, 24, 1],
        spell: ['Spell check'],
        sync: ['Synchronize preview scrolling'],
    },
    Reading: {
        readingFont: ['Reading font', fonts],
        reading: ['Font size', 14, 26, 1],
        content: ['Content width', 620, 1200, 20],
        spacing: ['Line spacing', 1.4, 2.2, 0.1],
        progress: ['Reading progress'],
        toc: ['Open table of contents'],
    },
    Graph: {
        layout: ['Default layout', ['Force-directed', 'Hierarchical', 'Radial']],
        labels: ['Show labels'],
        groups: ['Show categories'],
        color: ['Color by', ['Category', 'Status']],
        nodeSize: ['Node size', 12, 42, 2],
        lines: ['Show edges'],
    },
    'Keyboard Shortcuts': {},
    'Workspace Data': {},
};
const error = ref('');
async function importBrowser() {
    try {
        const data = await repository.browserBackup();
        error.value = '';
        modal('Replace workspace', data);
    } catch (e) {
        error.value = e instanceof Error ? e.message : 'Unable to read the browser workspace.';
    }
}
async function load(file: File) {
    if (!file) return;
    try {
        const data = parseBackup(await file.text());
        error.value = '';
        modal('Replace workspace', data);
    } catch {
        error.value = 'Choose a valid NodeMD workspace JSON file.';
    }
}
</script>
<template>
    <div class="scroll">
        <div class="page">
            <h1>Settings</h1>
            <div class="settings">
                <nav>
                    <button
                        v-for="(_, k) in settings"
                        :class="{ active: k === ui.setting }"
                        @click="ui.setting = k"
                    >
                        {{ k }}
                    </button>
                </nav>
                <section>
                    <h2 class="mb-4">{{ ui.setting }}</h2>
                    <div v-if="ui.setting === 'General'" class="row justify-between">
                        <span class="truncate">{{ account.email }}</span><button
                            class="btn"
                            @click="signOut()"
                        >
                            Sign out
                        </button>
                    </div>
                    <label class="row justify-between" v-for="(opts, k) in settings[ui.setting]"
                        >{{ opts[0] }}
                        <select v-if="Array.isArray(opts[1])" v-model="prefs[k]">
                            <option v-for="v in opts[1]" :value="v">
                                {{ k === 'defaultSpace' ? db.spaces.find((s) => s.id === v)?.name : v }}
                            </option>
                        </select>
                        <input
                            v-else-if="typeof prefs[k] === 'boolean'"
                            type="checkbox"
                            v-model="prefs[k]"
                            @change="if (k === 'autosave') save();" />
                        <span v-else-if="opts.length > 1"
                            >{{ prefs[k] }}
                            <input
                                type="range"
                                :min="opts[1]"
                                :max="opts[2]"
                                :step="opts[3]"
                                v-model.number="prefs[k]"
                        /></span>
                        <input
                            v-else
                            :type="k === 'accent' ? 'color' : 'text'"
                            v-model="prefs[k]"
                            maxlength="50"
                    /></label>
                    <p v-if="ui.setting === 'General'" class="mt-5">
                        Turn off session restore to use your default space and startup page on launch.
                    </p>
                    <template v-if="ui.setting === 'Keyboard Shortcuts'"
                        ><div class="row" v-for="(key, a) in shortcuts">
                            {{ a }}<kbd>{{ key }}</kbd>
                        </div>
                        <p>Use Cmd instead of Ctrl on macOS.</p></template
                    >
                    <div v-if="ui.setting === 'Workspace Data'" class="grid gap-4">
                        <p>
                            Your backup includes notes, connections, PDFs, annotations, flashcards and study
                            history. Export a copy before replacing your workspace.
                        </p>
                        <button class="btn" @click="exportWorkspace">Export workspace</button
                        ><label
                            >Import workspace
                            <input
                                class="w-full"
                                type="file"
                                accept=".json"
                                @change="load(($event.target as HTMLInputElement).files[0])"
                        /></label>
                        <button class="btn" @click="importBrowser">Import previous browser workspace</button>
                        <p class="error" role="alert">{{ error }}</p>
                        <button
                            v-if="db.spaces.length || db.tags.length"
                            class="btn danger"
                            @click="modal('Clear workspace')"
                        >
                            Clear workspace
                        </button>
                    </div>
                </section>
            </div>
        </div>
    </div>
</template>
