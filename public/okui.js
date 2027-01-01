import { CARDS, MATCH, TEAMS } from './cards.js';
import { icon } from './okicons.js';

// What Overkill shows: teams in the menu, and over the game the cards to choose from, scores, ammo, shield and effects.
const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const css = (colour) => (typeof colour === 'number' ? `#${colour.toString(16).padStart(6, '0')}` : colour);
function make(tag, className = '', ...inside) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.append(...inside);
  return el;
}
const html = (el, text) => { el.innerHTML = text; return el; };
const bar = () => make('div', 'bar', make('i'));
const fill = (el, share) => { el.style.transform = `scaleX(${Math.min(1, Math.max(0, share))})`; };
const text = (el, t) => { if (el.textContent !== String(t)) el.textContent = t; };
const SHIELD = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 7L52 14V31C52 44 43 53 32 58C21 53 12 44 12 31V14Z"/></svg>';
const TICK = '<svg viewBox="0 0 16 16" role="img" aria-label="ready"><path d="M2 8l4 4 8-9"/></svg>';

// the numbers on a card: [key, label, unit, whether more is better]
const LINES = [['hp', 'Health', '%', true], ['dmg', 'Damage', '%', true], ['steal', 'Lifesteal', '%', true], ['cd', 'Time between shots', '%', false], ['ammo', 'Ammo', '', true], ['shots', 'Bullets per shot', '', true],
  ['spread', 'Spread', '\u00b0', false], ['bounces', 'Bounces', '', true], ['speed', 'Bullet speed', '%', true], ['gravity', 'Bullet drop', '%', false], ['reload', 'Reload', 's', false], ['regen', 'Shield regen', 's', false]];
function face(i, slot) {
  const c = CARDS[i], el = make('div', `okcard ${c.kind}`), list = make('dl');
  for (const [key, label, unit, more] of LINES) {
    if (!c[key]) continue;
    const v = unit === '%' ? Math.round(c[key] * 100) : c[key];
    list.append(make('dt', '', label), make('dd', v > 0 === more ? '' : 'bad', `${v > 0 ? '+' : '\u2212'}${Math.abs(v)}${unit}`));
  }
  el.append(make('div', 'key', String(slot + 1)), make('h3', '', c.name), html(make('div', 'art'), icon(i)));
  if (c.text) el.append(make('p', '', c.text));
  el.append(list);
  return el;
}
// the cards somebody owns, equal ones together
function pile(el, cards) {
  const key = cards.join();
  if (el.dataset.cards === key) return;
  el.dataset.cards = key;
  const n = new Map();
  for (const i of cards) n.set(i, (n.get(i) ?? 0) + 1);
  el.replaceChildren(...[...n].map(([i, many]) => {
    const one = html(make('div', CARDS[i].kind), icon(i));
    if (many > 1) one.append(make('b', '', `\u00d7${many}`));
    return one;
  }));
}

