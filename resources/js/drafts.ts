import { ref } from 'vue';
import { account, repository } from './repository';
import { uid, type Note, type Workspace } from './types';

type Draft = { key: string; revision: number; notes: Note[]; time: number };
const prefix = 'nodemd:notes:' + account.account + ':';
const key = prefix + uid();
export const drafts = ref<Draft[]>([]);
export const draftError = ref(false);
export const protectedLocally = ref(false);

// Each page owns its journal. A save in one tab must not erase edits from another.
export function checkpoint(data: Workspace) {
    const notes = repository.editedNotes(data);
    protectedLocally.value = false;
    try {
        if (notes.length) {
            localStorage.setItem(
                key,
                JSON.stringify({ notes, revision: repository.revision, time: Date.now() }),
            );
            protectedLocally.value = true;
        } else localStorage.removeItem(key);
        draftError.value = false;
    } catch {
        draftError.value = !!notes.length;
    }
}

export function readDrafts(data: Workspace) {
    try {
        for (const id of Object.keys(localStorage).filter((id) => id.startsWith(prefix))) {
            const draft = JSON.parse(localStorage.getItem(id)!);
            if (!Array.isArray(draft?.notes)) continue;
            const notes = draft.notes.filter(
                (n: Note) =>
                    typeof n?.body === 'string' &&
                    typeof n.name === 'string' &&
                    !data.notes.some(
                        (saved) => saved.id === n.id && saved.body === n.body && saved.name === n.name,
                    ),
            );
            if (notes.length) drafts.value.push({ ...draft, notes, key: id });
            else forgetDraft({ ...draft, key: id });
        }
        drafts.value.sort((a, b) => b.time - a.time);
    } catch {
        draftError.value = true;
    }
}

export function forgetDraft(draft: Draft) {
    const raw = localStorage.getItem(draft.key);
    if (raw && JSON.parse(raw).time === draft.time) localStorage.removeItem(draft.key);
    drafts.value = drafts.value.filter((d) => d.key !== draft.key);
}
