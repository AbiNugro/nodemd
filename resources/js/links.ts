import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import type { Note } from './types';

export function createMarkdown() {
    const md = new MarkdownIt({ html: false, linkify: true }).use(footnote);
    md.inline.ruler.before('link', 'wiki', (state, silent) => {
        const m = state.src.slice(state.pos).match(/^\[\[([^\]|\n]+)(?:\|([^\]\n]*))?\]\]/);
        if (!m) return false;
        if (!silent) {
            const t = state.push('wiki', '', 0);
            t.meta = { key: m[1], alias: m[2] };
        }
        state.pos += m[0].length;
        return true;
    });
    return md;
}

const parser = createMarkdown();
type Link = { key: string; wiki: boolean };
const cache = new WeakMap<Note, { body: string; links: Link[] }>();

export function outgoingLinks(note: Note) {
    const saved = cache.get(note);
    if (saved?.body === note.body) return saved.links;
    const links: Link[] = [];
    if (note.body.includes('[')) {
        for (const block of parser.parse(note.body, {})) {
            for (const token of block.children || []) {
                if (token.type === 'wiki') links.push({ key: String(token.meta.key), wiki: true });
                if (token.type === 'link_open') {
                    const key = String(token.attrGet('href') || '');
                    if (key && !/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(key)) links.push({ key, wiki: false });
                }
            }
        }
    }
    cache.set(note, { body: note.body, links });
    return links;
}
