let _NODES = [];
let _DOMId2node = new Map();
let _DOMId2nodej = new Map();
let _NODEId2node = new Map();

function gen_DOMId2nodej() {
  _DOMId2node = new Map();
  _DOMId2nodej = new Map();
  _NODEId2node = new Map();

  for (let j = 0; j < _NODES.length; j++) {
    if (_NODES[j].dom) {
      _DOMId2node.set(_NODES[j].dom.id, _NODES[j]);
      _DOMId2nodej.set(_NODES[j].dom.id, j);
    }
    _NODEId2node.set(_NODES[j].id, _NODES[j]);
  }
}

function stripNode(d) {
  const out = {
    id: ('id' in d) ? d.id + '' : newNodeID(),
    x: 1 * d.x,
    y: 1 * d.y,
    fontSize: 1 * (d.fontSize || 16),
    text: d.text !== undefined ? String(d.text) : '',
    rotate: 'rotate' in d ? 1 * d.rotate : 0,
    deleted: 'deleted' in d ? Boolean(d.deleted) : false,
    style: 'style' in d && d.style ? delete_defaults(d.style, default_node_style) : undefined
  };
  if (d.kind) out.kind = d.kind;
  if (d.w !== undefined && d.w !== null) out.w = 1 * d.w;
  if (d.h !== undefined && d.h !== null) out.h = 1 * d.h;
  if (d.updatedAt) out.updatedAt = d.updatedAt;
  return out;
}

function isNode(obj) {
  return obj && typeof obj === 'object' && 'x' in obj;
}

function idNode(id) {
  return _NODEId2node.get(id);
}

function domNode(dom) {
  if (!dom) return undefined;
  return _DOMId2node.get(typeof dom === 'string' ? dom : dom.id);
}

function newNodeID(id = null) {
  return newID(id || 'n', idNode);
}

function pushNodeNDom(node, tdom) {
  _NODES.push(node);
  _NODEId2node.set(node.id, node);
  _DOMId2node.set(tdom.id, node);
  _DOMId2nodej.set(tdom.id, _NODES.length - 1);
}

function deleteNode(d) {
  if (isDom(d)) {
    d = domNode(d);
  }
  if (!d) return;
  gen_DOMId2nodej();
  const idx = _DOMId2nodej.get(d.dom.id);
  if (idx !== undefined) {
    _NODES.splice(idx, 1);
  }
  _DOMId2node.delete(d.dom.id);
  _NODEId2node.delete(d.id);
  if (d.dom && d.dom.parentNode === node_container) {
    node_container.removeChild(d.dom);
  }
  _localStorage.removeNode(d);
  if (typeof renderLinks === 'function') renderLinks();
}

function extractTagsFromText(text) {
  if (!text) return [];
  // Strip code blocks so # in code doesn't pollute tags
  const cleaned = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
  const matches = cleaned.match(/(?:^|\s)(#[a-zA-Z0-9_-]{1,32})/g);
  if (!matches) return [];
  const seen = new Set();
  matches.forEach(m => {
    const tag = m.trim().toLowerCase();
    seen.add(tag);
  });
  return Array.from(seen);
}

function getAllTags() {
  const counts = new Map();
  _NODES.forEach(n => {
    if (n.deleted || n.is_svg || n.is_img) return;
    extractTagsFromText(n.text).forEach(tag => {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    });
  });
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
}

function toggleTaskAtIndex(node, taskIdx, checked) {
  const lines = (node.text || '').split('\n');
  let cur = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*(?:[-*+]\s+)?)\[([ xX])\](\s+.*)$/);
    if (m) {
      if (cur === taskIdx) {
        lines[i] = m[1] + '[' + (checked ? 'x' : ' ') + ']' + m[3];
        const newText = lines.join('\n');
        applyAction({
          type: 'E',
          node_ids: [node.id],
          oldValues: [{ text: node.text }],
          newValues: [{ text: newText, updatedAt: Date.now() }]
        });
        return;
      }
      cur++;
    }
  }
}

