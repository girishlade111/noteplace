// Multi-board workspaces and Markdown / PNG / PDF export for Noteplace
const _Boards = {
  list: [],

  init: async function () {
    _Boards.list = await _NP_DB.migrateFromLegacyLocalStorageIfNeeded();
    const active = _Boards.list.find(b => b.id === _NP_DB.currentBoardId) || _Boards.list[0];
    if (active) {
      _NP_DB.currentBoardId = active.id;
      localStorage.setItem('noteplace.activeBoardId', active.id);
      loadFromG(active.data);
      // Only honor URL params if present on first load
      if (window.location.search) {
        _View.gotoURL(window.location.search, false, true);
      }
    }
    _Boards.renderUI();
  },

  refreshList: async function () {
    _Boards.list = await _NP_DB.getAllBoards();
    _Boards.renderUI();
  },

  renderUI: function () {
    const active = _Boards.list.find(b => b.id === _NP_DB.currentBoardId);
    const labelEl = _('#current-board-name');
    if (labelEl) {
      labelEl.textContent = active ? active.name : 'Main Workspace';
    }

    const menu = _('#board-dropdown-list');
    const sideList = _('#sidebar-boards-list');
    if (menu) menu.innerHTML = '';
    if (sideList) sideList.innerHTML = '';

    const sorted = _Boards.list.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    sorted.forEach(b => {
      const isActive = b.id === _NP_DB.currentBoardId;
      if (menu) {
        const item = _ce('button'
          , 'type', 'button'
          , 'className', 'dropdown-item d-flex align-items-center justify-content-between' + (isActive ? ' active' : '')
          , 'onclick', function () { _Boards.switchTo(b.id); }
        );
        const span = document.createElement('span');
        span.textContent = b.name;
        item.appendChild(span);
        if (isActive) {
          const ic = document.createElement('i');
          ic.className = 'bi-check2 ms-2';
          item.appendChild(ic);
        }
        menu.appendChild(item);
      }

      if (sideList) {
        const row = _ce('li', 'className', 'np-board-item d-flex align-items-center justify-content-between');
        const btn = _ce('button'
          , 'type', 'button'
          , 'className', 'btn btn-sm text-start flex-grow-1 np-board-select-btn' + (isActive ? ' active' : '')
          , 'onclick', function () { _Boards.switchTo(b.id); }
        );
        btn.innerHTML = '<i class="bi-kanban me-2"></i>';
        const nm = document.createElement('span');
        nm.textContent = b.name;
        btn.appendChild(nm);
        row.appendChild(btn);

        const ren = _ce('button'
          , 'type', 'button'
          , 'className', 'btn btn-sm np-icon-btn'
          , 'title', 'Rename board'
          , 'innerHTML', '<i class="bi-pencil"></i>'
          , 'onclick', function (e) {
            e.stopPropagation();
            _Boards.promptRename(b.id);
          }
        );
        row.appendChild(ren);

        if (_Boards.list.length > 1) {
          const del = _ce('button'
            , 'type', 'button'
            , 'className', 'btn btn-sm np-icon-btn text-danger'
            , 'title', 'Delete board'
            , 'innerHTML', '<i class="bi-trash"></i>'
            , 'onclick', function (e) {
              e.stopPropagation();
              _Boards.confirmDelete(b.id);
            }
          );
          row.appendChild(del);
        }
        sideList.appendChild(row);
      }
    });
  },

  switchTo: async function (boardId) {
    if (boardId === _NP_DB.currentBoardId) return;
    await _NP_DB.saveCurrentBoardNow();
    const target = await _NP_DB.getBoard(boardId);
    if (!target) return;
    _NP_DB.currentBoardId = target.id;
    localStorage.setItem('noteplace.activeBoardId', target.id);
    loadFromG(target.data);
    _localStorage.save();
    await _Boards.refreshList();
    toast('Switched to "' + target.name + '"');
  },

  createNew: async function (name = null) {
    let boardName = name;
    if (!boardName) {
      boardName = 'Board ' + (_Boards.list.length + 1);
    }
    await _NP_DB.saveCurrentBoardNow();
    const id = 'b_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
    const newBoard = {
      id: id,
      name: boardName,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      data: {
        T: [0, 0],
        S: 1,
        nodes: [],
        places: stripPlace(_PLACES_default),
        links: [],
        history: [],
        history_current_id: null
      }
    };
    await _NP_DB.putBoard(newBoard);
    _NP_DB.currentBoardId = id;
    localStorage.setItem('noteplace.activeBoardId', id);
    loadFromG(newBoard.data);
    await _Boards.refreshList();
    toast('Created board "' + boardName + '"');
  },

  promptCreate: function () {
    showPromptModal('New Board', 'Board name:', 'Project Notes', function (val) {
      if (val && val.trim()) {
        _Boards.createNew(val.trim());
      }
    });
  },

  promptRename: function (boardId) {
    const b = _Boards.list.find(x => x.id === boardId);
    if (!b) return;
    showPromptModal('Rename Board', 'New board name:', b.name, async function (val) {
      if (val && val.trim()) {
        b.name = val.trim();
        b.updatedAt = Date.now();
        await _NP_DB.putBoard(b);
        await _Boards.refreshList();
        toast('Board renamed.');
      }
    });
  },

  confirmDelete: function (boardId) {
    if (_Boards.list.length <= 1) {
      toast('Cannot delete the only board.');
      return;
    }
    const b = _Boards.list.find(x => x.id === boardId);
    if (!b) return;
    showModalYesNo('Delete Board?', 'Delete board <b>' + escapeHTML(b.name) + '</b> permanently?', async function () {
      await _NP_DB.deleteBoard(boardId);
      const remaining = await _NP_DB.getAllBoards();
      if (_NP_DB.currentBoardId === boardId && remaining.length > 0) {
        _NP_DB.currentBoardId = remaining[0].id;
        localStorage.setItem('noteplace.activeBoardId', remaining[0].id);
        loadFromG(remaining[0].data);
      }
      await _Boards.refreshList();
      toast('Board deleted.');
    });
  }
};

