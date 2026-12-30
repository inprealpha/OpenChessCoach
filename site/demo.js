// The complete legal targets from chessops for these two fixed positions.
// A wrong try stays on the starting board so the same comparison is easy to repeat.
const attack = {
  a7: 'a5 a6', b7: 'b5 b6', c7: 'c5 c6', d7: 'd5 d6', e5: 'e4', f7: 'f5 f6', g7: 'g5 g6', h7: 'h5 h6',
  b8: 'a6 c6', d8: 'e7 f6 g5 h4', e8: 'e7', f8: 'e7 d6 c5 b4 a3', g8: 'e7 f6 h6',
};
const positions = [
  {
    rows: ['rnbqkbnr', 'pppp.ppp', '........', '....p...', '......P.', '.....P..', 'PPPPP..P', 'RNBQKBNR'],
    targets: attack, from: 'd8', to: 'h4', last: ['g2', 'g4'], moves: '1. f3 e5   2. g4', answer: 'Qh4#',
    question: 'Find mate <br>in <em>one.</em>',
    story: 'White just pushed the g-pawn two squares. Can you end the game with your next move?',
    hint: 'The pawn on f3 left a diagonal open to the king. Which black piece can check along it?',
    title: 'Check<em>mate.</em>',
    why: 'The queen on h4 attacks the king on e1 through g3 and f2. White’s g-pawn has gone too far to block. The king has no escape.',
  },
  {
    rows: ['rnb.kbnr', 'pppp.ppp', '........', '....p...', '.......q', '..N..P..', 'PPPPP.PP', 'R.BQKBNR'],
    targets: { g2: 'g3' }, from: 'g2', to: 'g3', last: ['d8', 'h4'], moves: '1. f3 e5   2. Nc3 Qh4+', answer: '3. g3',
    question: 'Save the <em>king.</em>',
    story: 'This time White played Nc3 instead of g4. The queen gives the same check. How can you stop it?',
    hint: 'Look between the queen and the king. Which pawn can still reach that diagonal?',
    title: 'Check <em>blocked.</em>',
    why: 'The pawn on g3 blocks the check and attacks the queen. If the queen takes it with another check, the pawn on h2 takes the queen.',
  },
];
const get = id => document.getElementById(id);
const board = get('board');
const letters = 'KQRBNP';
const roles = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
let round, position, selected, solved;
const color = piece => piece === piece.toUpperCase() ? 'White' : 'Black';
const side = () => round ? 'White' : 'Black';
const targets = sq => position.targets[sq]?.split(' ') ?? [];

function draw() {
  const focus = document.activeElement?.dataset.square;
  board.replaceChildren();
  board.setAttribute('aria-label', solved ? get('turn').textContent : `${side()} to move. Use arrow keys and Enter to move a piece.`);
  for (let i = 0; i < 64; i++) {
    const n = round ? i : 63 - i;
    const x = n % 8, y = Math.floor(n / 8);
    const square = 'abcdefgh'[x] + (8 - y);
    const original = position.rows[y][x];
    const piece = solved && square === position.from ? '.' : solved && square === position.to ? round ? 'P' : 'q' : original;
    const cell = document.createElement('button');
    cell.dataset.square = square;
    cell.className = 'square' + ((x + y) % 2 ? ' dark' : '');
    const name = piece === '.' ? 'empty' : `${color(piece)} ${roles[letters.indexOf(piece.toUpperCase())]}`;
    cell.setAttribute('aria-label', `${square}, ${name}`);
    cell.tabIndex = square === (focus ?? (round ? 'e1' : 'e8')) ? 0 : -1;
    if (!solved && position.last.includes(square)) cell.classList.add('last');
    if (solved && (round ? ['g3', 'h4'] : ['h4', 'g3', 'f2', 'e1']).includes(square)) cell.classList.add('path');
    if (piece !== '.') {
      const sprite = document.createElement('i');
      sprite.style.backgroundPosition = `${letters.indexOf(piece.toUpperCase()) * 20}% ${color(piece) === 'White' ? 0 : 100}%`;
      cell.append(sprite);
      if (!solved && color(piece) === side()) cell.dataset.play = '';
    }
    if (i % 8 === 0) cell.insertAdjacentHTML('beforeend', `<span class="rank">${square[1]}</span>`);
    if (i >= 56) cell.insertAdjacentHTML('beforeend', `<span class="file">${square[0]}</span>`);
    board.append(cell);
  }
  if (focus) board.querySelector('[tabindex="0"]').focus({ preventScroll: true });
}

