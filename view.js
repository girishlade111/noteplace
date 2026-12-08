function clientToStatePos(clientPos, state) {
  return [
    state.T[0] + clientPos[0] / state.S,
    state.T[1] + clientPos[1] / state.S
  ];
}

function stateToClientPos(pos, state) {
  return [
    (pos[0] - state.T[0]) * state.S,
    (pos[1] - state.T[1]) * state.S
  ];
}

let _View = {
  state: {
    T: [0, 0],
    S: 1
  },
  getState: function getState() {
    return copy(_View.state);
  },

  preview: {
    saved: {
      node: null,
      oldState: { T: [0, 0], S: 1 }
    }
  },

  clientToPos: function (x, y) {
    let pos = [x, y];
    if (y === undefined) {
      pos = x;
    }
    return clientToStatePos(pos, _View.state);
  },

  posToClient: function (x, y) {
    let pos = [x, y];
    if (y === undefined) {
      pos = x;
    }
    return stateToClientPos(pos, _View.state);
  },

  changeZoom: function changeViewZoom(Scoef, centerClientPos, smooth = false) {
    const mousePos = _View.clientToPos(centerClientPos);
    const minS = Math.min(zoomMin, _View.state.S);
    const maxS = Math.max(zoomMax, _View.state.S);
    const nextS = fitInBorders(_View.state.S * Scoef, minS, maxS);
    _View.state.S = nextS;
    _View.applyZoom(
      [
        mousePos[0] - centerClientPos[0] / nextS,
        mousePos[1] - centerClientPos[1] / nextS
      ],
      nextS,
      smooth,
      true
    );
  },

  panByClientDelta: function panByClientDelta(dx, dy) {
    _View.state.T[0] -= dx / _View.state.S;
    _View.state.T[1] -= dy / _View.state.S;
    _View.scheduleRedraw();
  },

  _rafPending: false,
  scheduleRedraw: function () {
    if (_View._rafPending) return;
    _View._rafPending = true;
    requestAnimationFrame(function () {
      _View._rafPending = false;
      redraw();
      if (typeof replaceHistoryState === 'function') {
        clearTimeout(_View._urlSyncTimer);
        _View._urlSyncTimer = setTimeout(replaceHistoryState, 250);
      }
    });
  },
  _urlSyncTimer: null,

  getStateURL: function getStateURL(state = null) {
    if (state == null) {
      state = currentState();
    }
    return '?Tx=' + state.T[0] + '&Ty=' + state.T[1] + '&S=' + state.S;
  },

  applyZoom: function applyZoom(T_, S_, smooth = false, noTemp = false) {
    const safeS = fitInBorders(1 * S_ || 1, zoomDeepMin, zoomDeepMax);
    _View.state.T = [1 * T_[0] || 0, 1 * T_[1] || 0];

    const ds = smooth ? Math.min(0.35, 0.15 + Math.abs(Math.log10(Math.max(_View.state.S, 1e-12) / safeS)) * 0.15) : 0;
    _View.state.S = safeS;

    if (smooth) {
      setTransitionDur(ds);
    } else {
      setTransitionDur(0);
    }

    status(_View.state);
    redraw();

    if (noTemp) {
      _View.preview.saved.oldState = { T: _View.state.T.slice(), S: _View.state.S };
    }

    if (smooth) {
      clearTimeout(_View.applyZoom_zoomResetTimeout);
      _View.applyZoom_zoomResetTimeout = setTimeout(function () {
        setTransitionDur(0);
      }, 1000 * ds + 20);
    }
  },
  applyZoom_zoomResetTimeout: null,
  applyZoom_lastSmooth: false,

  goto: function gotoState(state, smooth = false, rewrite_preview = false) {
    if (!state || !state.T) return;
    _View.applyZoom(state.T, state.S, smooth, rewrite_preview);
  },

  isBoxSeen: function isBoxSeen(x, xMax, y, yMax) {
    if (xMax === undefined) {
      yMax = x[3];
      y = x[2];
      xMax = x[1];
      x = x[0];
    }
    return isInBox(
      x, xMax, y, yMax,
      _View.state.T[0] - width * 0.5 / _View.state.S,
      _View.state.T[0] + width * 1.5 / _View.state.S,
      _View.state.T[1] - height * 0.5 / _View.state.S,
      _View.state.T[1] + height * 1.5 / _View.state.S
    );
  },

  gotoURL: function zoomToURL(s, smooth = false, noTemp = false) {
    const urlParams = new URLSearchParams(s);
    if (!urlParams.has('Tx') && !urlParams.has('Ty') && !urlParams.has('S')) {
      return;
    }
    const tx = parseFloat(urlParams.get('Tx'));
    const ty = parseFloat(urlParams.get('Ty'));
    const sc = parseFloat(urlParams.get('S'));
    _View.applyZoom(
      [Number.isFinite(tx) ? tx : 0, Number.isFinite(ty) ? ty : 0],
      Number.isFinite(sc) && sc > 0 ? sc : 1,
      smooth,
      noTemp
    );
  },

  gotoNode: function gotoNode(node) {
    gotoState(nodeState(node), true, true);
    if (typeof depreviewNode === 'function') {
      $('.np-search-preview').removeClass('np-search-preview');
    }
  },

  fitAllNodes: function fitAllNodes(smooth = true) {
    const active = _NODES.filter(n => !n.deleted);
    if (active.length === 0) {
      _View.applyZoom([0, 0], 1, smooth, true);
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    active.forEach(n => {
      if (!('xMax' in n)) calcBox(n);
      const nx2 = n.kind === 'frame' ? n.x + (n.w || 420) : Math.max(n.xMax || (n.x + 200), n.x + 120);
      const ny2 = n.kind === 'frame' ? n.y + (n.h || 280) : Math.max(n.yMax || (n.y + 80), n.y + 50);
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (nx2 > maxX) maxX = nx2;
      if (ny2 > maxY) maxY = ny2;
    });
    const boxW = Math.max(200, maxX - minX);
    const boxH = Math.max(150, maxY - minY);
    const pad = 0.82;
    const targetS = fitInBorders(Math.min((width * pad) / boxW, (height * pad) / boxH), zoomMin, 1.5);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    _View.applyZoom(
      [cx - (width / 2) / targetS, cy - (height / 2) / targetS],
      targetS,
      smooth,
      true
    );
  },

  resetZoom: function resetZoom() {
    const center = _View.clientToPos([width / 2, height / 2]);
    _View.applyZoom(
      [center[0] - width / 2, center[1] - height / 2],
      1,
      true,
      true
    );
  },

  previewState: function previewState(state) {
    if (typeof state === 'string') {
      state = parseStateFromString(state);
    }
    _View.preview.saved.oldState = currentState();
    _View.goto(state, false, false);
  },

  previewNode: function previewNode(node) {
    _View.previewState(nodeState(node));
    if (node.dom) node.dom.classList.add('np-search-preview');
  },

  exitPreview: function exitPreview() {
    _View.goto(_View.preview.saved.oldState, false, true);
  }
};

zoomToURL = _View.gotoURL;
gotoState = _View.goto;
gotoNode = _View.gotoNode;
getStateURL = _View.getStateURL;
exitPreview = _View.exitPreview;
previewState = _View.previewState;
posToClient = _View.posToClient;
clientToPos = _View.clientToPos;
previewNode = _View.previewNode;

function currentState() {
  return copy(_View.state);
}

function parseStateFromString(stateString) {
  let state;
  try {
    state = JSON.parse(stateString);
    state = { T: [state.T[0] * 1, state.T[1] * 1], S: state.S * 1 };
  } catch (e) {
    const sp = new URLSearchParams(stateString);
    state = { T: [sp.get('Tx') * 1, sp.get('Ty') * 1], S: sp.get('S') * 1 };
  }
  return state;
}

function nodeState(node) {
  let hS = fitInBorders(18 / Math.max(node.fontSize || 16, 0.000001), zoomMin, zoomMax);
  const w = node.kind === 'frame' ? (node.w || 420) : ((node.xMax ? (node.xMax - node.x) : 200));
  const h = node.kind === 'frame' ? (node.h || 280) : ((node.yMax ? (node.yMax - node.y) : 80));
  return {
    T: [
      node.x + w / 2 - width / (2 * hS),
      node.y + h / 2 - height / (2 * hS)
    ],
    S: hS
  };
}

function depreviewNode() {
  exitPreview();
  $('.np-search-preview').removeClass('np-search-preview');
}