function getCurrentBoardName() {
  const active = _Boards.list.find(b => b.id === _NP_DB.currentBoardId);
  return active ? active.name : 'Noteplace';
}

function exportBoardAsMarkdown() {
  const active = _NODES.filter(n => !n.deleted);
  const frames = active.filter(n => n.kind === 'frame');
  const notes = active.filter(n => n.kind !== 'frame' && !n.is_svg);
  const usedIds = new Set();

  let out = '# ' + getCurrentBoardName() + '\n\n';
  frames.forEach(f => {
    const fw = f.w || 420;
    const fh = f.h || 280;
    out += '## ' + (f.text || 'Frame') + '\n\n';
    notes.forEach(n => {
      if (n.x >= f.x && n.x <= f.x + fw && n.y >= f.y && n.y <= f.y + fh) {
        usedIds.add(n.id);
        out += n.text + '\n\n---\n\n';
      }
    });
  });

  const ungrouped = notes.filter(n => !usedIds.has(n.id));
  if (ungrouped.length > 0) {
    if (frames.length > 0) out += '## Other Notes\n\n';
    ungrouped.forEach(n => {
      out += n.text + '\n\n---\n\n';
    });
  }

  const fname = getCurrentBoardName().replace(/[^a-zA-Z0-9_-]+/g, '_') + '.md';
  download(fname, out);
  toast('Exported Markdown: ' + fname);
}

