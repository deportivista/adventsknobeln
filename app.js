'use strict';

const YEAR = 2026;
const DAYS = window.adventPuzzles;
const PREVIEW = new URLSearchParams(location.search).get('vorschau') === '1';
const STORAGE = 'adventsknobeln-' + YEAR + (PREVIEW ? '-vorschau' : '');
const TYPES = {
  trail: { name: 'Schneespur', icon: '⌇', instruction: 'Verbinde die Zahlen der Reihe nach und fülle jedes Feld mit deiner Spur.' },
  lights: { name: 'Winterlichter', icon: '☾', instruction: 'Drei Kerzen und drei Monde pro Zeile und Spalte. Achte auf die Zeichen zwischen den Feldern.' },
  stars: { name: 'Sternenfelder', icon: '✦', instruction: 'Ein Stern pro Zeile, Spalte und Gebiet. Zwei Sterne dürfen sich auch über Eck nicht berühren.' },
};
const REGION_COLORS = ['#f2d7bc', '#cedfd3', '#d7ddf4', '#f0d1d8', '#e7ddab', '#decee9', '#c8e4e9', '#e1e4b8'];
const SYMBOLS = { 0: '🕯', 1: '☾' };
const byId = id => document.getElementById(id);
const board = byId('board');
const fallbackStorage = new Map();
const berlin = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: 'numeric', day: 'numeric',
});
let current = null;
let pointer = null;

function calendarDate(now = new Date()) {
  return Object.fromEntries(berlin.formatToParts(now).map(({type, value}) => [type, +value]));
}

function releasedDay(date = calendarDate()) {
  if (PREVIEW) return 24;
  if (date.year < YEAR || (date.year === YEAR && date.month < 12)) return 0;
  return date.year > YEAR ? 24 : Math.min(24, date.day);
}

function stateKey(day, type) {
  return [STORAGE, day, type].join(':');
}

function readState(day, type) {
  const key = stateKey(day, type);
  try {
    return JSON.parse(localStorage.getItem(key)) || fallbackStorage.get(key) || {};
  } catch {
    return fallbackStorage.get(key) || {};
  }
}

function saveState(active) {
  const key = stateKey(active.day, active.type);
  const state = { values: active.values.slice(), solved: active.solved };
  fallbackStorage.set(key, state);
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // The current tab remains playable when storage is disabled.
  }
}

function countSolved(day) {
  return Object.keys(TYPES).filter(type => readState(day, type).solved).length;
}

function element(tag, className, content) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (content !== undefined) el.textContent = content;
  return el;
}

