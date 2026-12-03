import { NODE_WIDTH, NODE_HEIGHT, connectionsFor, traceGraph, directGraph, wireLayout } from './physics-map-layout.mjs?v=2';

const get = id => document.getElementById(id);
const {nodes, zones, edges, kinds} = JSON.parse(get('map-data').textContent);
const board = get('map-viewport');
const app = get('map-app');
const world = get('map-world');
const canvas = get('map-edges');
const ctx = canvas.getContext('2d');
const inspector = get('map-inspector');
const catalog = get('map-catalog');
const workspace = app.querySelector('.map-workspace');
const boardTitle = get('map-board-title');
const status = get('map-graph-status');
const search = get('map-query');
const results = get('map-results');
const zoneSelect = get('map-zone');
const depthSelect = get('map-depth');
const expandCatalog = get('map-expand-catalog');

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
const colors = {basis:'#346e8a', application:'#368065', analogy:'#8966a1'};
const atlasAreas = [
  ['math', 3, '向量 · 导数 · Fourier 变换'],
  ['motion', 3, '速度 · 力矩 · 角动量'],
  ['waves', 3, '周期 · 频率 · 波长'],
  ['light', 3, '折射 · 干涉 · 衍射'],
  ['measure', 2, '采样 · 数值差分'],
  ['thermal', 2, '熵 · 扩散'],
  ['em', 2, '电场 · 电磁感应'],
  ['quantum', 3, '波函数 · Born 规则 · 自旋'],
  ['solid', 3, '晶格 · 声子 · 能带'],
  ['applications', 3, '超声 · 布朗运动 · 地转平衡'],
  ['devices', 2, 'PN 结 · 载流子'],
  ['space', 2, '时空间隔 · 引力波'],
  ['nuclear', 2, '半衰期 · 散射截面'],
  ['frontier', 3, '场量子化 · 传播子 · 规范'],
];
for (const node of Object.values(nodes)) {
  const slug = node.href.match(/^\/Equimophysics\/([a-z0-9-]+)\.html$/)?.[1];
  if (slug) legacy[`topic-${slug}`] ??= node.id;
}
const minScale = 0.06;
const maxScale = 2.8;
const startingConcept = 'light-wavelength';
const initialConcept = nodeFromHash();
let selected = initialConcept || startingConcept;
let mode = initialConcept ? 'direct' : 'all';
let expanded = false;
let layout;
let highlight = null;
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

function conceptMarkup(id, selector, tag, className) {
  const source = get(`concept-${id}`).querySelector(selector);
  const result = element(tag, className);
  result.append(...Array.from(source.childNodes, child => child.cloneNode(true)));
  return result;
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
  if (mode === 'all') mode = 'direct';
  zoneSelect.value = '';
  if (updateURL && location.hash !== `#concept-${id}`) history.pushState(null, '', `#concept-${id}`);
  renderView();
  renderInspector(focus);
}

function renderInspector(focus = false) {
  const node = nodes[selected];
  const heading = element('h2', '', node.title);
  heading.id = 'map-selected-title';
  heading.tabIndex = -1;
  const kind = element('p', `map-node-type kind-${node.kind}`, kinds[node.kind]);
  const formula = conceptMarkup(selected, '.map-formula', 'p', 'map-formula');
  const proofLabel = node.kind === 'axiom' ? '公理内容' : node.kind === 'law' ? '物理前提与表述' : '定义或推导';
  const proof = element('section', 'map-explanation');
  proof.append(element('h3', '', proofLabel), conceptMarkup(selected, '.concept-proof', 'p'));
  const scope = element('section', 'map-condition');
  scope.append(element('h3', '', '适用条件'), conceptMarkup(selected, '.concept-scope', 'p'));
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
    if (link.note) {
      const note = element('p', 'hint');
      note.innerHTML = link.note_html;
      row.append(note);
    }
    list.append(row);
  }
  group.append(list);
  return group;
}

function conceptMarker(id) {
  const node = nodes[id];
  const marker = nodeButton(id, `map-node kind-${node.kind}`);
  marker.style.setProperty('--zone', zones[node.zone].color);
  marker.title = `${kinds[node.kind]} · ${node.title}`;
  marker.replaceChildren(element('strong', '', node.title), conceptMarkup(id, '.map-formula', 'span', 'map-preview-formula'));
  return marker;
}

