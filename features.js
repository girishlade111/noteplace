// Rich features for Noteplace:
// - Enhanced Markdown rendering (checklists, #tags, code copy button, link badges)
// - Markdown editor toolbar
// - Quick note & frame creation
// - Tag & color filter bar
// - Dual Canvas / List View
// - Minimap
// - Dotted grid + Snap-to-grid
// - Command Palette (Ctrl+K)
// - Dark mode
// - Local image file drop / paste / upload
// - Touch pinch-zoom & pan

function escapeHTML(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getHTML(node) {
  const txt = node.text || '';
  if (txt.slice(-4) === 'svg>' && txt.slice(0, 4) === '<svg') {
    node.is_svg = true;
    node.is_img = false;
    return txt;
  }
  if (txt.slice(-1) === '>' && txt.slice(0, 4) === '<img') {
    node.is_img = true;
    node.is_svg = false;
    return txt;
  }

  node.is_svg = false;
  node.is_img = false;

  if (node.kind === 'frame') {
    return escapeHTML(txt || 'Untitled Frame');
  }

  // Pre-process task lines before Remarkable so checkbox indices match node.text lines
  let taskIdx = 0;
  const lines = txt.split('\n').map(line => {
    const m = line.match(/^(\s*(?:[-*+]\s+)?)\[([ xX])\]\s+(.*)$/);
    if (m) {
      const checked = m[2].toLowerCase() === 'x';
      const idx = taskIdx++;
      const body = md.renderInline ? md.renderInline(m[3]) : escapeHTML(m[3]);
      return `<div class="np-task-row${checked ? ' np-task-done' : ''}"><label class="np-task-item"><input type="checkbox" class="np-task-cb" data-task-index="${idx}"${checked ? ' checked' : ''}><span>${body}</span></label></div>`;
    }
    return line;
  });

  // Check if pure image markdown ![alt](url)
  const trimmed = txt.trim();
  if (/^!\[[^\]]*\]\([^)]+\)$/.test(trimmed)) {
    node.is_img = true;
  }

  let html = md.render(lines.join('\n')).trim();

  // Fix local ?Tx=... noteplace links
  html = html.replace(/href="(\?[^"]+)"/g, 'class="local" onclick="zoomToURL(\'$1\', true); return false;"');

  // Parse DOM fragment safely to add code copy buttons, link badges, and #tag pills
  const tmp = document.createElement('div');
  tmp.innerHTML = html;

  tmp.querySelectorAll('pre').forEach(pre => {
    pre.classList.add('np-code-block');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'np-code-copy-btn';
    btn.title = 'Copy code';
    btn.innerHTML = '<i class="bi-clipboard"></i>';
    pre.appendChild(btn);
  });

  tmp.querySelectorAll('a').forEach(a => {
    const href = a.getAttribute('href') || '';
    if (href && !href.startsWith('?')) {
      a.classList.add('np-ext-link');
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
      if (!a.querySelector('.bi-box-arrow-up-right')) {
        const ic = document.createElement('i');
        ic.className = 'bi-box-arrow-up-right np-ext-icon';
        a.appendChild(ic);
      }
    }
  });

  // Highlight #tags only inside text nodes not inside code/pre/a
  const walker = document.createTreeWalker(tmp, NodeFilter.SHOW_TEXT, null);
  const textNodes = [];
  let cur;
  while ((cur = walker.nextNode())) {
    const p = cur.parentElement;
    if (!p) continue;
    if (p.closest('pre, code, a')) continue;
    if (/#[a-zA-Z0-9_-]+/.test(cur.nodeValue)) {
      textNodes.push(cur);
    }
  }
  textNodes.forEach(tn => {
    const frag = document.createDocumentFragment();
    const parts = tn.nodeValue.split(/(#[a-zA-Z0-9_-]{1,32})/g);
    parts.forEach(part => {
      if (/^#[a-zA-Z0-9_-]{1,32}$/.test(part)) {
        const span = document.createElement('span');
        span.className = 'np-tag';
        span.dataset.tag = part.toLowerCase();
        span.textContent = part;
        frag.appendChild(span);
      } else if (part) {
        frag.appendChild(document.createTextNode(part));
      }
    });
    tn.parentNode.replaceChild(frag, tn);
  });

  return tmp.innerHTML || '<span class="np-empty-hint">Double-click to write...</span>';
}

// ---------- Quick Create Note & Frame ----------
function getViewportCenterClientPos() {
  const rect = getContainerRect();
  return [rect.width / 2 - 110, rect.height / 2 - 40];
}

function createQuickNote(atClientPos = null, initialText = '', extra = {}) {
  if (APP_SETTINGS.viewMode === 'list') {
    setViewMode('canvas');
  }
  const cPos = atClientPos || getViewportCenterClientPos();
  const worldPos = _View.clientToPos(cPos);
  const fs = Math.max(14, Math.min(20, 16 / _View.state.S));

  // Cascade offset so repeated quick-notes stay clearly separated
  if (!atClientPos) {
    const countRecent = _NODES.filter(n => !n.deleted && n.kind !== 'frame').length % 5;
    worldPos[0] += (countRecent - 1) * (44 / _View.state.S);
    worldPos[1] += (countRecent - 1) * (76 / _View.state.S);
  }

  const nodeObj = Object.assign({
    x: worldPos[0],
    y: worldPos[1],
    fontSize: fs,
    text: initialText,
    updatedAt: Date.now(),
    style: { backgroundColor: 'transparent' }
  }, extra);

  const h = applyAction({ type: 'A', nodes: [nodeObj] });
  if (h && h.node_ids && h.node_ids.length) {
    const created = idNode(h.node_ids[0]);
    if (created && created.dom) {
      selectNode(null);
      selectNode(created.dom);
      if (!extra.noEdit) {
        setTimeout(() => {
          onNodeDblClick(created.dom);
        }, 20);
      }
    }
    return created;
  }
  return null;
}

function createQuickFrame() {
  if (APP_SETTINGS.viewMode === 'list') {
    setViewMode('canvas');
  }
  const selectedNodes = _selected_DOM.map(domNode).filter(n => n && !n.deleted && n.kind !== 'frame');
  let fx, fy, fw, fh;

  if (selectedNodes.length > 0) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    selectedNodes.forEach(n => {
      if (!('xMax' in n)) calcBox(n);
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.xMax || n.x + 220);
      maxY = Math.max(maxY, n.yMax || n.y + 80);
    });
    const pad = 40;
    fx = minX - pad;
    fy = minY - pad - 24;
    fw = Math.max(320, maxX - minX + pad * 2);
    fh = Math.max(220, maxY - minY + pad * 2 + 24);
  } else {
    const center = _View.clientToPos([getContainerRect().width / 2, getContainerRect().height / 2]);
    fw = 440 / _View.state.S;
    fh = 300 / _View.state.S;
    fx = center[0] - fw / 2;
    fy = center[1] - fh / 2;
  }

  const h = applyAction({
    type: 'A',
    nodes: [{
      kind: 'frame',
      x: fx,
      y: fy,
      w: fw,
      h: fh,
      fontSize: Math.max(14, 16 / _View.state.S),
      text: 'New Section',
      style: {
        backgroundColor: 'rgba(59, 130, 246, 0.06)',
        borderColor: '#3b82f6',
        color: '#1e3a8a'
      }
    }]
  });
  if (h && h.node_ids && h.node_ids.length) {
    const created = idNode(h.node_ids[0]);
    if (created && created.dom) {
      selectNode(null);
      selectNode(created.dom);
      setTimeout(() => onNodeDblClick(created.dom), 20);
    }
  }
}

