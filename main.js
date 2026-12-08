let M = 0;

let _selected_DOM = [];

function getContainerRect() {
  const rect = container.getBoundingClientRect();
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width || window.innerWidth,
    height: rect.height || window.innerHeight
  };
}

function toContainerPos(clientX, clientY) {
  const r = getContainerRect();
  return [clientX - r.left, clientY - r.top];
}

let width = getContainerRect().width;
let height = getContainerRect().height;

let resizeWatchTimeout = null;
window.addEventListener('resize', function () {
  clearTimeout(resizeWatchTimeout);
  resizeWatchTimeout = setTimeout(function () {
    const r = getContainerRect();
    width = r.width;
    height = r.height;
    if (typeof renderLinks === 'function') renderLinks();
    if (typeof refreshMinimap === 'function') refreshMinimap();
  }, 120);
});

const _FreeHand = new FreeHand();

node_container.ondblclick = function (e) {
  if (e.target !== node_container) return;
  const cPos = toContainerPos(e.clientX, e.clientY);
  e.preventDefault();
  e.stopPropagation();
  createQuickNote(cPos, '');
};

function haveNodesSelection() {
  return _selected_DOM.length > 0;
}

function zoomInOut(inDegree, clientPos = null) {
  if (clientPos == null) {
    if (haveNodesSelection()) {
      const centerPos = calcCenterPos(_selected_DOM.map(domNode).filter(Boolean));
      clientPos = _View.posToClient(centerPos);
    } else {
      const r = getContainerRect();
      clientPos = [r.width / 2, r.height / 2];
    }
  }
  _View.changeZoom(Math.pow(zoomK, inDegree), clientPos, true);
}

function fitInBorders(x, minX, maxX) {
  return x > maxX ? maxX : (x < minX ? minX : x);
}

function onMouseWheel(e) {
  // Let sidebars, modals, command palette, and list view scroll naturally
  if (e.target.closest && e.target.closest('#sidebar-wrapper, #searchSideBar, #np-list-view, #np-cmd-overlay, .modal, .dropdown-menu, #collapsePallette')) {
    return;
  }
  // If user is typing inside a tall note textarea, let textarea scroll unless Ctrl/Cmd is held
  if (_ContentEditing.textarea && e.target === _ContentEditing.textarea && !(e.ctrlKey || e.metaKey)) {
    return;
  }

  e.preventDefault();
  e.stopPropagation();

  const cPos = toContainerPos(e.clientX, e.clientY);

  // Ctrl+Wheel / Trackpad Pinch always zooms smoothly; or discrete wheel when scrollMode === 'zoom'
  if (e.ctrlKey || e.metaKey || APP_SETTINGS.scrollMode === 'zoom') {
    const clampedDelta = Math.max(-120, Math.min(120, e.deltaY));
    const speed = e.ctrlKey ? 0.008 : 0.0022;
    const factor = Math.exp(-clampedDelta * speed);
    _View.changeZoom(factor, cPos, false);
  } else {
    // Two-finger trackpad / mouse wheel pans smoothly
    _View.panByClientDelta(-e.deltaX, -e.deltaY);
  }
}

_('#wrapper').addEventListener('wheel', onMouseWheel, { passive: false });

window.addEventListener('gesturestart', e => e.preventDefault());
window.addEventListener('gesturechange', e => e.preventDefault());
window.addEventListener('gestureend', e => e.preventDefault());

function setTransitionDur(s) {
  const dur = s > 0 ? s + 's' : '0s';
  $('.node').css('transition-duration', dur);
  $('#container img').css('transition-duration', dur);
  $('#container svg').css('transition-duration', dur);
}

const _Mouse = {
  is: {
    down: false,
    downContentEdit: false,
    downPath: false,
    dragging: false,
    dragSelecting: false,
    resizing: false,
    spaceDown: false
  },
  pos: [0, 0],
  clipboard: [],
  dragSelected: [],
  rotatingNode: null,
  pendingDragNode: null,
  pendingDragStart: [0, 0],
  down: {
    pos: [0, 0],
    T: [0, 0],
    node: null
  },
  drag: {
    start: [0, 0],
    pos: [0, 0],
    node: null,
    nodes: []
  }
};

function startDraggingNodes(leadNode, startClientX, startClientY) {
  _Mouse.drag.node = leadNode;
  _Mouse.drag.start = [startClientX, startClientY];

  let dragNodes = [leadNode];
  if (leadNode.dom && leadNode.dom.classList.contains('selected')) {
    dragNodes = _selected_DOM.map(domNode).filter(Boolean);
  }

  // If dragging a frame, include all nodes inside that frame
  if (leadNode.kind === 'frame') {
    const fx1 = leadNode.x;
    const fy1 = leadNode.y;
    const fx2 = leadNode.x + (leadNode.w || 420);
    const fy2 = leadNode.y + (leadNode.h || 280);
    _NODES.forEach(n => {
      if (!n.deleted && n.id !== leadNode.id && n.kind !== 'frame') {
        if (n.x >= fx1 && n.x <= fx2 && n.y >= fy1 && n.y <= fy2) {
          if (!dragNodes.includes(n)) dragNodes.push(n);
        }
      }
    });
  }

  dragNodes.forEach(n => {
    n.startPos = { x: n.x, y: n.y };
  });
  _Mouse.drag.nodes = dragNodes;
}

node_container.onmousedown = function (e) {
  if (typeof hideLinkPopover === 'function') hideLinkPopover();

  if (_Mouse.is.resizing) {
    return;
  }

  if (_Mouse.is.downContentEdit) {
    _Mouse.is.downContentEdit = false;
    return;
  }

  const cPos = toContainerPos(e.clientX, e.clientY);
  _Mouse.pos = cPos;
  _Mouse.down.pos = cPos;
  _Mouse.down.T = [_View.state.T[0], _View.state.T[1]];
  _Mouse.is.down = true;

  if (_ContentEditing.textarea) {
    _ContentEditing.stop();
  }

  if (_Mouse.is.spaceDown || e.button === 1) {
    // Space+Drag or Middle-Drag pans anywhere unless dragging a node intentionally
    if (!(_Mouse.down.node && e.button === 1)) {
      _Mouse.pendingDragNode = null;
      return;
    }
  }

  if (e.shiftKey && !_Mouse.down.node) {
    _Mouse.is.dragSelecting = true;
    const sb = _('#select-box');
    sb.style.display = 'block';
    sb.style.width = '0px';
    sb.style.height = '0px';
    sb.style.left = cPos[0].toPx();
    sb.style.top = cPos[1].toPx();
  } else if (!_Mouse.down.node && e.button === 0) {
    setTimeout(function () {
      if (!_Mouse.drag.node && !_Mouse.is.dragSelecting) {
        selectNode(null);
      }
    }, 30);
  }
};