function exportBoardAsPNG() {
  const active = _NODES.filter(n => !n.deleted);
  if (active.length === 0) {
    toast('Nothing to export.');
    return;
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  active.forEach(n => {
    if (!('xMax' in n)) calcBox(n);
    const w = n.kind === 'frame' ? (n.w || 420) : Math.max((n.xMax || n.x + 220) - n.x, 220);
    const h = n.kind === 'frame' ? (n.h || 280) : Math.max((n.yMax || n.y + 80) - n.y, 60);
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + w > maxX) maxX = n.x + w;
    if (n.y + h > maxY) maxY = n.y + h;
  });

  const pad = 60;
  const boxW = Math.max(400, maxX - minX + pad * 2);
  const boxH = Math.max(300, maxY - minY + pad * 2);
  const scale = Math.min(2, Math.max(0.5, 2400 / Math.max(boxW, boxH)));

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(boxW * scale);
  canvas.height = Math.round(boxH * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  const isDark = APP_SETTINGS.theme === 'dark';
  ctx.fillStyle = isDark ? '#0f172a' : '#f8fafc';
  ctx.fillRect(0, 0, boxW, boxH);

  const ox = -minX + pad;
  const oy = -minY + pad;

  // Draw frames first
  active.filter(n => n.kind === 'frame').forEach(f => {
    const fw = f.w || 420;
    const fh = f.h || 280;
    ctx.save();
    ctx.fillStyle = (f.style && f.style.backgroundColor && f.style.backgroundColor !== 'transparent')
      ? f.style.backgroundColor
      : (isDark ? 'rgba(59,130,246,0.12)' : 'rgba(59,130,246,0.06)');
    ctx.strokeStyle = (f.style && f.style.borderColor) || '#3b82f6';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    roundRectPath(ctx, f.x + ox, f.y + oy, fw, fh, 12);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = (f.style && f.style.color) || (isDark ? '#93c5fd' : '#1e3a8a');
    ctx.font = '600 15px sans-serif';
    ctx.fillText(f.text || 'Frame', f.x + ox + 14, f.y + oy + 24);
    ctx.restore();
  });

  // Draw connectors
  if (typeof _LINKS !== 'undefined') {
    _LINKS.forEach(l => {
      const n1 = idNode(l.from);
      const n2 = idNode(l.to);
      if (!n1 || !n2 || n1.deleted || n2.deleted) return;
      const x1 = n1.x + ox + 100;
      const y1 = n1.y + oy + 30;
      const x2 = n2.x + ox + 100;
      const y2 = n2.y + oy + 30;
      ctx.save();
      ctx.strokeStyle = l.color || '#3b82f6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    });
  }

  // Draw cards
  active.filter(n => n.kind !== 'frame' && !n.is_svg).forEach(n => {
    const x = n.x + ox;
    const y = n.y + oy;
    const fs = Math.max(11, Math.min(36, n.fontSize || 16));
    const lines = (n.text || '').split('\n');
    const cardW = Math.min(360, Math.max(180, Math.max(...lines.map(l => l.length)) * fs * 0.56 + 28));
    const cardH = Math.max(48, lines.length * fs * 1.4 + 24);

    ctx.save();
    if (n.is_img && n.img_dom && n.img_dom.complete) {
      const ih = 5 * (n.fontSize || 16);
      const iw = n.size ? ih * n.size[0] / n.size[1] : ih * 1.3;
      try {
        ctx.drawImage(n.img_dom, x, y, iw, ih);
      } catch (err) {
        // cross-origin images cannot be drawn to tainted canvas
        ctx.fillStyle = isDark ? '#1e293b' : '#ffffff';
        roundRectPath(ctx, x, y, iw, ih, 8);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    const bg = (n.style && n.style.backgroundColor && n.style.backgroundColor !== 'transparent')
      ? n.style.backgroundColor
      : (isDark ? '#1e293b' : '#ffffff');
    ctx.fillStyle = bg;
    ctx.strokeStyle = isDark ? '#334155' : '#cbd5e1';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, x, y, cardW, cardH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = (n.style && n.style.color && bg !== '#1e293b') ? n.style.color : (isDark ? '#f1f5f9' : '#0f172a');
    ctx.font = fs + 'px sans-serif';
    lines.forEach((line, idx) => {
      ctx.fillText(line.slice(0, 54), x + 14, y + 16 + (idx + 0.85) * fs * 1.35);
    });
    ctx.restore();
  });

  canvas.toBlob(function (blob) {
    if (!blob) {
      toast('Could not export PNG (external cross-origin images may block canvas export).');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = getCurrentBoardName().replace(/[^a-zA-Z0-9_-]+/g, '_') + '.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast('Exported PNG image.');
  });
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function exportBoardAsPDF() {
  const printArea = _('#np-print-area');
  if (!printArea) {
    window.print();
    return;
  }
  const active = _NODES.filter(n => !n.deleted && n.kind !== 'frame' && !n.is_svg);
  const frames = _NODES.filter(n => !n.deleted && n.kind === 'frame');
  let html = '<h1>' + escapeHTML(getCurrentBoardName()) + '</h1>';
  const used = new Set();

  frames.forEach(f => {
    const fw = f.w || 420;
    const fh = f.h || 280;
    html += '<div class="np-print-section"><h2>' + escapeHTML(f.text || 'Frame') + '</h2>';
    active.forEach(n => {
      if (n.x >= f.x && n.x <= f.x + fw && n.y >= f.y && n.y <= f.y + fh) {
        used.add(n.id);
        html += '<div class="np-print-card">' + getHTML(n) + '</div>';
      }
    });
    html += '</div>';
  });

  const rest = active.filter(n => !used.has(n.id));
  if (rest.length) {
    html += '<div class="np-print-section">';
    if (frames.length) html += '<h2>Notes</h2>';
    rest.forEach(n => {
      html += '<div class="np-print-card">' + getHTML(n) + '</div>';
    });
    html += '</div>';
  }

  printArea.innerHTML = html;
  window.print();
}

function showPromptModal(title, label, defaultValue, onConfirm) {
  _('#npPromptModalTitle').textContent = title;
  _('#npPromptModalLabel').textContent = label;
  const input = _('#npPromptModalInput');
  input.value = defaultValue || '';
  const confirmBtn = _('#npPromptModalConfirm');
  const modalEl = _('#npPromptModal');
  const modal = bootstrap.Modal.getOrCreateInstance(modalEl);

  const submit = function () {
    const val = input.value;
    modal.hide();
    onConfirm(val);
  };
  confirmBtn.onclick = submit;
  input.onkeydown = function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  };
  modal.show();
  setTimeout(() => { input.focus(); input.select(); }, 180);
}