function newNode(node, doRedraw = true, addToNodes = true) {
  let tdom;
  if ('className' in node) {
    tdom = node;
    node = domNode(tdom);
  } else {
    fillMissingNodeFields(node);

    tdom = _ce('div'
      , 'id', 'node_' + node.id
      , 'className', 'node ui-rotatable'
      , 'onclick', onNodeClick
      , 'ondblclick', onNodeDblClick
      , 'onmousedown', onNodeMouseDown
      , 'style.display', 'none'
    );

    if (addToNodes) {
      pushNodeNDom(node, tdom);
    }
  }
  tdom.innerHTML = '';
  tdom.classList.remove('svg', 'img', 'np-card', 'np-frame');

  const tcontent = _ce('div'
    , 'className', 'np-n-c'
    , 'innerHTML', getHTML(node)
  );

  if (node.kind === 'frame') {
    tdom.classList.add('np-frame');
    node.is_svg = false;
    node.is_img = false;
    if (!node.w) node.w = 420;
    if (!node.h) node.h = 280;
    const headerBar = _ce('div', 'className', 'np-frame-header');
    headerBar.textContent = node.text || 'Untitled Frame';
    tcontent.innerHTML = '';
    tcontent.appendChild(headerBar);
  } else if (node.is_svg) {
    tdom.classList.add('svg');
    node.svg_dom = tcontent.getElementsByTagName('svg')[0];
    if (node.svg_dom) {
      node.path_dom = node.svg_dom.getElementsByTagName('path')[0];
      if (node.path_dom) {
        node.path_dom.setAttribute('stroke', node.style.color);
        node.path_dom.setAttribute('strokeWidth', node.style.strokeWidth);
        node.path_dom.setAttribute('fill', node.style.fill);
        node.path_dom.onmousedown = function () { onNodeMouseDown.path_ok = true; };
        node.path_dom.ondblclick = function () { onNodeDblClick.path_ok = true; };
        node.path_dom.onclick = function () { onNodeClick.path_ok = true; };
      }
    }
  } else if (node.is_img) {
    tdom.classList.add('img');
    node.img_dom = tcontent.getElementsByTagName('img')[0];
    if (node.img_dom) {
      node.img_dom.addEventListener('load', function () {
        node.size = [node.img_dom.naturalWidth || node.img_dom.width || 240, node.img_dom.naturalHeight || node.img_dom.height || 180];
        updateNode(node);
        if (typeof renderLinks === 'function') renderLinks();
      });
    }
  } else {
    tdom.classList.add('np-card');
  }

  // Tooltip (shown when selected)
  const tt = _ce('div', 'className', 'position-absolute start-0 np-n-tooltip');

  if (!node.is_img && !node.is_svg) {
    // Card background swatches
    CARD_COLORS.forEach(swatch => {
      const sbtn = _ce('button'
        , 'type', 'button'
        , 'className', 'np-n-t-swatch'
        , 'title', 'Card color: ' + swatch.label
        , 'onclick', function (e) {
          e.stopPropagation();
          const newBg = swatch.id === 'default' ? 'transparent' : swatch.bg;
          const oldBg = node.style.backgroundColor || 'transparent';
          applyAction({
            type: 'E',
            node_ids: [node.id],
            oldValues: [{ 'style.backgroundColor': oldBg }],
            newValues: [{ 'style.backgroundColor': newBg }]
          });
        }
      );
      sbtn.style.backgroundColor = swatch.id === 'default' ? '#ffffff' : swatch.bg;
      if ((node.style.backgroundColor || 'transparent') === (swatch.id === 'default' ? 'transparent' : swatch.bg)) {
        sbtn.classList.add('active');
      }
      tt.appendChild(sbtn);
    });
  }

  if (node.is_img === false) {
    const tcolorselect = _ce('input'
      , 'type', 'color'
      , 'title', 'Text / stroke color'
      , 'value', node.style.color || '#1e293b'
      , 'oninput', function () {
        node.style.color = this.value;
        node.content_dom.style.color = this.value;
        if (node.is_svg && node.path_dom) {
          node.path_dom.setAttribute('stroke', this.value);
        }
      }
      , 'onchange', function () {
        applyAction({
          type: 'E',
          node_ids: [node.id],
          oldValues: [{ 'style.color': this.dataset.oldValue }],
          newValues: [{ 'style.color': this.value }]
        });
      }
    );
    tcolorselect.dataset.oldValue = node.style.color || '#1e293b';
    tt.appendChild(tcolorselect);
  }

  if (node.is_img === false && node.is_svg === false && node.kind !== 'frame') {
    if (tcontent.innerHTML.indexOf('<br') >= 0 || (node.text || '').indexOf('\n') >= 0) {
      ['left', 'center', 'right'].forEach((jta) => {
        const tbtn = _ce('button'
          , 'type', 'button'
          , 'className', 'np-n-t-btn np-n-t-ta' + (node.style.textAlign === jta ? ' np-n-t-ta-selected' : '')
          , 'innerHTML', '<i class="bi-text-' + jta + '"></i>'
          , 'title', 'Align ' + jta
          , 'onclick', function (e) {
            e.stopPropagation();
            applyAction({
              type: 'E',
              node_ids: [node.id],
              newValues: [{ 'style.textAlign': this.dataset.textAlign }]
            });
            node.content_dom.style.textAlign = this.dataset.textAlign;
          }
        );
        tbtn.dataset.textAlign = jta;
        tt.appendChild(tbtn);
      });
    }
  }

  const tplusbtn = _ce('button'
    , 'type', 'button'
    , 'className', 'np-n-t-btn plus-button'
    , 'onclick', function (e) { editFontSize(+1); e.stopPropagation(); }
    , 'title', 'Larger'
    , 'innerHTML', '<i class="bi bi-plus"></i>'
  );
  const tminusbtn = _ce('button'
    , 'type', 'button'
    , 'className', 'np-n-t-btn minus-button'
    , 'onclick', function (e) { editFontSize(-1); e.stopPropagation(); }
    , 'title', 'Smaller'
    , 'innerHTML', '<i class="bi bi-dash"></i>'
  );
  tt.appendChild(tplusbtn);
  tt.appendChild(tminusbtn);

  // Connect button
  const tConnectBtn = _ce('button'
    , 'type', 'button'
    , 'className', 'np-n-t-btn'
    , 'title', 'Connect to another note'
    , 'innerHTML', '<i class="bi-bezier2"></i>'
    , 'onclick', function (e) {
      e.stopPropagation();
      if (typeof startLinkFromNode === 'function') {
        startLinkFromNode(node.id);
      }
    }
  );
  tt.appendChild(tConnectBtn);

  // Duplicate button
  const tDupBtn = _ce('button'
    , 'type', 'button'
    , 'className', 'np-n-t-btn'
    , 'title', 'Duplicate'
    , 'innerHTML', '<i class="bi-files"></i>'
    , 'onclick', function (e) {
      e.stopPropagation();
      const dup = stripNode(node);
      delete dup.id;
      dup.x += 28;
      dup.y += 28;
      dup.updatedAt = Date.now();
      const h = applyAction({ type: 'A', nodes: [dup] });
      if (h && h.node_ids && h.node_ids.length) {
        selectNode(null);
        selectNode(idNode(h.node_ids[0]).dom);
      }
    }
  );
  tt.appendChild(tDupBtn);

  // Delete button
  const tDelBtn = _ce('button'
    , 'type', 'button'
    , 'className', 'np-n-t-btn np-n-t-btn-danger'
    , 'title', 'Delete'
    , 'innerHTML', '<i class="bi-trash"></i>'
    , 'onclick', function (e) {
      e.stopPropagation();
      applyAction({ type: 'D', node_ids: [node.id] });
      selectNode(null);
    }
  );
  tt.appendChild(tDelBtn);

  if (node.is_svg) {
    const tplusbtnLW = _ce('button'
      , 'type', 'button'
      , 'className', 'np-n-t-btn plus-button'
      , 'onclick', function (e) { changeStrokeWidth(+1); e.stopPropagation(); }
      , 'title', 'Thicker stroke'
      , 'innerHTML', '<i class="bi-border-width"></i>'
    );
    const tminusbtnLW = _ce('button'
      , 'type', 'button'
      , 'className', 'np-n-t-btn minus-button'
      , 'onclick', function (e) { changeStrokeWidth(-1); e.stopPropagation(); }
      , 'title', 'Thinner stroke'
      , 'innerHTML', '<i class="bi-dash-lg"></i>'
    );
    tt.appendChild(tplusbtnLW);
    tt.appendChild(tminusbtnLW);

    const tbutton = _ce('button', 'type', 'button', 'className', 'np-n-t-btn');
    const tlabel = _ce('label'
      , 'innerHTML', node.style.fill === 'none' ? '<i class="bi-bucket"></i>' : '<i class="bi-bucket-fill"></i>'
      , 'ondblclick', function (e) {
        applyAction({
          type: 'E',
          node_ids: [node.id],
          oldValues: [{ 'style.fill': this.dataset.oldValue }],
          newValues: [{ 'style.fill': 'none' }]
        });
        e.stopPropagation();
      }
    );
    tlabel.setAttribute('for', 'inputfill_' + node.id);
    if (node.style.fill !== 'none') {
      tlabel.style.color = node.style.fill;
    }

    const tfillinput = _ce('input'
      , 'type', 'color'
      , 'value', node.style.fill === 'none' ? '#ffffff' : node.style.fill
      , 'id', 'inputfill_' + node.id
      , 'style', 'width:0px;height:0px;'
      , 'oninput', function () {
        tlabel.style.color = this.value;
        node.style.fill = this.value;
        if (node.path_dom) node.path_dom.setAttribute('fill', this.value);
        tlabel.innerHTML = '<i class="bi-bucket-fill"></i>';
      }
      , 'onchange', function () {
        applyAction({
          type: 'E',
          node_ids: [node.id],
          oldValues: [{ 'style.fill': this.dataset.oldValue }],
          newValues: [{ 'style.fill': this.value }]
        });
      }
    );
    tfillinput.dataset.oldValue = node.style.fill;
    tbutton.appendChild(tlabel);
    tbutton.appendChild(tfillinput);
    tt.appendChild(tbutton);
  }

  ['click', 'mousedown', 'mouseup', 'dblclick'].forEach(ev => {
    tt.addEventListener(ev, function (e) { e.stopPropagation(); });
  });

  tdom.appendChild(tt);

  for (const p of Object.keys(node.style)) {
    if (p === 'backgroundColor' && node.kind !== 'frame') {
      if (node.style.backgroundColor && node.style.backgroundColor !== 'transparent') {
        tdom.style.backgroundColor = node.style.backgroundColor;
        tdom.classList.add('np-card-tinted');
      } else {
        tdom.style.backgroundColor = '';
        tdom.classList.remove('np-card-tinted');
      }
      continue;
    }
    if (p === 'borderColor' && node.kind === 'frame') {
      tdom.style.borderColor = node.style.borderColor;
      continue;
    }
    if (p === 'backgroundColor' && node.kind === 'frame') {
      tdom.style.backgroundColor = node.style.backgroundColor;
      continue;
    }
    tcontent.style[p] = node.style[p];
  }

  tdom.appendChild(tcontent);

  node.dom = tdom;
  node.content_dom = tcontent;

  if (!('className' in node) && tdom.parentNode !== node_container) {
    node_container.appendChild(tdom);
  }

  // Interactive links inside note
  tdom.getElementsByTagName('a').forEach((elt) => {
    if (elt.getAttribute('href')) {
      const href = elt.getAttribute('href');
      if (!href.startsWith('?')) {
        elt.setAttribute('target', '_blank');
        elt.setAttribute('rel', 'noopener noreferrer');
      }
      elt.onclick = (e) => {
        e.stopPropagation();
      };
      elt.onmousedown = (e) => {
        e.stopPropagation();
      };
    }
  });

  // Interactive checkboxes inside note
  tdom.querySelectorAll('.np-task-cb').forEach((cb) => {
    cb.addEventListener('mousedown', (e) => e.stopPropagation());
    cb.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = parseInt(cb.dataset.taskIndex, 10);
      toggleTaskAtIndex(node, idx, cb.checked);
    });
  });

  // Interactive code copy buttons
  tdom.querySelectorAll('.np-code-copy-btn').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pre = btn.closest('pre');
      const code = pre ? pre.querySelector('code') : null;
      const txt = code ? code.innerText : '';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt);
      } else {
        copyToClipboard(txt);
      }
      btn.innerHTML = '<i class="bi-check2"></i>';
      setTimeout(() => { btn.innerHTML = '<i class="bi-clipboard"></i>'; }, 1200);
    });
  });

  // Interactive #tag pills
  tdom.querySelectorAll('.np-tag').forEach((tagEl) => {
    tagEl.addEventListener('mousedown', (e) => e.stopPropagation());
    tagEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (typeof toggleTagFilter === 'function') {
        toggleTagFilter(tagEl.dataset.tag);
      }
    });
  });

  if (doRedraw) {
    redrawNode(node);
  } else {
    updateNode(node);
  }

  if (tdom.classList.contains('selected')) {
    try { $(tdom).rotatable('destroy'); } catch (e) {}
    setTimeout(function () { selectOneDOM(tdom); }, 1);
  }

  if (typeof refreshTagFilterBar === 'function') refreshTagFilterBar();
  if (typeof refreshMinimap === 'function') refreshMinimap();
  if (typeof refreshLandmarks === 'function') refreshLandmarks();

  return tdom;
}

function fillMissingNodeFields(node) {
  if ((!('id' in node)) || (node.id === undefined) || (idNode(node.id))) {
    node.id = newNodeID();
  }
  if (!('rotate' in node)) {
    node.rotate = 0;
  }
  if (!('x' in node)) {
    let mousePos = _Mouse ? _Mouse.pos : [width / 2, height / 2];
    if ('mousePos' in node) {
      mousePos = node.mousePos;
    }
    const mouseXY = _View.clientToPos(mousePos);
    node.x = mouseXY[0];
    node.y = mouseXY[1];
  }
  if (!('fontSize' in node)) {
    node.fontSize = Math.max(12, Math.min(24, 16 / _View.state.S));
  }
  if (!('updatedAt' in node)) {
    node.updatedAt = Date.now();
  }
  if ((!Object.prototype.hasOwnProperty.call(node, 'style')) || (node.style === undefined)) {
    node.style = Object.assign({}, default_node_style);
  } else {
    node.style = Object.assign({}, default_node_style, node.style);
  }
}
