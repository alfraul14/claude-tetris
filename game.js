'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - pale blue
  '#ffb74d', // L - orange
  '#f48fb1', // Ring - pink
  '#ff7043', // Bomb - orange-red
];

// Darker variants for better contrast on the light theme.
const COLORS_LIGHT = [
  null,
  '#00acc1', // I
  '#fbc02d', // O
  '#8e24aa', // T
  '#43a047', // S
  '#e53935', // Z
  '#1e88e5', // J
  '#fb8c00', // L
  '#d81b60', // Ring
  '#d84315', // Bomb
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // Ring (3x3, hueco central)
  [[9,9],[9,9]],                               // Bomb (2x2, special: never drawn randomly)
];

const BOMB = 9;
const BOMB_EVERY = 3;   // lines between bombs
const BOMB_POINTS = 10; // points per destroyed cell

const LINE_SCORES = [0, 100, 300, 500, 800];

// Palettes for the skins that don't reuse COLORS.
const NEON_COLORS = [null, '#00f0ff', '#fff200', '#ff00ff', '#39ff14', '#ff2a3d', '#3d7bff', '#ff9100', '#ff4fd8', '#ff6d00'];
const PASTEL_COLORS = [null, '#a0e7e5', '#fff1a8', '#d5b8f0', '#b9f0c4', '#ffb3ba', '#b3d4ff', '#ffd0a6', '#ffc2e2', '#ffab91'];