function hideSelectBox() {
  const sb = _('#select-box');
  sb.style.display = 'none';
  sb.style.width = '0px';
  sb.style.height = '0px';
  sb.style.top = '0px';
  sb.style.left = '0px';
}

window.addEventListener('mouseup', function () {
  _Mouse.down.node = null;
  _Mouse.pendingDragNode = null;

  if (_Mouse.drag.node) {
    const movedNodes = _Mouse.drag.nodes.length ? _Mouse.drag.nodes : [_Mouse.drag.node];
    const A = {
      type: 'M',
      node_ids: movedNodes.map(n => n.id),
      oldValues: movedNodes.map(n => n.startPos || { x: n.x, y: n.y }),
      newValues: movedNodes.map(n => ({ x: n.x, y: n.y }))
    };
    applyAction(A);
    _Mouse.drag.node = null;
    _Mouse.drag.nodes = [];
  } else if (_Mouse.is.dragSelecting) {
    hideSelectBox();
    _Mouse.is.dragSelecting = false;
    updateDragSelect();
    _Mouse.dragSelected.forEach((node) => {
      if (!_selected_DOM.includes(node.dom)) {
        _selected_DOM.push(node.dom);
      }
    });
    _Mouse.dragSelected = [];
  } else if (_Mouse.rotatingNode) {
    rotateStop({}, { angle: { current: 0 } });
  } else if (_Mouse.is.down) {
    const dx = parseFloat(node_container.dataset.x || 0);
    const dy = parseFloat(node_container.dataset.y || 0);
    if (dx !== 0 || dy !== 0) {
      _View.state.T[0] = _Mouse.down.T[0] - dx / _View.state.S;
      _View.state.T[1] = _Mouse.down.T[1] - dy / _View.state.S;
      node_container.dataset.x = 0;
      node_container.dataset.y = 0;
      node_container.style.left = '0px';
      node_container.style.top = '0px';
      replaceHistoryState();
      redraw();
    }
  }

  hideGridLine();
  _Mouse.is.resizing = false;
  _Mouse.is.down = false;
  _Mouse.is.downPath = false;
});

function tempSelect(node) {
  if (_selected_DOM.indexOf(node.dom) < 0 && _Mouse.dragSelected.indexOf(node) < 0) {
    node.dom.classList.add('selected');
    _Mouse.dragSelected.push(node);
  }
}

function tempDeselect(node) {
  if (_selected_DOM.indexOf(node.dom) < 0) {
    node.dom.classList.remove('selected');
    const idx = _Mouse.dragSelected.indexOf(node);
    if (idx >= 0) _Mouse.dragSelected.splice(idx, 1);
  }
}

function updateDragSelect() {
  if (updateDragSelect.on) {
    setTimeout(updateDragSelect, 80);
    return 0;
  }
  updateDragSelect.on = true;

  _Mouse.dragSelected.forEach(node => { node.stillSelected = false; });
  _NODES.forEach(node => {
    if (!node.deleted && nodeIsInClientBox(node, [_Mouse.pos, _Mouse.down.pos])) {
      tempSelect(node);
      node.stillSelected = true;
    }
  });
  _Mouse.dragSelected.slice().forEach(node => {
    if (node.stillSelected === false) {
      tempDeselect(node);
    }
  });
  updateDragSelect.on = false;
}

function isNodeInBox(node, bxMin, bxMax, byMin, byMax) {
  return isInBox(node.x, node.xMax, node.y, node.yMax, bxMin, bxMax, byMin, byMax);
}

function nodeBox(node) {
  return [[node.x, node.y], [node.xMax || (node.x + 120), node.yMax || (node.y + 40)]];
}

function nodeIsInBox(node, box) {
  return isInBox(nodeBox(node), box);
}

function nodeIsInClientBox(node, cBox) {
  return nodeIsInBox(node, cBox.map(pos => clientToPos(pos)));
}

function allVisibleNodesProps(prop = 'x', except = []) {
  const except_ids = except.map(n => n.id);
  const R = new Map();
  for (let j = 0; j < _NODES.length; j++) {
    const node = _NODES[j];
    if (!node.vis || node.deleted || except_ids.indexOf(node.id) >= 0) continue;
    R.set(node.id, node[prop]);
  }
  return R;
}

const _theGridAlignLines = { x: null, y: null };

function gridAlignLine(node1, node2, prop) {
  if (!node1 || !node2 || !node1.dom || !node2.dom) return;
  if (_theGridAlignLines[prop] == null) {
    _theGridAlignLines[prop] = _ce('div', 'className', 'grid-align-line');
    node_container.appendChild(_theGridAlignLines[prop]);
  }
  _theGridAlignLines[prop].style.display = '';

  let widthprop = 'width';
  let heightprop = 'height';
  let domProp = 'left';
  let domProp2 = 'top';
  if (prop === 'y') {
    widthprop = 'height';
    heightprop = 'width';
    domProp = 'top';
    domProp2 = 'left';
  }

  const node1prop = node1.dom.style[domProp].pxToFloat();
  const node2prop = node2.dom.style[domProp].pxToFloat();
  const node1prop2 = node1.dom.style[domProp2].pxToFloat();
  const node2prop2 = node2.dom.style[domProp2].pxToFloat();

  _theGridAlignLines[prop].style[widthprop] = '1px';
  _theGridAlignLines[prop].style[domProp] = Math.min(node1prop, node2prop).toPx();

  const tx = Math.min(node1prop2, node2prop2);
  _theGridAlignLines[prop].style[domProp2] = tx.toPx();
  _theGridAlignLines[prop].style[heightprop] = Math.max(10, Math.max(node1prop2, node2prop2) - tx).toPx();
}

function hideGridLine(prop = null) {
  if (prop == null) {
    Object.keys(_theGridAlignLines).forEach(hideGridLine);
    return 0;
  }
  if (_theGridAlignLines[prop] !== null) {
    _theGridAlignLines[prop].style.display = 'none';
  }
}

