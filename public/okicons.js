import { CARDS } from './cards.js';

// One picture per card, drawn on 64 x 64. a: solid in the colour of the card, b: solid and bright, l: a bright line, c: a line in the colour, d: cut out, dark.
const a = (d) => `<path fill="currentColor" d="${d}"/>`;
const b = (d) => `<path fill="#fff" d="${d}"/>`;
const d = (p) => `<path fill="#120d10" d="${p}"/>`;
const line = (colour) => (p, w = 4) => `<path fill="none" stroke="${colour}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${p}"/>`;
const l = line('#fff'), c = line('currentColor'), k = line('#120d10');
const spin = (n, draw, from = 0) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${from + 360 / n * i} 32 32)">${draw}</g>`).join('');
const put = (x, y, r, s, draw) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${draw}</g>`;
const disc = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0-${r * 2} 0`;
// a round that points up, around 0 0
const round = b('M-5-2C-5-9-2-14 0-17C2-14 5-9 5-2Z') + a('M-5 1H5V13H-5ZM-6 15H6V18H-6Z');
const plus = (x, y, r, w = 5) => `M${x - w / 2} ${y - r}h${w}v${r - w / 2}h${r - w / 2}v${w}h${w / 2 - r}v${r - w / 2}h${-w}v${w / 2 - r}h${w / 2 - r}v${-w}h${r - w / 2}Z`;
const shield = 'M32 7L52 14V31C52 44 43 53 32 58C21 53 12 44 12 31V14Z';
const flame = 'M33 5C36 17 49 22 49 39C49 50 42 58 32 58C22 58 15 50 15 40C15 31 21 28 22 19C27 22 29 26 29 30C34 24 35 14 33 5Z';