function roundedRectPath(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

// Each skin: a palette (paletteLight is used in the light theme when present) and a block renderer.
// drawBlock() dispatches to the active one. Renderers receive the resolved color, not the index.
const SKINS = {
  retro: {
    palette: COLORS,
    paletteLight: COLORS_LIGHT,
    drawBlock(context, x, y, color, size) {
      context.fillStyle = color;
      context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
      context.fillStyle = highlightColor;
      context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
    },
  },
  neon: {
    palette: NEON_COLORS,
    drawBlock(context, x, y, color, size) {
      const px = x * size + 3, py = y * size + 3, s = size - 6;
      const alpha = context.globalAlpha;
      context.shadowColor = color;
      context.shadowBlur = 12;
      context.globalAlpha = alpha * 0.25;
      context.fillStyle = color;
      context.fillRect(px, py, s, s);
      context.globalAlpha = alpha;
      context.lineWidth = 2;
      context.strokeStyle = color;
      context.strokeRect(px + 1, py + 1, s - 2, s - 2);
    },
  },
  pastel: {
    palette: PASTEL_COLORS,
    drawBlock(context, x, y, color, size) {
      roundedRectPath(context, x * size + 2, y * size + 2, size - 4, size - 4, 8);
      context.fillStyle = color;
      context.fill();
      context.lineWidth = 2;
      context.strokeStyle = 'rgba(255, 255, 255, 0.6)';
      context.stroke();
    },
  },
  pixel: {
    palette: COLORS,
    drawBlock(context, x, y, color, size) {
      const px = x * size, py = y * size;
      const p = Math.max(2, Math.floor(size / 6)); // one "pixel" of a 6x6 cell grid
      const n = Math.floor(size / p);
      context.fillStyle = color;
      context.fillRect(px, py, size, size);
      // light bevel top/left, dark bevel bottom/right
      context.fillStyle = 'rgba(255, 255, 255, 0.45)';
      context.fillRect(px, py, size, p);
      context.fillRect(px, py, p, size);
      context.fillStyle = 'rgba(0, 0, 0, 0.35)';
      context.fillRect(px, py + size - p, size, p);
      context.fillRect(px + size - p, py, p, size);
      // checker texture inside the bevel
      context.fillStyle = 'rgba(0, 0, 0, 0.18)';
      for (let i = 1; i < n - 1; i++)
        for (let j = 1; j < n - 1; j++)
          if ((i + j) % 2 === 0) context.fillRect(px + i * p, py + j * p, p, p);
    },
  },
};

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeBtn = document.getElementById('theme-toggle');
const pauseMenu = document.getElementById('pause-menu');
const pauseMain = document.getElementById('pause-main');
const pauseControls = document.getElementById('pause-controls');
const resumeBtn = document.getElementById('resume-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const controlsBtn = document.getElementById('controls-btn');
const backBtn = document.getElementById('back-btn');
const startLevelSel = document.getElementById('start-level');

// Theme: saved choice wins; otherwise follow prefers-color-scheme (dark if unsupported).
const lightQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
let theme = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
let gridColor, highlightColor;

function readThemeColors() {
  const s = getComputedStyle(document.documentElement);
  gridColor = s.getPropertyValue('--grid-line').trim();
  highlightColor = s.getPropertyValue('--block-highlight').trim();
}

function getSavedTheme() {
  try {
    const t = localStorage.getItem('theme');
    return t === 'light' || t === 'dark' ? t : null;
  } catch (e) {
    return null;
  }
}

function applyTheme(t) {
  theme = t;
  document.documentElement.setAttribute('data-theme', t);
  const isLight = t === 'light';
  themeBtn.textContent = isLight ? '☀️' : '🌙';
  themeBtn.setAttribute('aria-pressed', String(isLight));
  themeBtn.setAttribute('aria-label', isLight ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro');
  readThemeColors();
  if (next) drawNext();
  if (current && (paused || gameOver)) draw();
}

themeBtn.addEventListener('click', () => {
  const t = theme === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('theme', t); } catch (e) {}
  applyTheme(t);
  themeBtn.blur(); // keep Space (hard drop) from re-triggering the button
});

if (lightQuery) {
  lightQuery.addEventListener('change', e => {
    if (!getSavedTheme()) applyTheme(e.matches ? 'light' : 'dark');
  });
}

let bombPending, nextBombLines;
let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId, inputLockUntil;
let combo, bestComboRun, highlightIndex; // per game: reset in init()

// Preference, not per-game state: deliberately NOT reset by init().
let startLevel = 1;

// Skin: visual style of the blocks. Saved in localStorage like the theme.
const skinSelect = document.getElementById('skin-select');
let skin = 'retro';

function isSkinName(name) {
  return Object.prototype.hasOwnProperty.call(SKINS, name);
}

function getSavedSkin() {
  try {
    const s = localStorage.getItem('skin');
    return isSkinName(s) ? s : null;
  } catch (e) {
    return null;
  }
}

function applySkin(name) {
  skin = isSkinName(name) ? name : 'retro';
  document.documentElement.setAttribute('data-skin', skin);
  skinSelect.value = skin;
  readThemeColors();
  if (next) drawNext();
  if (current && (paused || gameOver)) draw();
}

skinSelect.addEventListener('change', () => {
  try { localStorage.setItem('skin', skinSelect.value); } catch (e) {}
  applySkin(skinSelect.value);
  skinSelect.blur(); // keep arrow keys and Space from changing the select
});

// ---- Records (localStorage) ----
const RECORDS_KEY = 'tetris-records';
const MAX_RECORDS = 5;
const MINI_RECORDS = 2; // puestos que se muestran en el panel lateral

const recordsMini = document.getElementById('records-mini');
const recordsFull = document.getElementById('records-full');
const gameoverExtra = document.getElementById('gameover-extra');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const bestComboEl = document.getElementById('best-combo');
const bestLinesEl = document.getElementById('best-lines');
const resetRecordsBtn = document.getElementById('reset-records');

function emptyRecords() {
  return { scores: [], bestCombo: 0, maxLines: 0 };
}

function loadRecords() {
  try {
    const data = JSON.parse(localStorage.getItem(RECORDS_KEY));
    if (!data || !Array.isArray(data.scores)) return emptyRecords();
    return {
      scores: data.scores
        .filter(e => e && typeof e.name === 'string' && Number.isFinite(e.score))
        .slice(0, MAX_RECORDS),
      bestCombo: Number.isFinite(data.bestCombo) ? data.bestCombo : 0,
      maxLines: Number.isFinite(data.maxLines) ? data.maxLines : 0,
    };
  } catch (e) {
    return emptyRecords();
  }
}

function saveRecords() {
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(records)); } catch (e) {}
}

