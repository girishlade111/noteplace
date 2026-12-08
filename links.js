// Node connectors / arrows for Noteplace
let _LINKS = [];

const _LinkUI = {
  connectMode: false,
  sourceNodeId: null,
  selectedLinkId: null
};

function newLinkID() {
  return 'l_' + Math.random().toString(36).slice(2, 9);
}

function toggleConnectMode(forceState = null) {
  _LinkUI.connectMode = forceState !== null ? Boolean(forceState) : !_LinkUI.connectMode;
  if (!_LinkUI.connectMode) {
    _LinkUI.sourceNodeId = null;
    clearLinkSourceHighlight();
  }
  const btn = _('#btnConnectMode');
  if (btn) {
    btn.classList.toggle('active', _LinkUI.connectMode);
    btn.classList.toggle('btn-primary', _LinkUI.connectMode);
    btn.classList.toggle('btn-outline-secondary', !_LinkUI.connectMode);
  }
  if (_('#container')) {
    _('#container').classList.toggle('np-connect-mode', _LinkUI.connectMode);
  }
  if (_LinkUI.connectMode) {
    toast('Connect mode: click source note, then click target note (Esc to cancel).');
  }
}

function startLinkFromNode(nodeId) {
  toggleConnectMode(true);
  _LinkUI.sourceNodeId = nodeId;
  clearLinkSourceHighlight();
  const n = idNode(nodeId);
  if (n && n.dom) n.dom.classList.add('np-link-source');
  toast('Select target note to connect...');
}

function clearLinkSourceHighlight() {
  document.querySelectorAll('.np-link-source').forEach(el => el.classList.remove('np-link-source'));
}

function handleConnectClick(node) {
  if (!_LinkUI.connectMode || !node) return false;
  if (!_LinkUI.sourceNodeId) {
    _LinkUI.sourceNodeId = node.id;
    clearLinkSourceHighlight();
    if (node.dom) node.dom.classList.add('np-link-source');
    return true;
  }
  if (_LinkUI.sourceNodeId === node.id) {
    _LinkUI.sourceNodeId = null;
    clearLinkSourceHighlight();
    return true;
  }
  addLink(_LinkUI.sourceNodeId, node.id);
  _LinkUI.sourceNodeId = null;
  clearLinkSourceHighlight();
  toggleConnectMode(false);
  return true;
}

function addLink(fromId, toId, label = '', color = '#3b82f6') {
  const exists = _LINKS.some(l => l.from === fromId && l.to === toId);
  if (exists) {
    toast('Notes are already connected.');
    return null;
  }
  const link = {
    id: newLinkID(),
    from: fromId,
    to: toId,
    label: label || '',
    color: color || '#3b82f6'
  };
  _LINKS.push(link);
  renderLinks();
  _localStorage.save('links');
  toast('Notes connected.');
  return link;
}

function deleteLink(linkId) {
  _LINKS = _LINKS.filter(l => l.id !== linkId);
  if (_LinkUI.selectedLinkId === linkId) _LinkUI.selectedLinkId = null;
  renderLinks();
  _localStorage.save('links');
}

function getNodeClientRectInContainer(node) {
  if (!node || node.deleted) return null;
  const pos = _View.posToClient(node.x, node.y);
  let w = 160;
  let h = 48;
  if (node.kind === 'frame') {
    w = (node.w || 420) * _View.state.S;
    h = (node.h || 280) * _View.state.S;
  } else if (node.dom && node.dom.style.display !== 'none' && node.dom.offsetWidth > 0) {
    w = node.dom.offsetWidth;
    h = node.dom.offsetHeight;
  } else if (node.xMax !== undefined && node.yMax !== undefined) {
    w = Math.max(40, (node.xMax - node.x) * _View.state.S);
    h = Math.max(24, (node.yMax - node.y) * _View.state.S);
  }
  return {
    left: pos[0],
    top: pos[1],
    width: w,
    height: h,
    cx: pos[0] + w / 2,
    cy: pos[1] + h / 2
  };
}

function getAnchorPoints(r1, r2) {
  const dx = r2.cx - r1.cx;
  const dy = r2.cy - r1.cy;
  if (Math.abs(dx) >= Math.abs(dy)) {
    // Horizontal dominant
    if (dx >= 0) {
      return {
        x1: r1.left + r1.width,
        y1: r1.cy,
        x2: r2.left,
        y2: r2.cy,
        dir: 'h'
      };
    } else {
      return {
        x1: r1.left,
        y1: r1.cy,
        x2: r2.left + r2.width,
        y2: r2.cy,
        dir: 'h'
      };
    }
  } else {
    // Vertical dominant
    if (dy >= 0) {
      return {
        x1: r1.cx,
        y1: r1.top + r1.height,
        x2: r2.cx,
        y2: r2.top,
        dir: 'v'
      };
    } else {
      return {
        x1: r1.cx,
        y1: r1.top,
        x2: r2.cx,
        y2: r2.top + r2.height,
        dir: 'v'
      };
    }
  }
}