// on: what the player asks for: team(i), size(n), leave(), card(slot 0 to 2)
export function createOkui(on) {
  // ---------- menu ----------
  const columns = TEAMS.map((t, i) => {
    const list = make('ul'), join = make('button', '', 'Join'), el = make('div', 'team', make('h2', '', t.name.replace(/\B\w+/g, (s) => s.toLowerCase())), list, join);
    el.style.setProperty('--team', css(t.colour));
    join.type = 'button';
    join.onclick = () => on.team(i);
    return { el, list, join };
  });
  const sizes = MATCH.sizes.map((n) => {
    const b = make('button', '', `${n}v${n}`);
    b.type = 'button';
    b.onclick = () => on.size(n);
    return b;
  });
  const quit = make('button', '', 'Leave match');
  quit.id = 'okleave'; quit.type = 'button'; quit.hidden = true;
  quit.onclick = () => on.leave();
  $('okteams').append(make('fieldset', 'sizes', make('legend', '', 'Team size'), ...sizes), make('div', 'teams', ...columns.map((c) => c.el)), quit);

  // ---------- HUD ----------
  const root = make('div', 'okhud');
  root.hidden = true;
  const part = (id, ...inside) => { const el = make('div', '', ...inside); el.id = id; root.append(el); return el; };
  const top = part('oktop');
  const tops = TEAMS.map((t) => {
    const alive = make('span', 'alive'), wins = make('div', 'wins', ...Array.from({ length: MATCH.wins }, () => make('i')));
    const name = make('span', '', t.name), el = make('div', '', make('div', 'name', name, alive), wins);
    el.style.setProperty('--team', css(t.colour));
    return { el, alive, wins };
  });
  const roundNow = make('b', '', '1');
  top.append(tops[0].el, tops[1].el, tops[2].el, make('div', 'round', make('small', '', 'ROUND'), roundNow));
  const count = make('b'), most = make('span'), loading = bar(), ammoBox = part('okammo', count, most, loading);
  const shieldName = make('b', '', 'SHIELD'), shieldMany = make('b'), shieldBar = bar();
  const shieldBox = part('okshield', ...html(make('div'), SHIELD).children, make('div', '', make('span', '', shieldName, shieldMany), shieldBar));
  const effects = part('okstatus'), mine = part('okhand'), banner = part('okbanner'), waiting = part('okwait');
  mine.className = 'okhand';
  waiting.hidden = banner.hidden = true;

  const title = make('h2'), time = bar(), cardsBox = make('div', 'cards'), owns = make('div', 'okhand'), ownedBox = make('div', 'owned', 'Your cards', owns);
  const offerBox = part('okoffer', title, time, cardsBox, ownedBox);
  offerBox.hidden = true;
  $('hud').insertBefore(root, $('crosshair'));

  let choice = null; // { key, cards, until, from, at: where the mouse is, 0 to 3, done }
  let bannerTimer = 0, lastStatus = '';
  function light() {
    const now = Math.min(2, Math.floor(choice.at));
    [...cardsBox.children].forEach((el, i) => el.classList.toggle('on', i === now));
    return now;
  }
  function tick(now) {
    if (!choice) return;
    fill(time.firstChild, (choice.until - now) / (choice.until - choice.from));
    requestAnimationFrame(tick);
  }
  function choose(slot) {
    if (!choice || choice.done) return;
    choice.at = slot + 0.5;
    light();
    choice.done = true;
    const el = cardsBox.children[slot], box = el.getBoundingClientRect();
    if (!calm.matches) { // a copy flies down to the others, and may outlive this offer
      const ghost = el.cloneNode(true);
      ghost.classList.add('ghost');
      Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, transform: 'none' });
      root.append(ghost);
      ghost.animate([{ transform: 'none' }, { transform: 'scale(1.1)', offset: 0.3, easing: 'ease-in' }, { transform: `translate(${innerWidth / 2 - box.left - box.width / 2}px, ${innerHeight - box.top - box.height / 2 - 60}px) scale(.12)`, opacity: 0.2 }], { duration: 430, easing: 'ease-out' }).onfinish = () => ghost.remove();
      el.style.visibility = 'hidden';
      for (const other of cardsBox.children) if (other !== el) other.animate([{ opacity: 0.72 }, { opacity: 0 }], { duration: 180, fill: 'forwards' });
    }
    on.card(slot);
  }

  return {
    get picking() { return !!choice && !choice.done; },
    room({ phase, size, wins, round, me, players }) {
      const fighting = phase !== 'lobby', own = players.find((p) => p.id === me)?.team ?? null;
      sizes.forEach((b, i) => { b.setAttribute('aria-pressed', MATCH.sizes[i] === size); b.disabled = fighting; });
      columns.forEach(({ el, list, join }, i) => {
        const here = players.filter((p) => p.team === i);
        el.classList.toggle('mine', own === i);
        list.replaceChildren(...Array.from({ length: Math.max(size, here.length) }, (_, n) => {
          const p = here[n], li = make('li', p ? '' : 'free', p ? (p.id === me ? 'You' : `Player ${p.id + 1}`) : 'Free');
          if (p?.ready && !fighting) li.append(...html(make('div'), TICK).children);
          return li;
        }));
        join.textContent = own === i ? 'Joined' : here.length >= size ? 'Full' : 'Join';
        join.disabled = own === i || here.length >= size;
      });
      quit.hidden = !fighting || own === null;
      tops.forEach(({ el, alive, wins: pips }, i) => {
        const here = players.filter((p) => p.team === i);
        el.hidden = !here.length && !wins[i];
        el.classList.toggle('mine', own === i);
        alive.replaceChildren(...here.map((p) => make('i', (phase === 'fight' || phase === 'after' || phase === 'end') && !p.alive ? 'dead' : '')));
        [...pips.children].forEach((pip, n) => pip.classList.toggle('on', n < wins[i]));
      });
      roundNow.parentNode.hidden = !fighting;
      text(roundNow, Math.max(1, round));
    },
    // until: on the clock of performance.now(). owned: indices into CARDS
    offer(cards, left, until, owned = []) {
      if (!cards) { choice = null; offerBox.hidden = true; mine.hidden = false; return; }
      const key = `${left}:${cards}`;
      if (choice?.key === key) return;
      const now = performance.now(), running = !!choice;
      choice = { key, cards, until, from: choice?.until === until ? choice.from : now, at: 1.5, done: false };
      title.replaceChildren('CHOOSE A CARD', make('span', '', left > 1 ? `  ${left} LEFT` : '  LAST ONE'));
      cardsBox.replaceChildren(...cards.map(face));
      pile(owns, owned);
      ownedBox.style.visibility = owned.length ? '' : 'hidden';
      offerBox.hidden = false;
      mine.hidden = waiting.hidden = true;
      light();
      if (!calm.matches) [...cardsBox.children].forEach((el, i) => el.animate([{ transform: 'translateY(60px) rotateY(60deg)', opacity: 0 }, {}], { duration: 260, delay: i * 60, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' }));
      if (!running) requestAnimationFrame(tick);
    },
    // raw mouse movement while the pointer is locked
    move(dx) {
      if (!choice || choice.done) return;
      choice.at = Math.max(0, Math.min(2.99, choice.at + dx / 170));
      light();
    },
    click() { if (choice) choose(light()); },
    key(slot) { if (slot >= 0 && slot < 3) choose(slot); },
    wait(t) { waiting.hidden = !t; if (t) text(waiting, t); },
    ammo(n, max, reload = null) {
      text(count, n); text(most, ` / ${max}`);
      ammoBox.classList.toggle('out', !n);
      ammoBox.classList.toggle('loading', reload !== null);
      if (reload !== null) fill(loading.firstChild, reload);
    },
    shield(share, charges = 1, active = false) {
      const ready = share >= 1;
      fill(shieldBar.firstChild, share);
      shieldBox.classList.toggle('ready', ready);
      shieldBox.classList.toggle('active', active);
      text(shieldName, active ? 'SHIELDED' : 'SHIELD');
      text(shieldMany, charges > 1 ? `\u00d7${charges}` : '');
    },
    status(list) {
      const key = list.map((s) => s.kind).join();
      if (key !== lastStatus) {
        lastStatus = key;
        const SHOW = { burn: ['ON FIRE', 'fire'], slow: ['SLOWED', 'ice'], stun: ['STUNNED', 'volt'], poison: ['POISONED', 'poison'], lock: ['DISABLED', 'shield'], rush: ['BLOOD RUSH', 'move'] };
        effects.replaceChildren(...list.map(({ kind }) => make('div', SHOW[kind][1], SHOW[kind][0], bar())));
      }
      list.forEach(({ share }, i) => fill(effects.children[i].lastChild.firstChild, share));
    },
    hand(cards) { pile(mine, cards); },
    banner(big, small = '', colour = 0xffffff, ms = 2500) {
      clearTimeout(bannerTimer);
      banner.style.setProperty('--team', css(colour));
      banner.replaceChildren(make('b', '', big), make('span', '', small));
      banner.hidden = false;
      if (!calm.matches) banner.animate([{ transform: 'scale(1.25)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
      bannerTimer = setTimeout(() => { banner.hidden = true; }, ms);
    },
    hp(n, max) {
      const hp = Math.max(0, Math.ceil(n)), low = hp <= max * 0.3;
      text($('hp'), hp);
      fill($('hpbar'), hp / max); fill($('hplost'), hp / max);
      $('vitals').classList.toggle('low', low);
      $('low').classList.toggle('on', low && hp > 0);
    },
    show(visible) { root.hidden = !visible; $('hud').classList.toggle('ok', visible); },
  };
}
