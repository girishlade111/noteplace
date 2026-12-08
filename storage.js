// IndexedDB persistence layer for Noteplace (multi-board + large media support)
const _NP_DB = {
  dbName: 'noteplace_db_v1',
  version: 1,
  storeName: 'boards',
  metaStore: 'meta',
  db: null,
  currentBoardId: localStorage.getItem('noteplace.activeBoardId') || 'default',
  saveTimer: null,

  open: function () {
    return new Promise((resolve) => {
      if (_NP_DB.db) {
        resolve(_NP_DB.db);
        return;
      }
      if (!window.indexedDB) {
        resolve(null);
        return;
      }
      const req = indexedDB.open(_NP_DB.dbName, _NP_DB.version);
      req.onupgradeneeded = function (e) {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(_NP_DB.storeName)) {
          db.createObjectStore(_NP_DB.storeName, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(_NP_DB.metaStore)) {
          db.createObjectStore(_NP_DB.metaStore, { keyPath: 'key' });
        }
      };
      req.onsuccess = function (e) {
        _NP_DB.db = e.target.result;
        resolve(_NP_DB.db);
      };
      req.onerror = function () {
        resolve(null);
      };
    });
  },

  getAllBoards: async function () {
    const db = await _NP_DB.open();
    if (!db) return [];
    return new Promise((resolve) => {
      const tx = db.transaction(_NP_DB.storeName, 'readonly');
      const store = tx.objectStore(_NP_DB.storeName);
      const req = store.getAll();
      req.onsuccess = function () {
        resolve(req.result || []);
      };
      req.onerror = function () {
        resolve([]);
      };
    });
  },

  getBoard: async function (boardId) {
    const db = await _NP_DB.open();
    if (!db) return null;
    return new Promise((resolve) => {
      const tx = db.transaction(_NP_DB.storeName, 'readonly');
      const store = tx.objectStore(_NP_DB.storeName);
      const req = store.get(boardId);
      req.onsuccess = function () {
        resolve(req.result || null);
      };
      req.onerror = function () {
        resolve(null);
      };
    });
  },

  putBoard: async function (boardObj) {
    const db = await _NP_DB.open();
    if (!db) return false;
    return new Promise((resolve) => {
      const tx = db.transaction(_NP_DB.storeName, 'readwrite');
      const store = tx.objectStore(_NP_DB.storeName);
      const req = store.put(boardObj);
      req.onsuccess = function () {
        resolve(true);
      };
      req.onerror = function () {
        resolve(false);
      };
    });
  },

  deleteBoard: async function (boardId) {
    const db = await _NP_DB.open();
    if (!db) return false;
    return new Promise((resolve) => {
      const tx = db.transaction(_NP_DB.storeName, 'readwrite');
      const store = tx.objectStore(_NP_DB.storeName);
      const req = store.delete(boardId);
      req.onsuccess = function () {
        resolve(true);
      };
      req.onerror = function () {
        resolve(false);
      };
    });
  },

  scheduleSaveCurrentBoard: function () {
    clearTimeout(_NP_DB.saveTimer);
    if (typeof updateSaveIndicator === 'function') {
      updateSaveIndicator('saving');
    }
    _NP_DB.saveTimer = setTimeout(async function () {
      await _NP_DB.saveCurrentBoardNow();
    }, 180);
  },

  saveCurrentBoardNow: async function () {
    if (typeof saveToG !== 'function') return;
    const existing = await _NP_DB.getBoard(_NP_DB.currentBoardId);
    const snapshot = saveToG(true);
    const boardRecord = {
      id: _NP_DB.currentBoardId,
      name: (existing && existing.name) || (_NP_DB.currentBoardId === 'default' ? 'Main Workspace' : 'Board'),
      updatedAt: Date.now(),
      createdAt: (existing && existing.createdAt) || Date.now(),
      data: snapshot
    };
    await _NP_DB.putBoard(boardRecord);
    if (typeof updateSaveIndicator === 'function') {
      updateSaveIndicator('saved');
    }
  },

  migrateFromLegacyLocalStorageIfNeeded: async function () {
    const boards = await _NP_DB.getAllBoards();
    if (boards.length > 0) {
      return boards;
    }
    // Check if legacy localStorage has nodes
    let legacyNodes = null;
    try {
      const rawIds = localStorage.getItem('noteplace.node_ids');
      if (rawIds) {
        const ids = JSON.parse(rawIds);
        legacyNodes = ids.map(id => JSON.parse(localStorage.getItem('noteplace.node_' + id))).filter(Boolean);
      }
    } catch (e) {
      legacyNodes = null;
    }
    let legacyPlaces = null;
    try {
      const rawPlaces = localStorage.getItem('noteplace.places');
      if (rawPlaces) legacyPlaces = JSON.parse(rawPlaces);
    } catch (e) {
      legacyPlaces = null;
    }
    let legacyHistory = [];
    let legacyHistoryCurrent = null;
    try {
      const rawHist = localStorage.getItem('noteplace.history');
      if (rawHist) legacyHistory = JSON.parse(rawHist) || [];
      legacyHistoryCurrent = localStorage.getItem('noteplace.history_current') || null;
    } catch (e) {
      legacyHistory = [];
    }

    const initialData = {
      T: [0, 0],
      S: 1,
      nodes: legacyNodes && legacyNodes.length ? legacyNodes : nodes_default.map(stripNode),
      places: legacyPlaces || stripPlace(_PLACES_default),
      links: legacyNodes ? [] : (typeof links_default !== 'undefined' ? links_default.slice() : []),
      history: legacyHistory,
      history_current_id: legacyHistoryCurrent
    };

    const defaultBoard = {
      id: 'default',
      name: 'Main Workspace',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      data: initialData
    };
    await _NP_DB.putBoard(defaultBoard);
    _NP_DB.currentBoardId = 'default';
    localStorage.setItem('noteplace.activeBoardId', 'default');
    return [defaultBoard];
  }
};
