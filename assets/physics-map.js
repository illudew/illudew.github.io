import { NODE_WIDTH, NODE_HEIGHT, overviewLayout, connectionsFor, traceLayers, directLayers, localLayout } from './physics-map-layout.mjs';

const get = id => document.getElementById(id);
const {nodes, zones, edges, kinds} = JSON.parse(get('map-data').textContent);
const board = get('map-viewport');
const app = get('map-app');
const world = get('map-world');
const canvas = get('map-edges');
const ctx = canvas.getContext('2d');
const inspector = get('map-inspector');
const search = get('map-query');
const results = get('map-results');
const zoneSelect = get('map-zone');

const aliases = [
  [/傅[里立]叶/g, 'fourier'], [/薛定谔/g, 'schrodinger'], [/布洛赫/g, 'bloch'],
  [/麦克斯韦/g, 'maxwell'], [/玻恩/g, 'born'], [/牛顿/g, 'newton'],
  [/菲涅耳/g, 'fresnel'], [/夫琅禾费/g, 'fraunhofer'], [/布拉格/g, 'bragg'],
  [/欧拉/g, 'euler'], [/奈奎斯特/g, 'nyquist'], [/泰勒/g, 'taylor'], [/拉格朗日/g, 'lagrange'],
];
const legacy = {
  'topic-optics':'light-wavelength', 'topic-oscillations':'harmonic-oscillator',
  'topic-quantum-mechanics':'wavefunction', 'topic-solid-state-physics':'energy-band',
  'topic-newtonian-mechanics':'newton-2', 'topic-linear-algebra':'vector-axioms',
  'topic-mathematical-methods':'pde-boundary', 'topic-group-theory':'symmetry-group',
  'topic-electromagnetism':'electric-gauss', 'topic-relativity':'lorentz-transform',
  'topic-atmosphere-ocean':'geostrophic', 'topic-complex-systems':'critical-scaling',
  'topic-geophysics':'seismic-travel', 'topic-gravitational-waves':'gravitational-wave-strain',
  'topic-measurement':'measurement-model', 'topic-medical-physics':'ultrasound-echo',
  'topic-molecular-physics':'molecular-spectrum', 'topic-phase-transitions':'critical-scaling',
  'topic-quantum-optics':'photon-energy', 'topic-research':'residual',
  'topic-scaling':'dimensions', 'topic-signals':'sampling',
  'topic-soft-matter':'brownian-motion', 'topic-transport':'diffusion-equation',
};
const colors = {basis:'#276fa4', application:'#247357', analogy:'#8150a9'};
for (const node of Object.values(nodes)) {
  const slug = node.href.match(/^\/Equimophysics\/([a-z0-9-]+)\.html$/)?.[1];
  if (slug) legacy[`topic-${slug}`] ??= node.id;
}
const overview = overviewLayout(Object.values(zones));
const minScale = 0.06;
const maxScale = 2.8;
const startingConcept = 'light-wavelength';
let selected = nodeFromHash() || startingConcept;
let mode = 'direct';
let layout, links;
let camera = {x:0, y:0, scale:1};
let viewport = {width:0, height:0};
let vertical = false;
let frame = 0;

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content) node.textContent = content;
  return node;
}

function nodeButton(id, className, label = nodes[id].title) {
  const button = element('button', className, label);
  button.type = 'button';
  button.dataset.select = id;
  return button;
}

function nodeFromHash() {
  const hash = location.hash.slice(1);
  const id = legacy[hash] || (hash.startsWith('concept-') ? hash.slice(8) : '');
  return Object.hasOwn(nodes, id) ? id : null;
}

function selectNode(id, {focus = false, updateURL = true} = {}) {
  if (!Object.hasOwn(nodes, id)) return;
  selected = id;
  if (updateURL && location.hash !== `#concept-${id}`) history.pushState(null, '', `#concept-${id}`);
  renderGraph(mode === 'all' ? 'selection' : 'fit');
  renderInspector(focus);
}

