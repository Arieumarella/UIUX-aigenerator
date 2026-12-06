import crypto from 'node:crypto';
import { parse, type HTMLElement } from 'node-html-parser';

function findByUid(root: HTMLElement, uid: string): HTMLElement | undefined {
  return root.querySelectorAll('[data-uid]').find((el) => el.getAttribute('data-uid') === uid);
}

/**
 * Safely replace the outer HTML of an element matching `data-uid` without breaking
 * on nested same-tag elements (such as nested `<div>` cards or layouts).
 */
export function replaceElementByUid(
  html: string,
  targetUid: string,
  newOuterHtml: string,
): { html: string; found: boolean; sharedPart: string | null } {
  const root = parse(html, { comment: true });
  const el = findByUid(root, targetUid);
  if (!el) return { html, found: false, sharedPart: null };
  const sharedPart = el.getAttribute('data-shared-part') || null;
  el.replaceWith(newOuterHtml);
  return { html: root.toString(), found: true, sharedPart };
}

/**
 * Safely replace the outer HTML of an element matching `data-shared-part="<partName>"`.
 */
export function replaceSharedPart(
  html: string,
  partName: string,
  newOuterHtml: string,
): { html: string; replaced: boolean } {
  const root = parse(html, { comment: true });
  const el = root.querySelectorAll('[data-shared-part]').find((node) => node.getAttribute('data-shared-part') === partName);
  if (!el) return { html, replaced: false };
  el.replaceWith(newOuterHtml);
  return { html: root.toString(), replaced: true };
}

/** Extract unique canonical `data-shared-part` blocks (navbar, sidebar, footer, etc.). */
export function extractSharedParts(html: string): { part: string; html: string }[] {
  const root = parse(html, { comment: true });
  const seen = new Set<string>();
  const parts: { part: string; html: string }[] = [];
  for (const el of root.querySelectorAll('[data-shared-part]')) {
    const part = el.getAttribute('data-shared-part')?.trim();
    if (!part || seen.has(part)) continue;
    seen.add(part);
    parts.push({ part, html: el.outerHTML });
  }
  return parts;
}

/** Extract unique `data-nav` target slugs from HTML. */
export function extractNavSlugs(html: string): string[] {
  const root = parse(html, { comment: true });
  const slugs = new Set<string>();
  for (const el of root.querySelectorAll('[data-nav]')) {
    const slug = el.getAttribute('data-nav')?.trim();
    if (slug) slugs.add(slug);
  }
  return [...slugs];
}

/**
 * Strip dangerous scripts, embedded frames, inline `on*` event handlers, and unsafe
 * `javascript:`/`vbscript:` URIs from AI-generated or user-edited HTML while keeping
 * Tailwind classes, Lucide tags, SVG graphics, and `data-*` attributes intact.
 */
export function sanitizeAiHtml(html: string): string {
  if (!html?.trim()) return html;
  const root = parse(html, { comment: true });

  root.querySelectorAll('script, iframe, object, embed, meta').forEach((el) => el.remove());

  const urlAttrs = ['href', 'src', 'action', 'formaction', 'xlink:href'];
  for (const el of root.querySelectorAll('*')) {
    for (const key of Object.keys(el.attributes)) {
      if (/^on[a-z]+$/i.test(key)) {
        el.removeAttribute(key);
        continue;
      }
      if (urlAttrs.includes(key.toLowerCase())) {
        const val = (el.getAttribute(key) || '').trim();
        const lower = val.toLowerCase();
        if (lower.startsWith('javascript:') || lower.startsWith('vbscript:')) {
          if (key.toLowerCase() === 'href') el.setAttribute('href', '#');
          else el.removeAttribute(key);
        }
      }
    }
  }

  return root.toString();
}

/**
 * Insert a reusable component snippet into a screen HTML with collision-free `data-uid`s.
 */
export function insertComponentHtml(
  screenHtml: string,
  componentHtml: string,
  position: 'append' | 'prepend' | 'after_uid' = 'append',
  targetUid?: string,
): string {
  const compRoot = parse(componentHtml, { comment: true });
  const suffix = crypto.randomBytes(2).toString('hex');
  for (const el of compRoot.querySelectorAll('[data-uid]')) {
    const uid = el.getAttribute('data-uid')?.trim();
    if (uid) el.setAttribute('data-uid', `${uid}-${suffix}`);
  }
  const safeComp = compRoot.toString();

  if (!screenHtml.trim()) return safeComp;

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
