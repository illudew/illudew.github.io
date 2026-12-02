// Lay out the visible concept graph in bands and keep wires in the gaps between them.
export const NODE_WIDTH = 184;
export const NODE_HEIGHT = 64;

export function connectionsFor(id, links) {
  return links.filter(link => link.from === id || link.to === id);
}

export function directGraph(id, links) {
  const incoming = [...new Set(links.filter(link => link.to === id).map(link => link.from))];
  const outgoing = [...new Set(links.filter(link => link.from === id && !incoming.includes(link.to)).map(link => link.to))];
  const bands = [
    {title:'来源', ids:incoming},
    {title:'选中的知识点', ids:[id]},
    {title:'延伸', ids:outgoing},
  ].filter(band => band.ids.length);
  return {bands, links};
}

export function traceGraph(id, edges, limit) {
  const parents = new Map();
  for (const link of edges) {
    if (link.kind !== 'basis') continue;
    if (!parents.has(link.to)) parents.set(link.to, []);
    parents.get(link.to).push(link);
  }
  const visible = new Set([id]);
  const shown = new Set();
  let frontier = [id];
  for (let step = 0; frontier.length && step < limit; step++) {
    const next = new Set();
    for (const child of frontier) {
      for (const link of parents.get(child) || []) {
        shown.add(link);
        if (!visible.has(link.from)) next.add(link.from);
      }
    }
    next.forEach(node => visible.add(node));
    frontier = [...next];
  }
  const links = [...shown];

  // Longest distance puts every prerequisite before the result that uses it.
  const depth = new Map([[id, 0]]);
  const pending = [id];
  for (let i = 0; i < pending.length; i++) {
    const child = pending[i];
    const rank = depth.get(child) + 1;
    for (const link of parents.get(child) || []) {
      if (!shown.has(link) || (depth.get(link.from) ?? -1) >= rank) continue;
      depth.set(link.from, rank);
      pending.push(link.from);
    }
  }
  const last = Math.max(...depth.values());
  const layers = Array.from({length:last + 1}, () => []);
  for (const [node, rank] of depth) layers[last - rank].push(node);
  orderLayers(layers, links);
  return {bands:layers.map(ids => ({ids})), links,
    hasMore:frontier.some(child => parents.get(child)?.length)};
}

function orderLayers(layers, links) {
  const order = new Map();
  const parents = new Map(), children = new Map();
  layers.forEach(layer => layer.forEach((id, index) => order.set(id, (index + .5) / layer.length)));
  for (const {from, to} of links) {
    if (!parents.has(to)) parents.set(to, []);
    if (!children.has(from)) children.set(from, []);
    parents.get(to).push(from);
    children.get(from).push(to);
  }
  function sweep(bands, neighbors) {
    for (const layer of bands) {
      const weights = new Map(layer.map(id => {
        const others = neighbors.get(id);
        const weight = others?.length
          ? others.reduce((sum, other) => sum + order.get(other), 0) / others.length
          : order.get(id);
        return [id, weight];
      }));
      layer.sort((a, b) => weights.get(a) - weights.get(b) || order.get(a) - order.get(b));
      layer.forEach((id, index) => order.set(id, (index + .5) / layer.length));
    }
  }
  sweep(layers, parents);
  sweep([...layers].reverse(), children);
  sweep(layers, parents);
}

