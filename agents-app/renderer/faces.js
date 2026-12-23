/* Each agent's face: a soft shape in its own colour, with eyes that show what it is doing. Loaded by every window and by the tests. */
/* global module */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Faces = api;
})(typeof self !== 'undefined' ? self : this, () => {
  const SVG = 'http://www.w3.org/2000/svg';
  const MOODS = ['ready', 'reading', 'searching', 'writing', 'checking', 'talking', 'asking', 'asleep', 'happy'];
  const MOVING = new Set(['reading', 'searching', 'writing', 'checking', 'talking', 'asking']);
  const SIZES = ['sm', '', 'lg', 'xl'];
  const BLINK_MS = 3600;

  const circle = (cx, cy, r) => ['circle', { cx, cy, r }];
  const path = (d) => ['path', { d }];

  /* Drawn in a 100 by 100 box; a clip path in box units lets one outline serve every size. */
  const SHAPES = {
    pebble: [path('M50 4C82 4 96 18 96 50S82 96 50 96 4 82 4 50 18 4 50 4Z')],
    bloom: [circle(50, 50, 30), circle(50, 23, 21), circle(73.4, 36.5, 21), circle(73.4, 63.5, 21), circle(50, 77, 21), circle(26.6, 63.5, 21), circle(26.6, 36.5, 21)],
    cloud: [['rect', { x: 8, y: 46, width: 84, height: 44, rx: 22 }], circle(31, 48, 20), circle(57, 38, 26), circle(79, 54, 16)],
    gumdrop: [path('M50 8C78 8 92 34 92 62V72C92 84 84 92 72 92H28C16 92 8 84 8 72V62C8 34 22 8 50 8Z')],
    star: [path('M43.3 17Q50 6 56.7 17L61.1 24.3Q65.9 32.2 74.8 34.3L83.1 36.2Q95.7 39.2 87.3 48.9L81.7 55.4Q75.7 62.3 76.4 71.5L77.1 80Q78.2 92.8 66.4 87.9L58.5 84.5Q50 81 41.5 84.5L33.6 87.9Q21.8 92.8 22.9 80L23.6 71.5Q24.3 62.3 18.3 55.4L12.7 48.9Q4.3 39.2 16.9 36.2L25.2 34.3Q34.1 32.2 38.9 24.3Z')],
    trefoil: [circle(50, 31, 25), circle(69.9, 65.5, 25), circle(30.1, 65.5, 25), circle(50, 55, 22)],
    hexagon: [path('M90 37.8Q97 50 90 62.2L80.5 78.5Q73.5 90.7 59.4 90.7L40.6 90.7Q26.5 90.7 19.5 78.5L10.1 62.2Q3 50 10 37.8L19.4 21.5Q26.5 9.3 40.6 9.3L59.4 9.3Q73.5 9.3 80.5 21.5Z')],
    capsule: [['rect', { x: 20, y: 4, width: 60, height: 92, rx: 30 }]],
    blob: [path('M52 6C74 4 94 20 93 44C92 64 98 82 80 92C62 102 38 94 22 88C6 82 4 62 8 44C12 24 30 8 52 6Z')],
    diamond: [path('M35.9 17.1Q50 3 64.1 17.1L82.9 35.9Q97 50 82.9 64.1L64.1 82.9Q50 97 35.9 82.9L17.1 64.1Q3 50 17.1 35.9Z')],
  };

  const SHAPE_NAMES = Object.keys(SHAPES);
  const LEAD_COLOUR = 'blue';
  const HELPER_COLOURS = ['violet', 'coral', 'sun', 'mint', 'pink', 'leaf', 'tangerine', 'aqua'];
  const COLOURS = [LEAD_COLOUR, ...HELPER_COLOURS];

  /*
   * FNV-1a with a mixed finish. The start value is chosen so the usual helper names (Researcher, Planner, Writer,
   * Checker, Reviewer, Scout, Editor) get seven different shapes and colours, and the usual lead names different shapes.
   */
  const HASH_START = 2166205773;

  const hashOf = (text) => {
    let hash = HASH_START;
    for (const ch of String(text || '').trim().toLowerCase()) {
      hash ^= ch.codePointAt(0);
      hash = Math.imul(hash, 16777619);
    }
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x85ebca6b);
    hash ^= hash >>> 13;
    hash = Math.imul(hash, 0xc2b2ae35);
    hash ^= hash >>> 16;
    return hash >>> 0;
  };

  /* The shape comes from the name, so an agent looks the same in every window; only a lead is blue. */
  const lookOf = (name, { lead = false } = {}) => {
    const hash = hashOf(name);
    return {
      shape: SHAPE_NAMES[hash % SHAPE_NAMES.length],
      colour: lead ? LEAD_COLOUR : HELPER_COLOURS[Math.floor(hash / SHAPE_NAMES.length) % HELPER_COLOURS.length],
    };
  };

  const moodOf = (mood) => (MOODS.includes(mood) ? mood : 'ready');

  const moves = (mood) => MOVING.has(mood);

  const shapesDrawn = new WeakSet();

  const drawShapes = (doc) => {
    if (shapesDrawn.has(doc) || !doc.body) return;
    shapesDrawn.add(doc);
    const svg = doc.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'bot-shapes');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const defs = doc.createElementNS(SVG, 'defs');
    Object.entries(SHAPES).forEach(([name, parts]) => {
      const clip = doc.createElementNS(SVG, 'clipPath');
      clip.setAttribute('id', `bot-shape-${name}`);
      clip.setAttribute('clipPathUnits', 'objectBoundingBox');
      parts.forEach(([tag, attrs]) => {
        const part = doc.createElementNS(SVG, tag);
        Object.entries(attrs).forEach(([key, value]) => part.setAttribute(key, String(value)));
        part.setAttribute('transform', 'scale(0.01)');
        clip.appendChild(part);
      });
      defs.appendChild(clip);
    });
    svg.appendChild(defs);
    doc.body.appendChild(svg);
  };

  const span = (doc, className) => {
    const node = doc.createElement('span');
    node.className = className;
    return node;
  };

  const classesOf = ({ look, size, off, live, wake }) => [
    'avatar', 'bot', `bot--${look.shape}`, `bot--${look.colour}`,
    size ? `avatar--${size}` : '', off ? 'bot--off' : '', live ? 'bot--live' : '', wake ? 'bot--wake' : '',
  ].filter(Boolean).join(' ');

  /*
   * `live` lets the face move while its mood is a working one; elsewhere it shows the mood but stays still.
   * `wake` opens sleeping eyes once, `wake` milliseconds after it appears.
   */
  const node = (doc, name, { lead = false, size = '', mood = 'ready', off = false, live = false, look = null, wake = 0 } = {}) => {
    drawShapes(doc);
    const chosen = look || lookOf(name, { lead });
    const root = span(doc, classesOf({ look: chosen, size: SIZES.includes(size) ? size : '', off, live, wake }));
    root.setAttribute('aria-hidden', 'true');
    root.setAttribute('data-mood', moodOf(mood));
    root.style.setProperty('--bot-delay', `${-(hashOf(name) % BLINK_MS)}ms`);
    if (wake) root.style.setProperty('--bot-wake', `${wake}ms`);
    const inner = span(doc, 'bot__inner');
    const eyes = span(doc, 'bot__eyes');
    eyes.append(span(doc, 'bot__eye'), span(doc, 'bot__eye'));
    inner.append(span(doc, 'bot__body'), eyes, span(doc, 'bot__mouth'));
    root.appendChild(inner);
    return root;
  };

  const paint = (face, mood) => {
    if (!face) return;
    const want = moodOf(mood);
    if (face.getAttribute('data-mood') !== want) face.setAttribute('data-mood', want);
  };

  return { MOODS, SHAPES, SHAPE_NAMES, COLOURS, LEAD_COLOUR, HELPER_COLOURS, hashOf, lookOf, moodOf, moves, node, paint };
});