function renderCatalog() {
  const zone = zones[zoneSelect.value];
  catalog.className = zone ? 'map-zone-grid' : expanded ? 'map-expanded' : 'map-atlas';
  catalog.replaceChildren();
  if (zone) {
    boardTitle.textContent = zone.title;
    status.textContent = `${zone.nodes.length} 个知识点`;
    catalog.append(...zone.nodes.map(conceptMarker));
    return;
  }
  boardTitle.textContent = '全图总览';
  status.textContent = `${Object.keys(nodes).length} 个知识点 · ${expanded ? '按分区排列' : '选择分区查看'}`;
  const configured = new Map(atlasAreas.map(area => [area[0], area]));
  const areas = [...configured.keys(), ...Object.keys(zones).filter(id => !configured.has(id))];
  for (const id of areas) {
    if (!zones[id]) continue;
    const {title, color, nodes:ids} = zones[id];
    const [, span, examples] = configured.get(id) || [id, 3, ''];
    if (expanded) {
      const section = element('section', 'map-expanded-zone');
      section.style.setProperty('--zone', color);
      const heading = element('h3', '', title);
      heading.append(element('small', '', `${ids.length} 个知识点`));
      const cards = element('div', 'map-zone-grid');
      cards.append(...ids.map(conceptMarker));
      section.append(heading, cards);
      catalog.append(section);
      continue;
    }
    const button = element('button', 'map-area');
    button.type = 'button';
    button.dataset.zone = id;
    button.style.setProperty('--zone', color);
    button.style.setProperty('--span', span);
    button.append(element('strong', '', title));
    if (examples) button.append(element('span', 'map-area-examples', examples));
    const meta = element('span', 'map-area-meta', `${ids.length} 个知识点`);
    const arrow = element('span', 'map-area-arrow', '↗');
    arrow.setAttribute('aria-hidden', 'true');
    meta.append(arrow);
    button.append(meta);
    catalog.append(button);
  }
}

function renderView() {
  const browsing = mode === 'all';
  const tracing = mode === 'trace';
  workspace.dataset.view = browsing ? 'browse' : mode;
  catalog.hidden = !browsing;
  board.hidden = browsing;
  get('map-details').hidden = browsing;
  get('map-board-foot').hidden = browsing;
  expandCatalog.hidden = !browsing || Boolean(zoneSelect.value);
  expandCatalog.textContent = expanded ? '收起为分区' : '展开全部知识点';
  expandCatalog.setAttribute('aria-expanded', String(expanded));
  get('map-all-zones').hidden = !browsing || !zoneSelect.value;
  get('map-depth-control').hidden = !tracing;
  get('map-open-formula').hidden = browsing;
  const hint = get('map-hint');
  hint.hidden = browsing;
  hint.textContent = tracing
    ? '箭头从依据指向结果。拖动画布浏览各层，指向一个知识点可突出它的连线。'
    : '点开任一知识点可继续查看它的连接。拖动或双指缩放可浏览画布。';
  for (const button of app.querySelectorAll('[data-mode]')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  }
  if (browsing) renderCatalog();
  else renderWires();
}

function renderWires() {
  vertical = board.clientWidth < 620;
  const tracing = mode === 'trace';
  const limit = depthSelect.value === 'all' ? Infinity : Number(depthSelect.value);
  const graph = tracing
    ? traceGraph(selected, edges, limit)
    : directGraph(selected, connectionsFor(selected, edges));
  layout = wireLayout(graph, vertical);
  board.style.setProperty('--mobile-map-height', `${Math.min(560, Math.max(425, Math.ceil(layout.height * .76) + 26))}px`);
  highlight = null;
  const contents = document.createDocumentFragment();
  for (const {title, x, y} of layout.titles) {
    const heading = element('div', 'map-stage', title);
    heading.style.cssText = `left:${x}px;top:${y}px`;
    contents.append(heading);
  }
  for (const [id, position] of layout.positions) {
    const marker = conceptMarker(id);
    marker.style.left = `${position.x}px`;
    marker.style.top = `${position.y}px`;
    marker.setAttribute('aria-pressed', String(id === selected));
    contents.append(marker);
  }
  world.replaceChildren(contents);
  world.style.setProperty('--node-width', `${NODE_WIDTH}px`);
  world.style.setProperty('--node-height', `${NODE_HEIGHT}px`);
  boardTitle.textContent = tracing ? '推导与依据' : '直接相连';
  status.textContent = `${layout.positions.size} 个知识点 · ${graph.links.length} 条连接${graph.hasMore ? ' · 可继续展开' : ''}`;
  fit(true);
}

