// Canvas Bridge — script injected into iframe srcdoc (runs INSIDE iframe).
// Handles: lucide init, click-to-pin, direct micro-edit, lint, nav, token override.
// Serializes to a JS string; no external deps except lucide CDN.
export const CANVAS_BRIDGE = String.raw`
<script src="https://unpkg.com/lucide@latest/dist/umd/lucide.min.js"></script>
<script>
(function () {
  'use strict';
  var MODE = 'preview';
  var READONLY = false;
  var PIN_UUID = 1;

  function post(msg) { try { parent.postMessage(msg, '*'); } catch (e) {} }

  function ensureUids() {
    var counters = {};
    document.querySelectorAll('body *').forEach(function (el) {
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.closest('[data-kf-bridge]')) return;
      if (!el.getAttribute('data-uid')) {
        var base = (el.getAttribute('data-shared-part') || el.tagName.toLowerCase().replace(/[^a-z]/g, '') + '-el').replace(/[^a-z0-9-]/gi, '-');
        counters[base] = (counters[base] || 0) + 1;
        el.setAttribute('data-uid', base + '-' + counters[base]);
      }
    });
  }

  function initLucide() {
    try { if (window.lucide) window.lucide.createIcons(); } catch (e) {}
  }

  function outline(el, on) {
    if (!el) return;
    if (on) {
      el.__kfOutline = el.__kfOutline || el.style.outline;
      el.style.outline = '2px solid #3b63f0';
      el.style.outlineOffset = '1px';
    } else if (el.__kfOutline !== undefined) {
      el.style.outline = el.__kfOutline;
    }
  }

  // ---- Click-to-Pin / Direct edit click routing ----
  document.addEventListener('click', function (ev) {
    var target = ev.target.closest('[data-nav]');
    if (MODE === 'preview' && target) {
      ev.preventDefault();
      post({ type: 'KF_NAVIGATE', slug: target.getAttribute('data-nav') });
      return;
    }
    if (MODE === 'preview') return;
    if (el && el.getAttribute && el.getAttribute('contenteditable') === 'true') return;
    ev.preventDefault();
    ev.stopPropagation();
    var el = ev.target.closest('[data-uid],body>*');
    if (!el) return;
    ensureUidEl(el);
    var uid = el.getAttribute('data-uid');
    var rect = el.getBoundingClientRect();
    var xPct = (ev.clientX / Math.max(1, document.documentElement.clientWidth)) * 100;
    var yPct = (ev.clientY / Math.max(1, document.documentElement.clientHeight)) * 100;
    if (MODE === 'annotate') {
      post({ type: 'KF_PIN_ELEMENT', uid: uid, tag: el.tagName.toLowerCase(), snippet: el.outerHTML.slice(0, 500), xPct: xPct, yPct: yPct });
    } else {
      post({ type: 'KF_SELECT_ELEMENT', uid: uid, tag: el.tagName.toLowerCase(), snippet: el.outerHTML.slice(0, 500), xPct: xPct, yPct: yPct });
    }
  }, true);

  function ensureUidEl(el) {
    if (!el.getAttribute('data-uid')) {
      el.setAttribute('data-uid', 'sel-' + (PIN_UUID++));
    }
  }

  // ---- Inline Double-Click Text Edit (0 token) ----
  document.addEventListener('dblclick', function (ev) {
    if (READONLY || (MODE !== 'preview' && MODE !== 'direct-edit')) return;
    var el = ev.target.closest('[data-uid]');
    if (!el) return;
    var tag = el.tagName;
    if (tag === 'IMG' || tag === 'SVG' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') return;
    if (el.children.length > 0 || !el.textContent || !el.textContent.trim()) return;
    if (el.getAttribute('contenteditable') === 'true') return;

    ev.preventDefault();
    ev.stopPropagation();
    ensureUidEl(el);
    var uid = el.getAttribute('data-uid');
    var originalText = el.textContent;
    var originalOutline = el.style.outline;

    el.setAttribute('contenteditable', 'true');
    el.style.outline = '2px solid #4f46e5';
    el.style.outlineOffset = '2px';
    el.focus();
    try {
      var range = document.createRange();
      range.selectNodeContents(el);
      var sel = window.getSelection();
      if (sel) { sel.removeAllRanges(); sel.addRange(range); }
    } catch (e) {}

    var finished = false;
    function finish(commit) {
      if (finished) return;
      finished = true;
      el.removeAttribute('contenteditable');
      el.style.outline = originalOutline;
      el.removeEventListener('blur', onBlur);
      el.removeEventListener('keydown', onKey);
      if (!commit) {
        el.textContent = originalText;
        return;
      }
      if (el.textContent !== originalText) {
        post({ type: 'KF_INLINE_TEXT_COMMIT', uid: uid, outerHtml: el.outerHTML });
      }
    }
    function onBlur() { finish(true); }
    function onKey(ke) {
      if (ke.key === 'Escape') { ke.preventDefault(); finish(false); }
      else if (ke.key === 'Enter' && !ke.shiftKey) { ke.preventDefault(); el.blur(); }
    }
    el.addEventListener('blur', onBlur);
    el.addEventListener('keydown', onKey);
  }, true);

  // ---- Direct micro-edit (0 token) ----
  function findEl(uid) { return document.querySelector('[data-uid="' + uid.replace(/"/g, '') + '"]'); }

  function applyDirectEdit(updates) {
    var el = findEl(updates.uid);
    if (!el) return false;
    if (updates.text !== undefined) { el.textContent = updates.text; }
    if (updates.classes !== undefined) { el.setAttribute('class', updates.classes); }
    if (updates.src !== undefined) { el.setAttribute('src', updates.src); }
    if (updates.alt !== undefined) { el.setAttribute('alt', updates.alt); }
    if (updates.style) { Object.keys(updates.style).forEach(function (k) { el.style[k] = updates.style[k]; }); }
    if (updates.nav !== undefined) { if (updates.nav) el.setAttribute('data-nav', updates.nav); else el.removeAttribute('data-nav'); }
    initLucide();
    post({ type: 'KF_DIRECT_EDIT_APPLIED', uid: updates.uid });
    return true;
  }

  // ---- Zero-token Design Linter ----
  function runLint() {
    var issues = [];
    var docW = document.documentElement;
    var overflowX = docW.scrollWidth - docW.clientWidth;
    if (overflowX > 2) issues.push({ kind: 'overflow', message: 'Horizontal overflow ' + overflowX + 'px at viewport ' + docW.clientWidth + 'px' });
    // find widest offenders
    if (overflowX > 2) {
      var maxEl = null, maxRight = 0;
      document.querySelectorAll('body *').forEach(function (el) {
        var r = el.getBoundingClientRect();
        if (r.right > maxRight && r.width > 0) { maxRight = r.right; maxEl = el; }
      });
      if (maxEl) {
        ensureUidEl(maxEl);
        issues.push({ kind: 'overflow', message: 'Widest overflowing element: <' + maxEl.tagName.toLowerCase() + '> right edge ' + Math.round(maxRight) + 'px', target_uid: maxEl.getAttribute('data-uid') });
      }
    }
    document.querySelectorAll('img').forEach(function (img) {
      if (!img.complete || img.naturalWidth === 0) {
        ensureUidEl(img);
        issues.push({ kind: 'broken-image', message: 'Broken image: ' + (img.getAttribute('src') || '(empty src)').slice(0, 120), target_uid: img.getAttribute('data-uid') });
      }
    });
    // missing icon names (lucide failed to convert)
    document.querySelectorAll('svg.lucide, i[data-lucide]').forEach(function (el) {
      if (el.tagName === 'I') { ensureUidEl(el); issues.push({ kind: 'runtime', message: 'Lucide icon not rendered: ' + (el.getAttribute('data-lucide') || '?'), target_uid: el.getAttribute('data-uid') }); }
    });
    var navSet = {};
    document.querySelectorAll('[data-nav]').forEach(function (el) {
      var slug = (el.getAttribute('data-nav') || '').trim();
      if (slug) navSet[slug] = true;
    });
    post({ type: 'KF_NAV_LINKS', slugs: Object.keys(navSet) });
    post({ type: 'KF_LINT_RESULT', issues: issues });
  }

  window.addEventListener('error', function (ev) {
    post({ type: 'KF_RUNTIME_ERROR', message: String(ev.message || 'Script error'), line: ev.lineno });
  });

  window.addEventListener('message', function (ev) {
    var m = ev.data || {};
    if (m.type === 'KF_SET_MODE') { MODE = m.mode; document.body.setAttribute('data-kf-mode', MODE); }
    if (m.type === 'KF_SET_READONLY') { READONLY = !!m.readOnly; }
    if (m.type === 'KF_UPDATE_TOKENS') {
      var rootStyle = document.documentElement;
      Object.keys(m.cssVars || {}).forEach(function (k) { rootStyle.style.setProperty(k, m.cssVars[k]); });
      if (m.darkMode) { rootStyle.classList.add('dark'); document.documentElement.style.colorScheme = 'dark'; }
      else { rootStyle.classList.remove('dark'); document.documentElement.style.colorScheme = 'light'; }
      initLucide();
      setTimeout(runLint, 120);
    }
    if (m.type === 'KF_HIGHLIGHT_UID') {
      document.querySelectorAll('[data-kf-hl]').forEach(function (el) { outline(el, false); el.removeAttribute('data-kf-hl'); });
      if (m.uid) { var el = findEl(m.uid); if (el) { el.setAttribute('data-kf-hl', '1'); outline(el, true); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }
    }
    if (m.type === 'KF_DIRECT_EDIT') { var ok = applyDirectEdit(m.updates); post({ type: 'KF_DIRECT_EDIT_RESULT', ok: ok, uid: m.updates.uid }); }
    if (m.type === 'KF_RUN_LINT') { setTimeout(runLint, 100); }
  });

  document.addEventListener('DOMContentLoaded', function () {
    ensureUids();
    initLucide();
    document.body.setAttribute('data-kf-mode', MODE);
    setTimeout(runLint, 300);
    post({ type: 'KF_READY' });
  });
})();
</script>`;
