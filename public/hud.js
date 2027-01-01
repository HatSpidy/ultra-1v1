import { HP, WEAPONS, COIN } from './shared.js';

const $ = (id) => document.getElementById(id);
const segments = [...$('stamina').querySelectorAll('i')];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let lastStamina, lastSpeed, lastCoins, lastHook, messageTimer;

const flash = (el, peak, ms) =>
  el.animate([{ opacity: calm.matches ? peak * 0.4 : peak }, { opacity: 0 }], ms);
const css = (colour) => `#${colour.toString(16).padStart(6, '0')}`;
const make = (tag, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

$('coins').append(...Array.from({ length: COIN.max }, () => make('i')));

// red arcs around the crosshair, on the side a hit came from
const arcs = Array.from({ length: 4 }, () => {
  const box = make('div');
  box.innerHTML = '<svg class="from" viewBox="-100 -100 200 200" style="position:absolute;left:0;top:0"><path d="M-46 -76A89 89 0 0 1 46 -76A150 150 0 0 0 -46 -76Z"/></svg>';
  box.style.cssText = 'left:50%;top:50%';
  $('hud').insertBefore(box, $('crosshair'));
  return box.firstChild;
});
let nextArc = 0;

// ---------- flow: points for good and varied fighting, which drain away ----------
const RANKS = [
  ['WARM', '#ffe2b0'], ['HOT', '#ffc861'], ['BURNING', '#ff9c38'], ['BLAZING', '#ff6a2a'], ['MOLTEN', '#ff3d2a'], ['SUPERNOVA', '#ff5fd0'],
];
const STEP = 100; // points per rank
const FEATS = {
  hit: ['', 9], kill: ['KILL', 70], headshot: ['HEADSHOT', 45], ricochet: ['RICOCHET', 60], parry: ['PARRY', 65],
  backstab: ['BACKSTAB', 60], airborne: ['AIRBORNE', 35], slam: ['SHOCKWAVE', 35], punch: ['PUNCH', 25], slide: ['SLIDING', 20], close: ['CLOSE CALL', 30],
};
let points = 0, rank = -1, running = false, lastTick = 0, onRank = null;
const recent = [];
function showFlow() {
  const now = points < 1 ? -1 : Math.min(RANKS.length - 1, Math.floor(points / STEP));
  $('flowbar').style.transform = `scaleX(${Math.min(1, now < 0 ? 0 : (points - now * STEP) / STEP)})`;
  if (now === rank) return;
  const up = now > rank;
  rank = now;
  $('flow').classList.toggle('on', now >= 0);
  if (now < 0) return;
  $('flowrank').textContent = RANKS[now][0];
  $('flow').style.setProperty('--rank', RANKS[now][1]);
  if (!up) return;
  if (!calm.matches) $('flowrank').animate([{ transform: 'scale(1.35)', transformOrigin: 'right' }, { transform: 'none', transformOrigin: 'right' }], { duration: 220, easing: 'ease-out' });
  if (now) onRank?.(now);
}
function drain(now) {
  const dt = Math.min(0.1, (now - lastTick) / 1000);
  lastTick = now;
  points = Math.max(0, points - dt * (12 + 6 * Math.max(0, rank))); // the higher, the harder to hold
  showFlow();
  running = points > 0;
  if (running) requestAnimationFrame(drain);
}
// a line that fades out by itself; at most `most` stay
function line(list, el, most, ms) {
  list.prepend(el);
  while (list.children.length > most) list.lastChild.remove();
  el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.04 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], ms).onfinish = () => el.remove();
}

const show = { sens: (v) => (+v).toFixed(2), fov: (v) => `${v}\u00b0`, vol: (v) => `${Math.round(v * 100)}%` };
const showSetting = (id) => { document.querySelector(`output[for=${id}]`).textContent = show[id]($(id).value); };
for (const id in show) $(id).addEventListener('input', () => showSetting(id));