// Fills an <ol> with score rows. Uses textContent only: the name is user input.
function fillList(listEl, entries, marked) {
  listEl.replaceChildren();
  if (entries.length === 0) {
    const li = document.createElement('li');
    li.textContent = '—';
    listEl.appendChild(li);
    return;
  }
  entries.forEach((entry, i) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'rec-name';
    name.textContent = entry.name;
    const pts = document.createElement('span');
    pts.className = 'rec-score';
    pts.textContent = entry.score.toLocaleString();
    li.append(name, pts);
    if (i === marked) li.classList.add('highlight');
    listEl.appendChild(li);
  });
}

function renderRecords() {
  fillList(recordsMini, records.scores.slice(0, MINI_RECORDS), highlightIndex);
  fillList(recordsFull, records.scores, highlightIndex);
  bestComboEl.textContent = records.bestCombo;
  bestLinesEl.textContent = records.maxLines;
}

let records = loadRecords();

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function makePiece(type) {
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function randomPiece() {
  // The bomb (last type) is excluded from the random draw.
  const type = Math.floor(Math.random() * (PIECES.length - 2)) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    combo++;
    bestComboRun = Math.max(bestComboRun, combo);
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = startLevel + Math.floor(lines / 10);
    dropInterval = speedFor(level);
    while (lines >= nextBombLines) {
      bombPending = true;
      nextBombLines += BOMB_EVERY;
    }
    updateHUD();
  } else {
    combo = 0; // lockPiece() runs this after every lock, so a clear-less piece breaks the combo
  }
}

// Bomb explosion: the 2x2 bomb expands one cell in every direction (4x4 area, clipped to the board).
// Cells above the blast collapse down by the blast height; points per destroyed cell.
function explode() {
  const x0 = Math.max(0, current.x - 1), x1 = Math.min(COLS - 1, current.x + current.shape[0].length);
  const y0 = Math.max(0, current.y - 1), y1 = Math.min(ROWS - 1, current.y + current.shape.length);
  const h = y1 - y0 + 1;
  let destroyed = 0;
  for (let c = x0; c <= x1; c++) {
    for (let r = y0; r <= y1; r++) {
      if (board[r][c]) destroyed++;
      board[r][c] = 0;
    }
    for (let r = y0 - 1; r >= 0; r--) {
      board[r + h][c] = board[r][c];
      board[r][c] = 0;
    }
  }
  score += destroyed * BOMB_POINTS;
  updateHUD();
}

function speedFor(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  if (current.type === BOMB) explode();
  else merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  if (bombPending) {
    next = makePiece(BOMB);
    bombPending = false;
  } else {
    next = randomPiece();
  }
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const def = SKINS[skin];
  const palette = theme === 'light' && def.paletteLight ? def.paletteLight : def.palette;
  context.globalAlpha = alpha ?? 1;
  def.drawBlock(context, x, y, palette[colorIndex], size);
  if (colorIndex === BOMB) {
    context.shadowBlur = 0; // skin glow must not apply to the bomb icon
    drawBombIcon(context, x * size, y * size, size);
  }
  context.globalAlpha = 1;
  context.shadowBlur = 0; // neon glow must not leak into the next block
}