function renderInspector(focus = false) {
  const node = nodes[selected];
  const heading = element('h2', '', node.title);
  heading.id = 'map-selected-title';
  heading.tabIndex = -1;
  const kind = element('p', `map-node-type kind-${node.kind}`, kinds[node.kind]);
  const formula = element('p', 'map-formula', node.formula);
  const proofLabel = node.kind === 'axiom' ? '公理内容' : node.kind === 'law' ? '物理前提与表述' : '定义或推导';
  const proof = element('section', 'map-explanation');
  proof.append(element('h3', '', proofLabel), element('p', '', node.proof));
  const scope = element('section', 'map-condition');
  scope.append(element('h3', '', '适用条件'), element('p', '', node.scope));
  const context = connectionsFor(selected, edges);
  const parents = context.filter(link => link.to === selected && link.kind === 'basis');
  const results = context.filter(link => link.from === selected && link.kind === 'basis');
  const cross = context.filter(link => link.kind !== 'basis');
  inspector.replaceChildren(kind, heading, formula, proof, scope);
  if (node.href) {
    const reading = element('a', 'map-reading', '课程阅读 ↗');
    reading.href = node.href;
    inspector.append(reading);
  }
  inspector.append(connectionList('直接依据', parents, true, node.kind === 'axiom' ? '此节点是本图的公理起点。' : '暂无更底层节点。'));
  if (results.length) inspector.append(connectionList('用到这个概念', results, false));
  if (cross.length) inspector.append(connectionList('应用与类比', cross, false));
  inspector.scrollTop = 0;
  get('map-open-formula').textContent = `公式：${node.title} ↓`;
  if (focus) heading.focus({preventScroll:!window.matchMedia('(max-width: 880px)').matches});
}

function connectionList(label, items, open, emptyText = '') {
  const group = document.createElement('details');
  group.open = open;
  group.append(element('summary', '', `${label}（${items.length}）`));
  if (!items.length) {
    group.append(element('p', 'hint', emptyText));
    return group;
  }
  const list = element('ul', 'map-related-list');
  for (const link of items) {
    const incoming = link.to === selected;
    const id = incoming ? link.from : link.to;
    const row = document.createElement('li');
    const label = element('span', `map-edge-type ${link.kind}`, `${incoming ? '←' : '→'} ${link.label}`);
    row.append(label, nodeButton(id, 'map-text-button'));
    if (link.note) row.append(element('p', 'hint', link.note));
    list.append(row);
  }
  group.append(list);
  return group;
}

function renderGraph(where = 'fit') {
  vertical = board.clientWidth < 605;
  const relevant = connectionsFor(selected, edges);
  if (mode === 'all') {
    layout = overview;
    links = edges;
  } else if (mode === 'trace') {
    layout = localLayout(traceLayers(selected, edges), vertical);
    links = edges.filter(link => link.kind === 'basis' && layout.positions.has(link.from) && layout.positions.has(link.to));
  } else {
    layout = localLayout(directLayers(selected, relevant), vertical);
    links = relevant;
  }
  const contents = document.createDocumentFragment();
  for (const area of layout.areas) {
    const region = element('div', 'map-area');
    region.style.cssText = `left:${area.x}px;top:${area.y}px;width:${area.width}px;height:${area.height}px;--zone:${area.zone.color}`;
    region.append(element('div', 'map-area-title', area.zone.title));
    contents.append(region);
  }
  for (const [id, position] of layout.positions) {
    const node = nodes[id];
    const marker = nodeButton(id, `map-node kind-${node.kind}`);
    marker.style.cssText = `left:${position.x}px;top:${position.y}px;width:${NODE_WIDTH}px;height:${NODE_HEIGHT}px;--zone:${zones[node.zone].color}`;
    marker.setAttribute('aria-pressed', String(id === selected));
    marker.tabIndex = id === selected || mode !== 'all' ? 0 : -1;
    marker.title = `${kinds[node.kind]} · ${node.title} · ${node.formula}`;
    marker.replaceChildren(element('strong', '', node.title), element('span', '', node.formula));
    contents.append(marker);
  }
  world.replaceChildren(contents);
  for (const modeButton of app.querySelectorAll('[data-mode]')) {
    modeButton.setAttribute('aria-pressed', String(modeButton.dataset.mode === mode));
  }
  get('map-graph-status').textContent = `${layout.positions.size} 个知识点 · ${links.length} 条连接`;
  if (where === 'fit') fit();
  else if (where === 'selection') centerOnNode();
  else scheduleDraw();
}