function gameIcon(type) {
  const icon = element('span', 'game-icon ' + type + '-icon', TYPES[type].icon);
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function renderCalendar() {
  const date = calendarDate();
  const available = releasedDay(date);
  const progress = DAYS.map((_, i) => countSolved(i + 1));
  byId('calendar-progress').textContent = progress.filter(n => n === 3).length + ' von 24 gelöst';
  const doors = document.createDocumentFragment();
  for (let day = 1; day <= DAYS.length; day++) {
    const unlocked = day <= available;
    const today = !PREVIEW && date.year === YEAR && date.month === 12 && date.day === day;
    const solved = progress[day - 1];
    const door = element(unlocked ? 'a' : 'div',
      'door' + (unlocked ? '' : ' locked') + (today ? ' today' : ''));
    if (unlocked) door.href = '#tag-' + day;
    door.dataset.complete = String(solved === 3);
    if (today) door.setAttribute('aria-current', 'date');
    const status = unlocked ? (solved ? solved + ' / 3 gelöst' : today ? 'Heute' : 'Öffnen') : 'Geschlossen';
    door.setAttribute('aria-label', day + '. Dezember, ' + status);
    door.append(element('span', 'door-number', String(day)), element('span', 'door-status', status));
    doors.append(door);
  }
  byId('doors').replaceChildren(doors);
  const start = byId('start-button');
  const message = byId('opening-message');
  start.hidden = !available;
  message.hidden = Boolean(available);
  message.textContent = 'Das erste Türchen öffnet sich am 1. Dezember ' + YEAR + '.';
  start.textContent = PREVIEW ? 'Türchen 1 ausprobieren'
    : available < 24 ? 'Heutiges Türchen öffnen' : 'Türchen 24 öffnen';
}

function baseline(type, puzzle) {
  if (type === 'trail') return [puzzle.checkpoints[0]];
  const values = Array(puzzle.n ** 2).fill(type === 'lights' ? null : 0);
  if (type === 'lights') puzzle.givens.forEach(([i, value]) => { values[i] = value; });
  else puzzle.givens.forEach(i => { values[i] = 2; });
  return values;
}

function showRoute() {
  const match = /^#tag-(\d{1,2})(?:-(trail|lights|stars))?$/.exec(location.hash);
  const day = match ? Number(match[1]) : 0;
  if (!day || day > releasedDay() || !DAYS[day - 1]) {
    current = null;
    byId('calendar-view').hidden = false;
    byId('day-view').hidden = true;
    renderCalendar();
    return;
  }
  const type = match[2] || 'trail';
  const puzzle = DAYS[day - 1][type];
  const stored = readState(day, type);
  const initial = baseline(type, puzzle);
  const storedValues = Array.isArray(stored.values) &&
    (type === 'trail' ? stored.values[0] === initial[0] && stored.values.length <= puzzle.n ** 2
      : stored.values.length === initial.length);
  current = {
    day, type, puzzle, initial, values: storedValues ? stored.values : initial.slice(),
    solved: stored.solved === true, history: [], cells: [], tool: 'star', issues: new Set(), hint: -1,
  };
  byId('calendar-view').hidden = true;
  byId('day-view').hidden = false;
  byId('day-date').textContent = day + '. Dezember';
  byId('day-title').textContent = 'Türchen ' + day;
  byId('game-title').textContent = TYPES[type].name;
  byId('game-instruction').textContent = TYPES[type].instruction;
  renderSelector();
  buildBoard();
  refresh();
  setStatus(current.solved ? 'Dieses Spiel hast du schon gelöst.' : defaultStatus());
  byId('day-title').focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function renderSelector() {
  const { day, type } = current;
  const nav = Object.entries(TYPES).map(([key, game]) => {
    const link = element('a', 'game-link');
    const solved = readState(day, key).solved;
    link.href = '#tag-' + day + '-' + key;
    link.append(gameIcon(key), document.createTextNode(game.name),
      element('span', solved ? 'is-solved' : '', solved ? '✓' : ''));
    if (solved) link.setAttribute('aria-label', game.name + ', gelöst');
    if (key === type) link.setAttribute('aria-current', 'page');
    return link;
  });
  byId('game-selector').replaceChildren(...nav);
  byId('day-progress').textContent = countSolved(day) + ' von 3 gelöst';
}

function buildBoard() {
  const { puzzle, type } = current;
  const { n } = puzzle;
  const toolPanel = byId('game-tools');
  const tools = [];
  if (type === 'stars') {
    for (const [tool, label] of [['star', 'Stern setzen'], ['mark', 'Feld markieren']]) {
      const button = element('button', '', label);
      button.type = 'button';
      button.addEventListener('click', () => {
        current.tool = tool;
        tools.forEach(entry => entry.setAttribute('aria-pressed', String(entry === button)));
      });
      button.setAttribute('aria-pressed', String(tool === 'star'));
      tools.push(button);
    }
  }
  toolPanel.replaceChildren(...tools);
  toolPanel.hidden = !tools.length;

  board.className = 'board ' + type;
  board.style.setProperty('--size', n);
  board.setAttribute('role', 'group');
  board.setAttribute('aria-label', TYPES[type].name + ', ' + n + ' mal ' + n + ' Felder');
  const cells = [];
  for (let i = 0; i < n ** 2; i++) {
    const node = element('button', 'cell');
    node.type = 'button';
    node.dataset.index = i;
    node.tabIndex = i === 0 ? 0 : -1;
    const row = Math.floor(i / n), col = i % n;
    if (row === 0 && col === n - 1) node.classList.add('top-right');
    if (row === n - 1) node.classList.add('last-row');
    if (col === n - 1) node.classList.add('last-column');
    if (row === n - 1 && col === 0) node.classList.add('bottom-left');
    const value = element('span', 'cell-value');
    value.setAttribute('aria-hidden', 'true');
    node.append(value);
    if (type === 'stars') {
      const region = puzzle.regions[i];
      node.style.setProperty('--region-color', REGION_COLORS[region]);
    }
    cells.push({ node, value });
  }
  current.cells = cells;
  const decorations = [];
  if (type === 'trail') {
    current.numbers = new Map(puzzle.checkpoints.map((cell, i) => [cell, i + 1]));
    current.walls = new Set(puzzle.walls.map(([a, b]) => edgeKey(a, b)));
    for (const [a, b] of puzzle.walls) cells[a].node.classList.add(b - a === 1 ? 'wall-right' : 'wall-bottom');
  }
  if (type === 'lights') {
    for (const [a, b, relation] of puzzle.edges) {
      const mark = element('span', 'relation', relation ? '×' : '=');
      mark.setAttribute('aria-hidden', 'true');
      mark.style.left = (((a % n + b % n) / 2 + .5) * 100 / n) + '%';
      mark.style.top = (((Math.floor(a / n) + Math.floor(b / n)) / 2 + .5) * 100 / n) + '%';
      decorations.push(mark);
    }
  }
  board.replaceChildren(...cells.map(cell => cell.node), ...decorations);
}

function direction(currentCell, other, n) {
  if (other === currentCell - n) return 'vertical up';
  if (other === currentCell + n) return 'vertical down';
  if (other < currentCell) return 'horizontal left';
  return 'horizontal right';
}

function refresh() {
  const { cells, values, type, puzzle, hint, issues, initial } = current;
  const { n } = puzzle;
  cells.forEach(({node, value}, i) => {
    const label = ['Zeile ' + (Math.floor(i / n) + 1), 'Spalte ' + (i % n + 1)];
    node.classList.toggle('issue', issues.has(i));
    node.classList.toggle('step-hint', i === hint);
    if (type === 'trail') {
      node.querySelectorAll('.trail-segment').forEach(segment => segment.remove());
      const position = values.indexOf(i);
      const number = current.numbers.get(i);
      value.className = 'cell-value' + (number ? ' checkpoint' : '');
      value.textContent = number || '';
      if (number) label.push('Zahl ' + number);
      for (const [other, side] of [[i - n, 'oben'], [i + n, 'unten'], [i - 1, 'links'], [i + 1, 'rechts']]) {
        if (current.walls.has(edgeKey(i, other))) label.push('Wand ' + side);
      }
      node.classList.toggle('visited', position !== -1);
      if (position !== -1) {
        label.push(position === values.length - 1 ? 'Spurende' : 'Teil der Spur');
        const segments = [element('span', 'trail-segment guide')];
        for (const other of [values[position - 1], values[position + 1]]) {
          if (other !== undefined) segments.push(element('span', 'trail-segment ' + direction(i, other, n)));
        }
        node.append(...segments);
      }
    } else if (type === 'lights') {
      const isGiven = initial[i] !== null;
      value.className = 'cell-value' + (values[i] === 0 ? ' candle' : values[i] === 1 ? ' moon' : '');
      value.textContent = SYMBOLS[values[i]] || '';
      node.classList.toggle('fixed', isGiven);
      label.push(values[i] === 0 ? 'Kerze' : values[i] === 1 ? 'Mond' : 'leer');
      if (isGiven) label.push('vorgegeben');
      for (const [a, b, relation] of puzzle.edges) {
        if (a === i || b === i) {
          const side = direction(i, a === i ? b : a, n).split(' ')[1];
          label.push((relation ? 'verschieden' : 'gleich') + ' ' + ({up:'oben',down:'unten',left:'links',right:'rechts'})[side]);
        }
      }
    } else {
      const isGiven = initial[i] === 2;
      value.className = 'cell-value' + (values[i] === 2 ? ' placed-star' : '');
      value.textContent = ['', '×', '✦'][values[i]];
      const region = String.fromCharCode(65 + puzzle.regions[i]);
      label.push('Gebiet ' + region, ['leer', 'ausgeschlossen', 'Stern'][values[i]]);
      if (isGiven) label.push('vorgegeben');
      node.classList.toggle('marked', values[i] === 1);
    }
    if (issues.has(i)) label.push('Widerspruch');
    if (i === hint) label.push('Tipp');
    node.setAttribute('aria-label', label.join(', '));
  });
  byId('undo').disabled = current.history.length === 0;
  byId('reset').disabled = current.values.length === initial.length &&
    current.values.every((value, i) => value === initial[i]);
}

function edgeKey(a, b) {
  return Math.min(a, b) + '-' + Math.max(a, b);
}

function distance(a, b, n) {
  return Math.abs(Math.floor(a / n) - Math.floor(b / n)) + Math.abs(a % n - b % n);
}

function defaultStatus() {
  const { type, values, puzzle } = current;
  if (type === 'trail') return values.length + ' von ' + puzzle.n ** 2 + ' Feldern besucht.';
  if (type === 'lights') return values.filter(value => value !== null).length + ' von ' + puzzle.n ** 2 + ' Feldern gefüllt.';
  return values.filter(value => value === 2).length + ' von ' + puzzle.n + ' Sternen gesetzt.';
}

function setStatus(message, mode = '') {
  const status = byId('game-status');
  status.className = 'game-status ' + mode;
  if (status.textContent !== message) status.textContent = message;
}

function commit(values, message, hint = -1) {
  current.history.push(current.values);
  current.values = values;
  current.issues.clear();
  current.hint = hint;
  saveState(current);
  refresh();
  setStatus(message || defaultStatus());
}

function moveTrail(i, silent = false) {
  const { values, puzzle, numbers, walls } = current;
  const position = values.indexOf(i);
  if (position === values.length - 1) return;
  if (position !== -1) {
    commit(values.slice(0, position + 1));
    return;
  }
  const end = values[values.length - 1];
  if (distance(i, end, puzzle.n) !== 1) {
    if (!silent) setStatus('Wähle ein Feld direkt neben dem Ende der Spur.', 'warning');
    return;
  }
  if (walls.has(edgeKey(end, i))) {
    if (!silent) setStatus('An dieser Stelle ist eine Wand.', 'warning');
    return;
  }
  const next = values.filter(cell => numbers.has(cell)).length + 1;
  const number = numbers.get(i);
  if (number && number !== next) {
    if (!silent) setStatus('Als Nächstes kommt die Zahl ' + next + '.', 'warning');
    return;
  }
  if (number === puzzle.checkpoints.length && values.length + 1 !== puzzle.n ** 2) {
    if (!silent) setStatus('Besuche erst alle übrigen Felder. Die letzte Zahl ist das Ziel.', 'warning');
    return;
  }
  commit([...values, i]);
}

function activateCell(i, useMark = false) {
  const { type, initial, values, tool } = current;
  if (type === 'trail') {
    moveTrail(i);
    return;
  }
  const next = values.slice();
  if (type === 'lights') {
    if (initial[i] !== null) {
      setStatus('Dieses Symbol ist vorgegeben.');
      return;
    }
    next[i] = values[i] === null ? 0 : values[i] === 0 ? 1 : null;
  } else {
    if (initial[i] === 2) {
      setStatus('Dieser Stern ist vorgegeben.');
      return;
    }
    const target = useMark || tool === 'mark' ? 1 : 2;
    next[i] = values[i] === target ? 0 : target;
  }
  commit(next);
}

function markIssues(indices) {
  indices.forEach(i => current.issues.add(i));
}

function checkLights() {
  const { values, puzzle } = current;
  const { n } = puzzle;
  for (let i = 0; i < n; i++) {
    const horizontal = Array.from({length:n}, (_, j) => i*n + j);
    const vertical = Array.from({length:n}, (_, j) => j*n + i);
    for (const line of [horizontal, vertical]) {
      for (const symbol of [0, 1]) {
        const matches = line.filter(i => values[i] === symbol);
        if (matches.length > n / 2) markIssues(matches);
      }
      for (let j = 2; j < n; j++) {
        const group = line.slice(j - 2, j + 1);
        if (values[group[0]] !== null && group.every(i => values[i] === values[group[0]])) markIssues(group);
      }
    }
  }
  for (const [a, b, relation] of puzzle.edges) {
    if (values[a] !== null && values[b] !== null && (values[a] ^ values[b]) !== relation) markIssues([a, b]);
  }
  return values.every(value => value !== null);
}

function checkStars() {
  const { values, puzzle } = current;
  const { n, regions } = puzzle;
  const stars = values.flatMap((value, i) => value === 2 ? [i] : []);
  stars.forEach((cell, i) => {
    const row = Math.floor(cell / n), col = cell % n;
    for (const other of stars.slice(i + 1)) {
      const rowDiff = Math.abs(row - Math.floor(other / n)), colDiff = Math.abs(col - other % n);
      if (!rowDiff || !colDiff || (rowDiff === 1 && colDiff === 1) || regions[cell] === regions[other]) {
        markIssues([cell, other]);
      }
    }
  });
  return stars.length === n;
}

function checkGame() {
  const { type, puzzle, values } = current;
  current.issues.clear();
  current.hint = -1;
  let complete;
  if (type === 'lights') complete = checkLights();
  else if (type === 'stars') complete = checkStars();
  else complete = values.length === puzzle.n ** 2 && values.at(-1) === puzzle.checkpoints.at(-1);
  refresh();
  if (current.issues.size) {
    setStatus('Schau dir die markierten Felder noch einmal an.', 'warning');
  } else if (!complete) {
    setStatus('Bis hierhin passt alles. ' + defaultStatus());
  } else {
    current.solved = true;
    saveState(current);
    renderSelector();
    setStatus(countSolved(current.day) === 3 ? 'Geschafft! Dieses Türchen ist komplett gelöst.' : 'Gelöst! Schön geknobelt.', 'success');
  }
}

function hint() {
  const { type, puzzle, values } = current;
  const solution = puzzle.solution;
  if (type === 'trail') {
    let next = 0;
    while (next < values.length && values[next] === solution[next]) next++;
    if (next === solution.length) return checkGame();
    const backtracking = next < values.length;
    commit(solution.slice(0, next + 1), backtracking
      ? 'Die Spur wurde bis zur Abzweigung korrigiert.' : 'Die Spur wurde um ein Feld verlängert.', solution[next]);
    return;
  }
  if (type === 'lights') {
    const wrong = values.findIndex((value, i) => value !== null && value !== solution[i]);
    const empty = values.findIndex(value => value === null);
    const cell = wrong >= 0 ? wrong : empty;
    if (cell === -1) return checkGame();
    const next = values.slice();
    next[cell] = solution[cell];
    commit(next, wrong >= 0 ? 'Ein Symbol wurde korrigiert.' : 'Ein Symbol wurde eingesetzt.', cell);
    return;
  }
  const next = values.slice();
  const wrong = values.findIndex((value, i) => value === 2 && !solution.includes(i));
  if (wrong >= 0) {
    next[wrong] = 0;
    commit(next, 'Ein falsch gesetzter Stern wurde entfernt.', wrong);
    return;
  }
  const cell = solution.find(i => values[i] !== 2);
  if (cell === undefined) return checkGame();
  next[cell] = 2;
  commit(next, 'Ein Stern wurde gesetzt.', cell);
}

function getCell(target) {
  const cell = target?.closest?.('button[data-index]');
  return cell && board.contains(cell) ? cell : null;
}

function focusCell(cell) {
  board.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
  cell.tabIndex = 0;
  cell.focus({ preventScroll: true });
}

board.addEventListener('click', event => {
  if (current?.type === 'trail' && event.detail !== 0) return;
  const cell = getCell(event.target);
  if (!cell || !current) return;
  focusCell(cell);
  activateCell(Number(cell.dataset.index));
});

board.addEventListener('keydown', event => {
  const cell = getCell(event.target);
  const offsets = { ArrowLeft:[0,-1], ArrowRight:[0,1], ArrowUp:[-1,0], ArrowDown:[1,0] };
  const offset = offsets[event.key];
  if (!current || !cell || !offset) return;
  event.preventDefault();
  const index = Number(cell.dataset.index), n = current.puzzle.n;
  const row = Math.floor(index / n) + offset[0], col = index % n + offset[1];
  if (row >= 0 && row < n && col >= 0 && col < n) focusCell(current.cells[row * n + col].node);
});

board.addEventListener('contextmenu', event => {
  if (current?.type !== 'stars') return;
  const cell = getCell(event.target);
  if (!cell) return;
  event.preventDefault();
  activateCell(Number(cell.dataset.index), true);
});

board.addEventListener('pointerdown', event => {
  if (current?.type !== 'trail' || event.button !== 0 || pointer !== null) return;
  const cell = getCell(event.target);
  if (!cell) return;
  event.preventDefault();
  focusCell(cell);
  const index = Number(cell.dataset.index);
  pointer = { id: event.pointerId, index, x: event.clientX, y: event.clientY };
  board.setPointerCapture(event.pointerId);
  moveTrail(index);
});

board.addEventListener('pointermove', event => {
  if (current?.type !== 'trail' || pointer?.id !== event.pointerId) return;
  // Sample the movement so a quick drag can still visit each crossed cell.
  const bounds = board.getBoundingClientRect();
  const step = bounds.width / current.puzzle.n / 4;
  const count = Math.ceil(Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) / step);
  for (let k = 1; k <= count; k++) {
    const x = pointer.x + (event.clientX - pointer.x) * k / count;
    const y = pointer.y + (event.clientY - pointer.y) * k / count;
    const cell = getCell(document.elementFromPoint(x, y));
    if (cell) {
      const index = Number(cell.dataset.index);
      if (index !== pointer.index) {
        pointer.index = index;
        moveTrail(index, true);
      }
    }
  }
  pointer.x = event.clientX;
  pointer.y = event.clientY;
});

function releasePointer(event) {
  if (pointer?.id === event.pointerId) pointer = null;
}

for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  board.addEventListener(eventName, releasePointer);
}
byId('undo').addEventListener('click', () => {
  if (!current.history.length) return;
  current.values = current.history.pop();
  current.issues.clear();
  current.hint = -1;
  saveState(current);
  refresh();
  setStatus(defaultStatus());
});
byId('reset').addEventListener('click', () => commit(current.initial.slice(), 'Das Spielfeld ist wieder frei.'));
byId('hint').addEventListener('click', hint);
byId('check').addEventListener('click', checkGame);
byId('show-rules').addEventListener('click', () => byId('rules').showModal());
byId('start-button').addEventListener('click', () => { location.hash = 'tag-' + (PREVIEW ? 1 : releasedDay()); });
byId('preview-banner').hidden = !PREVIEW;
window.addEventListener('hashchange', showRoute);
window.addEventListener('pageshow', () => { if (!current) showRoute(); });
setInterval(() => { if (!current && !document.hidden) renderCalendar(); }, 30000);
showRoute();
