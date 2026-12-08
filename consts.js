// Practical zoom limits for smooth interactive zooming (5% to 800%),
// while explicit URL/Place jumps still support deep zoom if needed.
const zoomMax = 8;
const zoomMin = 0.05;
const zoomDeepMax = 1e14;
const zoomDeepMin = 1e-15;

const zoomK = 1.15;

const container = _('#container');
const node_container = _('#node_container');

const md = new Remarkable('full', {
  html: true,
  linkify: true,
  typographer: true
});

const BODY = document.getElementsByTagName('body')[0];

const APP_SETTINGS = {
  scrollMode: localStorage.getItem('noteplace.scrollMode') || 'pan', // 'pan' | 'zoom'
  snapToGrid: localStorage.getItem('noteplace.snapToGrid') === 'true',
  gridSize: 24,
  showGrid: localStorage.getItem('noteplace.showGrid') !== 'false',
  showMinimap: localStorage.getItem('noteplace.showMinimap') !== 'false',
  theme: localStorage.getItem('noteplace.theme') || 'light',
  viewMode: localStorage.getItem('noteplace.viewMode') || 'canvas' // 'canvas' | 'list'
};

function saveAppSetting(key, value) {
  APP_SETTINGS[key] = value;
  try {
    localStorage.setItem('noteplace.' + key, String(value));
  } catch (e) {
    // ignore storage quota error for tiny settings
  }
}

const CARD_COLORS = [
  { id: 'default', label: 'Paper', bg: 'transparent', cardBg: 'var(--np-card-bg)', border: 'var(--np-card-border)' },
  { id: 'yellow', label: 'Butter', bg: '#fef3c7', cardBg: '#fef3c7', border: '#f59e0b' },
  { id: 'mint', label: 'Mint', bg: '#d1fae5', cardBg: '#d1fae5', border: '#10b981' },
  { id: 'sky', label: 'Sky', bg: '#dbeafe', cardBg: '#dbeafe', border: '#3b82f6' },
  { id: 'lavender', label: 'Lavender', bg: '#ede9fe', cardBg: '#ede9fe', border: '#8b5cf6' },
  { id: 'peach', label: 'Peach', bg: '#ffe4e6', cardBg: '#ffe4e6', border: '#f43f5e' }
];
