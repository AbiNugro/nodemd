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
type Destination = { start: number; end: number; key: string; wiki: boolean };
const destinations = new WeakMap<Note, { body: string; links: Destination[] }>();

// Markdown-it exposes normalized URLs but no source offsets for inline links.
// Tag candidate destinations in a temporary copy, then keep only offsets
// confirmed by the parser. Identical text in code or escaped examples stays intact.
export function linkDestinations(note: Note) {
    const body = note.body;
    if (!body.includes('[')) return [];
    const cached = destinations.get(note);
    if (cached?.body === body) return cached.links;
    let sequence = 0;
    let marker = 'nodemd-path-';
    while (body.includes(marker)) marker = 'nodemd-path-' + ++sequence + '-';
    const candidates = new Map<number, Destination>();
    const marked = body.replace(/\[\[|\](?:\(|:)\s*<?/g, (prefix: string, offset: number) => {
        const start = offset + prefix.length;
        const wiki = prefix === '[[';
        const angled = prefix.endsWith('<');
        let key: string, end: number;
        if (wiki) {
            key = body.slice(start).match(/^[^\]|\n]+/)?.[0] || '';
            end = start + key.length;
        } else {
            const dest = parser.helpers.parseLinkDestination(body, start - Number(angled), body.length);
            if (!dest.ok) return prefix;
            key = dest.str;
            end = dest.pos - Number(angled);
        }
        if (!key || /^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(key)) return prefix;
        candidates.set(start, { start, end, key, wiki });
        return prefix + marker + start + '/';
    });
    const found = new Set<number>();
    function collect(url: unknown) {
        if (typeof url !== 'string' || !url.startsWith(marker)) return;
        const start = Number(url.slice(marker.length).split('/', 1)[0]);
        if (candidates.has(start)) found.add(start);
    }
    if (candidates.size) {
        const env: Parameters<typeof parser.parse>[1] = {};
        for (const block of parser.parse(marked, env)) {
            for (const token of block.children || []) {
                if (token.type === 'wiki') collect(token.meta.key);
                if (token.type === 'link_open') collect(token.attrGet('href'));
                if (token.type === 'image') collect(token.attrGet('src'));
            }
        }
        for (const ref of Object.values(env.references || {})) collect(ref.href);
    }
    const links = [...candidates.values()].filter((link) => found.has(link.start));
    destinations.set(note, { body, links });
    return links;
}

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
