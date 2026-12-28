import{c as x,f as be,r as s,V as ve,j as t,i as ye,P as Ee,T as ke,l as we}from"./index-TtWFLyBm.js";import{b as ne}from"./fonts-Cx2u20dE.js";import{R as Le}from"./refresh-cw-bC5gknEa.js";const _e=[["path",{d:"M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2",key:"1fvzgz"}],["path",{d:"M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2",key:"1kc0my"}],["path",{d:"M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8",key:"10h0bg"}],["path",{d:"M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15",key:"1s1gnw"}]],Te=x("hand",_e);const Se=[["path",{d:"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z",key:"18887p"}]],Ye=x("message-square",Se);const Ne=[["path",{d:"M14 4.1 12 6",key:"ita8i4"}],["path",{d:"m5.1 8-2.9-.8",key:"1go3kf"}],["path",{d:"m6 12-1.9 2",key:"mnht97"}],["path",{d:"M7.2 2.2 8 5.1",key:"1cfko1"}],["path",{d:"M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z",key:"s0h3yz"}]],Ae=x("mouse-pointer-click",Ne);const Me=[["path",{d:"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z",key:"10ikf1"}]],Ge=x("play",Me);const Ce=[["path",{d:"M3 7V5a2 2 0 0 1 2-2h2",key:"aa7l1z"}],["path",{d:"M17 3h2a2 2 0 0 1 2 2v2",key:"4qcy5o"}],["path",{d:"M21 17v2a2 2 0 0 1-2 2h-2",key:"6vwrx8"}],["path",{d:"M7 21H5a2 2 0 0 1-2-2v-2",key:"ioqczr"}],["circle",{cx:"12",cy:"12",r:"3",key:"1v7zrd"}],["path",{d:"m16 16-1.9-1.9",key:"1dq9hf"}]],Oe=x("scan-search",Ce);const Ie=[["rect",{width:"16",height:"20",x:"4",y:"2",rx:"2",ry:"2",key:"76otgf"}],["line",{x1:"12",x2:"12.01",y1:"18",y2:"18",key:"1dp563"}]],Xe=x("tablet",Ie);const Pe=[["circle",{cx:"11",cy:"11",r:"8",key:"4ej97u"}],["line",{x1:"21",x2:"16.65",y1:"21",y2:"16.65",key:"13gj7c"}],["line",{x1:"11",x2:"11",y1:"8",y2:"14",key:"1vmskp"}],["line",{x1:"8",x2:"14",y1:"11",y2:"11",key:"durymu"}]],qe=x("zoom-in",Pe);const De=[["circle",{cx:"11",cy:"11",r:"8",key:"4ej97u"}],["line",{x1:"21",x2:"16.65",y1:"21",y2:"16.65",key:"13gj7c"}],["line",{x1:"8",x2:"14",y1:"11",y2:"11",key:"durymu"}]],Ze=x("zoom-out",De);var te=Object.freeze,He=Object.defineProperty,Re=(o,i)=>te(He(o,"raw",{value:te(i||o.slice())})),ie;const je=String.raw(ie||(ie=Re([`
<script src="https://unpkg.com/lucide@latest/dist/umd/lucide.min.js"><\/script>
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
    var m = val.match(/^rgba?((d+),s*(d+),s*(d+)(?:,s*([d.]+))?)/i);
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
      textPreview: (el.textContent || '').replace(/s+/g, ' ').trim().slice(0, 120),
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
      cssSnippet: cssLines.join('
'),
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
    var compact = String(val || '').trim().replace(/[\0- ]+/g, '').toLowerCase();
    if (!compact) return true;
    if (compact.indexOf('javascript:') === 0 || compact.indexOf('vbscript:') === 0) return false;
    if (compact.indexOf('data:') === 0) return /^data:image/(png|jpeg|jpg|webp|gif);base64,/i.test(compact);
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
<\/script>`],[`
<script src="https://unpkg.com/lucide@latest/dist/umd/lucide.min.js"><\/script>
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
    var m = val.match(/^rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/i);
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
      textPreview: (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 120),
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
      cssSnippet: cssLines.join('\\n'),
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
      var esc = (window.CSS && CSS.escape) ? CSS.escape(uid) : uid.replace(/["\\\\]/g, '\\\\$&');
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
    var compact = String(val || '').trim().replace(/[\\x00-\\x20\\x7f]+/g, '').toLowerCase();
    if (!compact) return true;
    if (compact.indexOf('javascript:') === 0 || compact.indexOf('vbscript:') === 0) return false;
    if (compact.indexOf('data:') === 0) return /^data:image\\/(png|jpeg|jpg|webp|gif);base64,/i.test(compact);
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
<\/script>`])));function ae(o){return Object.entries(o).filter(([i])=>/^--[a-zA-Z0-9_-]+$/.test(i.trim())).map(([i,r])=>`${i.trim()}: ${String(r).replace(/[<>{};]/g,"").trim()};`).join(" ")}const ze="script, iframe, object, embed, meta, link, style, base, foreignobject, animate, set, animatetransform, animatemotion, noscript, noembed, noframes, xmp, plaintext",Fe=["href","src","action","formaction","xlink:href","srcset","poster","data","background","ping"],Ke=/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i;function Be(o){return o.replace(/\/\*[\s\S]*?\*\//g,"").replace(/\\([0-9a-fA-F]{1,6})\s?/g,(i,r)=>{const n=parseInt(r,16);return Number.isFinite(n)&&n>0&&n<=1114111?String.fromCodePoint(n):""}).replace(/[\x00-\x20\x7f]+/g,"").toLowerCase()}function re(o,i){const r=i.trim().replace(/[\x00-\x20\x7f]+/g,"").toLowerCase();return r.startsWith("javascript:")||r.startsWith("vbscript:")?!0:r.startsWith("data:")?!((o==="src"||o==="poster")&&Ke.test(r)):!1}function oe(o){o.querySelectorAll(ze).forEach(i=>i.remove()),o.querySelectorAll("form").forEach(i=>{i.removeAttribute("action"),i.removeAttribute("formaction"),i.removeAttribute("target"),i.removeAttribute("method")}),o.querySelectorAll("*").forEach(i=>{i instanceof HTMLTemplateElement&&oe(i.content);for(const r of Array.from(i.attributes)){const n=r.name.toLowerCase();if(/^on[a-z]+$/.test(n)||n==="formaction"){i.removeAttribute(r.name);continue}if(n==="style"){const d=Be(r.value);(/url\(['"]?(javascript:|vbscript:|data:(?!image\/(?:png|jpeg|jpg|webp|gif);base64,))/.test(d)||/expression\(/.test(d)||d.includes("@import")||d.includes("behavior:")||d.includes("-moz-binding:"))&&i.removeAttribute(r.name);continue}if(Fe.includes(n))if(n==="srcset"){const d=r.value.split(",").map(c=>c.trim()).filter(c=>{const E=c.split(/\s+/)[0]||"";return E&&!re("src",E)});d.length?i.setAttribute("srcset",d.join(", ")):i.removeAttribute("srcset")}else re(n,r.value)&&(n==="href"?i.setAttribute("href","#"):i.removeAttribute(r.name))}})}function se(o){if(!o?.trim())return"";try{const i=new DOMParser().parseFromString(o,"text/html");return oe(i.body),i.body.innerHTML}catch{return""}}function Je(o,i,r,n){const d=ae(i),c=se(o),E=n?.extraRootCss?` ${n.extraRootCss}`:"",D=n?.extraCss||"";return`<!doctype html>
<html lang="id" class="${r?"dark":""}" style="color-scheme:${r?"dark":"light"}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <script src="https://cdn.tailwindcss.com"><\/script>
  <script>try{tailwind.config={darkMode:'class'};}catch(e){}<\/script>
  <script src="https://unpkg.com/lucide@latest/dist/umd/lucide.min.js"><\/script>
  ${ne(i)}
  <style>
    :root { ${d}${E} }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; min-height: 100%; }
    ${D}
  </style>
</head>
<body class="${r?"bg-zinc-950 text-zinc-100":"bg-white text-slate-900"}">
${c}
<script>
(function(){
  function runLucide(){ try { if (window.lucide) window.lucide.createIcons(); } catch(e) {} }
  runLucide();
  window.addEventListener('load', runLucide);
})();
<\/script>
</body>
</html>`}const We=[{id:"preview",label:"Preview",shortcut:"V",icon:ye,title:"Mode Preview — klik link navigasi antar layar (V)"},{id:"annotate",label:"Pin",shortcut:"C",icon:Ee,title:"Mode Annotate — klik elemen untuk pin komentar AI (C)"},{id:"direct-edit",label:"Edit",shortcut:"E",icon:Ae,title:"Mode Direct Edit — edit teks/style 0 token (E)"},{id:"inspect",label:"Dev",shortcut:"I",icon:Oe,title:"Mode Dev Inspect — ukuran, jarak, padding & copy kode (I)"},{id:"pan",label:"Geser",shortcut:"H",icon:Te,title:"Mode Geser — drag kanvas atau tahan Space (H)"}];function Qe({html:o,screenTitle:i,screenSlug:r,tokens:n,pins:d,allowEdit:c=!0,allowAnnotate:E=!0,onPinClick:D,onLintClick:le,onBridge:U}){const{zoom:_,setZoom:A,viewport:u,darkPreview:H,mode:T,setMode:de,autoFit:$,setAutoFit:V,fitMode:Y,deviceChrome:b,highlightUid:R,lintIssues:j}=be(),m=s.useRef(null),v=s.useRef(null),[g,G]=s.useState(!1),[M,ce]=s.useState(720),[C,ue]=s.useState({w:0,h:0}),[pe,z]=s.useState(!1),[F,X]=s.useState(!1),y=s.useRef(null),k=ve[u],fe=b?u==="desktop"?36:u==="tablet"?22:28:0,me=b&&u==="mobile"?18:0,O=Math.max(640,M)+fe+me,K=s.useRef(n);K.current=n;const ge=`${n["--font-pair"]||""}|${n["--font-heading"]||""}|${n["--font-body"]||""}`,B=s.useMemo(()=>{const e=ae(K.current),a=se(o);return`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<script src="https://cdn.tailwindcss.com"><\/script>
<script>try{tailwind.config={darkMode:'class'};}catch(e){}<\/script>
${ne(K.current)}
<style>
:root { ${e} --kf-tap-hl: #4f46e5; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; min-height: 100%; }
body[data-kf-mode="annotate"] *, body[data-kf-mode="direct-edit"] * { cursor: crosshair !important; }
body[data-kf-mode="inspect"] * { cursor: default !important; }
body[data-kf-mode="annotate"] [data-uid]:hover, body[data-kf-mode="direct-edit"] [data-uid]:hover {
  outline: 2px dashed rgba(99,102,241,.8) !important; outline-offset: 2px;
}
</style>
</head><body>
${a}
${je}
</body></html>`},[o,ge]);s.useEffect(()=>{G(!1)},[B]);const S=e=>m.current?.contentWindow?.postMessage(e,"*");s.useEffect(()=>{const e=a=>{if(a.source!==m.current?.contentWindow)return;const l=a.data;!l||typeof l.type!="string"||!l.type.startsWith("KF_")||(l.type==="KF_READY"&&G(!0),U(l))};return window.addEventListener("message",e),()=>window.removeEventListener("message",e)},[U]),s.useEffect(()=>{!m.current?.contentWindow||!g||S({type:"KF_SET_MODE",mode:T==="pan"?"preview":T})},[T,g]),s.useEffect(()=>{!m.current?.contentWindow||!g||S({type:"KF_SET_READONLY",readOnly:!c})},[c,g]),s.useEffect(()=>{!m.current?.contentWindow||!g||S({type:"KF_UPDATE_TOKENS",cssVars:n,darkMode:H})},[n,H,g]),s.useEffect(()=>{!m.current?.contentWindow||!g||S({type:"KF_HIGHLIGHT_UID",uid:R})},[R,g]),s.useEffect(()=>{const e=v.current;if(!e)return;const a=()=>ue({w:e.clientWidth,h:e.clientHeight});a();const l=new ResizeObserver(a);return l.observe(e),()=>l.disconnect()},[]),s.useEffect(()=>{const e=m.current;if(!e)return;let a=!1,l=-1,p=0,w=0,f;const ee=P=>{e.style.height=`${P}px`,e.offsetHeight;const L=e.contentDocument;return L?.body?Math.max(L.body.scrollHeight,L.documentElement?.scrollHeight||0):0},N=()=>{if(!a){try{if(!e.contentDocument?.body){w++<40&&(f=setTimeout(N,120));return}const P=ee(800),L=ee(1400),W=(L-P)/600;let h;if(W>.95)h=Math.max(L,640);else{const xe=P-W*800;h=Math.round(xe/Math.max(.05,1-W))}if(h=Math.min(12e3,Math.max(640,h)),e.style.height=`${h}px`,Math.abs(h-l)>2)l=h,p=0,ce(h);else if(++p>=2)return}catch{return}w++<30&&(f=setTimeout(N,320))}};return e.addEventListener("load",N),N(),()=>{a=!0,clearTimeout(f),e.removeEventListener("load",N)}},[B]),s.useEffect(()=>{if(!$||!C.w)return;const e=Math.max(200,C.w-72),a=Math.max(200,C.h-140);A(Y==="width"?Math.min(1,Math.max(.25,e/k)):Math.min(1,Math.max(.2,Math.min(e/k,a/O))))},[$,Y,C,k,O,A]),s.useEffect(()=>{const e=p=>{if(p.code!=="Space")return;const w=p.target,f=w?.tagName;f==="INPUT"||f==="TEXTAREA"||f==="SELECT"||f==="BUTTON"||f==="A"||w?.getAttribute("role")==="button"||w?.isContentEditable||(p.preventDefault(),z(!0))},a=p=>{p.code==="Space"&&z(!1)},l=()=>z(!1);return window.addEventListener("keydown",e),window.addEventListener("keyup",a),window.addEventListener("blur",l),()=>{window.removeEventListener("keydown",e),window.removeEventListener("keyup",a),window.removeEventListener("blur",l)}},[]);const I=T==="pan"||pe,q=e=>{if(!I&&e.button!==1)return;const a=v.current;a&&(e.preventDefault(),e.currentTarget.setPointerCapture(e.pointerId),X(!0),y.current={x:e.clientX,y:e.clientY,left:a.scrollLeft,top:a.scrollTop})},Z=e=>{!F||!y.current||!v.current||(v.current.scrollLeft=y.current.left-(e.clientX-y.current.x),v.current.scrollTop=y.current.top-(e.clientY-y.current.y))},J=()=>{X(!1),y.current=null},Q=Math.round(k*_),he=Math.round(O*_);return t.jsxs("div",{className:"relative flex-1 flex min-h-0 overflow-hidden",children:[t.jsx("div",{ref:v,className:`flex-1 overflow-auto kf-dot-grid relative select-none ${I?F?"cursor-grabbing":"cursor-grab":""}`,onWheel:e=>{(e.ctrlKey||e.metaKey)&&(e.preventDefault(),V(!1),A(_-e.deltaY*.002))},onPointerDown:e=>{(e.button===1||I&&e.target===v.current)&&q(e)},onPointerMove:Z,onPointerUp:J,onDoubleClick:e=>{e.target===e.currentTarget&&V(!0)},children:t.jsxs("div",{className:"min-w-full min-h-full px-6 sm:px-10 pt-6 pb-28 flex flex-col items-center",children:[t.jsxs("div",{className:"flex items-center justify-between gap-3 mb-2.5 text-xs text-fg-muted",style:{width:Math.max(260,Math.min(Q,1440))},children:[t.jsxs("div",{className:"flex items-center gap-2 min-w-0",children:[t.jsx("span",{className:"font-semibold text-fg truncate",children:i||"Preview"}),r&&t.jsxs("span",{className:"font-mono text-[11px] text-fg-subtle truncate hidden sm:inline",children:["/",r]}),H&&t.jsx("span",{className:"kf-badge bg-zinc-800 text-zinc-200 dark:bg-zinc-700 text-[10px]",children:"Dark Preview"})]}),t.jsxs("span",{className:"font-mono text-[11px] text-fg-subtle tabular-nums shrink-0",children:[k," × ",M,"px · ",Math.round(_*100),"%"]})]}),t.jsx("div",{className:"relative shrink-0 mx-auto",style:{width:Q,height:he},children:t.jsxs("div",{style:{width:k,height:O,transform:`scale(${_})`,transformOrigin:"top left"},className:`bg-white dark:bg-zinc-950 overflow-hidden shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.7)] ring-1 ring-black/10 dark:ring-white/10 transition-shadow ${b?u==="mobile"?"rounded-[32px]":u==="tablet"?"rounded-2xl":"rounded-xl":"rounded-lg"}`,children:[b&&u==="desktop"&&t.jsxs("div",{className:"h-9 px-3.5 bg-slate-100 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 flex items-center gap-3",children:[t.jsxs("div",{className:"flex items-center gap-1.5",children:[t.jsx("span",{className:"w-2.5 h-2.5 rounded-full bg-rose-400"}),t.jsx("span",{className:"w-2.5 h-2.5 rounded-full bg-amber-400"}),t.jsx("span",{className:"w-2.5 h-2.5 rounded-full bg-emerald-400"})]}),t.jsxs("div",{className:"flex-1 max-w-md mx-auto h-6 rounded-md bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-3 flex items-center justify-center text-[11px] font-mono text-slate-500 dark:text-zinc-400 truncate",children:["kanvasforge.app/",r||"preview"]})]}),b&&u==="tablet"&&t.jsx("div",{className:"h-[22px] bg-zinc-900 flex items-center justify-center",children:t.jsx("span",{className:"w-2 h-2 rounded-full bg-zinc-700"})}),b&&u==="mobile"&&t.jsxs("div",{className:"h-7 bg-zinc-950 px-5 flex items-center justify-between text-[10px] font-semibold text-white",children:[t.jsx("span",{children:"9:41"}),t.jsx("span",{className:"w-16 h-3.5 rounded-full bg-zinc-800"}),t.jsx("span",{children:"5G"})]}),t.jsxs("div",{className:"relative",style:{height:M},children:[t.jsx("iframe",{ref:m,title:"canvas",srcDoc:B,sandbox:"allow-scripts allow-same-origin",className:"w-full bg-white dark:bg-zinc-950 block",style:{border:0,height:M}}),I&&t.jsx("div",{className:`absolute inset-0 z-20 ${F?"cursor-grabbing":"cursor-grab"}`,onPointerDown:q,onPointerMove:Z,onPointerUp:J}),d?.map((e,a)=>{const l=!!e.targetUid&&e.targetUid===R;return t.jsx("button",{type:"button",onClick:p=>{p.stopPropagation(),D?.(e.id)},title:`#${a+1}: ${e.label}`,className:`absolute z-10 w-7 h-7 -ml-3.5 -mt-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold shadow-lg ring-2 ring-white transition-transform duration-150 hover:scale-110 cursor-pointer ${e.status==="resolved"?"bg-emerald-500":"bg-rose-500"} ${l?"scale-125 ring-4 ring-primary-400":""}`,style:{left:`${e.xPct}%`,top:`${e.yPct}%`},children:a+1},e.id)})]}),b&&u==="mobile"&&t.jsx("div",{className:"h-[18px] bg-zinc-950 flex items-center justify-center",children:t.jsx("span",{className:"w-24 h-1 rounded-full bg-zinc-600"})})]})})]})}),t.jsx("div",{className:"absolute bottom-4 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-20px)] pointer-events-none",children:t.jsxs("div",{className:"pointer-events-auto kf-glass rounded-2xl border px-2 py-1.5 flex items-center gap-1.5 flex-wrap justify-center",children:[t.jsx("div",{className:"flex items-center gap-0.5",children:We.filter(e=>(c||e.id!=="direct-edit")&&(E||e.id!=="annotate")).map(e=>{const a=e.icon,l=T===e.id;return t.jsxs("button",{type:"button",title:e.title,onClick:()=>de(e.id),className:`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${l?"bg-primary-600 text-white shadow-sm":"text-fg-muted hover:text-fg hover:bg-panel-hover"}`,children:[t.jsx(a,{className:"w-3.5 h-3.5"}),t.jsx("span",{className:"hidden sm:inline",children:e.label}),t.jsx("kbd",{className:`hidden md:inline-flex items-center justify-center px-1 rounded text-[10px] font-mono ${l?"bg-white/20 text-white":"bg-panel-subtle text-fg-subtle border border-line"}`,children:e.shortcut})]},e.id)})}),c&&t.jsxs(t.Fragment,{children:[t.jsx("span",{className:"w-px h-5 bg-line mx-0.5 hidden sm:block"}),t.jsx("button",{type:"button",onClick:le,title:"Lihat laporan linter halaman",className:`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${j.length?"bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25":"text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"}`,children:j.length?t.jsxs(t.Fragment,{children:[t.jsx(ke,{className:"w-3.5 h-3.5"}),t.jsxs("span",{children:[j.length," lint"]})]}):t.jsxs(t.Fragment,{children:[t.jsx(we,{className:"w-3.5 h-3.5"}),t.jsx("span",{className:"hidden sm:inline",children:"0 issue"})]})}),t.jsx("button",{type:"button",title:"Jalankan ulang linter",onClick:()=>S({type:"KF_RUN_LINT"}),className:"kf-btn-ghost !p-1.5 !rounded-xl",children:t.jsx(Le,{className:"w-3.5 h-3.5"})})]})]})})]})}export{Qe as C,Ae as M,Ge as P,Oe as S,Xe as T,Ze as Z,qe as a,Ye as b,Je as c,je as d,ae as f,se as s};