function renderLinks() {
  const svg = _('#links-layer');
  if (!svg) return;
  const ns = 'http://www.w3.org/2000/svg';
  svg.innerHTML = '';

  const defs = document.createElementNS(ns, 'defs');
  const colors = new Set(['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#64748b']);
  _LINKS.forEach(l => colors.add(l.color || '#3b82f6'));

  colors.forEach(c => {
    const marker = document.createElementNS(ns, 'marker');
    const safeId = 'np-arrow-' + c.replace(/[^a-zA-Z0-9]/g, '');
    marker.setAttribute('id', safeId);
    marker.setAttribute('viewBox', '0 0 10 10');
    marker.setAttribute('refX', '8');
    marker.setAttribute('refY', '5');
    marker.setAttribute('markerWidth', '6');
    marker.setAttribute('markerHeight', '6');
    marker.setAttribute('orient', 'auto-start-reverse');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M 0 1.5 L 8.5 5 L 0 8.5 z');
    path.setAttribute('fill', c);
    marker.appendChild(path);
    defs.appendChild(marker);
  });
  svg.appendChild(defs);

  _LINKS.forEach(link => {
    const n1 = idNode(link.from);
    const n2 = idNode(link.to);
    if (!n1 || !n2 || n1.deleted || n2.deleted) return;

    const r1 = getNodeClientRectInContainer(n1);
    const r2 = getNodeClientRectInContainer(n2);
    if (!r1 || !r2) return;

    const a = getAnchorPoints(r1, r2);
    const dist = Math.hypot(a.x2 - a.x1, a.y2 - a.y1);
    const curve = Math.min(120, Math.max(32, dist * 0.4));

    let dStr;
    if (a.dir === 'h') {
      const sign = a.x2 >= a.x1 ? 1 : -1;
      dStr = `M ${a.x1} ${a.y1} C ${a.x1 + curve * sign} ${a.y1}, ${a.x2 - curve * sign} ${a.y2}, ${a.x2} ${a.y2}`;
    } else {
      const sign = a.y2 >= a.y1 ? 1 : -1;
      dStr = `M ${a.x1} ${a.y1} C ${a.x1} ${a.y1 + curve * sign}, ${a.x2} ${a.y2 - curve * sign}, ${a.x2} ${a.y2}`;
    }

    const color = link.color || '#3b82f6';
    const markerId = 'np-arrow-' + color.replace(/[^a-zA-Z0-9]/g, '');

    const g = document.createElementNS(ns, 'g');
    g.setAttribute('class', 'np-link-group' + (_LinkUI.selectedLinkId === link.id ? ' selected' : ''));

    // Wide invisible hit area
    const hitPath = document.createElementNS(ns, 'path');
    hitPath.setAttribute('d', dStr);
    hitPath.setAttribute('stroke', 'transparent');
    hitPath.setAttribute('stroke-width', '14');
    hitPath.setAttribute('fill', 'none');
    hitPath.style.pointerEvents = 'stroke';
    hitPath.style.cursor = 'pointer';

    const visPath = document.createElementNS(ns, 'path');
    visPath.setAttribute('d', dStr);
    visPath.setAttribute('stroke', color);
    visPath.setAttribute('stroke-width', _LinkUI.selectedLinkId === link.id ? '3' : '2');
    visPath.setAttribute('fill', 'none');
    visPath.setAttribute('marker-end', `url(#${markerId})`);
    visPath.style.pointerEvents = 'none';

    const onLinkClick = function (e) {
      e.stopPropagation();
      _LinkUI.selectedLinkId = link.id;
      renderLinks();
      showLinkPopover(link, (a.x1 + a.x2) / 2, (a.y1 + a.y2) / 2);
    };
    hitPath.addEventListener('mousedown', (e) => e.stopPropagation());
    hitPath.addEventListener('click', onLinkClick);

    g.appendChild(hitPath);
    g.appendChild(visPath);

    if (link.label) {
      const mx = (a.x1 + a.x2) / 2;
      const my = (a.y1 + a.y2) / 2;
      const fo = document.createElementNS(ns, 'foreignObject');
      fo.setAttribute('x', mx - 60);
      fo.setAttribute('y', my - 14);
      fo.setAttribute('width', '120');
      fo.setAttribute('height', '28');
      fo.style.overflow = 'visible';
      fo.style.pointerEvents = 'none';

      const pill = document.createElement('div');
      pill.className = 'np-link-label';
      pill.textContent = link.label;
      fo.appendChild(pill);
      g.appendChild(fo);
    }

    svg.appendChild(g);
  });
}

function showLinkPopover(link, x, y) {
  let pop = _('#np-link-popover');
  if (!pop) return;
  pop.style.display = 'flex';
  pop.style.left = Math.max(12, Math.min(width - 260, x - 110)) + 'px';
  pop.style.top = Math.max(12, Math.min(height - 90, y - 48)) + 'px';
  const input = _('#np-link-label-input');
  input.value = link.label || '';
  input.oninput = function () {
    link.label = this.value;
    renderLinks();
    _localStorage.save('links');
  };
  _('#np-link-delete-btn').onclick = function (e) {
    e.stopPropagation();
    deleteLink(link.id);
    hideLinkPopover();
  };
  _('#np-link-close-btn').onclick = function (e) {
    e.stopPropagation();
    hideLinkPopover();
  };
}

function hideLinkPopover() {
  const pop = _('#np-link-popover');
  if (pop) pop.style.display = 'none';
  if (_LinkUI.selectedLinkId) {
    _LinkUI.selectedLinkId = null;
    renderLinks();
  }
}