function dimensions() {
  return {width:board.clientWidth, height:board.clientHeight};
}

function fit(box = layout, limit = 1.25) {
  viewport = dimensions();
  const padding = 26;
  const scale = Math.max(minScale, Math.min(limit,
    (viewport.width - padding * 2) / box.width, (viewport.height - padding * 2) / box.height));
  camera = {
    x: (viewport.width - box.width * scale) / 2 - (box.x || 0) * scale,
    y: (viewport.height - box.height * scale) / 2 - (box.y || 0) * scale,
    scale,
  };
  scheduleDraw();
}

function centerOnNode() {
  const position = layout.positions.get(selected);
  const scale = Math.max(camera.scale, 0.85);
  viewport = dimensions();
  camera = {
    x:viewport.width / 2 - (position.x + NODE_WIDTH / 2) * scale,
    y:viewport.height / 2 - (position.y + NODE_HEIGHT / 2) * scale,
    scale,
  };
  scheduleDraw();
}

function changeMode(next) {
  zoneSelect.value = '';
  mode = next;
  renderGraph();
}

function scheduleDraw() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    paintCamera();
  });
}

function paintCamera() {
  world.style.transform = `translate(${camera.x}px,${camera.y}px) scale(${camera.scale})`;
  world.classList.toggle('map-overview', mode === 'all' && camera.scale < 0.39);
  world.classList.toggle('map-compact', camera.scale < 0.64);
  world.style.setProperty('--area-title-size', `${Math.max(20, Math.min(55, 11 / camera.scale))}px`);
  get('map-scale').value = `${Math.round(camera.scale * 100)}%`;
  if (!ctx) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const width = Math.round(board.clientWidth * dpr);
  const height = Math.round(board.clientHeight * dpr);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width / dpr, height / dpr);
  const connected = [];
  for (const link of links) {
    if (link.from === selected || link.to === selected) connected.push(link);
    else drawEdge(link, false);
  }
  connected.forEach(link => drawEdge(link, true));
  ctx.globalAlpha = 1;
}

function drawEdge(link, highlighted) {
  const from = layout.positions.get(link.from);
  const to = layout.positions.get(link.to);
  if (!from || !to) return;
  const s = camera.scale;
  const w = NODE_WIDTH * s, h = NODE_HEIGHT * s;
  const x1 = camera.x + from.x * s + w / 2, x2 = camera.x + to.x * s + w / 2;
  const y1 = camera.y + from.y * s + h / 2, y2 = camera.y + to.y * s + h / 2;
  if (Math.max(x1, x2) + w < 0 || Math.min(x1, x2) - w > viewport.width ||
      Math.max(y1, y2) + h < 0 || Math.min(y1, y2) - h > viewport.height) return;
  const horizontal = mode !== 'all' && !vertical ? true : Math.abs(x2 - x1) > Math.abs(y2 - y1) * 1.1;
  const sign = Math.sign(horizontal ? x2 - x1 : y2 - y1) || 1;
  const start = {x:x1 + (horizontal ? sign * w / 2 : 0), y:y1 + (horizontal ? 0 : sign * h / 2)};
  const end = {x:x2 - (horizontal ? sign * w / 2 : 0), y:y2 - (horizontal ? 0 : sign * h / 2)};
  const bend = Math.min(90, Math.max(8, Math.abs(horizontal ? end.x - start.x : end.y - start.y) * 0.48)) * sign;
  const color = colors[link.kind];
  ctx.globalAlpha = highlighted ? 0.92 : mode === 'all' ? (s < 0.39 ? 0.12 : 0.23) : 0.5;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = highlighted ? 1.9 : 1.2;
  ctx.setLineDash(link.kind === 'application' ? [6, 4] : link.kind === 'analogy' ? [2, 4] : []);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.bezierCurveTo(start.x + (horizontal ? bend : 0), start.y + (horizontal ? 0 : bend),
    end.x - (horizontal ? bend : 0), end.y - (horizontal ? 0 : bend), end.x, end.y);
  ctx.stroke();
  if (mode !== 'all' || s > 0.39 || highlighted) {
    const head = highlighted ? 6 : 4;
    const dx = horizontal ? head * sign : 0;
    const dy = horizontal ? 0 : head * sign;
    ctx.beginPath();
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(end.x - dx + dy * 0.6, end.y - dy - dx * 0.6);
    ctx.lineTo(end.x - dx - dy * 0.6, end.y - dy + dx * 0.6);
    ctx.closePath();
    ctx.fill();
  }
}

