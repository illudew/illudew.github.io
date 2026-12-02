// The three views are layouts of the same directed concept graph.
export const NODE_WIDTH = 176;
export const NODE_HEIGHT = 65;
const NODE_X = NODE_WIDTH + 22;
const NODE_Y = NODE_HEIGHT + 22;

function bounds(boxes) {
  return {
    width: Math.max(...boxes.map(box => box.x + box.width)),
    height: Math.max(...boxes.map(box => box.y + box.height)),
  };
}

export function overviewLayout(zones) {
  const cols = 4;
  const innerCols = 3;
  const inset = 18;
  const caption = 58;
  const gap = 30;
  const width = innerCols * NODE_X - 22 + inset * 2;
  const positions = new Map();
  const areas = [];
  let y = 0;
  for (let i = 0; i < zones.length; i += cols) {
    const row = zones.slice(i, i + cols);
    const height = caption + inset + Math.max(...row.map(zone => Math.ceil(zone.nodes.length / innerCols))) * NODE_Y - 22;
    for (const [column, zone] of row.entries()) {
      const x = column * (width + gap);
      const used = Math.ceil(zone.nodes.length / innerCols);
      areas.push({zone, x, y, width, height: caption + inset + used * NODE_Y - 22});
      zone.nodes.forEach((id, j) => positions.set(id, {
        x: x + inset + (j % innerCols) * NODE_X,
        y: y + caption + Math.floor(j / innerCols) * NODE_Y,
      }));
    }
    y += height + gap;
  }
  return {...bounds(areas), positions, areas};
}

export function connectionsFor(id, links) {
  return links.filter(link => link.from === id || link.to === id);
}

export function traceLayers(id, links) {
  const parents = new Map();
  for (const link of links) {
    if (link.kind !== 'basis') continue;
    if (!parents.has(link.to)) parents.set(link.to, []);
    parents.get(link.to).push(link.from);
  }
  const depth = new Map([[id, 0]]);
  const queue = [id];
  for (let i = 0; i < queue.length; i++) {
    const child = queue[i];
    const level = depth.get(child) + 1;
    for (const parent of parents.get(child) || []) {
      if ((depth.get(parent) ?? -1) >= level) continue;
      depth.set(parent, level);
      queue.push(parent);
    }
  }
  const max = Math.max(...depth.values());
  const layers = Array.from({length:max + 1}, () => []);
  for (const [node, level] of depth) layers[max - level].push(node);
  return layers;
}

export function directLayers(id, links) {
  const upstream = [...new Set(links.filter(link => link.to === id).map(link => link.from))];
  const downstream = [...new Set(links.filter(link => link.from === id && !upstream.includes(link.to)).map(link => link.to))];
  return [upstream, [id], downstream].filter(layer => layer.length);
}

export function localLayout(layers, vertical) {
  const positions = new Map();
  let width, height;
  if (vertical) {
    const cols = Math.min(2, Math.max(...layers.map(layer => layer.length)));
    width = cols * NODE_X - 22;
    let y = 0;
    for (const layer of layers) {
      for (let begin = 0; begin < layer.length; begin += cols) {
        const row = layer.slice(begin, begin + cols);
        const left = (width - (row.length * NODE_X - 22)) / 2;
        row.forEach((id, i) => positions.set(id, {x:left + i * NODE_X, y}));
        y += NODE_Y;
      }
      y += 23;
    }
    height = y - 45;
  } else {
    const colGap = 66;
    const colWidth = NODE_WIDTH + colGap;
    width = layers.length * colWidth - colGap;
    height = Math.max(...layers.map(layer => layer.length)) * NODE_Y - 22;
    layers.forEach((layer, col) => {
      const top = (height - (layer.length * NODE_Y - 22)) / 2;
      layer.forEach((id, row) => positions.set(id, {x:col * colWidth, y:top + row * NODE_Y}));
    });
  }
  return {width, height, positions, areas:[]};
}