// Vector bomb icon (body, shine, fuse and spark) drawn inside one cell.
function drawBombIcon(context, px, py, size) {
  const cx = px + size * 0.46;
  const cy = py + size * 0.58;
  const r = size * 0.28;
  context.fillStyle = '#1a1a1a';
  context.beginPath();
  context.arc(cx, cy, r, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = 'rgba(255,255,255,0.6)';
  context.beginPath();
  context.arc(cx - r * 0.35, cy - r * 0.35, r * 0.25, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = '#1a1a1a';
  context.lineWidth = Math.max(1.5, size * 0.07);
  context.beginPath();
  context.moveTo(cx + r * 0.6, cy - r * 0.8);
  context.quadraticCurveTo(cx + r * 1.0, cy - r * 1.5, cx + r * 1.4, cy - r * 1.5);
  context.stroke();
  context.fillStyle = '#ffd400';
  context.beginPath();
  context.arc(cx + r * 1.45, cy - r * 1.55, size * 0.07, 0, Math.PI * 2);
  context.fill();
}

function drawGrid() {
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // On game over, current is the piece that could not spawn and overlaps the stack: skip it.
  if (gameOver) return;

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  draw(); // final frame: locked board only, the loop no longer draws it

  records.bestCombo = Math.max(records.bestCombo, bestComboRun);
  records.maxLines = Math.max(records.maxLines, lines);
  const lastScore = records.scores.length ? records.scores[records.scores.length - 1].score : 0;
  const qualifies = score > 0 && (records.scores.length < MAX_RECORDS || score > lastScore);
  saveRecords();

  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  nameInput.value = '';
  nameForm.classList.toggle('hidden', !qualifies);
  gameoverExtra.classList.remove('hidden');
  renderRecords();
  overlay.classList.remove('hidden');
  if (qualifies) nameInput.focus();
}

function showControlsView(show) {
  pauseMain.classList.toggle('hidden', show);
  pauseControls.classList.toggle('hidden', !show);
}

function openPauseMenu() {
  paused = true;
  cancelAnimationFrame(animId);
  startLevelSel.value = String(startLevel);
  showControlsView(false);
  pauseMenu.classList.remove('hidden');
  resumeBtn.focus();
}

// Blur first: a focused button that gets hidden could be re-clicked by a later Space/Enter.
function hidePauseMenu() {
  if (pauseMenu.contains(document.activeElement)) document.activeElement.blur();
  pauseMenu.classList.add('hidden');
  showControlsView(false);
}

function closePauseMenu() {
  paused = false;
  hidePauseMenu();
  // Ignore keys for a moment so a press that led back to the game doesn't move the piece.
  inputLockUntil = performance.now() + 150;
  lastTime = performance.now();
  loop(lastTime);
}

function togglePause() {
  if (gameOver) return;
  if (paused) closePauseMenu();
  else openPauseMenu();
}

function loop(ts) {
  if (gameOver) return;
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  // endGame() may have run during this frame (spawn after lockPiece): don't reschedule.
  if (gameOver) return;
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = startLevel;
  bombPending = false;
  nextBombLines = BOMB_EVERY;
  paused = false;
  gameOver = false;
  dropInterval = speedFor(level);
  dropAccum = 0;
  inputLockUntil = 0;
  combo = 0;
  bestComboRun = 0;
  highlightIndex = -1;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  renderRecords();
  gameoverExtra.classList.add('hidden');
  overlay.classList.add('hidden');
  hidePauseMenu();
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.code === 'Escape') {
    if (gameOver) return;
    // Esc inside the controls view goes back to the main pause menu, not out of pause.
    if (paused && !pauseControls.classList.contains('hidden')) {
      showControlsView(false);
      controlsBtn.focus();
      return;
    }
    togglePause();
    return;
  }
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  if (performance.now() < inputLockUntil) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);
pauseRestartBtn.addEventListener('click', init);
resumeBtn.addEventListener('click', closePauseMenu);
controlsBtn.addEventListener('click', () => { showControlsView(true); backBtn.focus(); });
backBtn.addEventListener('click', () => { showControlsView(false); controlsBtn.focus(); });
startLevelSel.addEventListener('change', () => {
  startLevel = Number(startLevelSel.value); // applies from the next game, not the current one
});

nameForm.addEventListener('submit', e => {
  e.preventDefault();
  if (nameForm.classList.contains('hidden')) return;
  const entry = { name: nameInput.value.trim() || 'Anónimo', score };
  records.scores.push(entry);
  records.scores.sort((a, b) => b.score - a.score);
  records.scores = records.scores.slice(0, MAX_RECORDS);
  highlightIndex = records.scores.indexOf(entry);
  saveRecords();
  nameForm.classList.add('hidden');
  nameInput.blur();
  renderRecords();
});

resetRecordsBtn.addEventListener('click', () => {
  if (confirm('¿Borrar todos los records?')) {
    records = emptyRecords();
    highlightIndex = -1;
    try { localStorage.removeItem(RECORDS_KEY); } catch (e) {}
    renderRecords();
  }
  resetRecordsBtn.blur(); // keep Space (hard drop) from re-triggering the button
});

applyTheme(theme);
applySkin(getSavedSkin() || 'retro');
init();