container.onmousemove = function (e) {
  const cPos = toContainerPos(e.clientX, e.clientY);
  _Mouse.pos = cPos;

  // Promote pending left-click on node to drag once threshold (> 4px) is crossed
  if (_Mouse.is.down && _Mouse.pendingDragNode && !_Mouse.drag.node && !_Mouse.is.spaceDown && !_Mouse.is.resizing) {
    const moved = Math.hypot(e.clientX - _Mouse.pendingDragStart[0], e.clientY - _Mouse.pendingDragStart[1]);
    if (moved > 4) {
      startDraggingNodes(_Mouse.pendingDragNode, _Mouse.pendingDragStart[0], _Mouse.pendingDragStart[1]);
      _Mouse.pendingDragNode = null;
    }
  }

  if (_Mouse.is.down) {
    if (_Mouse.drag.node) {
      const deltaMove = {
        x: (e.clientX - _Mouse.drag.start[0]) / _View.state.S,
        y: (e.clientY - _Mouse.drag.start[1]) / _View.state.S
      };
      const sizeScreen = { x: width, y: height };
      const updatePosNodes = _Mouse.drag.nodes.length ? _Mouse.drag.nodes : [_Mouse.drag.node];

      for (const prop of ['x', 'y']) {
        let candidate = _Mouse.drag.node.startPos[prop] + deltaMove[prop];
        if (APP_SETTINGS.snapToGrid) {
          const gs = APP_SETTINGS.gridSize;
          candidate = Math.round(candidate / gs) * gs;
          deltaMove[prop] = candidate - _Mouse.drag.node.startPos[prop];
          hideGridLine(prop);
        } else {
          _Mouse.drag.node[prop] = candidate;
          const allPropsMap = allVisibleNodesProps(prop, updatePosNodes);
          const vals = [...allPropsMap.values()];
          if (vals.length > 0) {
            const allPropsAbs = vals.map(v => Math.abs(v - _Mouse.drag.node[prop]));
            const minAbs = Math.min(...allPropsAbs);
            const minJ = allPropsAbs.indexOf(minAbs);
            const minDvh = minAbs * _View.state.S / sizeScreen[prop];
            if (minDvh < 0.01) {
              deltaMove[prop] = vals[minJ] - _Mouse.drag.node.startPos[prop];
              gridAlignLine(_Mouse.drag.node, idNode([...allPropsMap.keys()][minJ]), prop);
            } else {
              hideGridLine(prop);
            }
          }
        }
      }

      updatePosNodes.forEach(function (node) {
        node.x = node.startPos.x + deltaMove.x;
        node.y = node.startPos.y + deltaMove.y;
        calcBox(node);
        updateNode(node);
      });
      if (typeof renderLinks === 'function') renderLinks();
    } else if (_Mouse.is.resizing) {
      // handled by jQuery UI resizable
    } else if (_Mouse.is.dragSelecting) {
      const sb = _('#select-box');
      sb.style.left = Math.min(cPos[0], _Mouse.down.pos[0]).toPx();
      sb.style.width = Math.abs(cPos[0] - _Mouse.down.pos[0]).toPx();
      sb.style.top = Math.min(cPos[1], _Mouse.down.pos[1]).toPx();
      sb.style.height = Math.abs(cPos[1] - _Mouse.down.pos[1]).toPx();
      updateDragSelect();
    } else if (!_Mouse.pendingDragNode) {
      const dx = cPos[0] - _Mouse.down.pos[0];
      const dy = cPos[1] - _Mouse.down.pos[1];
      node_container.dataset.x = dx;
      node_container.dataset.y = dy;
      node_container.style.left = dx.toPx();
      node_container.style.top = dy.toPx();
      _View.state.T[0] = _Mouse.down.T[0] - dx / _View.state.S;
      _View.state.T[1] = _Mouse.down.T[1] - dy / _View.state.S;
      if (typeof updateGridBackground === 'function') updateGridBackground();
      if (typeof renderLinks === 'function') renderLinks();
      if (typeof refreshMinimap === 'function') refreshMinimap();
      // Restore T until mouseup commits it
      _View.state.T[0] = _Mouse.down.T[0];
      _View.state.T[1] = _Mouse.down.T[1];
    }
  }

  if (_previewNode) {
    _previewNode.style.left = cPos[0] + 'px';
    _previewNode.style.top = cPos[1] + 'px';
  }
};

let _previewNode = null;

function calcCenterPos(nodes) {
  if (!nodes.length) return [0, 0];
  const R = [0, 0];
  nodes.forEach(function (node) {
    R[0] += node.x;
    R[1] += node.y;
  });
  return [R[0] / nodes.length, R[1] / nodes.length];
}

function copySelectedNodesToClipboard() {
  if (copySelectedNodesToClipboard.on) return;
  copySelectedNodesToClipboard.on = true;
  _Mouse.clipboard = _selected_DOM.map(domNode).filter(Boolean).map(stripNode);
  const centerPos = calcCenterPos(_Mouse.clipboard);
  _Mouse.clipboard.forEach((node) => {
    node.x = (node.x - centerPos[0]) * _View.state.S;
    node.y = (node.y - centerPos[1]) * _View.state.S;
    node.fontSize *= _View.state.S;
  });
  copyToClipboard(JSON.stringify(_Mouse.clipboard));
  copySelectedNodesToClipboard.on = false;
}

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    _Mouse.is.spaceDown = false;
    container.classList.remove('np-space-pan');
  }
});

