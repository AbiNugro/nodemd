import { afterSave, modal } from './store';
import type { Note } from './types';

// Rank sentences by the words they share with the rest of the passage.
export function keySentences(text: string): string {
    const lines = [
        ...new Set(
            text
                .replace(/^`{3}.*$/gm, '')
                .replace(/^\s*[#>*-]+\s*/gm, '')
                .split(/(?<=[.!?])\s+|\n+/)
                .map((s) => s.trim())
                .filter(Boolean),
        ),
    ].slice(0, 180);
    const words = lines.map(
        (s) =>
            new Set(
                (s.toLowerCase().match(/[\p{L}\d]{3,}/gu) || []).filter(
                    (w) => !['the', 'and', 'with', 'yang', 'dan', 'dari', 'untuk'].includes(w),
                ),
            ),
    );
    const graph = words.map((a, i) =>
        words.map((b, j) => {
            if (i === j || !a.size || !b.size) return 0;
            let common = 0;
            for (const token of a) if (b.has(token)) common++;
            return common / Math.sqrt(a.size * b.size);
        }),
    );
    const sums = graph.map((row) => row.reduce((a, b) => a + b, 0));
    let scores = lines.map(() => 1);
    for (let round = 0; round < 10; round++) {
        scores = graph.map(
            (row) => 0.15 + 0.85 * row.reduce((sum, edge, j) => sum + (edge * scores[j]) / (sums[j] || 1), 0),
        );
    }
    return lines
        .map((s, i) => ({ s, i, score: scores[i] }))
        .sort((a, b) => b.score - a.score)
        .slice(0, Math.min(4, Math.ceil(lines.length / 2)))
        .sort((a, b) => a.i - b.i)
        .map(({ s }) => s)
        .join('\n\n');
}

export function appendMaterial(note: Note, text: string) {
    if (note.body.length + text.length + 2 > 4000000) return false;
    note.body += (note.body ? '\n\n' : '') + text;
    note.updated = Date.now();
    afterSave('Added to note');
    return true;
}

export function materialCard(note: Note, answer: string, question = '') {
    modal('New flashcard', { note_id: note.id, front: question, back: answer });
}