const ART = {
  Burning: () => a(flame) + b('M32 34C35 40 40 42 40 48C40 53 37 56 32 56C27 56 24 53 24 48C24 43 30 41 32 34Z'),
  Frozen: () => spin(6, l('M32 32V8M32 16L26 10M32 16L38 10', 3.5)) + a('M32 24L39 28V36L32 40L25 36V28Z'),
  Electric: () => a('M37 4L13 36H28L23 60L51 25H35Z') + b('M34 15L22 32H33L30 46L42 29H31Z'),
  Poison: () => a('M32 5C41 19 50 28 50 40A18 18 0 0 1 14 40C14 28 23 19 32 5Z') + d(`${disc(25, 38, 4.5)}${disc(39, 38, 4.5)}M28 48H36V53H28Z`) + b(disc(25, 24, 2)),
  Detonation: () => spin(8, a('M32 2L37 20H27Z')) + a(disc(32, 32, 15)) + b('M32 20L35 28L44 30L37 35L39 44L32 39L25 44L27 35L20 30L29 28Z'),
  Calculated: () => c(disc(32, 32, 20)) + l('M32 5V20M32 44V59M5 32H20M44 32H59') + b(disc(32, 32, 4)),
  Rapidfire: () => put(17, 40, 0, 1, round) + put(33, 33, 0, 1, round) + put(49, 26, 0, 1, round) + c('M11 9H25M11 17H19'),
  Twinshot: () => put(21, 32, 0, 1.45, round) + put(43, 32, 0, 1.45, round),
  Multishot: () => put(14, 36, -24, 1.2, round) + put(50, 36, 24, 1.2, round) + put(32, 30, 0, 1.35, round),
  Bigshot: () => put(32, 31, 0, 2.5, '<g transform="scale(1.35 .68)">' + round + '</g>') + l('M7 12V52M3 16L7 12L11 16M3 48L7 52L11 48', 3),
  'Quick Reload': () => c('M50 20A22 22 0 1 0 54 34', 6) + a('M55 7V25H38Z') + put(32, 33, 0, .9, round),
  Dash: () => a('M28 12L54 32L28 52V40L38 32L28 24Z') + l('M6 20H20M10 32H27M6 44H20', 5),
  Aimbot: () => l('M8 20V8H20M44 8H56V20M56 44V56H44M20 56H8V44') + a('M22 30a10 10 0 1 1 20 0a10 10 0 1 1-20 0M16 52C16 43 24 41 32 41S48 43 48 52Z') + b(disc(32, 29, 3.5)),
  Restoration: () => c('M8 46C8 38 19 34 32 34S56 38 56 46S45 57 32 57S8 54 8 46Z') + b(plus(32, 22, 16, 10)) + a(disc(32, 46, 4)),
  Shockwave: () => b(disc(32, 32, 6)) + c('M22 22A14 14 0 0 0 22 42M42 22A14 14 0 0 1 42 42', 5) + c('M14 14A25 25 0 0 0 14 50M50 14A25 25 0 0 1 50 50', 5) + l('M32 18V6M32 46V58', 4),
  Saw: () => spin(10, a('M26 14L38 4L40 16Z')) + a(disc(32, 32, 20)) + d(disc(32, 32, 11)) + b(disc(32, 32, 5)),
  Defender: () => a(shield) + b('M32 15L45 20V31C45 40 39 46 32 50Z'),
  Lifestealer: () => a('M12 10C20 15 44 15 52 10C50 20 46 24 41 25L37 40L32 27L27 40L23 25C18 24 14 20 12 10Z') + b('M32 40C36 46 40 49 40 53A8 8 0 0 1 24 53C24 49 28 46 32 40Z'),
  'Double Jump': () => a('M32 5L52 25H40V33H24V25H12Z') + b('M32 30L52 50H40V58H24V50H12Z'),
  'Blood Rush': () => a('M8 24H24L31 12L39 25L50 27C56 28 58 33 58 40H8Z') + b('M8 44H58V51H8Z') + k('M30 25L36 21M35 31L42 26', 3) + l('M4 14H16M4 32H5', 3),
  Fragile: () => a('M32 56L9 32C2 22 10 9 21 10C27 11 30 15 32 19C34 15 37 11 43 10C54 9 62 22 55 32Z') + k('M34 12L27 25L37 32L28 42L33 56', 4.5),
  Healthy: () => a('M32 56L9 32C2 22 10 9 21 10C27 11 30 15 32 19C34 15 37 11 43 10C54 9 62 22 55 32Z') + b(plus(32, 32, 11, 7)),
  Propulsion: () => a('M34 18L58 32L34 46Z') + b('M46 25L58 32L46 39Z') + a('M8 26H34V38H8Z') + l('M6 12H22M6 52H22M4 18H12M4 46H12', 3.5),
  Seeker: () => c('M10 56C8 34 20 44 26 32S34 18 42 18', 5) + a('M39 7L58 17L41 29Z') + b(disc(10, 56, 5)) + l('M48 42H58M53 37V47', 3.5),
  Overflow: () => a('M10 30H54L49 58H15Z') + k('M20 42H44', 4) + put(20, 20, -14, .8, round) + put(44, 20, 14, .8, round) + put(32, 15, 0, .8, round),
  Lockdown: () => c('M20 30V20A12 12 0 0 1 44 20V30', 6) + a('M12 28H52V58H12Z') + d(`${disc(32, 40, 5)}M29 42H35L37 52H27Z`),
  Duplicator: () => c('M26 6L44 12V27C44 38 36 46 26 50C16 46 8 38 8 27V12Z', 4) + a('M39 17L57 23V37C57 48 49 56 39 60C29 56 21 48 21 37V23Z') + b('M36 30H42V36H48V42H42V48H36V42H30V36H36Z'),
  Inferno: () => c(disc(32, 32, 9), 5) + spin(6, a('M32 17C27 14 27 8 32 2C32 7 38 9 37 14C36 17 34 18 32 17Z')) + b(disc(32, 32, 4)),
  Shotgun: () => spin(5, put(32, 15, 0, .85, round)) + b(disc(32, 32, 4)),
  Combine: () => a('M4 20H18V12L32 32L18 52V44H4Z') + b('M60 20H46V12L32 32L46 52V44H60Z'),
  Resupply: () => c('M10 28A23 23 0 0 1 50 18M54 36A23 23 0 0 1 14 46', 5) + a('M54 8V24H38ZM10 56V40H26Z') + put(32, 32, 0, .9, round),
  Frostbite: () => spin(6, a('M32 2L38 16L32 24L26 16Z')) + l(disc(32, 32, 9), 4),
  Grow: () => put(12, 46, 0, .55, round) + put(27, 40, 0, .95, round) + put(48, 32, 0, 1.45, round),
  Bouncy: () => c('M6 10L24 50L38 22L50 46', 5) + l('M14 55H34M42 52H56', 4) + a('M44 46L58 33L57 54Z'),
  Quickshot: () => put(42, 22, 45, 1.25, round) + l('M4 42L20 26M10 54L30 34M22 60L36 46', 4),
  Fortified: () => a('M8 14H16V21H23V14H41V21H48V14H56V56H8Z') + b(plus(32, 39, 11, 7)),
  Teleport: () => c('M10 32C10 16 14 6 20 6S30 16 30 32S26 58 20 58S10 48 10 32Z') + c('M38 32C38 16 42 6 48 6S58 16 58 32') + l('M20 32H48M40 23L49 32L40 41', 5),
  Overcharged: () => put(23, 34, 0, 1.55, round) + a('M50 4L36 28H45L40 50L60 21H49Z'),
  Glider: () => a('M4 26L60 10L38 42L30 32Z') + b('M30 32L60 10L30 46Z') + c('M6 56C14 50 20 60 28 55S44 50 58 56', 4),
  'Chilling Aura': () => b(disc(32, 20, 7)) + b('M20 46C20 34 25 30 32 30S44 34 44 46Z') + c('M12 20C4 32 6 48 18 54M52 20C60 32 58 48 46 54', 4.5) + l('M25 57H39', 4) + a('M12 8L16 13L12 18L8 13ZM52 8L56 13L52 18L48 13Z'),
};
export const icon = (i) => `<svg viewBox="0 0 64 64" aria-hidden="true">${ART[CARDS[i].name]()}</svg>`;