window.addEventListener('keydown', (e) => {
  const inInput = _ContentEditing.textarea ||
    (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) ||
    (document.activeElement && document.activeElement.isContentEditable);

  // Command Palette: Ctrl+K / Cmd+K
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') {
    e.preventDefault();
    if (_('#np-cmd-overlay').style.display === 'flex') {
      closeCommandPalette();
    } else {
      openCommandPalette();
    }
    return;
  }

  // Command palette keyboard nav when open
  if (_('#np-cmd-overlay') && _('#np-cmd-overlay').style.display === 'flex') {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeCommandPalette();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      _CmdPalette.activeIdx = Math.min(_CmdPalette.filtered.length - 1, _CmdPalette.activeIdx + 1);
      renderCommandPaletteList();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      _CmdPalette.activeIdx = Math.max(0, _CmdPalette.activeIdx - 1);
      renderCommandPaletteList();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = _CmdPalette.filtered[_CmdPalette.activeIdx];
      if (item) {
        closeCommandPalette();
        item.run();
      }
    }
    return;
  }

  if (e.code === 'Space' && !inInput) {
    _Mouse.is.spaceDown = true;
    container.classList.add('np-space-pan');
    e.preventDefault();
    return;
  }

  if (e.key === 'Escape') {
    if (_LinkUI && _LinkUI.connectMode) {
      toggleConnectMode(false);
    }
    if (typeof hideLinkPopover === 'function') hideLinkPopover();
  }

  if (e.key === 'Delete' || (e.key === 'Backspace' && !inInput)) {
    if (!inInput && _selected_DOM.length > 0) {
      e.preventDefault();
      applyAction({
        type: 'D',
        node_ids: _selected_DOM.map(dom => domNode(dom).id)
      });
      selectNode(null);
    }
  } else if (e.key === 'Enter' && !inInput) {
    if (_selected_DOM.length > 0) {
      onNodeDblClick(_selected_DOM[0]);
      e.stopPropagation();
      e.preventDefault();
    }
  } else if (e.code === 'F3' || ((e.ctrlKey || e.metaKey) && e.code === 'KeyF')) {
    _('#search-toggle').click();
    e.preventDefault();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'Digit0') {
    e.preventDefault();
    _View.resetZoom();
  } else if (e.shiftKey && !inInput && e.code === 'Digit1') {
    e.preventDefault();
    _View.fitAllNodes(true);
  } else if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)) {
    if (!inInput) {
      if (e.shiftKey) _('#btnRedo').click();
      else _('#btnUndo').click();
    }
  } else if (e.code === 'KeyY' && (e.ctrlKey || e.metaKey)) {
    if (!inInput) _('#btnRedo').click();
  } else if (!inInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (e.code === 'KeyN') {
      e.preventDefault();
      createQuickNote();
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      createQuickFrame();
    } else if (e.code === 'KeyL') {
      e.preventDefault();
      toggleConnectMode();
    } else if (e.code === 'KeyV') {
      e.preventDefault();
      setViewMode(APP_SETTINGS.viewMode === 'list' ? 'canvas' : 'list');
    }
  }
});

let _oldValues = null;

function rotateStop(e, ui) {
  if (!_Mouse.rotatingNode) return;
  applyAction({
    type: 'E',
    node_ids: [_Mouse.rotatingNode.id],
    oldValues: _oldValues,
    newValues: [{ rotate: ui.angle.current }]
  });
  _Mouse.rotatingNode.dom.style.transform = 'rotate(' + ui.angle.current + 'rad)';
  save(_Mouse.rotatingNode);
  _Mouse.rotatingNode = null;
}

function selectNode(n) {
  if (n == null) {
    _selected_DOM.forEach(deselectOneDOM);
    _selected_DOM = [];
    return 0;
  }
  if (!Array.isArray(n)) {
    n = [n];
  }
  n = n.filter(Boolean);
  if (_selected_DOM.length > 0) {
    if (n.every(dom => dom.classList.contains('selected'))) {
      n.forEach(deselectOneDOM);
      n.forEach(dom => {
        const idx = _selected_DOM.indexOf(dom);
        if (idx >= 0) _selected_DOM.splice(idx, 1);
      });
    } else {
      for (const dom of n) {
        if (!dom.classList.contains('selected')) {
          selectOneDOM(dom);
          _selected_DOM.push(dom);
        }
      }
    }
  } else {
    _selected_DOM = n.slice();
    _selected_DOM.forEach(selectOneDOM);
  }
  return 0;
}

function deselectOneDOM(dom) {
  if (!dom) return;
  dom.classList.remove('selected');
  try { $(dom).rotatable('destroy'); } catch (e) {}
  try { $(domNode(dom).content_dom).resizable('destroy'); } catch (e) {}
  try { $(dom).resizable('destroy'); } catch (e) {}
}

function selectOneDOM(dom) {
  if (!dom) return;
  dom.classList.add('selected');
  const node = domNode(dom);
  if (!node) return;
  node.startPos = { x: node.x, y: node.y };

  $(function () {
    if (node.kind !== 'frame') {
      const params = {
        radians: node.rotate,
        angle: node.rotate,
        start: function () {
          _oldValues = [{ rotate: node.rotate }];
          _Mouse.rotatingNode = node;
        },
        stop: rotateStop
      };
      if ($(dom).find('.ui-rotatable-handle').length === 0) {
        $(node.dom).rotatable(params);
      }
      $(dom)
        .find('.ui-rotatable-handle')
        .on('click', function (e) { e.stopPropagation(); })
        .on('dblclick', function (e) {
          _Mouse.rotatingNode = node;
          rotateStop({}, { angle: { current: 0 } });
          e.stopPropagation();
        });
    }

    if (node.kind === 'frame') {
      const frameResizeParams = {
        handles: 'e, s, se',
        start: function () {
          _oldValues = [{ w: node.w || 420, h: node.h || 280 }];
        },
        resize: function (e, ui) {
          node.w = Math.max(180, ui.size.width / _View.state.S);
          node.h = Math.max(120, ui.size.height / _View.state.S);
          updateNode(node);
        },
        stop: function () {
          applyAction({
            type: 'E',
            node_ids: [node.id],
            oldValues: _oldValues,
            newValues: [{ w: node.w, h: node.h }]
          });
        }
      };
      $(node.dom).resizable(frameResizeParams);
    } else {
      const resizeParams = {
        start: function () {
          _oldValues = [{ fontSize: node.fontSize }];
        },
        stop: function () {
          applyAction({
            type: 'E',
            node_ids: [node.id],
            oldValues: _oldValues,
            newValues: [{ fontSize: node.fontSize }]
          });
        },
        resize: function (e, ui) {
          node.fontSize = Math.max(6, ui.size.height * _oldValues[0].fontSize / Math.max(1, ui.originalSize.height));
          updateNode(node);
          if (typeof renderLinks === 'function') renderLinks();
        }
      };
      if (node.is_img || node.is_svg) {
        resizeParams.aspectRatio = true;
      }
      $(node.content_dom).resizable(resizeParams);
    }

    $(dom).find('.ui-resizable-handle').on('mousedown', function (e) {
      e.stopPropagation();
      _Mouse.is.resizing = true;
    });
  });
}