function zoom(factor, x = board.clientWidth / 2, y = board.clientHeight / 2) {
  const scale = Math.min(maxScale, Math.max(minScale, camera.scale * factor));
  const ratio = scale / camera.scale;
  camera = {x:x - (x - camera.x) * ratio, y:y - (y - camera.y) * ratio, scale};
  scheduleDraw();
}

const pointers = new Map();
let gesture = null;
let suppressClickUntil = 0;

function pointerPoint(event) {
  const rect = board.getBoundingClientRect();
  return {x:event.clientX - rect.left, y:event.clientY - rect.top};
}
function pointerGeometry() {
  const [one, two] = pointers.values();
  if (!two) return {...one, span:0};
  return {x:(one.x + two.x) / 2, y:(one.y + two.y) / 2, span:Math.hypot(one.x - two.x, one.y - two.y)};
}

board.addEventListener('pointerdown', event => {
  if (event.button !== 0 || pointers.size === 2) return;
  pointers.set(event.pointerId, pointerPoint(event));
  gesture = {start:pointerGeometry(), camera:{...camera}, active:pointers.size === 2};
  if (gesture.active) board.setPointerCapture(event.pointerId);
});
board.addEventListener('pointermove', event => {
  if (!pointers.has(event.pointerId) || !gesture) return;
  pointers.set(event.pointerId, pointerPoint(event));
  const next = pointerGeometry();
  const start = gesture.start;
  if (!gesture.active && Math.hypot(next.x - start.x, next.y - start.y) < 5) return;
  if (!board.hasPointerCapture(event.pointerId)) board.setPointerCapture(event.pointerId);
  gesture.active = true;
  board.classList.add('map-dragging');
  const base = gesture.camera;
  const scale = start.span > 0 ? Math.min(maxScale, Math.max(minScale, base.scale * next.span / start.span)) : base.scale;
  camera = {x:next.x - (start.x - base.x) * scale / base.scale,
    y:next.y - (start.y - base.y) * scale / base.scale, scale};
  scheduleDraw();
});
function endPointer(event) {
  if (!pointers.delete(event.pointerId)) return;
  if (gesture?.active) suppressClickUntil = performance.now() + 160;
  gesture = pointers.size ? {start:pointerGeometry(), camera:{...camera}, active:!!gesture?.active} : null;
  if (!gesture) board.classList.remove('map-dragging');
}
board.addEventListener('pointerup', endPointer);
board.addEventListener('pointercancel', endPointer);
board.addEventListener('pointerleave', event => {
  if (!board.hasPointerCapture(event.pointerId)) endPointer(event);
});
board.addEventListener('wheel', event => {
  if (!(event.ctrlKey || event.metaKey)) return;
  event.preventDefault();
  const loc = pointerPoint(event);
  zoom(Math.exp(-event.deltaY * 0.009), loc.x, loc.y);
}, {passive:false});
board.addEventListener('keydown', event => {
  if (event.target !== board) return;
  const pan = {ArrowLeft:[44,0], ArrowRight:[-44,0], ArrowUp:[0,44], ArrowDown:[0,-44]}[event.key];
  if (pan) {
    camera.x += pan[0];
    camera.y += pan[1];
    scheduleDraw();
  } else if (event.key === '+' || event.key === '=') zoom(1.25);
  else if (event.key === '-') zoom(0.8);
  else if (event.key === '0') fit();
  else return;
  event.preventDefault();
});

