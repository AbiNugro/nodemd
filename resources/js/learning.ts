import type { Note } from './types';
import { router } from './store';

export function progress(notes: Note[]) {
    const done = notes.filter((n) => n.status === 'Understood').length;
    return { done, count: notes.length, percent: Math.round((100 * done) / (notes.length || 1)) };
}
export function roadmap(status = '', category = '') {
    router.push({
        path: '/Learning Roadmap',
        query: { status: status || undefined, category: category || undefined },
    });
}