function isMenuShown() {
  return !_('#wrapper').classList.contains('toggled');
}

function showMenu() {
  if (!isMenuShown()) _('#menu-toggle').click();
}

const _ContentEditing = {
  dom: null,
  textarea: null,
  stop: function () {
    if (!_ContentEditing.textarea) return;
    const tdom = _ContentEditing.textarea.parentElement.parentElement;
    const node = domNode(tdom);
    const val = _ContentEditing.textarea.value;
    _ContentEditing.textarea.parentElement.removeChild(_ContentEditing.textarea);
    _ContentEditing.textarea = null;
    if (typeof hideEditorToolbar === 'function') hideEditorToolbar();

    if (!node) return;
    if (val.trim() === '' && node.kind !== 'frame') {
      applyAction({ type: 'D', node_ids: [node.id] });
      _ContentEditing.dom = null;
      selectNode(null);
    } else {
      node.text = val;
      node.updatedAt = Date.now();
      applyAction({
        type: 'E',
        node_ids: [node.id],
        oldValues: [{ text: node.startText }],
        newValues: [{ text: val, updatedAt: node.updatedAt }]
      });
    }
  },
  isInProgress: function () {
    return _ContentEditing.textarea !== null;
  }
};

function textareaAutoResize(e) {
  const target = (e && 'style' in e) ? e : this;
  if (!target) return;
  target.style.height = 'auto';
  target.style.height = Math.max(72, target.scrollHeight) + 'px';
}

function textareaBtnDown(e) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    _ContentEditing.stop();
    return;
  }
  if ((e.key === 'Enter') && (e.shiftKey) && _ContentEditing.dom) {
    const tnode_orig = domNode(_ContentEditing.dom.parentElement);
    if (tnode_orig && tnode_orig.kind !== 'frame') {
      const tnode = stripNode(tnode_orig);
      const th = _ContentEditing.dom.getBoundingClientRect().height;
      _ContentEditing.stop();
      applyAction({
        type: 'A',
        nodes: [{
          x: 1 * tnode.x,
          y: 1 * tnode.y + (th / _View.state.S) + 12 / _View.state.S,
          text: '',
          fontSize: tnode.fontSize,
          style: tnode.style
        }]
      });
      setTimeout(function () {
        const last = _NODES[_NODES.length - 1];
        if (last && last.dom) {
          selectNode(null);
          selectNode(last.dom);
          onNodeDblClick(last.dom);
        }
      }, 20);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    const ta = this;
    const s = ta.selectionStart;
    ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(ta.selectionEnd);
    ta.selectionStart = ta.selectionEnd = s + 2;
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    const parentDom = _ContentEditing.dom ? _ContentEditing.dom.parentElement : null;
    _ContentEditing.stop();
    if (parentDom) selectNode(parentDom);
  }
}

function onNodeDblClick(e) {
  if (e && 'preventDefault' in e) {
    _ContentEditing.dom = this;
  } else {
    _ContentEditing.dom = e;
  }
  if (!_ContentEditing.dom) return;

  const node = domNode(_ContentEditing.dom);
  if (!node) return;
  if (node.is_svg && !onNodeDblClick.path_ok) {
    onNodeDblClick.path_ok = false;
    return;
  }

  if (e && 'preventDefault' in e) {
    e.preventDefault();
    e.stopPropagation();
  }

  node.startText = node.text || '';
  const contentDom = _ContentEditing.dom.getElementsByClassName('np-n-c')[0];
  _ContentEditing.dom = contentDom;

  const ta = document.createElement('textarea');
  ta.id = 'ta';
  ta.className = 'np-editor-textarea';
  ta.value = node.text || '';
  ta.placeholder = node.kind === 'frame' ? 'Section title...' : 'Write Markdown, #tags, or - [ ] tasks...';

  const boxRect = contentDom.getBoundingClientRect();
  const initW = Math.max(260, Math.min(480, boxRect.width + 40));
  const initH = Math.max(96, boxRect.height + 24);

  ta.dataset.initS = _View.state.S;
  ta.dataset.initWidth = initW;
  ta.dataset.initHeight = initH;
  ta.style.width = initW + 'px';
  ta.style.height = initH + 'px';

  ta.onkeydown = textareaBtnDown;
  ta.onkeyup = textareaAutoResize;
  ta.oninput = function () {
    const n = domNode(this.parentElement.parentElement);
    if (n) n.text = this.value;
    textareaAutoResize(this);
  };
  ta.onmousedown = (ev) => {
    ev.stopPropagation();
    if (ev.button !== 1) {
      _Mouse.is.downContentEdit = true;
    }
  };
  ta.onclick = (ev) => ev.stopPropagation();
  ta.ondblclick = (ev) => ev.stopPropagation();

  contentDom.innerHTML = '';
  contentDom.appendChild(ta);

  _ContentEditing.textarea = ta;
  ta.focus();
  if (node.text && node.text.startsWith('test')) {
    ta.select();
  }
  textareaAutoResize(ta);

  if (node.kind !== 'frame' && typeof showEditorToolbar === 'function') {
    showEditorToolbar(contentDom.getBoundingClientRect());
  }

  onNodeDblClick.path_ok = false;
}

function onNodeMouseDown(e) {
  const node = domNode(this);
  if (!node) return;
  if (node.is_svg && !onNodeMouseDown.path_ok) {
    onNodeMouseDown.path_ok = false;
    return;
  }

  _Mouse.down.node = node;
  if (_LinkUI && _LinkUI.connectMode) {
    e.stopPropagation();
    e.preventDefault();
    handleConnectClick(node);
    onNodeMouseDown.path_ok = false;
    return;
  }

  if (e.button === 1) {
    startDraggingNodes(node, e.clientX, e.clientY);
    e.preventDefault();
  } else if (e.button === 0 && !_Mouse.is.spaceDown && !_ContentEditing.textarea) {
    _Mouse.pendingDragNode = node;
    _Mouse.pendingDragStart = [e.clientX, e.clientY];
  }

  if (e.ctrlKey) {
    e.preventDefault();
  }
  onNodeMouseDown.path_ok = false;
}