// ---------- Markdown Editor Toolbar ----------
function showEditorToolbar(targetRect) {
  const bar = _('#np-editor-toolbar');
  if (!bar) return;
  bar.style.display = 'flex';
  const cRect = getContainerRect();
  const top = Math.max(8, targetRect.top - cRect.top - 46);
  const left = Math.max(8, Math.min(cRect.width - 420, targetRect.left - cRect.left));
  bar.style.top = top + 'px';
  bar.style.left = left + 'px';
}

function hideEditorToolbar() {
  const bar = _('#np-editor-toolbar');
  if (bar) bar.style.display = 'none';
}

function applyMarkdownFormat(type) {
  const ta = _ContentEditing.textarea;
  if (!ta) return;
  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  const val = ta.value;
  const sel = val.slice(start, end);

  let replacement = sel;
  let cursorOffset = 0;

  switch (type) {
    case 'bold':
      replacement = '**' + (sel || 'bold text') + '**';
      cursorOffset = sel ? replacement.length : 2;
      break;
    case 'italic':
      replacement = '_' + (sel || 'italic') + '_';
      cursorOffset = sel ? replacement.length : 1;
      break;
    case 'heading': {
      const lineStart = val.lastIndexOf('\n', start - 1) + 1;
      const before = val.slice(0, lineStart);
      const after = val.slice(lineStart);
      ta.value = before + '## ' + after;
      ta.focus();
      ta.setSelectionRange(start + 3, end + 3);
      ta.dispatchEvent(new Event('input'));
      return;
    }
    case 'list':
      replacement = (start > 0 && val[start - 1] !== '\n' ? '\n' : '') + '- ' + (sel || 'List item');
      cursorOffset = replacement.length;
      break;
    case 'checklist':
      replacement = (start > 0 && val[start - 1] !== '\n' ? '\n' : '') + '- [ ] ' + (sel || 'Task item');
      cursorOffset = replacement.length;
      break;
    case 'code':
      if (sel.indexOf('\n') >= 0) {
        replacement = '```\n' + sel + '\n```';
      } else {
        replacement = '`' + (sel || 'code') + '`';
      }
      cursorOffset = replacement.length;
      break;
    case 'link':
      replacement = '[' + (sel || 'link text') + '](https://)';
      cursorOffset = replacement.length - 1;
      break;
  }

  ta.value = val.slice(0, start) + replacement + val.slice(end);
  ta.focus();
  ta.setSelectionRange(start + cursorOffset, start + cursorOffset);
  ta.dispatchEvent(new Event('input'));
  if (typeof textareaAutoResize === 'function') {
    textareaAutoResize(ta);
  }
}