function dimensions() {
  return {width:board.clientWidth, height:board.clientHeight};
}

function fit(keepReadable = false) {
  viewport = dimensions();
  const padding = vertical ? 12 : 25;
  const scale = Math.max(minScale, Math.min(1.18,
    (viewport.width - padding * 2) / layout.width, (viewport.height - padding * 2) / layout.height));
  const shortTrace = mode === 'trace' && depthSelect.value === '2';
  const readable = vertical ? .76 : shortTrace ? .64 : .72;
  if (keepReadable && scale < readable) {
    const anchor = layout.positions.get(selected);
    const width = layout.width * readable, height = layout.height * readable;
    const alignedX = mode === 'trace' && !vertical ? viewport.width - 38 - NODE_WIDTH * readable / 2 : viewport.width / 2;
    const alignedY = mode === 'trace' && vertical ? viewport.height - 28 - NODE_HEIGHT * readable / 2 : viewport.height / 2;
    const offsetX = alignedX - (anchor.x + NODE_WIDTH / 2) * readable;
    const offsetY = alignedY - (anchor.y + NODE_HEIGHT / 2) * readable;
    camera = {
      x:width <= viewport.width ? (viewport.width - width) / 2
        : Math.min(padding, Math.max(viewport.width - width - padding, offsetX)),
      y:height <= viewport.height ? (viewport.height - height) / 2
        : Math.min(padding, Math.max(viewport.height - height - padding, offsetY)),
      scale:readable,
    };
  } else {
    camera = {x:(viewport.width - layout.width * scale) / 2, y:(viewport.height - layout.height * scale) / 2, scale};
  }
  scheduleDraw();
}

function changeMode(next) {
  zoneSelect.value = '';
  mode = next;
  expanded = false;
  renderView();
}

function scheduleDraw() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    paintCamera();
  });
}

function paintCamera() {
  if (board.hidden) return;
  world.style.transform = `translate(${camera.x}px,${camera.y}px) scale(${camera.scale})`;
  world.classList.toggle('map-compact', camera.scale < 0.71);
  get('map-scale').value = `${Math.round(camera.scale * 100)}%`;
  if (!ctx) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const width = Math.round(board.clientWidth * dpr);
  const height = Math.round(board.clientHeight * dpr);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width / dpr, height / dpr);
  const focus = highlight || selected;
  const related = [];
  for (const route of layout.routes) {
    if (route.link.from === focus || route.link.to === focus) related.push(route);
    else drawRoute(route, false);
  }
  related.forEach(route => drawRoute(route, true));
}