function onNodeClick(e) {
  if (_LinkUI && _LinkUI.connectMode) {
    e.stopPropagation();
    return;
  }
  const node = domNode(this);
  if (!node) return;
  if (!node.is_svg || onNodeClick.path_ok) {
    if (e.shiftKey) {
      selectNode(this);
    } else {
      selectNode(null);
      selectNode(this);
    }
  }
  e.stopPropagation();
  onNodeClick.path_ok = false;
}

function changeStrokeWidth(delta = 1) {
  const node_ids = [];
  const newValues = [];
  const k = Math.pow(1.25, delta);

  _selected_DOM.forEach((dom) => {
    const node = domNode(dom);
    if (!node || node.is_svg === false) return;
    node_ids.push(node.id);
    newValues.push({ 'style.strokeWidth': (node.style.strokeWidth || 2) * k });
  });

  if (node_ids.length) {
    applyAction({ type: 'E', node_ids: node_ids, newValues: newValues });
  }
}

function updateNode(node_) {
  let node = node_;
  let dom;
  if (node.hasOwnProperty('dom')) {
    dom = node.dom;
  } else {
    dom = node_;
    node = domNode(dom);
  }
  if (!node || !dom) return;

  const pos = _View.posToClient(node.x, node.y);
  dom.style.left = pos[0].toPx();
  dom.style.top = pos[1].toPx();
  dom.style.fontSize = (node.fontSize * _View.state.S).toPx();

  if (node.kind === 'frame') {
    dom.style.zIndex = 20;
    dom.style.width = ((node.w || 420) * _View.state.S).toPx();
    dom.style.height = ((node.h || 280) * _View.state.S).toPx();
  } else {
    dom.style.zIndex = Math.max(50, Math.min(400, Math.floor(200 - 10 * Math.log(Math.max(0.0001, node.fontSize * _View.state.S)))));
  }

  const k = _View.state.S * node.fontSize / 20;

  if (node.is_svg && node.svg_dom) {
    node.content_dom.style.position = 'relative';
    node.content_dom.style.left = '0px';
    node.content_dom.style.top = '0px';
    const ow = node.svg_dom.getAttribute('width') * 1;
    const oh = node.svg_dom.getAttribute('height') * 1;
    node.content_dom.style.width = (ow * k).toPx();
    node.content_dom.style.height = (oh * k).toPx();
    node.dom.style.height = (oh * k).toPx();
    node.dom.style.width = (ow * k).toPx();
    node.svg_dom.style.transform = `translate(-${ow / 2}px,-${oh / 2}px) scale(${k}) translate(${ow / 2}px,${oh / 2}px)`;
  }

  if (node.is_img && node.img_dom) {
    if (node.size && node.size[1] > 0) {
      const h = 5 * node.fontSize * _View.state.S;
      const w = h * node.size[0] / node.size[1];
      node.content_dom.style.width = w.toPx();
      node.content_dom.style.height = h.toPx();
      node.img_dom.style.width = w.toPx();
      node.img_dom.style.height = h.toPx();
    } else {
      node.img_dom.style.maxWidth = (18 * node.fontSize * _View.state.S).toPx();
      node.img_dom.style.height = 'auto';
    }
  } else if (!node.is_svg) {
    dom.getElementsByTagName('img').forEach((e) => {
      e.style.width = 'auto';
      e.style.maxWidth = '100%';
      e.style.height = Math.max(24, 100 * k).toPx();
    });
  }

  if (node.rotate !== 0 && !dom.classList.contains('selected')) {
    dom.style.transform = 'rotate(' + node.rotate + 'rad)';
  }
}

function updateSizes() {
  const state = JSON.stringify(_View.state);
  if (state !== updateSizes.state) {
    for (let j = 0; j < _NODES.length; j++) {
      const d = _NODES[j];
      if (d.vis && d.dom) {
        d.xMax = d.x + (d.kind === 'frame' ? (d.w || 420) : Math.max(20, d.dom.clientWidth / _View.state.S));
        d.yMax = d.y + (d.kind === 'frame' ? (d.h || 280) : Math.max(20, d.dom.clientHeight / _View.state.S));
      }
    }
    updateSizes.state = state;
  }
  setTimeout(updateSizes, 180);
}
updateSizes.state = '';

function calcBox(d) {
  if (d.kind === 'frame') {
    d.xMax = d.x + (d.w || 420);
    d.yMax = d.y + (d.h || 280);
  } else if ((d.text || '').indexOf('![') >= 0 || (d.text || '').startsWith('<img')) {
    d.xMax = d.x + d.fontSize * 10;
    d.yMax = d.y + d.fontSize * 6;
  } else {
    const lines = (d.text || '').split('\n');
    const maxLen = Math.min(40, Math.max(8, ...lines.map(l => l.length)));
    d.xMax = d.x + maxLen * d.fontSize * 0.55;
    d.yMax = d.y + Math.max(1, lines.length) * d.fontSize * 1.4;
  }
}

function isVisible(d) {
  if (!('xMax' in d)) calcBox(d);
  return (
    (d.fontSize > 0.2 / _View.state.S) &&
    _View.isBoxSeen(d.x, d.xMax, d.y, d.yMax)
  );
}

function calcVisible(d, onhide, onshow) {
  const newVis = isVisible(d);
  if (!('vis' in d)) {
    if (newVis) onshow(d);
    else onhide(d);
  } else if (d.vis && !newVis) {
    onhide(d);
  } else if (!d.vis && newVis) {
    onshow(d);
  }
  d.vis = newVis;
}

function redrawNode(e) {
  if (!Object.prototype.hasOwnProperty.call(e, 'deleted')) {
    e.deleted = false;
  }
  if (e.deleted) {
    e.dom.style.display = 'none';
    return;
  }
  calcVisible(
    e,
    function () {
      e.dom.style.opacity = 0;
      e.dom.style.display = 'none';
    },
    function () {
      e.dom.style.display = '';
      e.dom.style.opacity = 1;
      updateNode(e);
    }
  );
}

function redraw() {
  _NODES.forEach((e) => {
    if (e.vis && !e.deleted) {
      updateNode(e);
    }
  });
  _NODES.forEach(redrawNode);

  if (_ContentEditing.textarea) {
    const initS = parseFloat(_ContentEditing.textarea.dataset.initS || 1);
    const initW = parseFloat(_ContentEditing.textarea.dataset.initWidth || 280);
    const initH = parseFloat(_ContentEditing.textarea.dataset.initHeight || 100);
    _ContentEditing.textarea.style.width = (initW * _View.state.S / initS) + 'px';
    _ContentEditing.textarea.style.height = (initH * _View.state.S / initS) + 'px';
  }

  if (typeof updateGridBackground === 'function') updateGridBackground();
  if (typeof renderLinks === 'function') renderLinks();
  if (typeof updateZoomControlsUI === 'function') updateZoomControlsUI();
  if (typeof refreshMinimap === 'function') refreshMinimap();
}