// ---------- Tag & Color Filter Bar ----------
const _FilterState = {
  open: false,
  tag: null,
  color: null
};

function toggleFilterBar(forceState = null) {
  _FilterState.open = forceState !== null ? Boolean(forceState) : !_FilterState.open;
  const bar = _('#np-filter-bar');
  const btn = _('#btnFilterToggle');
  if (bar) bar.style.display = _FilterState.open ? 'flex' : 'none';
  if (btn) btn.classList.toggle('active', _FilterState.open || _FilterState.tag || _FilterState.color);
  if (_FilterState.open) refreshTagFilterBar();
}

function toggleTagFilter(tag) {
  _FilterState.tag = (_FilterState.tag === tag) ? null : tag;
  if (_FilterState.tag && !_FilterState.open) {
    toggleFilterBar(true);
  }
  refreshTagFilterBar();
  applyFiltersToNodes();
  if (APP_SETTINGS.viewMode === 'list') refreshListView();
}

function toggleColorFilter(bg) {
  _FilterState.color = (_FilterState.color === bg) ? null : bg;
  refreshTagFilterBar();
  applyFiltersToNodes();
  if (APP_SETTINGS.viewMode === 'list') refreshListView();
}

function clearAllFilters() {
  _FilterState.tag = null;
  _FilterState.color = null;
  refreshTagFilterBar();
  applyFiltersToNodes();
  if (APP_SETTINGS.viewMode === 'list') refreshListView();
}

function nodeMatchesFilter(node) {
  if (!node || node.deleted) return false;
  if (_FilterState.tag) {
    const tags = extractTagsFromText(node.text);
    if (!tags.includes(_FilterState.tag)) return false;
  }
  if (_FilterState.color) {
    const bg = (node.style && node.style.backgroundColor) || 'transparent';
    if (bg !== _FilterState.color) return false;
  }
  return true;
}

function applyFiltersToNodes() {
  const hasFilter = Boolean(_FilterState.tag || _FilterState.color);
  _NODES.forEach(n => {
    if (!n.dom || n.deleted) return;
    if (!hasFilter) {
      n.dom.classList.remove('np-filtered-dim', 'np-filtered-match');
    } else if (nodeMatchesFilter(n)) {
      n.dom.classList.remove('np-filtered-dim');
      n.dom.classList.add('np-filtered-match');
    } else {
      n.dom.classList.remove('np-filtered-match');
      n.dom.classList.add('np-filtered-dim');
    }
  });
}

function refreshTagFilterBar() {
  const tagsWrap = _('#np-filter-tags');
  const colorsWrap = _('#np-filter-colors');
  const clearBtn = _('#np-filter-clear');
  if (!tagsWrap || !colorsWrap) return;

  tagsWrap.innerHTML = '';
  const allTags = getAllTags();
  if (allTags.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'np-filter-muted';
    empty.textContent = 'Add #tags inside notes to filter';
    tagsWrap.appendChild(empty);
  } else {
    allTags.forEach(([tag, count]) => {
      const chip = _ce('button'
        , 'type', 'button'
        , 'className', 'np-filter-chip' + (_FilterState.tag === tag ? ' active' : '')
        , 'onclick', function () { toggleTagFilter(tag); }
      );
      chip.textContent = tag + ' (' + count + ')';
      tagsWrap.appendChild(chip);
    });
  }

  colorsWrap.innerHTML = '';
  CARD_COLORS.forEach(c => {
    const bgVal = c.id === 'default' ? 'transparent' : c.bg;
    const dot = _ce('button'
      , 'type', 'button'
      , 'className', 'np-filter-color-dot' + (_FilterState.color === bgVal ? ' active' : '')
      , 'title', 'Filter by ' + c.label
      , 'onclick', function () { toggleColorFilter(bgVal); }
    );
    dot.style.backgroundColor = c.id === 'default' ? '#ffffff' : c.bg;
    colorsWrap.appendChild(dot);
  });

  if (clearBtn) {
    clearBtn.style.display = (_FilterState.tag || _FilterState.color) ? 'inline-flex' : 'none';
  }
}