function drawRoute({link, points}, emphasized) {
  const path = points
    .filter((point, i) => i === 0 || point.x !== points[i - 1].x || point.y !== points[i - 1].y)
    .map(point => ({x:camera.x + point.x * camera.scale, y:camera.y + point.y * camera.scale}));
  if (path.every(p => p.x < 0) || path.every(p => p.x > viewport.width) ||
      path.every(p => p.y < 0) || path.every(p => p.y > viewport.height)) return;
  ctx.strokeStyle = emphasized ? colors[link.kind] : highlight ? '#cad6d5' : '#8fa7ae';
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = emphasized ? 1.8 : 1.25;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash(link.kind === 'application' ? [6, 4] : link.kind === 'analogy' ? [2, 4] : []);
  ctx.beginPath();
  ctx.moveTo(path[0].x, path[0].y);
  for (let i = 1; i < path.length - 1; i++) {
    const prev = path[i - 1], corner = path[i], next = path[i + 1];
    const before = Math.hypot(prev.x - corner.x, prev.y - corner.y);
    const after = Math.hypot(next.x - corner.x, next.y - corner.y);
    const radius = Math.min(9, before / 2, after / 2);
    ctx.lineTo(corner.x + (prev.x - corner.x) * radius / before, corner.y + (prev.y - corner.y) * radius / before);
    ctx.quadraticCurveTo(corner.x, corner.y,
      corner.x + (next.x - corner.x) * radius / after, corner.y + (next.y - corner.y) * radius / after);
  }
  const end = path.at(-1);
  ctx.lineTo(end.x, end.y);
  ctx.stroke();
  if (emphasized || camera.scale > .49) {
    const last = path.at(-2);
    const length = Math.hypot(end.x - last.x, end.y - last.y);
    const head = Math.min(emphasized ? 6.8 : 5, length);
    const dx = (end.x - last.x) * head / length;
    const dy = (end.y - last.y) * head / length;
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

world.addEventListener('pointerover', event => {
  const id = event.target.closest('[data-select]')?.dataset.select;
  if (mode === 'trace' && id && id !== highlight) {
    highlight = id;
    scheduleDraw();
  }
});
world.addEventListener('pointerout', event => {
  if (highlight && event.relatedTarget?.closest?.('[data-select]')?.dataset.select !== highlight) {
    highlight = null;
    scheduleDraw();
  }
});
world.addEventListener('focusin', event => {
  const id = event.target.dataset.select;
  const position = layout.positions.get(id);
  if (!position) return;
  const {scale, x, y} = camera;
  const left = x + position.x * scale, top = y + position.y * scale;
  const right = left + NODE_WIDTH * scale, bottom = top + NODE_HEIGHT * scale;
  camera.x += Math.max(8 - left, 0) - Math.max(right - viewport.width + 8, 0);
  camera.y += Math.max(8 - top, 0) - Math.max(bottom - viewport.height + 8, 0);
  highlight = mode === 'trace' && id !== selected ? id : null;
  scheduleDraw();
});
world.addEventListener('focusout', () => {
  if (highlight) {
    highlight = null;
    scheduleDraw();
  }
});

function normalize(text) {
  let value = text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '');
  for (const [pattern, alias] of aliases) value = value.replace(pattern, alias);
  return value.trim();
}
const searchable = Object.values(nodes).map(node => ({
  node, title:normalize(node.title).replace(/\s+/g, ''),
  formula:normalize(node.formula).replace(/\s+/g, ''),
  latex:normalize(node.latex).replace(/\s+/g, ''),
  text:normalize(`${node.title} ${node.formula} ${node.proof} ${node.id.replaceAll('-', ' ')}`),
}));

function searchRank(entry, query) {
  if (entry.title === query || entry.formula === query) return 3;
  if (entry.title.includes(query)) return 2;
  return Number(entry.formula.includes(query) || entry.latex.includes(query));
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
    row.replaceChildren(element('strong', '', node.title), conceptMarkup(node.id, '.map-formula', 'span', 'map-preview-formula'));
    results.append(row);
  }
}

app.addEventListener('click', event => {
  const area = event.target.closest('[data-zone]');
  if (area) {
    zoneSelect.value = area.dataset.zone;
    renderView();
    boardTitle.focus({preventScroll:true});
    boardTitle.scrollIntoView({block:'nearest', behavior:'instant'});
    return;
  }
  const button = event.target.closest('[data-select]');
  if (button) {
    if (board.contains(button) && performance.now() < suppressClickUntil) return;
    const focusNode = button.matches('.map-node') && document.activeElement === button;
    const fromCatalog = catalog.contains(button);
    results.hidden = true;
    selectNode(button.dataset.select, {focus:inspector.contains(button)});
    if (fromCatalog) boardTitle.scrollIntoView({block:'nearest', behavior:'instant'});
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
  mode = 'all';
  renderView();
});
depthSelect.addEventListener('change', renderWires);
expandCatalog.onclick = () => {
  expanded = !expanded;
  renderView();
};
get('map-all-zones').onclick = () => {
  changeMode('all');
  boardTitle.focus({preventScroll:true});
};
get('map-in').onclick = () => zoom(1.25);
get('map-out').onclick = () => zoom(0.8);
get('map-fit').onclick = () => fit();
get('map-open-formula').onclick = () => get('map-selected-title').focus();
window.addEventListener('popstate', () => {
  if (!location.hash) {
    selected = startingConcept;
    changeMode('all');
    renderInspector();
    return;
  }
  const id = nodeFromHash();
  if (id && (id !== selected || mode === 'all')) selectNode(id, {updateURL:false});
});

app.hidden = false;
renderView();
renderInspector();
new ResizeObserver(() => {
  if (board.hidden) return;
  const size = dimensions();
  if (size.width === viewport.width && size.height === viewport.height) return;
  if ((size.width < 620) !== vertical) renderWires();
  else fit(true);
}).observe(board);
if (initialConcept) requestAnimationFrame(() => app.scrollIntoView({block:'start',behavior:'instant'}));