function select(square) {
  selected = square;
  for (const cell of board.children) {
    cell.classList.toggle('selected', cell.dataset.square === square);
    cell.classList.toggle('target', targets(square).includes(cell.dataset.square));
    cell.setAttribute('aria-pressed', String(cell.dataset.square === square));
  }
}

function showPosition(done) {
  solved = done;
  selected = '';
  get('stage').textContent = `${round + 1} of 2`;
  get('play').classList.toggle('white', !!round);
  get('turn').textContent = done ? (round ? 'White is out of check' : 'Black wins') : `${side()} to move`;
  get('question').innerHTML = done ? position.title : position.question;
  get('story').textContent = done ? position.why : position.story;
  get('moves').textContent = position.moves + (done ? ' ' + position.answer : '');
  get('tip').textContent = done
    ? round ? 'The first time, the g-pawn was already on g4, too far to block.' : 'Now switch sides. Can White avoid this mate?'
    : `Choose a ${side().toLowerCase()} piece, then its destination.`;
  get('next').hidden = !done || !!round;
  get('restart').hidden = !round && !done;
  get('hint').hidden = get('reveal').hidden = done;
  draw();
}

function choose(cell) {
  if (!cell || solved) return;
  const square = cell.dataset.square;
  let tip;
  if (square === selected) {
    select('');
    tip = 'Choose a piece to try another move.';
  } else if (targets(selected).includes(square)) {
    if (selected === position.from && square === position.to) {
      showPosition(true);
      get('question').focus({ preventScroll: true });
      return;
    }
    const piece = position.rows[8 - Number(selected[1])]['abcdefgh'.indexOf(selected[0])].toUpperCase();
    tip = `${piece === 'P' ? '' : piece}${square} doesn’t give check. Look for a direct attack on the white king.`;
    select('');
  } else if (cell.hasAttribute('data-play')) {
    const legal = targets(square);
    tip = legal.length ? `${square} selected. Choose ${legal.join(', ')}.` :
      round ? 'That piece can’t stop the check. Can you block the diagonal?' : 'That piece has no legal moves. Choose another.';
    select(legal.length ? square : '');
  } else {
    tip = selected ? `You can’t move from ${selected} to ${square}. Try a marked square.` : `Choose a ${side().toLowerCase()} piece first.`;
  }
  get('tip').textContent = tip;
}

board.onclick = e => choose(e.target.closest('button'));
board.onfocusin = e => {
  for (const cell of board.children) cell.tabIndex = cell === e.target ? 0 : -1;
};
board.onkeydown = e => {
  if (e.key === 'Escape') { select(''); get('tip').textContent = 'Selection cleared.'; return; }
  const step = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const i = [...board.children].indexOf(e.target);
  if (step === -1 && i % 8 === 0 || step === 1 && i % 8 === 7) return;
  board.children[i + step]?.focus({ preventScroll: true });
};
// Use native clicks for taps and the keyboard. A drop onto a different square
// consumes only the click generated by that same pointer gesture.
let drag;
board.onpointerdown = e => {
  const from = e.target.closest('[data-play]');
  if (!from || e.button !== 0) return;
  drag = from;
  from.setPointerCapture(e.pointerId);
};
board.onpointercancel = () => { drag = null; };
board.onpointerup = e => {
  if (!drag) return;
  const from = drag;
  drag = null;
  const to = document.elementFromPoint(e.clientX, e.clientY)?.closest('.square');
  if (to === from) return;
  const skip = event => event.stopPropagation();
  board.addEventListener('click', skip, { once: true, capture: true });
  setTimeout(() => board.removeEventListener('click', skip, true), 0);
  if (to) {
    select('');
    choose(from);
    if (selected) choose(to);
  }
};
get('hint').onclick = () => { get('tip').textContent = position.hint; };
get('reveal').onclick = () => { showPosition(true); get('question').focus(); };
function start(i) {
  round = i;
  position = positions[i];
  showPosition(false);
}
get('next').onclick = () => { start(1); get('question').focus(); };
get('restart').onclick = () => { start(0); get('question').focus(); };
start(0);