function normalize(text) {
  let value = text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '');
  for (const [pattern, alias] of aliases) value = value.replace(pattern, alias);
  return value.trim();
}
const searchable = Object.values(nodes).map(node => ({
  node, title:normalize(node.title).replace(/\s+/g, ''),
  formula:normalize(node.formula).replace(/\s+/g, ''),
  text:normalize(`${node.title} ${node.formula} ${node.proof} ${node.id.replaceAll('-', ' ')}`),
}));

function searchRank(entry, query) {
  if (entry.title === query || entry.formula === query) return 3;
  if (entry.title.includes(query)) return 2;
  return Number(entry.formula.includes(query));
}

function findNodes() {
  const query = normalize(search.value);
  results.hidden = !query;
  results.replaceChildren();
  if (!query) return;
  const tokens = query.split(/\s+/);
  const compactQuery = tokens.join('');
  const matches = searchable.map(entry => ({...entry, rank:searchRank(entry, compactQuery)}))
    .filter(entry => entry.rank || tokens.every(token => entry.text.includes(token)))
    .sort((a, b) => b.rank - a.rank);
  results.append(element('p', 'hint', matches.length ? `找到 ${matches.length} 个知识点` : '没有匹配的知识点'));
  for (const {node} of matches) {
    const row = nodeButton(node.id, 'map-search-result');
    row.replaceChildren(element('strong', '', node.title), element('span', '', node.formula));
    results.append(row);
  }
}

app.addEventListener('click', event => {
  const button = event.target.closest('[data-select]');
  if (button) {
    if (board.contains(button) && performance.now() < suppressClickUntil) return;
    const focusNode = board.contains(button) && document.activeElement === button;
    results.hidden = true;
    selectNode(button.dataset.select, {focus:inspector.contains(button)});
    if (focusNode) world.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    return;
  }
  const modeButton = event.target.closest('[data-mode]');
  if (modeButton) changeMode(modeButton.dataset.mode);
  if (!event.target.closest('.map-search')) results.hidden = true;
});
search.addEventListener('input', findNodes);
search.addEventListener('focus', findNodes);
search.addEventListener('keydown', event => {
  const first = results.querySelector('button');
  if (event.key === 'Escape') results.hidden = true;
  else if (first && !results.hidden && event.key === 'Enter') {event.preventDefault();first.click();}
  else if (first && !results.hidden && event.key === 'ArrowDown') {event.preventDefault();first.focus();}
});
results.addEventListener('keydown', event => {
  if (event.key === 'Escape') {search.focus();results.hidden = true;}
});
zoneSelect.addEventListener('change', () => {
  const area = overview.areas.find(item => item.zone.id === zoneSelect.value);
  if (!area) return;
  mode = 'all';
  renderGraph('keep');
  fit(area);
});
get('map-in').onclick = () => zoom(1.25);
get('map-out').onclick = () => zoom(0.8);
get('map-fit').onclick = () => fit();
get('map-open-formula').onclick = () => get('map-selected-title').focus();
window.addEventListener('popstate', () => {
  const id = location.hash ? nodeFromHash() : startingConcept;
  if (id && id !== selected) selectNode(id, {updateURL:false});
});

app.hidden = false;
renderGraph();
renderInspector();
new ResizeObserver(() => {
  const size = dimensions();
  if (size.width === viewport.width && size.height === viewport.height) return;
  if (mode !== 'all' && (size.width < 605) !== vertical) renderGraph();
  else fit();
}).observe(board);
if (nodeFromHash()) requestAnimationFrame(() => app.scrollIntoView({block:'start',behavior:'instant'}));
