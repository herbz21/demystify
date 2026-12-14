/* Demystify zodiac characters: original SVG art for the 12 animals in each of the 5 elements.
   ZodiacArt.svg(animalIndex 0-11 from Rat, elementIndex 0-4 Wood Fire Earth Metal Water) returns an SVG string.
   ZodiacArt.year(y) gives the sign for a Chinese year. No dependencies. */
(function (root) {
  const ANIMALS = ['Rat','Ox','Tiger','Rabbit','Dragon','Snake','Horse','Goat','Monkey','Rooster','Dog','Pig'];
  const BRANCH_ZH = '子丑寅卯辰巳午未申酉戌亥';
  const STEM_ZH = '甲乙丙丁戊己庚辛壬癸';
  const ELEMENTS = ['Wood','Fire','Earth','Metal','Water'];
  const ELEMENT_ZH = '木火土金水';
  const PAL = [
    {base:'#5fae6e',dark:'#3d8650',light:'#a6dcab',ink:'#1d4429',bg:'#e2f2da',bg2:'#bfe2b4',bg3:'#94cc8c'},
    {base:'#ee6b4b',dark:'#c4442d',light:'#ffb197',ink:'#5e170e',bg:'#ffe6d8',bg2:'#ffc0a3',bg3:'#ff9670'},
    {base:'#d8a24c',dark:'#a97a2f',light:'#f2d394',ink:'#553810',bg:'#f7ead0',bg2:'#e8cd94',bg3:'#cfa760'},
    {base:'#b3bdc8',dark:'#86919e',light:'#e8edf2',ink:'#323b46',bg:'#f1f3f6',bg2:'#d6dce4',bg3:'#e6b93e'},
    {base:'#4f86c6',dark:'#32609b',light:'#95bce9',ink:'#12294d',bg:'#dfeaf8',bg2:'#abc8ec',bg3:'#7aa6dc'}
  ];
  const CREAM = '#fff5e8', BLUSH = '#ff8f9c', PINK = '#f7b3c0', EYE = '#1b1714', HORN = '#f6ead2', GOLD = '#f2b632', RED = '#e0392b';
  let uid = 0;

  // Lunar New Year (month*100+day) for 1950..2041, computed with the lunar-javascript library.
  const CNY = [217,206,127,214,203,124,212,131,218,208,128,215,205,125,213,202,121,209,130,217,206,127,215,203,123,211,131,218,207,128,216,205,125,213,202,220,209,129,217,206,127,215,204,123,210,131,219,207,128,216,205,124,212,201,122,209,129,218,207,126,214,203,123,210,131,219,208,128,216,205,125,212,201,122,210,129,217,206,126,213,203,123,211,131,219,208,128,215,204,124,212,201];
  // Day in February of Li Chun (start of spring, Beijing time) for 1950..2041: the BaZi year boundary.
  const LICHUN = [4,4,5,4,4,4,5,4,4,4,5,4,4,4,5,4,4,4,5,4,4,4,5,4,4,4,5,4,4,4,5,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,3,4,4,4,3,4,4,4,3,4,4,4,3,4,4,4,3,4,4,4,3,4,4,4,3];

  function year(y) {
    const s = ((y - 4) % 10 + 10) % 10, b = ((y - 4) % 12 + 12) % 12, e = s >> 1;
    const c = CNY[y - 1950], l = LICHUN[y - 1950];
    return {
      year: y, stem: s, branch: b, element: e, yang: s % 2 === 0,
      animal: ANIMALS[b], elementName: ELEMENTS[e], zh: STEM_ZH[s] + BRANCH_ZH[b],
      newYear: c ? [y, Math.floor(c / 100), c % 100] : null,
      liChun: l ? [y, 2, l] : null
    };
  }
  // Sign for a birth date. rule 'lunar' uses Lunar New Year, 'bazi' uses Li Chun.
  function signFor(y, m, d, rule) {
    const st = rule === 'bazi' ? year(y).liChun : year(y).newYear;
    if (!st) return year(y);
    return (m * 100 + d) < (st[1] * 100 + st[2]) ? year(y - 1) : year(y);
  }

  const E = (cx, cy, rx, ry, f, extra = '') => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${f}" ${extra}/>`;
  const C = (cx, cy, r, f, extra = '') => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${f}" ${extra}/>`;
  const P = (d, f, extra = '') => `<path d="${d}" fill="${f}" ${extra}/>`;
  const S = (d, s, w, extra = '') => `<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
  const mirror = svg => `<g transform="translate(200 0) scale(-1 1)">${svg}</g>`;
  const both = svg => svg + mirror(svg);
  // Darken a #rrggbb colour by k (0-1).
  const darken = (h, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(h.substr(i, 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');
  // A shape with a flat shadow plane on its lower right (light from top left).
  function shaded(shape, shadow, id, dx = 14, dy = 12) {
    const bare = shape.replace(/fill="[^"]*"/, '');
    return `<clipPath id="${id}">${bare}</clipPath>` + shape.replace(/fill="[^"]*"/, `fill="${shadow}"`) +
      `<g clip-path="url(#${id})"><g transform="translate(${-dx} ${-dy})">${shape}</g></g>`;
  }

  function backdrop(e, p) {
    let s = `<rect width="200" height="200" fill="${p.bg}"/>`;
    if (e === 0) s += [24, 176].map(x => `<rect x="${x - 7}" y="-4" width="14" height="210" rx="6" fill="${p.bg2}"/>` + [40, 96, 152].map(y => `<rect x="${x - 9}" y="${y}" width="18" height="4" rx="2" fill="${p.bg3}"/>`).join('')).join('') +
      P('M30 70 q26 -20 44 -6 q-24 14 -44 6Z', p.bg3) + P('M170 120 q-26 -20 -44 -6 q24 14 44 6Z', p.bg3) + P('M24 132 q20 -22 40 -14 q-20 18 -40 14Z', p.bg2);
    if (e === 1) s += P('M-10 200 C0 150 20 150 18 110 C40 140 46 120 44 90 C66 120 70 160 60 200Z', p.bg2) + P('M210 200 C200 150 180 150 182 110 C160 140 154 120 156 90 C134 120 130 160 140 200Z', p.bg2) +
      P('M8 200 C10 172 24 168 26 146 C40 168 46 180 40 200Z', p.bg3) + P('M192 200 C190 172 176 168 174 146 C160 168 154 180 160 200Z', p.bg3) + C(160, 36, 4, p.bg3) + C(38, 48, 3, p.bg3) + C(172, 70, 2.5, p.bg3);
    if (e === 2) s += C(156, 46, 18, '#fbd98a') + P('M-10 150 Q40 100 90 140 T210 128 V210 H-10Z', p.bg2) + P('M-10 176 Q60 146 120 170 T210 164 V210 H-10Z', p.bg3);
    if (e === 3) s += C(100, 92, 84, 'none', `stroke="${p.bg2}" stroke-width="18"`) + C(100, 92, 84, 'none', `stroke="${p.bg3}" stroke-width="3" stroke-dasharray="2 14" opacity=".8"`) +
      [[28, 30], [172, 30], [24, 168], [176, 168]].map(([x, y]) => C(x, y, 10, p.bg3) + `<rect x="${x - 3.5}" y="${y - 3.5}" width="7" height="7" fill="${p.bg}"/>`).join('');
    if (e === 4) s += P('M-10 150 q20 -14 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 V210 H-10Z', p.bg2) + P('M-10 176 q20 -14 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 V210 H-10Z', p.bg3) +
      S('M20 40 q12 -10 24 0 t24 0', p.bg2, 4) + S('M140 60 q12 -10 24 0 t24 0', p.bg2, 4);
    return s;
  }

  // Chest charm that names the element.
  function charm(e, p, y = 160) {
    const t = `translate(100 ${y})`;
    const items = [
      P('M0 -11 C10 -8 11 4 0 11 C-11 4 -10 -8 0 -11Z', '#3d8650', `stroke="#fff" stroke-width="2"`) + S('M0 -7 V9', '#bfe2b4', 1.5),
      P('M0 -13 C8 -4 10 2 8 6 A8 8 0 0 1 -8 6 C-10 0 -4 -2 -2 -8 C0 -4 2 -4 0 -13Z', '#ff7a3d', `stroke="#fff" stroke-width="2"`) + P('M0 0 C4 4 4 8 0 9 C-4 8 -4 4 0 0Z', '#ffd23f'),
      `<rect x="-9" y="-9" width="18" height="18" rx="3" fill="#c9922f" stroke="#fff" stroke-width="2" transform="rotate(45)"/>` + `<rect x="-4" y="-4" width="8" height="8" fill="#f2d394" transform="rotate(45)"/>`,
      C(0, 0, 11, GOLD, `stroke="#fff" stroke-width="2"`) + `<rect x="-3.5" y="-3.5" width="7" height="7" fill="${p.dark}"/>`,
      P('M0 -13 C6 -4 10 1 10 5 A10 10 0 0 1 -10 5 C-10 1 -6 -4 0 -13Z', '#3f8ee0', `stroke="#fff" stroke-width="2"`) + E(-3, 4, 2.2, 3.2, '#cfe4fb')
    ];
    return S('M74 140 Q100 ' + (y - 6) + ' 126 140', p.ink, 1.5, 'opacity=".5"') + `<g transform="${t}">${items[e]}</g>`;
  }

  const eyes = (y = 98, dx = 17, r = 6.5) => both(E(100 - dx, y, r, r + 1.5, EYE) + C(100 - dx - 2, y - 3, 2.3, '#fff') + C(100 - dx + 2, y + 3, 1, '#fff'));
  const cheeks = (y = 112, dx = 30) => both(E(100 - dx, y, 8, 5, BLUSH, 'opacity=".5"'));
  const smile = (y = 120) => S(`M93 ${y} Q96.5 ${y + 4} 100 ${y} Q103.5 ${y + 4} 107 ${y}`, EYE, 2);

  function body(p, id, tail = '') {
    return tail + shaded(E(100, 168, 44, 34, p.base), p.dark, id + 'b', 12, 6) + E(100, 174, 26, 22, CREAM, 'opacity=".9"') +
      both(E(76, 192, 12, 8, p.dark) + E(76, 190, 10, 6, p.base));
  }
  function head(p, id, rx = 48, ry = 46, cy = 96) {
    return shaded(E(100, cy, rx, ry, p.base), p.dark, id + 'h', 16, 14) + S(`M${100 - rx * .72} ${cy - ry * .45} Q${100 - rx * .55} ${cy - ry * .85} ${100 - rx * .2} ${cy - ry * .95}`, p.light, 4, 'opacity=".9"');
  }

  const DRAW = [
    // Rat
    (p, id) => ({
      back: S('M138 176 C176 184 184 150 164 140 C156 136 150 144 156 150', PINK, 5) + both(C(58, 58, 25, p.base) + C(58, 58, 15, PINK) + C(52, 52, 5, '#fff', 'opacity=".4"')),
      front: eyes(96) + cheeks(110) + E(100, 116, 20, 14, p.light) + E(100, 107, 6, 4.5, '#e2637d') + both(S('M82 116 L58 110 M82 120 L58 124', p.ink, 1.5, 'opacity=".55"')) + smile(119)
    }),
    // Ox
    (p, id) => ({
      back: both(P('M66 66 C42 62 30 44 40 26 C46 42 58 50 76 54Z', HORN) + P('M40 26 C46 42 58 50 76 54 L72 60 C56 56 44 46 40 26Z', '#d9c6a3') + E(50, 92, 17, 8, p.dark, 'transform="rotate(-18 50 92)"')),
      front: eyes(92) + cheeks(106, 34) + shaded(E(100, 120, 31, 20, p.light), darken(p.light, .12), id + 'm', 8, 6) + both(E(89, 120, 4, 5.5, p.ink)) +
        P('M84 52 Q100 38 116 52 Q108 60 100 55 Q92 60 84 52Z', p.dark) + S('M92 133 Q100 137 108 133', p.ink, 2)
    }),
    // Tiger
    (p, id) => ({
      back: S('M140 182 C176 190 180 156 168 146', p.base, 9) + S('M160 186 l6 -6 M172 170 l7 -2 M170 156 l7 2', p.ink, 3) + both(C(60, 58, 17, p.base) + C(60, 58, 9, CREAM)),
      front: P('M100 52 l-6 14 h12Z M84 56 l-2 12 l9 -3Z M116 56 l2 12 l-9 -3Z', p.ink, 'opacity=".75"') + both(P('M52 92 l18 4 l-18 4Z M54 106 l16 3 l-16 5Z', p.ink, 'opacity=".75"')) +
        eyes(94) + both(C(90, 116, 12, CREAM)) + C(100, 128, 8, CREAM) + P('M93 106 h14 l-7 8Z', '#e2637d') + S('M100 114 v4', EYE, 2) + smile(118) + both(C(88, 116, 1.4, p.ink) + C(86, 121, 1.4, p.ink))
    }),
    // Rabbit
    (p, id) => ({
      back: S('M136 180 l0 0', p.base, 1) + C(142, 182, 10, CREAM) + both(`<g transform="rotate(-12 80 40)">${E(80, 38, 13, 36, p.base)}${E(80, 40, 6.5, 27, PINK)}</g>`),
      front: eyes(98) + cheeks(114, 28) + both(C(91, 117, 10, p.light)) + P('M95 108 h10 l-5 5Z', '#e2637d') + S('M100 113 v4 M100 117 q-4 4 -7 1 M100 117 q4 4 7 1', EYE, 1.8) +
        `<rect x="96" y="120" width="8" height="7" rx="1.5" fill="#fff" stroke="${p.ink}" stroke-width="1"/>` + S('M100 120 v7', p.ink, 1)
    }),
    // Dragon
    (p, id) => ({
      back: P('M60 60 l-6 -20 l16 12Z M140 60 l6 -20 l-16 12Z M48 82 l-18 -8 l14 18Z M152 82 l18 -8 l-14 18Z M46 108 l-18 2 l18 10Z M154 108 l18 2 l-18 10Z', p.dark) +
        both(S('M80 58 L68 24 M72 36 L56 30 M76 46 L90 32', GOLD, 7)) + S('M140 180 C172 182 178 160 186 150', p.base, 10) + P('M182 146 l12 -4 l-4 12Z', p.dark),
      front: both(P('M70 82 q8 -8 20 -2 q-10 0 -20 2Z', p.ink)) + eyes(94, 18) + shaded(E(100, 120, 28, 19, p.light), darken(p.light, .12), id + 'm', 8, 6) +
        both(S('M89 114 q-3 -5 2 -7', p.ink, 2.5) + S('M76 122 C56 124 44 108 32 118', GOLD, 3.5)) + S('M90 128 Q100 134 110 128', p.ink, 2) + P('M96 138 l4 14 l4 -14Z', GOLD)
    }),
    // Snake
    (p, id) => ({
      body: shaded(E(100, 182, 58, 17, p.base), p.dark, id + 'c1', 10, 5) + shaded(E(100, 160, 46, 15, p.base), p.dark, id + 'c2', 10, 5) + both(P('M58 180 l8 -4 l8 4 l-8 4Z M80 160 l8 -4 l8 4 l-8 4Z', p.dark)),
      head: shaded(E(100, 98, 52, 42, p.base), p.dark, id + 'h', 16, 12) + S('M58 80 Q66 62 86 58', p.light, 4),
      front: P('M100 64 l9 8 l-9 8 l-9 -8Z', p.dark) + both(P('M74 70 l6 6 l-6 6 l-6 -6Z', p.dark)) + eyes(98, 20, 7.5) + cheeks(114, 34) +
        S('M100 124 V134 L95 141 M100 134 L105 141', RED, 3) + S('M90 122 Q100 128 110 122', EYE, 2) + both(C(95, 112, 1.6, p.ink)), charmY: 158
    }),
    // Horse
    (p, id) => ({
      back: P('M120 50 C150 50 158 80 150 116 C162 92 166 70 152 52Z', p.dark) + P('M142 64 l22 4 l-16 10 l18 8 l-18 6Z', p.dark) +
        both(P('M64 60 L60 28 L82 52Z', p.base) + P('M66 54 L63 36 L76 50Z', p.light)) + S('M58 176 C40 186 34 160 24 166', p.dark, 8),
      head: shaded(E(100, 96, 44, 50, p.base), p.dark, id + 'h', 16, 14),
      front: P('M84 50 Q100 40 118 50 Q114 70 104 66 Q100 74 92 64 Q86 70 84 50Z', p.dark) + eyes(92, 18) + shaded(E(100, 124, 26, 20, p.light), darken(p.light, .12), id + 'm', 8, 6) +
        both(E(91, 122, 3.5, 5, p.ink)) + S('M92 134 Q100 139 108 134', p.ink, 2)
    }),
    // Goat
    (p, id) => ({
      back: both(S('M80 60 C66 26 24 30 26 62 C28 88 60 88 58 66 C57 56 46 56 46 64', '#8a6a3c', 14) + S('M80 60 C66 26 24 30 26 62 C28 88 60 88 58 66 C57 56 46 56 46 64', HORN, 9) + S('M40 40 l4 6 M30 52 l6 3 M30 72 l6 -2', '#cdb68c', 2.5) + E(44, 98, 17, 7, p.dark, 'transform="rotate(22 44 98)"')),
      front: P('M86 54 q6 -10 14 -4 q8 -8 14 4 q-14 4 -28 0Z', CREAM) + eyes(96) + cheeks(112) + E(100, 118, 16, 12, p.light) + E(100, 112, 5, 3.5, p.ink) + smile(120) +
        P('M90 138 Q100 166 110 138 Q100 142 90 138Z', CREAM)
    }),
    // Monkey
    (p, id) => ({
      back: S('M138 180 C176 180 180 140 160 136 C146 134 148 154 160 150', p.dark, 6) + both(C(52, 98, 17, p.base) + C(52, 98, 10, p.light)),
      front: P('M92 50 l4 -12 l4 10 l5 -12 l3 14Z', p.dark) + C(84, 98, 21, p.light) + C(116, 98, 21, p.light) + E(100, 120, 27, 20, p.light) +
        eyes(98, 15) + both(C(97, 114, 1.8, p.ink)) + S('M86 124 Q100 136 114 124', EYE, 2.2) + cheeks(116, 32)
    }),
    // Rooster
    (p, id) => ({
      back: P('M138 168 C150 130 176 120 186 126 C170 134 164 148 160 166Z', p.dark) + P('M140 176 C160 150 186 150 192 160 C176 160 164 168 156 182Z', GOLD) +
        C(86, 52, 11, RED, 'stroke="#8f1d14" stroke-width="2"') + C(114, 52, 11, RED, 'stroke="#8f1d14" stroke-width="2"') + C(100, 44, 13, RED, 'stroke="#8f1d14" stroke-width="2"'),
      front: eyes(94) + cheeks(108) + P('M90 108 L110 108 L100 124Z', GOLD) + S('M90 108 L110 108', '#c98a14', 2) + E(100, 132, 6, 9, RED) +
        both(P('M58 160 C50 168 54 184 70 186 C62 176 62 168 58 160Z', p.dark))
    }),
    // Dog
    (p, id) => ({
      back: S('M140 168 C160 160 166 140 158 128', p.base, 10),
      front: E(83, 94, 13, 14, p.dark, 'opacity=".6"') + both(P('M60 60 C36 58 28 104 42 120 C54 112 58 90 70 70Z', p.dark)) + eyes(96) + cheeks(112, 32) +
        shaded(E(100, 120, 22, 16, p.light), darken(p.light, .12), id + 'm', 6, 5) + P('M92 110 Q100 104 108 110 Q100 118 92 110Z', EYE) +
        S('M100 116 V120 M100 120 Q94 126 90 121 M100 120 Q106 126 110 121', EYE, 1.8) + P('M96 123 h8 v6 a4 4 0 0 1 -8 0Z', '#ef6f86')
    }),
    // Pig
    (p, id) => ({
      back: S('M140 176 c14 4 20 -8 12 -12 c-8 -4 -10 8 0 8 c8 0 10 -6 10 -10', '#ef8fa2', 4) + both(P('M64 62 L48 28 L86 50Z', p.base) + P('M66 56 L55 36 L78 50Z', PINK)),
      front: eyes(94, 20) + cheeks(110, 34) + shaded(E(100, 116, 19, 13, '#f7a7b4'), '#e48ea0', id + 'm', 5, 4) + both(E(94, 116, 3.5, 5, '#b8506a')) + S('M94 134 Q100 138 106 134', EYE, 2)
    })
  ];

  function svg(a, e, opts = {}) {
    const p = PAL[e], id = 'za' + (++uid), d = DRAW[a](p, id);
    const label = opts.title || (ELEMENTS[e] + ' ' + ANIMALS[a]);
    return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${label}"${opts.cls ? ` class="${opts.cls}"` : ''}>` +
      (opts.plain ? '' : backdrop(e, p)) + E(100, 198, 60, 7, p.ink, 'opacity=".16"') +
      (d.back || '') + (d.body || body(p, id)) + charm(e, p, d.charmY || 160) + (d.head || head(p, id)) + (d.front || '') + '</svg>';
  }

  root.ZodiacArt = { svg, year, signFor, ANIMALS, ELEMENTS, ELEMENT_ZH, BRANCH_ZH, STEM_ZH, PAL, FIRST: 1950, LAST: 2041 };
})(typeof window !== 'undefined' ? window : globalThis);