// ---------- Dual Mode: Canvas View vs List/Document View ----------
function setViewMode(mode) {
  saveAppSetting('viewMode', mode);
  const isList = mode === 'list';
  const listPanel = _('#np-list-view');
  const hud = _('#np-bottom-right-hud');
  const fab = _('#np-floating-actions');
  const btnCanvas = _('#btnViewCanvas');
  const btnList = _('#btnViewList');
  if (listPanel) listPanel.style.display = isList ? 'flex' : 'none';
  if (hud) hud.style.display = isList ? 'none' : 'flex';
  if (fab) fab.style.display = isList ? 'none' : 'flex';
  if (btnCanvas) btnCanvas.classList.toggle('active', !isList);
  if (btnList) btnList.classList.toggle('active', isList);
  if (isList) {
    refreshListView();
  } else {
    refreshMinimap();
  }
}

function refreshListView() {
  const body = _('#np-list-view-cards');
  const qInput = _('#np-list-search');
  if (!body) return;
  const q = qInput ? qInput.value.trim().toLowerCase() : '';

  const notes = _NODES
    .filter(n => !n.deleted && n.kind !== 'frame' && !n.is_svg)
    .filter(n => !(_FilterState.tag || _FilterState.color) || nodeMatchesFilter(n))
    .filter(n => !q || (n.text || '').toLowerCase().includes(q))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  body.innerHTML = '';
  if (notes.length === 0) {
    const empty = _ce('div', 'className', 'np-list-empty');
    empty.innerHTML = '<i class="bi-journal-text"></i><p>No notes match yet. Click + Note to create one.</p>';
    body.appendChild(empty);
    return;
  }

  notes.forEach(n => {
    const card = _ce('div', 'className', 'np-list-card');
    if (n.style && n.style.backgroundColor && n.style.backgroundColor !== 'transparent') {
      card.style.backgroundColor = n.style.backgroundColor;
      card.classList.add('tinted');
    }

    const content = _ce('div', 'className', 'np-list-card-body', 'innerHTML', getHTML(n));
    content.querySelectorAll('.np-task-cb').forEach(cb => {
      cb.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleTaskAtIndex(n, parseInt(cb.dataset.taskIndex, 10), cb.checked);
        setTimeout(refreshListView, 20);
      });
    });

    const footer = _ce('div', 'className', 'np-list-card-footer');
    const meta = _ce('span', 'className', 'np-list-meta');
    const tags = extractTagsFromText(n.text);
    meta.textContent = (tags.length ? tags.join(' ') + '  ' : '') + (n.updatedAt ? new Date(n.updatedAt).toLocaleString() : '');

    const actions = _ce('div', 'className', 'np-list-card-actions');
    const jumpBtn = _ce('button'
      , 'type', 'button'
      , 'className', 'btn btn-sm btn-outline-primary'
      , 'innerHTML', '<i class="bi-geo-alt me-1"></i>Locate'
      , 'onclick', function () {
        setViewMode('canvas');
        gotoNode(n);
        selectNode(null);
        selectNode(n.dom);
      }
    );
    const editBtn = _ce('button'
      , 'type', 'button'
      , 'className', 'btn btn-sm btn-outline-secondary'
      , 'innerHTML', '<i class="bi-pencil me-1"></i>Edit'
      , 'onclick', function () {
        setViewMode('canvas');
        gotoNode(n);
        setTimeout(() => onNodeDblClick(n.dom), 60);
      }
    );
    const delBtn = _ce('button'
      , 'type', 'button'
      , 'className', 'btn btn-sm btn-outline-danger'
      , 'innerHTML', '<i class="bi-trash"></i>'
      , 'onclick', function () {
        applyAction({ type: 'D', node_ids: [n.id] });
        refreshListView();
      }
    );
    actions.appendChild(jumpBtn);
    actions.appendChild(editBtn);
    actions.appendChild(delBtn);

    footer.appendChild(meta);
    footer.appendChild(actions);
    card.appendChild(content);
    card.appendChild(footer);
    body.appendChild(card);
  });
}