export function wireLayout({bands, links}, vertical) {
  const nodeFlow = vertical ? NODE_HEIGHT : NODE_WIDTH;
  const nodeCross = vertical ? NODE_WIDTH : NODE_HEIGHT;
  const direct = bands.some(band => band.title);
  const gap = vertical ? 48 : direct ? 86 : 76;
  const rowGap = 14;
  const crossGap = vertical ? 28 : 16;
  const columns = vertical ? Math.min(2, Math.max(...bands.map(band => band.ids.length))) : Infinity;
  const side = vertical ? 24 : 0;
  const heading = !vertical && direct ? 32 : 0;
  const bandFor = new Map();
  bands.forEach((band, rank) => band.ids.forEach(id => bandFor.set(id, rank)));

  // Reuse an outside track when the two wires span disjoint ranks.
  const skipped = links.filter(link => Math.abs(bandFor.get(link.to) - bandFor.get(link.from)) > 1)
    .sort((a, b) => bandFor.get(a.from) - bandFor.get(b.from));
  const ends = [];
  const trackFor = new Map();
  for (const link of skipped) {
    const start = Math.min(bandFor.get(link.from), bandFor.get(link.to));
    const end = Math.max(bandFor.get(link.from), bandFor.get(link.to));
    const free = ends.findIndex(last => last < start);
    const track = free < 0 ? ends.length : free;
    ends[track] = end;
    trackFor.set(link, track);
  }
  const outside = ends.length ? 10 + 5 * ends.length : 0;
  const maxCards = Math.max(...bands.map(band => Math.min(columns, band.ids.length)));
  const inside = nodeCross * maxCards + crossGap * (maxCards - 1);
  const crossMin = side + outside + heading;
  const crossSize = crossMin + inside + side;
  const positions = new Map();
  const slots = new Map();
  const titles = [];
  let flow = 0;
  const bounds = bands.map(({title, ids}, rank) => {
    const perRow = Math.min(columns, ids.length);
    const rows = Math.ceil(ids.length / perRow);
    const end = flow + rows * (nodeFlow + rowGap) - rowGap;
    const left = crossMin + (inside - nodeCross * perRow - crossGap * (perRow - 1)) / 2;
    if (heading && title) titles.push({title, x:flow, y:2});
    ids.forEach((id, index) => {
      const col = index % perRow, row = Math.floor(index / perRow);
      const u = flow + row * (nodeFlow + rowGap);
      const v = left + col * (nodeCross + crossGap);
      slots.set(id, {u, v, rank, row, col, rows});
      positions.set(id, screenPoint(u, v));
    });
    const bound = {start:flow, end};
    flow = end + gap;
    return bound;
  });

  function screenPoint(u, v) {
    return vertical ? {x:v, y:u} : {x:u, y:v};
  }

  function port(id, forward, kind) {
    const {u, v, rank, row, col, rows} = slots.get(id);
    if (forward ? row === rows - 1 : row === 0) {
      return [[forward ? u + nodeFlow : u, v + nodeCross / 2]];
    }
    // Wrapped rows meet their band gap along a side gutter.
    const onRight = col > 0;
    const sideFace = onRight ? v + nodeCross : v;
    const offset = direct ? {basis:9, application:15, analogy:20}[kind] : 8 + 4 * (row % 3);
    const rail = sideFace + (onRight ? 1 : -1) * offset;
    const middle = u + nodeFlow / 2;
    const boundary = forward ? bounds[rank].end : bounds[rank].start;
    return [[middle, sideFace], [middle, rail], [boundary, rail]];
  }

  // Inputs to the same result can share a lane. Separate lanes keep other results distinct.
  const arrivals = bounds.map(() => new Set());
  for (const {from, to} of links) {
    if (bandFor.get(to) === bandFor.get(from) + 1) arrivals[bandFor.get(to)].add(to);
  }
  const lanes = arrivals.map((targets, rank) => {
    const ordered = bands[rank].ids.filter(id => targets.has(id));
    return new Map(ordered.map((id, index) => [id, gap * (.26 + .48 * (index + .5) / ordered.length)]));
  });
  const routes = links.map(link => {
    const reverse = bandFor.get(link.from) > bandFor.get(link.to);
    const near = reverse ? link.to : link.from;
    const far = reverse ? link.from : link.to;
    const departure = port(near, true, link.kind);
    const arrival = port(far, false, link.kind);
    const v1 = departure.at(-1)[1], v2 = arrival.at(-1)[1];
    const low = bounds[bandFor.get(near)].end, high = bounds[bandFor.get(far)].start;
    const crossTrack = trackFor.get(link);
    const lane = direct ? gap * ({basis:.5, application:.68, analogy:.32}[link.kind])
      : lanes[bandFor.get(far)].get(far) ?? gap * .54;
    const bends = crossTrack === undefined
      ? [[low + lane, v1], [low + lane, v2]]
      : [[low + lane, v1], [low + lane, heading + 6 + crossTrack * 5],
        [high - lane, heading + 6 + crossTrack * 5], [high - lane, v2]];
    const points = [...departure, ...bends, ...arrival.reverse()].map(([u, v]) => screenPoint(u, v));
    return {link, points:reverse ? points.reverse() : points};
  });

  const flowSize = flow - gap;
  return {positions, titles, routes, width:vertical ? crossSize : flowSize, height:vertical ? flowSize : crossSize};
}
