// Canvas Bridge — script injected into iframe srcdoc (runs INSIDE iframe).
// Handles: lucide init, click-to-pin, direct micro-edit, Dev Inspect overlays, prototype hotspots, lint, nav, token override.
// Serializes to a JS string; no external deps except lucide CDN.
export const CANVAS_BRIDGE = String.raw`
<script src="https://unpkg.com/lucide@latest/dist/umd/lucide.min.js"></script>
<script>
(function () {
  'use strict';
  var MODE = 'preview';
  var READONLY = false;
  var PROTOTYPE_MODE = false;
  var PIN_UUID = 1;
  var INSPECT_SEL_EL = null;
  var LAST_HOVER_EL = null;

  function post(msg) { try { parent.postMessage(msg, '*'); } catch (e) {} }

  var LAST_H = -1;
  function postHeight() {
    try {
      var h = Math.max(document.body?.scrollHeight || 0, document.documentElement?.scrollHeight || 0);
      if (h && h !== LAST_H) { LAST_H = h; post({ type: 'KF_HEIGHT', height: h }); }
    } catch (e) {}
  }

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
      if (!('__kfOutline' in el)) {
        el.__kfOutline = el.style.outline || '';
        el.__kfOutlineOffset = el.style.outlineOffset || '';
      }
      el.style.outline = '2px solid #3b63f0';
      el.style.outlineOffset = '1px';
    } else if ('__kfOutline' in el) {
      el.style.outline = el.__kfOutline;
      el.style.outlineOffset = el.__kfOutlineOffset || '';
      delete el.__kfOutline;
      delete el.__kfOutlineOffset;
    }
  }

  function ensureUidEl(el) {
    if (!el.getAttribute('data-uid')) {
      el.setAttribute('data-uid', 'sel-' + Date.now().toString(36) + '-' + (PIN_UUID++));
    }
  }

  function rgbToHex(val) {
    if (!val) return '';
    var m = val.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
    if (!m) return '';
    if (m[4] !== undefined && Number(m[4]) === 0) return '';
    function h(n) {
      var s = Number(n).toString(16);
      return s.length === 1 ? '0' + s : s;
    }
    return '#' + h(m[1]) + h(m[2]) + h(m[3]);
  }

  function pxNum(v) {
    var n = parseFloat(v);
    return isNaN(n) ? 0 : Math.round(n * 10) / 10;
  }

  // ---- Bridge Overlay Helpers ----
  function getLayer(id) {
    var existing = document.getElementById(id);
    if (existing) return existing;
    var layer = document.createElement('div');
    layer.id = id;
    layer.setAttribute('data-kf-bridge', '1');
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483640;';
    document.body.appendChild(layer);
    return layer;
  }

  function removeLayer(id) {
    var el = document.getElementById(id);
    if (el) el.remove();
  }

  function clearInspectOverlays() {
    removeLayer('kf-inspect-hover');
    removeLayer('kf-inspect-sel');
    INSPECT_SEL_EL = null;
    LAST_HOVER_EL = null;
  }

  function flashHotspots() {
    removeLayer('kf-hotspot-layer');
    var layer = getLayer('kf-hotspot-layer');
    document.querySelectorAll('[data-nav]').forEach(function (el) {
      if (el.closest('[data-kf-bridge]')) return;
      var r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      var box = document.createElement('div');
      box.style.cssText =
        'position:fixed;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height +
        'px;border:2px solid #0ea5e9;background:rgba(14,165,233,0.18);border-radius:8px;box-shadow:0 0 0 3px rgba(14,165,233,0.22);';
      var tag = document.createElement('span');
      tag.textContent = '/' + (el.getAttribute('data-nav') || '');
      tag.style.cssText =
        'position:absolute;top:-19px;left:0;background:#0284c7;color:#fff;font:700 10px/1.2 ui-monospace,monospace;padding:2px 6px;border-radius:4px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.2);';
      box.appendChild(tag);
      layer.appendChild(box);
    });
    setTimeout(function () { removeLayer('kf-hotspot-layer'); }, 950);
  }

  function addGuideLine(layer, x1, y1, x2, y2, label) {
    var horiz = Math.abs(y2 - y1) < 0.5;
    var len = Math.round(horiz ? Math.abs(x2 - x1) : Math.abs(y2 - y1));
    if (len < 2) return;
    var line = document.createElement('div');
    if (horiz) {
      line.style.cssText = 'position:fixed;left:' + Math.min(x1, x2) + 'px;top:' + y1 + 'px;width:' + len + 'px;height:1px;border-top:1px dashed #ec4899;';
    } else {
      line.style.cssText = 'position:fixed;left:' + x1 + 'px;top:' + Math.min(y1, y2) + 'px;width:1px;height:' + len + 'px;border-left:1px dashed #ec4899;';
    }
    var pill = document.createElement('span');
    pill.textContent = (label ? label + ' ' : '') + len + 'px';
    pill.style.cssText =
      'position:fixed;left:' + Math.round((x1 + x2) / 2) + 'px;top:' + Math.round((y1 + y2) / 2) +
      'px;transform:translate(-50%,-50%);background:#db2777;color:#fff;font:700 10px/1.1 ui-monospace,monospace;padding:2px 5px;border-radius:4px;white-space:nowrap;';
    layer.appendChild(line);
    layer.appendChild(pill);
  }

  function drawInspectSel() {
    removeLayer('kf-inspect-sel');
    if (!INSPECT_SEL_EL || !document.body.contains(INSPECT_SEL_EL)) return;
    var r = INSPECT_SEL_EL.getBoundingClientRect();
    var layer = getLayer('kf-inspect-sel');
    var box = document.createElement('div');
    box.style.cssText =
      'position:fixed;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height +
      'px;border:2px solid #4f46e5;background:rgba(79,70,229,0.06);';
    var badge = document.createElement('span');
    badge.textContent = INSPECT_SEL_EL.tagName.toLowerCase() + ' · ' + Math.round(r.width) + '×' + Math.round(r.height);
    badge.style.cssText =
      'position:absolute;top:-20px;left:0;background:#4f46e5;color:#fff;font:700 10px/1.2 ui-monospace,monospace;padding:2px 6px;border-radius:4px;white-space:nowrap;';
    box.appendChild(badge);
    layer.appendChild(box);
  }

  function drawInspectHover(el) {
    removeLayer('kf-inspect-hover');
    if (!el || MODE !== 'inspect' || el.closest('[data-kf-bridge]') || el === document.body || el === document.documentElement) return;
    var r = el.getBoundingClientRect();
    if (!r.width && !r.height) return;
    var cs = getComputedStyle(el);
    var mt = pxNum(cs.marginTop), mr = pxNum(cs.marginRight), mb = pxNum(cs.marginBottom), ml = pxNum(cs.marginLeft);
    var pt = pxNum(cs.paddingTop), pr = pxNum(cs.paddingRight), pb = pxNum(cs.paddingBottom), pl = pxNum(cs.paddingLeft);

    var layer = getLayer('kf-inspect-hover');

    // Margin tint (amber)
    if (mt || mr || mb || ml) {
      var mBox = document.createElement('div');
      mBox.style.cssText =
        'position:fixed;left:' + (r.left - ml) + 'px;top:' + (r.top - mt) + 'px;width:' + (r.width + ml + mr) + 'px;height:' + (r.height + mt + mb) +
        'px;background:rgba(245,158,11,0.14);border:1px dashed rgba(245,158,11,0.55);';
      layer.appendChild(mBox);
    }

    // Padding tint (green strips inside element)
    if (pt > 0) {
      var pTop = document.createElement('div');
      pTop.style.cssText = 'position:fixed;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + pt + 'px;background:rgba(16,185,129,0.2);';
      layer.appendChild(pTop);
    }
    if (pb > 0) {
      var pBot = document.createElement('div');
      pBot.style.cssText = 'position:fixed;left:' + r.left + 'px;top:' + (r.bottom - pb) + 'px;width:' + r.width + 'px;height:' + pb + 'px;background:rgba(16,185,129,0.2);';
      layer.appendChild(pBot);
    }
    if (pl > 0) {
      var pLeft = document.createElement('div');
      pLeft.style.cssText = 'position:fixed;left:' + r.left + 'px;top:' + (r.top + pt) + 'px;width:' + pl + 'px;height:' + Math.max(0, r.height - pt - pb) + 'px;background:rgba(16,185,129,0.2);';
      layer.appendChild(pLeft);
    }
    if (pr > 0) {
      var pRight = document.createElement('div');
      pRight.style.cssText = 'position:fixed;left:' + (r.right - pr) + 'px;top:' + (r.top + pt) + 'px;width:' + pr + 'px;height:' + Math.max(0, r.height - pt - pb) + 'px;background:rgba(16,185,129,0.2);';
      layer.appendChild(pRight);
    }

    // Hover outline + dimension pill
    if (el !== INSPECT_SEL_EL) {
      var hBox = document.createElement('div');
      hBox.style.cssText = 'position:fixed;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;border:1.5px solid #06b6d4;';
      var tag = document.createElement('span');
      tag.textContent = el.tagName.toLowerCase() + ' · ' + Math.round(r.width) + '×' + Math.round(r.height);
      tag.style.cssText =
        'position:absolute;bottom:-19px;left:0;background:#0e7490;color:#fff;font:700 10px/1.2 ui-monospace,monospace;padding:2px 6px;border-radius:4px;white-space:nowrap;';
      hBox.appendChild(tag);
      layer.appendChild(hBox);
    }

    // Distance guides from selected element to hovered element
    if (INSPECT_SEL_EL && INSPECT_SEL_EL !== el && document.body.contains(INSPECT_SEL_EL)) {
      var s = INSPECT_SEL_EL.getBoundingClientRect();
      var sMidY = Math.max(Math.min(s.bottom, r.bottom), Math.max(s.top, r.top));
      var midY = (s.top < r.bottom && r.top < s.bottom) ? Math.round((Math.max(s.top, r.top) + Math.min(s.bottom, r.bottom)) / 2) : Math.round(s.top + s.height / 2);
      var midX = (s.left < r.right && r.left < s.right) ? Math.round((Math.max(s.left, r.left) + Math.min(s.right, r.right)) / 2) : Math.round(s.left + s.width / 2);

      if (s.right < r.left) addGuideLine(layer, s.right, midY, r.left, midY, '');
      else if (r.right < s.left) addGuideLine(layer, r.right, midY, s.left, midY, '');

      if (s.bottom < r.top) addGuideLine(layer, midX, s.bottom, midX, r.top, '');
      else if (r.bottom < s.top) addGuideLine(layer, midX, r.bottom, midX, s.top, '');
    }
  }

  function collectInspectInfo(el) {
    ensureUidEl(el);
    var r = el.getBoundingClientRect();
    var cs = getComputedStyle(el);
    var mt = pxNum(cs.marginTop), mr = pxNum(cs.marginRight), mb = pxNum(cs.marginBottom), ml = pxNum(cs.marginLeft);
    var pt = pxNum(cs.paddingTop), pr = pxNum(cs.paddingRight), pb = pxNum(cs.paddingBottom), pl = pxNum(cs.paddingLeft);
    var bt = pxNum(cs.borderTopWidth), br = pxNum(cs.borderRightWidth), bb = pxNum(cs.borderBottomWidth), bl = pxNum(cs.borderLeftWidth);

    var cssLines = [
      'width: ' + Math.round(r.width) + 'px;',
      'height: ' + Math.round(r.height) + 'px;',
      'display: ' + cs.display + ';',
    ];
    if (cs.position && cs.position !== 'static') cssLines.push('position: ' + cs.position + ';');
    if (cs.display.indexOf('flex') !== -1 || cs.display.indexOf('grid') !== -1) {
      if (cs.display.indexOf('flex') !== -1) cssLines.push('flex-direction: ' + cs.flexDirection + ';');
      if (cs.justifyContent && cs.justifyContent !== 'normal') cssLines.push('justify-content: ' + cs.justifyContent + ';');
      if (cs.alignItems && cs.alignItems !== 'normal') cssLines.push('align-items: ' + cs.alignItems + ';');
      if (cs.gap && cs.gap !== 'normal' && cs.gap !== '0px') cssLines.push('gap: ' + cs.gap + ';');
    }
    if (pt || pr || pb || pl) cssLines.push('padding: ' + cs.padding + ';');
    if (mt || mr || mb || ml) cssLines.push('margin: ' + cs.margin + ';');
    cssLines.push('font-family: ' + cs.fontFamily + ';');
    cssLines.push('font-size: ' + cs.fontSize + ';');
    cssLines.push('font-weight: ' + cs.fontWeight + ';');
    cssLines.push('line-height: ' + cs.lineHeight + ';');
    var colorHex = rgbToHex(cs.color);
    cssLines.push('color: ' + (colorHex || cs.color) + ';');
    var bgHex = rgbToHex(cs.backgroundColor);
    if (bgHex) cssLines.push('background-color: ' + bgHex + ';');
    if (cs.borderRadius && cs.borderRadius !== '0px') cssLines.push('border-radius: ' + cs.borderRadius + ';');
    if (bt || br || bb || bl) cssLines.push('border: ' + cs.borderTopWidth + ' ' + cs.borderTopStyle + ' ' + cs.borderTopColor + ';');
    if (cs.boxShadow && cs.boxShadow !== 'none') cssLines.push('box-shadow: ' + cs.boxShadow + ';');

    return {
      uid: el.getAttribute('data-uid') || '',
      tag: el.tagName.toLowerCase(),
      id: el.id || '',
      classes: el.getAttribute('class') || '',
      outerHtml: el.outerHTML,
      textPreview: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
      nav: el.getAttribute('data-nav') || '',
      sharedPart: el.getAttribute('data-shared-part') || '',
      rect: {
        width: Math.round(r.width * 10) / 10,
        height: Math.round(r.height * 10) / 10,
        top: Math.round(r.top * 10) / 10,
        left: Math.round(r.left * 10) / 10,
      },
      box: {
        margin: { top: mt, right: mr, bottom: mb, left: ml },
        padding: { top: pt, right: pr, bottom: pb, left: pl },
        border: { top: bt, right: br, bottom: bb, left: bl },
      },
      typography: {
        fontFamily: cs.fontFamily,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        lineHeight: cs.lineHeight,
        letterSpacing: cs.letterSpacing,
        color: cs.color,
        colorHex: colorHex,
        textAlign: cs.textAlign,
      },
      styles: {
        display: cs.display,
        position: cs.position,
        flexDirection: cs.flexDirection,
        justifyContent: cs.justifyContent,
        alignItems: cs.alignItems,
        gap: cs.gap,
        backgroundColor: cs.backgroundColor,
        backgroundHex: bgHex,
        borderRadius: cs.borderRadius,
        border: (bt || br || bb || bl) ? (cs.borderTopWidth + ' ' + cs.borderTopStyle + ' ' + (rgbToHex(cs.borderTopColor) || cs.borderTopColor)) : 'none',
        boxShadow: cs.boxShadow,
        opacity: cs.opacity,
      },
      cssSnippet: cssLines.join('\n'),
    };
  }

  document.addEventListener('mousemove', function (ev) {
    if (MODE !== 'inspect') return;
    if (ev.target && ev.target.closest && ev.target.closest('[data-kf-bridge]')) return;
    var el = ev.target && ev.target.closest ? ev.target.closest('[data-uid],body>*') : null;
    if (!el || el === LAST_HOVER_EL) return;
    LAST_HOVER_EL = el;
    drawInspectHover(el);
  }, true);

  window.addEventListener('scroll', function () {
    if (MODE === 'inspect') {
      removeLayer('kf-inspect-hover');
      drawInspectSel();
    }
  }, true);

  // ---- Click-to-Pin / Direct edit / Inspect / Prototype click routing ----
  document.addEventListener('click', function (ev) {
    if (ev.target && ev.target.closest && ev.target.closest('[data-kf-bridge]')) return;
    var target = ev.target && ev.target.closest ? ev.target.closest('[data-nav]') : null;
    if (MODE === 'preview') {
      if (target) {
        ev.preventDefault();
        post({ type: 'KF_NAVIGATE', slug: target.getAttribute('data-nav') });
        return;
      }
      if (PROTOTYPE_MODE && !(ev.target && ev.target.closest && ev.target.closest('input,textarea,select,label'))) {
        flashHotspots();
      }
      return;
    }

    var el = ev.target && ev.target.closest ? ev.target.closest('[data-uid],body>*') : null;
    if (!el) return;
    if (el.getAttribute && el.getAttribute('contenteditable') === 'true') return;

    ev.preventDefault();
    ev.stopPropagation();
    ensureUidEl(el);

    if (MODE === 'inspect') {
      INSPECT_SEL_EL = el;
      drawInspectSel();
      drawInspectHover(el);
      post({ type: 'KF_INSPECT_ELEMENT', info: collectInspectInfo(el) });
      return;
    }

    var uid = el.getAttribute('data-uid');
    var xPct = (ev.clientX / Math.max(1, document.documentElement.clientWidth)) * 100;
    var yPct = (ev.clientY / Math.max(1, document.documentElement.clientHeight)) * 100;
    if (MODE === 'annotate') {
      post({ type: 'KF_PIN_ELEMENT', uid: uid, tag: el.tagName.toLowerCase(), snippet: el.outerHTML.slice(0, 500), xPct: xPct, yPct: yPct });
    } else {
      post({ type: 'KF_SELECT_ELEMENT', uid: uid, tag: el.tagName.toLowerCase(), snippet: el.outerHTML.slice(0, 500), xPct: xPct, yPct: yPct });
    }
  }, true);

  // ---- Inline Double-Click Text Edit (0 token) ----
  document.addEventListener('dblclick', function (ev) {
    if (READONLY || PROTOTYPE_MODE || (MODE !== 'preview' && MODE !== 'direct-edit')) return;
    var el = ev.target && ev.target.closest ? ev.target.closest('[data-uid]') : null;
    if (!el || el.closest('[data-kf-bridge]')) return;
    var tag = el.tagName;
    if (tag === 'IMG' || tag === 'SVG' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') return;
    if (el.children.length > 0 || !el.textContent || !el.textContent.trim()) return;
    if (el.getAttribute('contenteditable') === 'true') return;

    ev.preventDefault();
    ev.stopPropagation();
    ensureUidEl(el);
    var uid = el.getAttribute('data-uid');
    var originalText = el.textContent;
    var originalOutline = el.getAttribute('data-kf-hl') && el.__kfOutline ? el.__kfOutline.outline : el.style.outline;
    var originalOutlineOffset = el.getAttribute('data-kf-hl') && el.__kfOutline ? el.__kfOutline.outlineOffset : el.style.outlineOffset;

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
      el.style.outlineOffset = originalOutlineOffset;
      el.removeEventListener('blur', onBlur);
      el.removeEventListener('keydown', onKey);
      if (!commit) {
        el.textContent = originalText;
        return;
      }
      if (el.textContent !== originalText) {
        var clone = el.cloneNode(true);
        if (clone.hasAttribute('data-kf-hl')) {
          clone.removeAttribute('data-kf-hl');
          clone.style.outline = originalOutline;
          clone.style.outlineOffset = originalOutlineOffset;
        }
        post({ type: 'KF_INLINE_TEXT_COMMIT', uid: uid, outerHtml: clone.outerHTML });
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
  function findEl(uid) {
    if (typeof uid !== 'string' || !uid) return null;
    try {
      var esc = (window.CSS && CSS.escape) ? CSS.escape(uid) : uid.replace(/["\\]/g, '\\$&');
      return document.querySelector('[data-uid="' + esc + '"]');
    } catch (e) {
      var all = document.querySelectorAll('[data-uid]');
      for (var i = 0; i < all.length; i++) {
        if (all[i].getAttribute('data-uid') === uid) return all[i];
      }
      return null;
    }
  }

  function isSafeSrc(val) {
    var compact = String(val || '').trim().replace(/[\x00-\x20\x7f]+/g, '').toLowerCase();
    if (!compact) return true;
    if (compact.indexOf('javascript:') === 0 || compact.indexOf('vbscript:') === 0) return false;
    if (compact.indexOf('data:') === 0) return /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(compact);
    return true;
  }

  function applyDirectEdit(updates) {
    if (!updates || typeof updates !== 'object' || typeof updates.uid !== 'string') return false;
    var el = findEl(updates.uid);
    if (!el) return false;
    if (typeof updates.text === 'string') { el.textContent = updates.text; }
    if (typeof updates.classes === 'string') { el.setAttribute('class', updates.classes); }
    if (typeof updates.src === 'string' && isSafeSrc(updates.src)) { el.setAttribute('src', updates.src); }
    if (typeof updates.alt === 'string') { el.setAttribute('alt', updates.alt); }
    if (updates.style && typeof updates.style === 'object') { Object.keys(updates.style).forEach(function (k) { el.style[k] = updates.style[k]; }); }
    if (updates.nav !== undefined) { if (updates.nav) el.setAttribute('data-nav', String(updates.nav)); else el.removeAttribute('data-nav'); }
    initLucide();
    post({ type: 'KF_DIRECT_EDIT_APPLIED', uid: updates.uid });
    return true;
  }

  // ---- Zero-token Design Linter ----
  function runLint() {
    initLucide();
    var issues = [];
    var docW = document.documentElement;
    var overflowX = docW.scrollWidth - docW.clientWidth;
    if (overflowX > 2) issues.push({ kind: 'overflow', message: 'Horizontal overflow ' + overflowX + 'px at viewport ' + docW.clientWidth + 'px' });
    if (overflowX > 2) {
      var maxEl = null, maxRight = 0;
      document.querySelectorAll('body *').forEach(function (el) {
        if (el.closest('[data-kf-bridge]')) return;
        var r = el.getBoundingClientRect();
        if (r.right > maxRight && r.width > 0) { maxRight = r.right; maxEl = el; }
      });
      if (maxEl) {
        ensureUidEl(maxEl);
        issues.push({
          kind: 'overflow',
          message: 'Widest overflowing element: <' + maxEl.tagName.toLowerCase() + '> right edge ' + Math.round(maxRight) + 'px',
          target_uid: maxEl.getAttribute('data-uid'),
          tag: maxEl.tagName.toLowerCase(),
          snippet: maxEl.outerHTML.slice(0, 260),
        });
      }
    }
    document.querySelectorAll('img').forEach(function (img) {
      if (img.complete && img.naturalWidth === 0) {
        ensureUidEl(img);
        issues.push({
          kind: 'broken-image',
          message: 'Broken image: ' + (img.getAttribute('src') || '(empty src)').slice(0, 120),
          target_uid: img.getAttribute('data-uid'),
          tag: 'img',
          snippet: img.outerHTML.slice(0, 260),
        });
      }
    });
    if (window.lucide) {
      document.querySelectorAll('svg.lucide, i[data-lucide]').forEach(function (el) {
        if (el.tagName === 'I') {
          ensureUidEl(el);
          issues.push({
            kind: 'runtime',
            message: 'Lucide icon not rendered: ' + (el.getAttribute('data-lucide') || '?'),
            target_uid: el.getAttribute('data-uid'),
            tag: 'i',
            snippet: el.outerHTML.slice(0, 200),
          });
        }
      });
    }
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
    if (ev.source !== window.parent) return;
    var m = ev.data || {};
    if (m.type === 'KF_SET_MODE') {
      MODE = m.mode;
      document.body.setAttribute('data-kf-mode', MODE);
      if (MODE !== 'inspect') clearInspectOverlays();
    }
    if (m.type === 'KF_SET_READONLY') { READONLY = !!m.readOnly; }
    if (m.type === 'KF_SET_PROTOTYPE') { PROTOTYPE_MODE = !!m.enabled; }
    if (m.type === 'KF_FLASH_HOTSPOTS') { flashHotspots(); }
    if (m.type === 'KF_UPDATE_TOKENS') {
      var rootStyle = document.documentElement;
      var nextVars = m.cssVars || {};
      var prevApplied = window.__kfAppliedVars || {};
      Object.keys(prevApplied).forEach(function (k) {
        if (!(k in nextVars)) {
          if (prevApplied[k] === null) rootStyle.style.removeProperty(k);
          else rootStyle.style.setProperty(k, prevApplied[k]);
        }
      });
      var nextApplied = {};
      Object.keys(nextVars).forEach(function (k) {
        if (/^--[a-zA-Z0-9_-]+$/.test(k)) {
          nextApplied[k] = k in prevApplied ? prevApplied[k] : (rootStyle.style.getPropertyValue(k) || null);
          rootStyle.style.setProperty(k, String(nextVars[k]));
        }
      });
      window.__kfAppliedVars = nextApplied;
      if (m.darkMode) { rootStyle.classList.add('dark'); document.documentElement.style.colorScheme = 'dark'; }
      else { rootStyle.classList.remove('dark'); document.documentElement.style.colorScheme = 'light'; }
      initLucide();
      setTimeout(runLint, 120);
    }
    if (m.type === 'KF_HIGHLIGHT_UID') {
      document.querySelectorAll('[data-kf-hl]').forEach(function (el) { outline(el, false); el.removeAttribute('data-kf-hl'); });
      if (m.uid) { var el = findEl(m.uid); if (el) { el.setAttribute('data-kf-hl', '1'); outline(el, true); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }
    }
    if (m.type === 'KF_DIRECT_EDIT') { var ok = applyDirectEdit(m.updates); post({ type: 'KF_DIRECT_EDIT_RESULT', ok: ok, uid: m.updates && m.updates.uid }); }
    if (m.type === 'KF_RUN_LINT') { setTimeout(runLint, 100); }
  });

  document.addEventListener('DOMContentLoaded', function () {
    ensureUids();
    initLucide();
    document.body.setAttribute('data-kf-mode', MODE);
    setTimeout(runLint, 300);
    setTimeout(runLint, 1400);
    post({ type: 'KF_READY' });
    postHeight();
    setInterval(postHeight, 400);
  });
})();
</script>`;