// ---------- Dotted Grid Background ----------
function updateGridBackground() {
  const el = _('#np-grid-bg');
  if (!el) return;
  if (!APP_SETTINGS.showGrid) {
    el.style.display = 'none';
    return;
  }
  el.style.display = 'block';

  // Keep visual dot spacing comfortable between 14px and 48px regardless of deep zoom
  let step = APP_SETTINGS.gridSize * _View.state.S;
  while (step < 14) step *= 4;
  while (step > 56) step /= 4;

  const offX = ((-_View.state.T[0] * _View.state.S) % step + step) % step;
  const offY = ((-_View.state.T[1] * _View.state.S) % step + step) % step;

  el.style.backgroundSize = `${step}px ${step}px`;
  el.style.backgroundPosition = `${offX}px ${offY}px`;
}

// ---------- Canvas Minimap ----------
const _Minimap = {
  bounds: { minX: -500, minY: -500, maxX: 1500, maxY: 1000 }
};

function refreshMinimap() {
  const wrap = _('#np-minimap-box');
  const canvas = _('#np-minimap-canvas');
  if (!wrap || !canvas) return;
  if (!APP_SETTINGS.showMinimap || APP_SETTINGS.viewMode === 'list') {
    wrap.style.display = 'none';
    return;
  }
  wrap.style.display = 'block';

  const ctx = canvas.getContext('2d');
  const cw = canvas.width;
  const ch = canvas.height;
  ctx.clearRect(0, 0, cw, ch);

  const active = _NODES.filter(n => !n.deleted);
  const cRect = getContainerRect();
  const vpMinX = _View.state.T[0];
  const vpMinY = _View.state.T[1];
  const vpMaxX = vpMinX + cRect.width / _View.state.S;
  const vpMaxY = vpMinY + cRect.height / _View.state.S;

  let minX = vpMinX, minY = vpMinY, maxX = vpMaxX, maxY = vpMaxY;
  active.forEach(n => {
    const nw = n.kind === 'frame' ? (n.w || 420) : Math.max(120, (n.xMax || n.x + 160) - n.x);
    const nh = n.kind === 'frame' ? (n.h || 280) : Math.max(40, (n.yMax || n.y + 50) - n.y);
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) return;
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + nw);
    maxY = Math.max(maxY, n.y + nh);
  });

  const pad = 120;
  minX -= pad; minY -= pad; maxX += pad; maxY += pad;
  const worldW = Math.max(1, maxX - minX);
  const worldH = Math.max(1, maxY - minY);
  const s = Math.min(cw / worldW, ch / worldH);
  const ox = (cw - worldW * s) / 2;
  const oy = (ch - worldH * s) / 2;

  _Minimap.bounds = { minX, minY, s, ox, oy };

  const isDark = APP_SETTINGS.theme === 'dark';

  // Draw frames and nodes
  active.forEach(n => {
    const x = ox + (n.x - minX) * s;
    const y = oy + (n.y - minY) * s;
    const w = Math.max(4, (n.kind === 'frame' ? (n.w || 420) : 160) * s);
    const h = Math.max(3, (n.kind === 'frame' ? (n.h || 280) : 50) * s);
    if (n.kind === 'frame') {
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, h);
    } else {
      ctx.fillStyle = (n.style && n.style.backgroundColor && n.style.backgroundColor !== 'transparent')
        ? n.style.backgroundColor
        : (isDark ? '#64748b' : '#475569');
      ctx.fillRect(x, y, w, h);
    }
  });

  // Draw viewport rectangle
  const vx = ox + (vpMinX - minX) * s;
  const vy = oy + (vpMinY - minY) * s;
  const vw = Math.max(8, (vpMaxX - vpMinX) * s);
  const vh = Math.max(6, (vpMaxY - vpMinY) * s);
  ctx.strokeStyle = '#2563eb';
  ctx.fillStyle = 'rgba(37, 99, 235, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.fillRect(vx, vy, vw, vh);
  ctx.strokeRect(vx, vy, vw, vh);
}