function isCurrentState() {
  return Boolean(
    history.state &&
    'T' in history.state &&
    'S' in history.state &&
    history.state.T[0] === _View.state.T[0] &&
    history.state.T[1] === _View.state.T[1] &&
    history.state.S === _View.state.S
  );
}

function replaceHistoryState() {
  const url = window.location.href.indexOf('?') === -1
    ? window.location.href
    : window.location.href.slice(0, window.location.href.indexOf('?'));
  try {
    window.history.replaceState(_View.state, 'Noteplace', url + _View.getStateURL());
  } catch (e) {
    // file:// origin may disallow replaceState in some browsers
  }
}

function onFontSizeEdit() {
  if (_selected_DOM.length === 1) {
    const dom = _selected_DOM[0];
    const node = domNode(dom);
    node.fontSize = _('#fontSize').value;
    updateNode(dom);
    save(dom);
  }
}

function onTextEditChange() {
  if (_selected_DOM.length === 1) {
    const dom = _selected_DOM[0];
    dom.dataset.text = this.value;
    newNode(dom);
    save(dom);
  }
}

function editFontSize(delta) {
  if (_selected_DOM.length === 0) return;
  const k = Math.pow(1.18, delta);
  const selectedNodes = _selected_DOM.map(domNode).filter(Boolean);
  const centerPos = calcCenterPos(selectedNodes);

  applyAction({
    type: 'E',
    node_ids: selectedNodes.map(n => n.id),
    newValues: selectedNodes.map(node => ({
      fontSize: node.fontSize * k,
      x: centerPos[0] + (node.x - centerPos[0]) * k,
      y: centerPos[1] + (node.y - centerPos[1]) * k
    }))
  });

  _selected_DOM.forEach((dom) => {
    updateNode(dom);
    const wrapper = dom.getElementsByClassName('ui-wrapper');
    if (wrapper.length > 0) {
      wrapper[0].style.width = (wrapper[0].style.width.pxToFloat() * k).toPx();
      wrapper[0].style.height = (wrapper[0].style.height.pxToFloat() * k).toPx();
    }
  });
}

function showModalYesNo(title, body, yes_callback) {
  _('#modalYesNoLabel').innerHTML = title;
  _('#modalYesNoBody').innerHTML = body;
  _('#modalYesNo-Yes').onclick = yes_callback;
  $('#modalYesNo').modal('show');
}

node_container.dataset.x = 0;
node_container.dataset.y = 0;

_('#text').oninput = onTextEditChange;
_('#fontSize').onchange = onFontSizeEdit;

_('#btnZoomIn').onclick = function () { zoomInOut(1); };
_('#btnZoomOut').onclick = function () { zoomInOut(-1); };
_('#btnFontMinus').onclick = function () { editFontSize(-1); };
_('#btnFontPlus').onclick = function () { editFontSize(+1); };

// Paste handler (supports clipboard images, internal node JSON, and external text/URLs)
window.addEventListener('paste', function (e) {
  if (_ContentEditing.textarea) return;
  if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

  // Check for pasted image blobs
  const items = e.clipboardData && e.clipboardData.items;
  if (items) {
    for (let i = 0; i < items.length; i++) {
      if (items[i].type && items[i].type.startsWith('image/')) {
        const blob = items[i].getAsFile();
        if (blob) {
          e.preventDefault();
          handleImageFile(blob, _Mouse.pos[0] ? _Mouse.pos : getViewportCenterClientPos());
          return;
        }
      }
    }
  }

  const plain = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
  if (!plain) return;
  e.preventDefault();

  let json_parsed = false;
  if (plain.trim().startsWith('[')) {
    try {
      const arr = JSON.parse(plain);
      if (Array.isArray(arr) && arr.length > 0 && 'text' in arr[0]) {
        _Mouse.clipboard = arr;
        json_parsed = true;
      }
    } catch (err) {
      json_parsed = false;
    }
  }

  if (json_parsed) {
    selectNode(null);
    const A = { type: 'A', nodes: [] };
    const tmousePos = clientToPos(_Mouse.pos);
    _Mouse.clipboard.forEach((node) => {
      const nnode = stripNode(node);
      nnode.id = newNodeID(nnode.id);
      nnode.x = nnode.x / _View.state.S + tmousePos[0];
      nnode.y = nnode.y / _View.state.S + tmousePos[1];
      nnode.fontSize /= _View.state.S;
      A.nodes.push(nnode);
    });
    const h = applyAction(A);
    if (h && h.node_ids) {
      selectNode(h.node_ids.map(id => idNode(id).dom));
    }
  } else {
    const pos = _Mouse.pos && (_Mouse.pos[0] || _Mouse.pos[1]) ? _Mouse.pos : getViewportCenterClientPos();
    createQuickNote(pos, plain, { noEdit: true });
    toast('Pasted note onto canvas.');
  }
});

window.addEventListener('cut', function (e) {
  if (_ContentEditing.textarea) return;
  if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  if (_selected_DOM.length === 0) return;
  e.stopPropagation();
  e.preventDefault();
  copySelectedNodesToClipboard();
  applyAction({ type: 'D', node_ids: _selected_DOM.map(dom => domNode(dom).id) });
  _selected_DOM = [];
});

window.addEventListener('copy', function (e) {
  if (_ContentEditing.textarea) return;
  if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  if (_selected_DOM.length > 0) {
    copySelectedNodesToClipboard();
  }
});

_('#btnClear').addEventListener('click', function () {
  showModalYesNo(
    'Clear Board?',
    'Are you sure you want to clear all notes on this board?',
    function () {
      _RESTART([]);
    }
  );
});

_('#btnRestart').addEventListener('click', function () {
  showModalYesNo(
    'Reset to Starter Notes?',
    'Replace current board contents with starter demo notes?',
    function () {
      _RESTART(nodes_default, _PLACES_default, typeof links_default !== 'undefined' ? links_default : []);
    }
  );
});