// Share only a public exercise or plain moves, never the current address
// (which might contain a private host, a preview token or a local path).
const publicUrl = document.querySelector('link[rel="canonical"]').href;
const published = location.origin + location.pathname.replace(/index\.html$/, '') === publicUrl;
const unix = 'curl -fsSLo /tmp/openchesscoach.sh https://github.com/inprealpha/OpenChessCoach/releases/latest/download/install.sh && bash /tmp/openchesscoach.sh';
const platforms = {
  windows: ['', '%APPDATA%\\ai-chess-coach'],
  macos: ['Open the app called Terminal, paste this line and press Return. Your Mac may say “Possible malware, Paste blocked”. It says that about any line copied from a browser when you hardly ever use Terminal, and you can choose to paste it anyway.', '~/Library/Application Support/ai-chess-coach'],
  linux: ['Open a terminal, paste this line and press Enter.', '~/.local/share/ai-chess-coach'],
};
const tabs = [...document.querySelectorAll('[role=tab]')];
const os = location.hash.slice(1);
const choosePlatform = () => /Win/.test(navigator.platform) ? 'windows' : /Mac|iP/.test(navigator.platform) ? 'macos' : 'linux';
let platform = choosePlatform();
try {
  const last = localStorage.getItem('occ-platform');
  if (Object.hasOwn(platforms, last)) platform = last;
} catch { /* Also works with site storage disabled. */ }

function setup(key, scroll) {
  platform = key;
  const [say, dir] = platforms[key];
  for (const tab of tabs) {
    const active = tab.id === 'tab-' + key;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  }
  get('steps').setAttribute('aria-labelledby', 'tab-' + key);
  get('how').textContent = say ? 'Install it with one line' : 'Download it and open it';
  get('download').hidden = Boolean(say);
  get('terminal').hidden = get('line').hidden = !say;
  get('terminal').textContent = say;
  get('commands').textContent = unix;
  get('data-dir').textContent = dir;
  get('copied').textContent = '';
  get('link').hidden = !published;
  try { localStorage.setItem('occ-platform', key); } catch { /* The address still holds the choice. */ }
  if (scroll) get('install').scrollIntoView();
}
for (const [i, tab] of tabs.entries()) {
  tab.onclick = () => { location.hash = tab.id.slice(4); };
  tab.onkeydown = e => {
    const index = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 }[e.key];
    if (index === undefined) return;
    e.preventDefault();
    tabs[index].focus();
    tabs[index].click();
  };
}
window.addEventListener('hashchange', () => {
  const key = location.hash.slice(1);
  if (Object.hasOwn(platforms, key)) setup(key, !tabs.includes(document.activeElement));
});
if (Object.hasOwn(platforms, os)) setup(os, true);
else setup(platform, false);

async function copy(value, status, done, source) {
  try {
    await navigator.clipboard.writeText(value);
    status.textContent = done;
  } catch {
    status.textContent = 'Select the text and choose Copy. On a phone, touch and hold it.';
    if (!source) {
      source = document.createElement('pre');
      source.textContent = value;
      status.append(source);
    }
    const range = document.createRange();
    range.selectNodeContents(source);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
}
get('copy').onclick = () => copy(get('commands').textContent, get('copied'), 'Line copied.', get('commands'));
get('link').onclick = () => copy(publicUrl + '#' + platform, get('copied'), `${platforms[platform][0]} setup link copied.`);
get('share').onclick = async () => {
  const text = 'White just played g4. Can you find mate in one? 1. f3 e5 2. g4';
  const status = get('share-status');
  if (navigator.share) {
    try { await navigator.share(published ? { text, url: publicUrl } : { text }); return; }
    catch (err) { if (err.name === 'AbortError') return; }
  }
  await copy(published ? text + ' ' + publicUrl : text, status, 'Puzzle copied without the answer.');
};
