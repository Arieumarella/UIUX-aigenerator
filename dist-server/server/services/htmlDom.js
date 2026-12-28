import crypto from 'node:crypto';
import { parse } from 'node-html-parser';
export function safeRepoPath(raw) {
    if (typeof raw !== 'string')
        return null;
    const cleaned = raw
        .trim()
        .replace(/\\/g, '/')
        .replace(/\/+/g, '/')
        .replace(/^\.\//, '')
        .replace(/^\/+/, '');
    if (!cleaned || cleaned.length > 220)
        return null;
    if (cleaned.includes('\0') || /[<>:"|?*]/.test(cleaned))
        return null;
    const rawSegs = cleaned.split('/');
    if (rawSegs.some((seg) => seg === '..'))
        return null;
    const normalized = rawSegs.filter((seg) => seg && seg !== '.').join('/');
    if (!normalized)
        return null;
    // Allow Next.js ([id], [[...route]], (auth)), SvelteKit (+page.svelte), and Remix/TanStack ($id.tsx).
    if (!/^[a-zA-Z0-9._@/\[\]()+$-]+$/.test(normalized))
        return null;
    return normalized;
}
function findByUid(root, uid) {
    return root.querySelectorAll('[data-uid]').find((el) => el.getAttribute('data-uid') === uid);
}
/** Check whether an exact `data-uid` attribute actually exists in the persisted DB HTML. */
export function hasElementUid(html, uid) {
    if (!html?.trim() || !uid)
        return false;
    const root = parse(html, { comment: true });
    return Boolean(findByUid(root, uid));
}
/**
 * Safely replace the outer HTML of an element matching `data-uid` without breaking
 * on nested same-tag elements (such as nested `<div>` cards or layouts).
 */
export function replaceElementByUid(html, targetUid, newOuterHtml) {
    const root = parse(html, { comment: true });
    const el = findByUid(root, targetUid);
    if (!el)
        return { html, found: false, sharedPart: null };
    const sharedPart = el.getAttribute('data-shared-part') || null;
    el.replaceWith(newOuterHtml);
    return { html: root.toString(), found: true, sharedPart };
}
/**
 * Safely replace the outer HTML of an element matching `data-shared-part="<partName>"`.
 */
export function replaceSharedPart(html, partName, newOuterHtml) {
    const root = parse(html, { comment: true });
    const el = root.querySelectorAll('[data-shared-part]').find((node) => node.getAttribute('data-shared-part') === partName);
    if (!el)
        return { html, replaced: false };
    el.replaceWith(newOuterHtml);
    return { html: root.toString(), replaced: true };
}
/** Extract unique canonical `data-shared-part` blocks (navbar, sidebar, footer, etc.). */
export function extractSharedParts(html) {
    const root = parse(html, { comment: true });
    const seen = new Set();
    const parts = [];
    for (const el of root.querySelectorAll('[data-shared-part]')) {
        const part = el.getAttribute('data-shared-part')?.trim();
        if (!part || seen.has(part))
            continue;
        seen.add(part);
        parts.push({ part, html: el.outerHTML });
    }
    return parts;
}
/** Extract unique `data-nav` target slugs from HTML. */
export function extractNavSlugs(html) {
    const root = parse(html, { comment: true });
    const slugs = new Set();
    for (const el of root.querySelectorAll('[data-nav]')) {
        const slug = el.getAttribute('data-nav')?.trim();
        if (slug)
            slugs.add(slug);
    }
    return [...slugs];
}
/**
 * Produce a compact semantic summary of a screen's HTML content (headings, section UIDs,
 * nav targets, table columns, form fields, and action labels) so planning agents know what
 * the existing screens actually contain without sending raw multi-kilobyte markup.
 */
export function summarizeScreenHtml(html, maxChars = 700) {
    if (!html?.trim())
        return '(belum ada desain HTML)';
    const root = parse(html, { comment: true });
    const cleanText = (v, limit) => String(v || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, limit);
    const headings = [];
    const seenHeadings = new Set();
    for (const el of root.querySelectorAll('h1, h2, h3')) {
        const t = cleanText(el.text, 60);
        if (t && !seenHeadings.has(t.toLowerCase())) {
            seenHeadings.add(t.toLowerCase());
            headings.push(t);
            if (headings.length >= 8)
                break;
        }
    }
    const sectionUids = [];
    const seenUids = new Set();
    const addUid = (el) => {
        const uid = cleanText(el.getAttribute('data-uid'), 40);
        if (uid && !seenUids.has(uid)) {
            seenUids.add(uid);
            sectionUids.push(uid);
        }
    };
    for (const el of root.querySelectorAll('section[data-uid], main[data-uid], header[data-uid], nav[data-uid], aside[data-uid], form[data-uid], table[data-uid], article[data-uid], footer[data-uid]')) {
        addUid(el);
        if (sectionUids.length >= 14)
            break;
    }
    if (sectionUids.length < 14) {
        for (const el of root.querySelectorAll('[data-uid]')) {
            addUid(el);
            if (sectionUids.length >= 14)
                break;
        }
    }
    const navs = [];
    const seenNavs = new Set();
    for (const el of root.querySelectorAll('[data-nav]')) {
        const n = cleanText(el.getAttribute('data-nav'), 40);
        if (n && !seenNavs.has(n)) {
            seenNavs.add(n);
            navs.push(n);
            if (navs.length >= 10)
                break;
        }
    }
    const tableCols = [];
    const seenCols = new Set();
    for (const el of root.querySelectorAll('th')) {
        const t = cleanText(el.text, 30);
        if (t && !seenCols.has(t.toLowerCase())) {
            seenCols.add(t.toLowerCase());
            tableCols.push(t);
            if (tableCols.length >= 8)
                break;
        }
    }
    const formFields = [];
    const seenFields = new Set();
    for (const el of root.querySelectorAll('label, input, select, textarea')) {
        const tag = el.tagName.toLowerCase();
        const raw = tag === 'label'
            ? el.text
            : el.getAttribute('placeholder') || el.getAttribute('name') || el.getAttribute('aria-label') || el.getAttribute('type');
        const t = cleanText(raw, 30);
        if (t && !seenFields.has(t.toLowerCase())) {
            seenFields.add(t.toLowerCase());
            formFields.push(t);
            if (formFields.length >= 8)
                break;
        }
    }
    const actions = [];
    const seenActions = new Set();
    for (const el of root.querySelectorAll('button, a[data-nav]')) {
        const t = cleanText(el.text, 30);
        if (t && !seenActions.has(t.toLowerCase())) {
            seenActions.add(t.toLowerCase());
            actions.push(t);
            if (actions.length >= 6)
                break;
        }
    }
    const parts = [];
    if (headings.length)
        parts.push(`Headings: ${headings.join(', ')}`);
    if (sectionUids.length)
        parts.push(`Sections: ${sectionUids.join(', ')}`);
    if (navs.length)
        parts.push(`Nav: ${navs.join(', ')}`);
    if (tableCols.length)
        parts.push(`Tables: ${tableCols.join(', ')}`);
    if (formFields.length)
        parts.push(`Forms: ${formFields.join(', ')}`);
    if (actions.length)
        parts.push(`Actions: ${actions.join(', ')}`);
    const summary = parts.join(' | ') || cleanText(root.text, maxChars) || '(markup tanpa teks)';
    return summary.length > maxChars ? `${summary.slice(0, Math.max(0, maxChars - 1))}…` : summary;
}
function normalizeCssForCheck(raw) {
    return raw
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_m, hex) => {
        const code = parseInt(hex, 16);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
        .replace(/[\u0000-\u0020\u007f]+/g, '')
        .toLowerCase();
}
function isDangerousCss(raw) {
    const cssCheck = normalizeCssForCheck(raw);
    return (/url\(['"]?(javascript:|vbscript:|data:(?!image\/(?:png|jpeg|jpg|webp|gif);base64,))/.test(cssCheck) ||
        /expression\(/.test(cssCheck) ||
        cssCheck.includes('@import') ||
        cssCheck.includes('behavior:') ||
        cssCheck.includes('-moz-binding:'));
}
/**
 * Strip dangerous scripts, embedded frames, inline `on*` event handlers, and unsafe
 * `javascript:`/`vbscript:` URIs from AI-generated or user-edited HTML while keeping
 * Tailwind classes, Lucide tags, SVG graphics, and `data-*` attributes intact.
 */
export function sanitizeAiHtml(html) {
    if (!html?.trim())
        return html;
    // Normalize slash-delimited opening tags like `<script/x>` and `<img/src="x"/onerror=alert(1)>` so parser sees real tag/attr boundaries.
    const preNormalized = html
        .replace(/<(\/?[a-zA-Z][a-zA-Z0-9:-]*)\/+(?=[^\s/>])/g, '<$1 ')
        .replace(/<[a-zA-Z][^>]*>/g, (tag) => {
        if (tag.endsWith('/>')) {
            const inner = tag.slice(0, -2);
            return `${inner.replace(/("[^"]*"|'[^']*')|\/+(?=[a-zA-Z_:@-]+=)/g, (m, q) => (q ? m : ' '))}/>`;
        }
        return tag.replace(/("[^"]*"|'[^']*')|\/+(?=[a-zA-Z_:@-]+=)/g, (m, q) => (q ? m : ' '));
    });
    const root = parse(preNormalized, { comment: true });
    root.querySelectorAll('script, iframe, object, embed, meta, base, foreignobject, animate, set, animatetransform, animatemotion, noscript, noembed, noframes, xmp, plaintext').forEach((el) => el.remove());
    for (const styleEl of root.querySelectorAll('style')) {
        if (isDangerousCss(styleEl.textContent || '')) {
            styleEl.remove();
        }
    }
    const urlAttrs = ['href', 'src', 'action', 'formaction', 'xlink:href', 'srcset', 'poster', 'data', 'background', 'ping'];
    const safeRasterData = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i;
    const isBadUrl = (lowerKey, rawVal) => {
        const normalized = rawVal.trim().replace(/[\u0000-\u0020\u007f]+/g, '').toLowerCase();
        return (normalized.startsWith('javascript:') ||
            normalized.startsWith('vbscript:') ||
            (normalized.startsWith('data:') &&
                !((lowerKey === 'src' || lowerKey === 'poster') && safeRasterData.test(normalized))));
    };
    for (const el of root.querySelectorAll('*')) {
        // Re-serialize via deduplicated attribute map to prevent duplicate-attribute bypasses (`href="ok" href="javascript:..."`).
        const rawAttrs = el.rawAttrs;
        if (rawAttrs && /([a-zA-Z_:][-a-zA-Z0-9_.:]*)\s*=[\s\S]*?\b\1\s*=/i.test(rawAttrs)) {
            const seen = new Set();
            const cleanedPairs = [];
            for (const m of rawAttrs.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_.:]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
                const attrName = m[1].toLowerCase();
                if (seen.has(attrName))
                    continue;
                seen.add(attrName);
                cleanedPairs.push(m[0]);
            }
            el.rawAttrs = cleanedPairs.join(' ');
        }
        for (const key of Object.keys(el.attributes)) {
            if (/^on[a-z]+$/i.test(key)) {
                el.removeAttribute(key);
                continue;
            }
            const lowerKey = key.toLowerCase();
            if (lowerKey === 'style') {
                const st = el.getAttribute(key) || '';
                if (isDangerousCss(st)) {
                    el.removeAttribute(key);
                }
                continue;
            }
            if (urlAttrs.includes(lowerKey)) {
                const val = el.getAttribute(key) || '';
                if (lowerKey === 'srcset') {
                    const safeParts = val
                        .split(',')
                        .map((p) => p.trim())
                        .filter((p) => {
                        const url = p.split(/\s+/)[0] || '';
                        return url && !isBadUrl('src', url);
                    });
                    if (safeParts.length)
                        el.setAttribute(key, safeParts.join(', '));
                    else
                        el.removeAttribute(key);
                }
                else if (isBadUrl(lowerKey, val)) {
                    if (lowerKey === 'href')
                        el.setAttribute('href', '#');
                    else
                        el.removeAttribute(key);
                }
            }
        }
    }
    return root.toString();
}
/**
 * Insert a reusable component snippet into a screen HTML with collision-free `data-uid`s.
 */
export function insertComponentHtml(screenHtml, componentHtml, position = 'append', targetUid) {
    const compRoot = parse(componentHtml, { comment: true });
    const suffix = crypto.randomBytes(2).toString('hex');
    for (const el of compRoot.querySelectorAll('[data-uid]')) {
        const uid = el.getAttribute('data-uid')?.trim();
        if (uid)
            el.setAttribute('data-uid', `${uid}-${suffix}`);
    }
    const safeComp = compRoot.toString();
    if (!screenHtml.trim())
        return safeComp;
    if (position === 'after_uid' && targetUid) {
        const root = parse(screenHtml, { comment: true });
        const target = findByUid(root, targetUid);
        if (target) {
            target.replaceWith(`${target.outerHTML}\n${safeComp}`);
            return root.toString();
        }
    }
    if (position === 'prepend') {
        return `${safeComp}\n${screenHtml}`;
    }
    const root = parse(screenHtml, { comment: true });
    const mainEl = root.querySelector('main');
    if (mainEl) {
        const frag = parse(safeComp, { comment: true });
        for (const child of frag.childNodes) {
            mainEl.appendChild(child);
        }
        return root.toString();
    }
    return `${screenHtml}\n${safeComp}`;
}