function initMinimapInteraction() {
  const canvas = _('#np-minimap-canvas');
  if (!canvas) return;
  let dragging = false;
  const jumpTo = function (e) {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const { minX, minY, s, ox, oy } = _Minimap.bounds;
    const worldX = minX + (mx - ox) / s;
    const worldY = minY + (my - oy) / s;
    const cRect = getContainerRect();
    _View.applyZoom(
      [worldX - cRect.width / (2 * _View.state.S), worldY - cRect.height / (2 * _View.state.S)],
      _View.state.S,
      false,
      true
    );
  };
  canvas.addEventListener('mousedown', function (e) {
    e.stopPropagation();
    dragging = true;
    jumpTo(e);
  });
  window.addEventListener('mousemove', function (e) {
    if (dragging) jumpTo(e);
  });
  window.addEventListener('mouseup', function () {
    dragging = false;
  });
}

// ---------- Zoom Controls & Settings Toggles ----------
function updateZoomControlsUI() {
  const pctEl = _('#btnZoomReset');
  if (pctEl) {
    const pct = _View.state.S >= 0.01 && _View.state.S <= 100
      ? Math.round(_View.state.S * 100) + '%'
      : _View.state.S.toExponential(1);
    pctEl.textContent = pct;
  }
  const scrollBtn = _('#btnScrollMode');
  if (scrollBtn) {
    const isPan = APP_SETTINGS.scrollMode === 'pan';
    scrollBtn.innerHTML = isPan ? '<i class="bi-hand-index"></i>' : '<i class="bi-zoom-in"></i>';
    scrollBtn.title = isPan
      ? 'Scroll mode: Pan (Ctrl+Scroll to zoom). Click to switch.'
      : 'Scroll mode: Zoom. Click to switch to Trackpad Pan.';
  }
  const snapBtn = _('#btnSnapGrid');
  if (snapBtn) {
    snapBtn.classList.toggle('active', APP_SETTINGS.snapToGrid);
  }
  const mapBtn = _('#btnMinimapToggle');
  if (mapBtn) {
    mapBtn.classList.toggle('active', APP_SETTINGS.showMinimap);
  }
}

function toggleScrollMode() {
  const next = APP_SETTINGS.scrollMode === 'pan' ? 'zoom' : 'pan';
  saveAppSetting('scrollMode', next);
  updateZoomControlsUI();
  toast(next === 'pan' ? 'Scroll: Pan (Ctrl+Scroll to zoom)' : 'Scroll: Wheel Zoom');
}

function toggleSnapToGrid() {
  saveAppSetting('snapToGrid', !APP_SETTINGS.snapToGrid);
  updateZoomControlsUI();
  toast(APP_SETTINGS.snapToGrid ? 'Snap to grid enabled' : 'Snap to grid disabled');
}

function toggleMinimap() {
  saveAppSetting('showMinimap', !APP_SETTINGS.showMinimap);
  updateZoomControlsUI();
  refreshMinimap();
}

// ---------- Command Palette (Ctrl+K) ----------
const _CmdPalette = {
  items: [],
  filtered: [],
  activeIdx: 0
};