export const hud = {
  setHp(n) {
    const hp = Math.max(0, Math.ceil(n)), low = hp <= HP * 0.3;
    $('hp').textContent = hp;
    $('hpbar').style.transform = $('hplost').style.transform = `scaleX(${Math.min(1, hp / HP)})`;
    $('vitals').classList.toggle('low', low);
    $('low').classList.toggle('on', low && hp > 0);
  },
  setStamina(value) {
    // floor, so a segment never looks ready before a dash is affordable
    const v = Math.floor(value * 50) / 50;
    if (v === lastStamina) return;
    lastStamina = v;
    segments.forEach((el, i) => {
      const fill = Math.min(1, Math.max(0, v - i));
      el.style.transform = `scaleX(${fill})`;
      el.classList.toggle('full', fill === 1);
    });
  },
  setScore(mine, foe) {
    $('mine').textContent = mine;
    $('foe').textContent = foe;
  },
  // for more than two: [{ name, colour, score, mine }], the best first. Without it the score above shows
  setBoard(rows) {
    $('score').hidden = !!rows;
    $('board').hidden = !rows;
    if (rows) $('board').replaceChildren(...rows.map(({ name, colour, score, mine }) => {
      const li = make('li', mine ? 'mine' : '', name);
      li.style.setProperty('--is', css(colour));
      li.append(make('b', '', score));
      return li;
    }));
  },
  setWeapon(index) {
    $('weapon').textContent = WEAPONS[index].name;
    $('coins').style.visibility = WEAPONS[index].coins ? '' : 'hidden';
  },
  setSpeed(mps) {
    const v = Math.round(mps);
    if (v === lastSpeed) return;
    lastSpeed = v;
    $('speed').textContent = `${v} m/s`;
  },
  setCoins(n) {
    if (n === lastCoins) return;
    lastCoins = n;
    [...$('coins').children].forEach((el, i) => el.classList.toggle('on', i >= COIN.max - n));
    $('coins').classList.toggle('none', !n);
  },
  // kind: false or 'body', true or 'head', 'kill', 'parry'
  hit(kind) {
    const k = kind === true ? 'head' : kind || 'body', el = $('hit');
    // a kill marker is not replaced by the hit that caused it
    if (k !== 'kill' && el.classList.contains('kill') && el.getAnimations().length) return;
    el.getAnimations().forEach((a) => a.cancel());
    for (const c of ['head', 'kill', 'parry']) el.classList.toggle(c, k === c);
    const ms = { body: 170, head: 300, kill: 520, parry: 380 }[k];
    el.animate([
      { opacity: 1, transform: calm.matches ? 'none' : 'scale(1.35)' }, { opacity: 1, transform: 'none', offset: 0.25 }, { opacity: 0, transform: 'none' },
    ], ms);
  },
  // angle: where it came from, in radians clockwise. 0 ahead, PI / 2 to the right. Leave it out when unknown
  hurt(angle) {
    flash($('hurt'), 0.9, 380);
    if (angle === undefined) return;
    const el = arcs[nextArc];
    nextArc = (nextArc + 1) % arcs.length;
    el.style.rotate = `${angle}rad`;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate([{ opacity: 1 }, { opacity: 0.9, offset: 0.5 }, { opacity: 0 }], 1100);
  },
  // what: a key of FEATS. The same trick again and again earns less and less
  flow(what) {
    const [label, worth] = FEATS[what] ?? [String(what).toUpperCase(), 20];
    const again = recent.filter((r) => r === what).length;
    recent.push(what);
    if (recent.length > 8) recent.shift();
    const won = Math.round(worth / (1 + (what === 'hit' ? 0 : again * 0.35)));
    points = Math.min(STEP * RANKS.length + 60, points + won);
    if (label) {
      const li = make('li', '', label);
      li.append(make('b', '', `+${won}`));
      line($('flowlist'), li, 5, 2600);
    }
    showFlow();
    if (!running) { running = true; lastTick = performance.now(); requestAnimationFrame(drain); }
  },
  // dying takes most of it
  flowLost() { points *= 0.25; recent.length = 0; showFlow(); },
  onRank(f) { onRank = f; },
  // one line in the top left. by and on: { name, colour }
  feed(by, on, how) {
    const li = make('li'), name = ({ name, colour }, text = name) => { const b = make('b', '', text); b.style.color = css(colour); return b; };
    li.append(name(by), ' killed ', name(on, /^(You|Foe)$/.test(on.name) ? on.name.toLowerCase() : on.name), how ? `, ${how}` : '');
    line($('feed'), li, 4, 5000);
  },
  message(text, ms) {
    clearTimeout(messageTimer);
    $('message').textContent = text;
    if (text && !calm.matches) $('message').animate([{ transform: 'scale(1.18)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 150, easing: 'ease-out' });
    if (ms) messageTimer = setTimeout(() => { $('message').textContent = ''; }, ms);
  },
  menu(show, playLabel) {
    $('menu').hidden = !show;
    $('hud').hidden = show;
    if (playLabel) $('play').textContent = playLabel;
    if (!show) return;
    ['sens', 'fov', 'vol'].forEach(showSetting);
    $('play').focus({ preventScroll: true }); // Enter goes on playing
  },
  // the crosshair opens up where the hook would hold
  hook(ready) { if (ready !== lastHook) $('crosshair').classList.toggle('hook', lastHook = ready); },
  status(text) { $('status').textContent = text; },
  // f('auto', 'low' or 'high') now, and again when it is changed in the menu
  quality(f) {
    const el = $('quality'), saved = localStorage.getItem('quality');
    if (['auto', 'low', 'high'].includes(saved)) el.value = saved;
    el.onchange = () => { localStorage.setItem('quality', el.value); f(el.value); };
    f(el.value);
  },
};
