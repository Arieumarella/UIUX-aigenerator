/**
 * Client-side HTML sanitizer for srcdoc preview frames.
 * Strips executable scripts, nested frames, inline event handlers, and javascript: URIs
 * while keeping Tailwind CSS classes, Lucide tags, SVG icons, and data-* attributes intact.
 */
export function sanitizePreviewHtml(html: string): string {
  if (!html?.trim()) return html;
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, iframe, object, embed, meta').forEach((el) => el.remove());

    const urlAttrs = ['href', 'src', 'action', 'formaction', 'xlink:href'];
    doc.body.querySelectorAll('*').forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (/^on[a-z]+$/.test(name)) {
          el.removeAttribute(attr.name);
          continue;
        }
        if (urlAttrs.includes(name)) {
          const val = attr.value.trim().toLowerCase();
          if (val.startsWith('javascript:') || val.startsWith('vbscript:')) {
            if (name === 'href') el.setAttribute('href', '#');
            else el.removeAttribute(attr.name);
          }
        }
      }
    });

    return doc.body.innerHTML;
  } catch {
    return html;
  }
}