function buildCommandPaletteItems() {
  const items = [
    { group: 'Action', title: 'New Note', hint: 'N', icon: 'bi-plus-lg', run: () => createQuickNote() },
    { group: 'Action', title: 'New Section Frame', hint: 'F', icon: 'bi-bounding-box', run: () => createQuickFrame() },
    { group: 'Action', title: 'Fit All Notes on Screen', hint: 'Shift+1', icon: 'bi-fullscreen', run: () => _View.fitAllNodes(true) },
    { group: 'Action', title: 'Reset Zoom to 100%', hint: 'Ctrl+0', icon: 'bi-aspect-ratio', run: () => _View.resetZoom() },
    { group: 'Action', title: APP_SETTINGS.viewMode === 'list' ? 'Switch to Canvas View' : 'Switch to List View', hint: 'V', icon: 'bi-layout-text-sidebar', run: () => setViewMode(APP_SETTINGS.viewMode === 'list' ? 'canvas' : 'list') },
    { group: 'Action', title: APP_SETTINGS.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode', hint: '', icon: 'bi-moon-stars', run: () => toggleTheme() },
    { group: 'Action', title: 'Toggle Connect Mode', hint: 'L', icon: 'bi-bezier2', run: () => toggleConnectMode() },
    { group: 'Action', title: 'Toggle Snap to Grid', hint: '', icon: 'bi-grid-3x3', run: () => toggleSnapToGrid() },
    { group: 'Action', title: 'New Workspace Board', hint: '', icon: 'bi-kanban', run: () => _Boards.promptCreate() },
    { group: 'Export', title: 'Export Board as Markdown (.md)', hint: '', icon: 'bi-markdown', run: () => exportBoardAsMarkdown() },
    { group: 'Export', title: 'Export Board as Image (.png)', hint: '', icon: 'bi-image', run: () => exportBoardAsPNG() },
    { group: 'Export', title: 'Export / Print PDF', hint: '', icon: 'bi-file-earmark-pdf', run: () => exportBoardAsPDF() }
  ];

  // Add Boards
  if (typeof _Boards !== 'undefined' && _Boards.list) {
    _Boards.list.forEach(b => {
      items.push({
        group: 'Board',
        title: 'Switch to Board: ' + b.name,
        hint: b.id === _NP_DB.currentBoardId ? 'Active' : '',
        icon: 'bi-kanban',
        run: () => _Boards.switchTo(b.id)
      });
    });
  }

  // Add Notes
  _NODES.filter(n => !n.deleted && !n.is_svg).forEach(n => {
    const firstLine = (n.text || '').split('\n')[0].replace(/^#+\s*/, '').trim() || 'Empty note';
    items.push({
      group: n.kind === 'frame' ? 'Frame' : 'Note',
      title: firstLine.slice(0, 70),
      hint: extractTagsFromText(n.text).join(' '),
      icon: n.kind === 'frame' ? 'bi-bounding-box' : 'bi-sticky',
      run: () => {
        setViewMode('canvas');
        gotoNode(n);
        selectNode(null);
        selectNode(n.dom);
      }
    });
  });

  return items;
}

function openCommandPalette() {
  const overlay = _('#np-cmd-overlay');
  const input = _('#np-cmd-input');
  if (!overlay || !input) return;
  _CmdPalette.items = buildCommandPaletteItems();
  _CmdPalette.activeIdx = 0;
  input.value = '';
  filterCommandPalette('');
  overlay.style.display = 'flex';
  setTimeout(() => input.focus(), 10);
}

function closeCommandPalette() {
  const overlay = _('#np-cmd-overlay');
  if (overlay) overlay.style.display = 'none';
}

function filterCommandPalette(query) {
  const q = query.trim().toLowerCase();
  const terms = q.split(/\s+/).filter(Boolean);
  _CmdPalette.filtered = _CmdPalette.items.filter(it => {
    const hay = (it.title + ' ' + it.group + ' ' + it.hint).toLowerCase();
    return terms.every(t => hay.includes(t));
  }).slice(0, 30);
  _CmdPalette.activeIdx = 0;
  renderCommandPaletteList();
}

function renderCommandPaletteList() {
  const list = _('#np-cmd-list');
  if (!list) return;
  list.innerHTML = '';
  if (_CmdPalette.filtered.length === 0) {
    const empty = _ce('div', 'className', 'np-cmd-empty', 'textContent', 'No matching commands or notes');
    list.appendChild(empty);
    return;
  }
  _CmdPalette.filtered.forEach((it, idx) => {
    const row = _ce('button'
      , 'type', 'button'
      , 'className', 'np-cmd-item' + (idx === _CmdPalette.activeIdx ? ' active' : '')
      , 'onclick', function () {
        closeCommandPalette();
        it.run();
      }
    );
    row.innerHTML = `<i class="${it.icon}"></i><span class="np-cmd-title">${escapeHTML(it.title)}</span><span class="np-cmd-meta">${escapeHTML(it.hint || it.group)}</span>`;
    list.appendChild(row);
  });
}

// ---------- Dark Mode ----------
function applyTheme(theme) {
  saveAppSetting('theme', theme);
  document.documentElement.setAttribute('data-theme', theme);
  const btn = _('#btnThemeToggle');
  if (btn) {
    btn.innerHTML = theme === 'dark' ? '<i class="bi-sun"></i>' : '<i class="bi-moon"></i>';
    btn.title = theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';
  }
  if (typeof refreshMinimap === 'function') refreshMinimap();
}

function toggleTheme() {
  applyTheme(APP_SETTINGS.theme === 'dark' ? 'light' : 'dark');
}

// ---------- Local Image File Handling (Drop / Paste / Upload) ----------
function handleImageFile(file, clientPos = null) {
  if (!file || !isImage(file)) return;
  const reader = new FileReader();
  reader.onload = function (ev) {
    const dataUrl = ev.target.result;
    // Compress huge images gently so boards remain fast
    const img = new Image();
    img.onload = function () {
      const maxDim = 1400;
      let w = img.width;
      let h = img.height;
      let finalUrl = dataUrl;
      if (w > maxDim || h > maxDim) {
        const ratio = Math.min(maxDim / w, maxDim / h);
        w = Math.round(w * ratio);
        h = Math.round(h * ratio);
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        finalUrl = c.toDataURL('image/webp', 0.85);
      }
      const pos = clientPos || getViewportCenterClientPos();
      const worldPos = _View.clientToPos(pos);
      applyAction({
        type: 'A',
        nodes: [{
          x: worldPos[0],
          y: worldPos[1],
          fontSize: Math.max(16, 28 / _View.state.S),
          text: `<img src="${finalUrl}" alt="${escapeHTML(file.name)}">`,
          size: [w, h],
          updatedAt: Date.now()
        }]
      });
      toast('Image added to canvas.');
    };
    img.src = dataUrl;
  };
  reader.readAsDataURL(file);
}

// ---------- Landmarks Sidebar (Live Frames & Notes) ----------
function refreshLandmarks() {
  const list = _('#np-landmarks-list');
  if (!list) return;
  list.innerHTML = '';
  const frames = _NODES.filter(n => !n.deleted && n.kind === 'frame');
  if (frames.length === 0) {
    const li = _ce('li', 'className', 'np-landmark-empty', 'textContent', 'No section frames yet');
    list.appendChild(li);
    return;
  }
  frames.forEach(f => {
    const li = document.createElement('li');
    const a = _ce('a'
      , 'href', '#'
      , 'className', 'link-dark rounded np-landmark-link'
      , 'onclick', function (e) {
        e.preventDefault();
        setViewMode('canvas');
        gotoNode(f);
      }
    );
    a.innerHTML = '<i class="bi-bounding-box me-2"></i>' + escapeHTML(f.text || 'Frame');
    li.appendChild(a);
    list.appendChild(li);
  });
}

// ---------- Save Status Indicator ----------
function updateSaveIndicator(state) {
  const el = _('#np-save-status');
  if (!el) return;
  if (state === 'saving') {
    el.textContent = 'Saving...';
    el.className = 'np-save-badge saving';
  } else {
    el.textContent = 'Saved';
    el.className = 'np-save-badge saved';
  }
}

// ---------- Touch / Mobile Pinch-Zoom & Pan ----------
function initTouchGestures() {
  const target = _('#node_container');
  if (!target) return;
  let touchMode = null; // 'pan' | 'pinch' | 'drag'
  let lastTouch = null;
  let lastDist = 0;
  let lastTapTime = 0;

  function getDist(t1, t2) {
    return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
  }
  function getMid(t1, t2) {
    const r = getContainerRect();
    return [(t1.clientX + t2.clientX) / 2 - r.left, (t1.clientY + t2.clientY) / 2 - r.top];
  }

  target.addEventListener('touchstart', function (e) {
    if (_ContentEditing.textarea) return;
    if (e.touches.length === 2) {
      touchMode = 'pinch';
      lastDist = getDist(e.touches[0], e.touches[1]);
      lastTouch = getMid(e.touches[0], e.touches[1]);
      e.preventDefault();
    } else if (e.touches.length === 1) {
      const t = e.touches[0];
      const hitNode = e.target.closest ? e.target.closest('.node') : null;
      const nowT = Date.now();
      if (hitNode && nowT - lastTapTime < 300) {
        onNodeDblClick(hitNode);
        lastTapTime = 0;
        e.preventDefault();
        return;
      }
      lastTapTime = nowT;
      if (!hitNode) {
        touchMode = 'pan';
        lastTouch = [t.clientX, t.clientY];
      } else {
        touchMode = null;
      }
    }
  }, { passive: false });

  target.addEventListener('touchmove', function (e) {
    if (_ContentEditing.textarea) return;
    if (touchMode === 'pinch' && e.touches.length === 2) {
      e.preventDefault();
      const dist = getDist(e.touches[0], e.touches[1]);
      const mid = getMid(e.touches[0], e.touches[1]);
      if (lastDist > 0) {
        const factor = dist / lastDist;
        _View.changeZoom(factor, mid, false);
      }
      if (lastTouch) {
        _View.panByClientDelta(mid[0] - lastTouch[0], mid[1] - lastTouch[1]);
      }
      lastDist = dist;
      lastTouch = mid;
    } else if (touchMode === 'pan' && e.touches.length === 1 && lastTouch) {
      e.preventDefault();
      const t = e.touches[0];
      _View.panByClientDelta(t.clientX - lastTouch[0], t.clientY - lastTouch[1]);
      lastTouch = [t.clientX, t.clientY];
    }
  }, { passive: false });

  target.addEventListener('touchend', function () {
    touchMode = null;
    lastTouch = null;
    lastDist = 0;
  });
}