container.addEventListener('drop', function (e) {
  e.stopPropagation();
  e.preventDefault();
  container.classList.remove('drag-hover');
  const cPos = toContainerPos(e.clientX, e.clientY);

  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
    Array.from(e.dataTransfer.files).forEach((file, idx) => {
      if (isImage(file)) {
        handleImageFile(file, [cPos[0] + idx * 24, cPos[1] + idx * 24]);
      } else if (file.name.endsWith('.json')) {
        const fr = new FileReader();
        fr.onload = () => {
          try {
            loadFromG(JSON.parse(fr.result));
            _localStorage.save();
          } catch (err) {
            toast('Could not parse JSON file.');
          }
        };
        fr.readAsText(file);
      } else if (file.type.startsWith('text/') || file.name.endsWith('.md')) {
        const fr = new FileReader();
        fr.onload = () => {
          createQuickNote(cPos, fr.result, { noEdit: true });
        };
        fr.readAsText(file);
      }
    });
  } else {
    const txt = e.dataTransfer.getData('text');
    if (txt) {
      createQuickNote(cPos, txt, { noEdit: true });
    }
  }
});

container.addEventListener('dragover', function (e) {
  e.preventDefault();
});

_('#btnPaletteToggle').onclick = function () {
  if (_('#btnPaletteToggle').getAttribute('aria-expanded') === 'true') {
    _('#btnPaletteToggle').innerHTML = '<i class="bi-arrow-down"></i>';
  } else {
    _('#btnPaletteToggle').innerHTML = '<i class="bi-palette"></i>';
    if (typeof randomizePalette === 'function') randomizePalette();
  }
};

$('#menu-toggle').click(function (e) {
  e.preventDefault();
  $('#wrapper').toggleClass('toggled');
});

const toastElList = [].slice.call(document.querySelectorAll('.toast'));
const toastList = toastElList.map(function (toastEl) {
  return new bootstrap.Toast(toastEl, { delay: 2400 });
});

function toast(content) {
  _('.toast-body')[0].innerHTML = content;
  toastList[0].show();
}

window.onpopstate = function (e) {
  if (e.state) {
    _View.goto(e.state);
  }
};

function status() {
  const s = [].slice.call(arguments).map(toStr).join(', ');
  const st = _('#status');
  if (st) st.innerText = s;
}

function _RESTART(new_nodes = nodes_default, new_places = _PLACES_default, new_links = []) {
  _NODES = [];
  _LINKS = Array.isArray(new_links) ? copy(new_links) : [];
  _selected_DOM = [];
  $('.node').remove();
  gen_DOMId2nodej();
  _PLACES = stripPlace(new_places || _PLACES_default);
  fillPlaces();

  (new_nodes || []).forEach(n => newNode(stripNode(n), false, true));

  _HISTORY = [];
  _HISTORY_CURRENT_ID = null;
  genHistIDMap();
  fillHistoryList();
  updateUndoRedoEnabled();

  _View.applyZoom([0, 0], 1, false, false);
  if (typeof renderLinks === 'function') renderLinks();
  if (typeof refreshTagFilterBar === 'function') refreshTagFilterBar();
  if (typeof refreshListView === 'function') refreshListView();
  if (typeof refreshLandmarks === 'function') refreshLandmarks();
  _localStorage.save();
}

_('#btnSaveFast').onclick = async function (e) {
  e.stopPropagation();
  _localStorage.save();
  if (typeof _NP_DB !== 'undefined') {
    await _NP_DB.saveCurrentBoardNow();
  }
  if (typeof __GDRIVE_savedID !== 'undefined' && __GDRIVE_savedID != null) {
    gdriveRewrite(__GDRIVE_saveFilename, __GDRIVE_savedID);
  }
  toast('Workspace saved.');
};

// Boot sequence
(function bootNoteplace() {
  applyTheme(APP_SETTINGS.theme);
  setViewMode(APP_SETTINGS.viewMode);
  updateZoomControlsUI();
  updateGridBackground();
  initMinimapInteraction();
  initTouchGestures();
  updateSizes();

  // Wire toolbar & controls
  _('#btnNewNote').onclick = () => createQuickNote();
  _('#btnFloatingNewNote').onclick = () => createQuickNote();
  _('#btnNewFrame').onclick = () => createQuickFrame();
  _('#btnConnectMode').onclick = () => toggleConnectMode();
  _('#btnViewCanvas').onclick = () => setViewMode('canvas');
  _('#btnViewList').onclick = () => setViewMode('list');
  _('#btnFilterToggle').onclick = () => toggleFilterBar();
  _('#np-filter-clear').onclick = () => clearAllFilters();
  _('#btnCmdPalette').onclick = () => openCommandPalette();
  _('#btnThemeToggle').onclick = () => toggleTheme();
  _('#btnZoomReset').onclick = () => _View.resetZoom();
  _('#btnFitAll').onclick = () => _View.fitAllNodes(true);
  _('#btnScrollMode').onclick = () => toggleScrollMode();
  _('#btnSnapGrid').onclick = () => toggleSnapToGrid();
  _('#btnMinimapToggle').onclick = () => toggleMinimap();

  _('#btnAddImage').onclick = () => _('#npImageFileInput').click();
  _('#npImageFileInput').onchange = function () {
    if (this.files) {
      Array.from(this.files).forEach((f, idx) => {
        const c = getViewportCenterClientPos();
        handleImageFile(f, [c[0] + idx * 24, c[1] + idx * 24]);
      });
    }
    this.value = '';
  };

  _('#np-list-search').addEventListener('input', () => refreshListView());
  _('#np-list-new-btn').onclick = () => createQuickNote();

  _('#btnNewBoardNav').onclick = () => _Boards.promptCreate();
  _('#btnNewBoardSidebar').onclick = () => _Boards.promptCreate();

  _('#menuExportMd').onclick = () => exportBoardAsMarkdown();
  _('#menuExportPng').onclick = () => exportBoardAsPNG();
  _('#menuExportPdf').onclick = () => exportBoardAsPDF();

  _('#np-cmd-overlay').onclick = function (e) {
    if (e.target === this) closeCommandPalette();
  };
  _('#np-cmd-input').addEventListener('input', function () {
    filterCommandPalette(this.value);
  });

  // Load boards from IndexedDB (migrating legacy localStorage if needed)
  _Boards.init();
})();
