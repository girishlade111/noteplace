const _localStorage = {
  nodeIDs: {
    save: function () {
      try {
        localStorage[_localStorage.keys.node_ids] = JSON.stringify(
          _NODES.map((node) => node.id)
        );
      } catch (e) {
        // IndexedDB handles large boards when localStorage quota is full
      }
    },
    load: function () {
      return JSON.parse(localStorage[_localStorage.keys.node_ids]);
    }
  },
  keys: {
    node_ids: 'noteplace.node_ids',
    links: 'noteplace.links',
    node: {
      byId: function getNodeIdLocalStorageKey(node_id) {
        return 'noteplace.node_' + node_id;
      },
      byNode: function getNodeLocalStorageKey(node) {
        return _localStorage.keys.node.byId(node.id);
      },
      byDom: function getNodeDomLocalStorageKey(dom) {
        return 'noteplace.' + dom.id;
      }
    }
  },
  getSize: function localStorageSize(verbose = false) {
    let _lsTotal = 0;
    for (const _x in localStorage) {
      if (!Object.prototype.hasOwnProperty.call(localStorage, _x)) {
        continue;
      }
      const _xLen = ((localStorage[_x].length + _x.length) * 2);
      _lsTotal += _xLen;
      if (verbose) {
        console.log(_x.substr(0, 50) + ' = ' + (_xLen / 1024).toFixed(2) + ' KB');
      }
    }
    return _lsTotal;
  },
  removeNode: function removeNodeFromLocalStorage(node) {
    try {
      localStorage.removeItem(_localStorage.keys.node.byNode(node));
    } catch (e) {
      // ignore
    }
  },
  node: {
    save: function saveNode(node) {
      if (isString(node)) {
        node = idNode(node);
      }
      if (isDom(node)) {
        node = domNode(node);
      }
      if (node && isNode(node)) {
        try {
          localStorage[_localStorage.keys.node.byNode(node)] = JSON.stringify(stripNode(node));
        } catch (e) {
          // Ignore 5MB localStorage limit; IndexedDB stores full payload
        }
      }
    },
    load: function loadNodeById(id) {
      return JSON.parse(localStorage[_localStorage.keys.node.byId(id)]);
    }
  },

  save: function save(node = null, save_ids = true) {
    let nodes2save = [];
    if (node === null) {
      nodes2save = _NODES;
      save_ids = true;
    } else if (typeof node === 'string') {
      if (node === 'ids') {
        save_ids = true;
      } else if (node === 'places' || node === 'links') {
        save_ids = false;
      } else {
        const found = idNode(node);
        if (found) nodes2save = [found];
      }
    } else if (Array.isArray(node)) {
      nodes2save = node;
      save_ids = true;
    } else if (isDom(node) || isNode(node)) {
      nodes2save = [node];
    }

    nodes2save.forEach(_localStorage.node.save);

    if (save_ids) {
      _localStorage.nodeIDs.save();
    }

    _localStorage.places.save();
    _localStorage.links.save();

    try {
      localStorage['noteplace.history'] = JSON.stringify(_HISTORY || []);
      localStorage['noteplace.history_current'] = _HISTORY_CURRENT_ID || '';
    } catch (e) {
      // Fallback gracefully when history exceeds localStorage quota
    }

    if (typeof _NP_DB !== 'undefined') {
      _NP_DB.scheduleSaveCurrentBoard();
    }
  },

  places_key: 'noteplace.places',
  places: {
    save: function () {
      try {
        if (typeof _PLACES !== 'undefined' && _PLACES) {
          localStorage[_localStorage.places_key] = JSON.stringify(stripPlace(_PLACES));
        }
      } catch (e) {
        // ignore
      }
    },
    load: function () {
      return JSON.parse(localStorage[_localStorage.places_key]);
    }
  },

  links: {
    save: function () {
      try {
        if (typeof _LINKS !== 'undefined') {
          localStorage[_localStorage.keys.links] = JSON.stringify(_LINKS);
        }
      } catch (e) {
        // ignore
      }
    },
    load: function () {
      const raw = localStorage[_localStorage.keys.links];
      return raw ? JSON.parse(raw) : [];
    }
  }
};

save = _localStorage.save;
