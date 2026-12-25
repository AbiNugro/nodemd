import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import tasks from 'markdown-it-task-lists';
import math from '@traptitech/markdown-it-katex';
import 'katex/dist/katex.min.css';
import purify from 'dompurify';
import hl from 'highlight.js/lib/core';
import python from 'highlight.js/lib/languages/python';
import php from 'highlight.js/lib/languages/php';
import javascript from 'highlight.js/lib/languages/javascript';
import sql from 'highlight.js/lib/languages/sql';
import { resolve } from './store';
for (const [k, v] of Object.entries({ python, php, javascript, sql })) hl.registerLanguage(k, v);
const md = new MarkdownIt({ html: false, linkify: true })
    .use(footnote)
    .use(tasks)
    .use(math, { trust: false, throwOnError: false });
const esc = md.utils.escapeHtml;
const renderImage = md.renderer.rules.image;
md.renderer.rules.image = (tokens, i, options, env, renderer) => {
    const token = tokens[i];
    const url = String(token.attrGet('src') || '');
    if (/^(https?:|data:|\/\/)/i.test(url)) return renderImage(tokens, i, options, env, renderer);
    return '<img data-local="' + esc(url) + '" alt="' + esc(token.content) + '">';
};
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
md.renderer.rules.wiki = (tokens, i) => {
    const { key, alias } = tokens[i].meta as Record<string, string>,
        n = resolve(key);
    return (
        '<button class="wiki ' +
        (n ? '' : 'missing') +
        '" data-wiki="' +
        esc(key) +
        '">' +
        esc(alias || n?.name || key) +
        '</button>'
    );
};
md.renderer.rules.fence = (tokens, i) => {
    const t = tokens[i],
        lang = t.info.trim().split(/\s/)[0];
    if (lang === 'mermaid') return '<pre class="diagram">' + esc(t.content) + '</pre>';
    const code = hl.getLanguage(lang) ? hl.highlight(t.content, { language: lang }).value : esc(t.content);
    return (
        '<div class="snippet"><div>' +
        esc(lang || 'text') +
        '<button data-action="wrap">Wrap</button><button data-action="copy">Copy</button></div><pre><code>' +
        code +
        '</code></pre></div>'
    );
};
md.renderer.rules.heading_open = (tokens, i) => '<' + tokens[i].tag + ' id="heading-' + i + '">';
md.renderer.rules.heading_close = (tokens, i) =>
    '<button aria-label="Copy heading link" title="Copy heading link" data-action="heading">#</button></' +
    tokens[i].tag +
    '>';
export function render(body: string) {
    return purify.sanitize(
        md
            .render(body)
            .replace(
                /<blockquote>\s*<p>\[!(TIP|NOTE|IMPORTANT|CAUTION|WARNING)\]/gi,
                '<blockquote class="callout"><p><strong>$1</strong><br>',
            ),
        { FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form'] },
    );
}
let serial = 0;
export async function diagrams(root: HTMLElement, dark: boolean) {
    const blocks = root.querySelectorAll<HTMLElement>('.diagram');
    if (!blocks.length) return;
    const mermaid = (await import('mermaid')).default;
    mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: dark ? 'dark' : 'neutral',
        suppressErrorRendering: true,
    });
    for (const el of blocks) {
        if (!el.isConnected || el.children.length) continue;
        try {
            const code = el.textContent;
            if (/%%\{|^---|^\s*click\s/im.test(code)) throw Error();
            const { svg } = await mermaid.render('diagram' + serial++, code);
            el.innerHTML = purify.sanitize(svg, {
                USE_PROFILES: { svg: true, svgFilters: true },
                FORBID_TAGS: ['foreignObject', 'a', 'image', 'script'],
            });
        } catch {
            el.title = 'Unable to render diagram';
        }
    }
}
