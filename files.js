const imageFileTypes = [
  'image/apng',
  'image/avif',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/svg+xml',
  'image/webp',
  'image/bmp',
  'image/x-icon',
  'image/tiff'
];

function isImage(file) {
  return imageFileTypes.indexOf(file.type) >= 0;
}

function defaultFilename() {
  return 'Noteplace_' + date2str(new Date()) + '.json';
}

_('#save').addEventListener('click', function () {
  _('#modal-input').value = defaultFilename();
  _('#modal-save').style.display = '';
  _('#exampleModalLabel').innerHTML = 'Save to local file:';

  _('#modal-save').onclick = function () {
    download(
      _('#modal-input').value,
      JSON.stringify(saveToG(), null, 2)
    );
  };
  _('#modal-list').innerHTML = '';
}, false);

function saveToG(add_history = true) {
  const G = {
    T: _View.state.T,
    S: _View.state.S,
    nodes: (
      add_history
        ? _NODES
        : _NODES.filter(node => !node.deleted)
    ).map(stripNode),
    places: stripPlace(),
    links: typeof _LINKS !== 'undefined' ? copy(_LINKS) : []
  };
  if (add_history) {
    G.history = _HISTORY || [];
    G.history_current_id = _HISTORY_CURRENT_ID || null;
  }
  return G;
}

let _G = null;
function loadFromG(G) {
  if (!G) return;
  _G = G;

  _View.goto(G, false, true);

  if ('places' in G && G.places) {
    _PLACES = G.places;
  } else {
    _PLACES = stripPlace(_PLACES_default);
  }
  fillPlaces();

  $('.node').remove();
  _NODES = [];
  _selected_DOM = [];
  gen_DOMId2nodej();

  (G.nodes || []).map(stripNode).forEach(node => newNode(node, false, true));

  if (typeof _LINKS !== 'undefined') {
    _LINKS = Array.isArray(G.links) ? copy(G.links) : [];
  }

  redraw();

  if ('history' in G && Array.isArray(G.history)) {
    _HISTORY = G.history;
    if ('history_current_id' in G) {
      _HISTORY_CURRENT_ID = G.history_current_id;
    } else {
      _HISTORY_CURRENT_ID = lastHistoryID();
    }
    genHistIDMap();
    fillHistoryList();
  } else {
    clearAllHistory();
  }
  if (typeof updateUndoRedoEnabled === 'function') updateUndoRedoEnabled();
  if (typeof renderLinks === 'function') renderLinks();
  if (typeof refreshTagFilterBar === 'function') refreshTagFilterBar();
  if (typeof refreshListView === 'function') refreshListView();
  if (typeof refreshMinimap === 'function') refreshMinimap();
  if (typeof refreshLandmarks === 'function') refreshLandmarks();
}

_('#file').oninput = function () {
  if (!this.files || !this.files[0]) return;
  const fr = new FileReader();
  fr.onload = function () {
    try {
      loadFromG(JSON.parse(fr.result));
      _localStorage.save();
      toast('Loaded board from file.');
    } catch (err) {
      toast('Invalid Noteplace JSON file.');
    }
    _('#file').value = '';
  };
  fr.readAsText(this.files[0]);
};
