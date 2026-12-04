// packages/core/src/layout.js
var GAP = 60;
function layered(d) {
  const ns = d.nodes;
  const rank = new Map(ns.map((n) => [n.id, 0]));
  for (let i = 0; i < ns.length; i++) {
    let changed = false;
    for (const e of d.edges) {
      if (e.from === e.to) continue;
      const r = rank.get(e.from) + 1;
      if (rank.get(e.to) < r && r < ns.length) {
        rank.set(e.to, r);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const lr = d.direction === "LR";
  const layers = [];
  ns.forEach((n) => {
    var _a;
    return (layers[_a = rank.get(n.id)] || (layers[_a] = [])).push(n);
  });
  const main = (n) => lr ? n.w : n.h;
  const cross = (n) => lr ? n.h : n.w;
  const widths = Array.from(layers, (l) => (l || []).reduce((s, n) => s + cross(n) + GAP, -GAP));
  const maxW = Math.max(0, ...widths);
  let m = 0;
  layers.forEach((layer, i) => {
    if (!layer) return;
    let c = (maxW - widths[i]) / 2;
    for (const n of layer) {
      if (lr) {
        n.x = m;
        n.y = c;
      } else {
        n.x = c;
        n.y = m;
      }
      c += cross(n) + GAP;
    }
    m += Math.max(...layer.map(main)) + GAP + 20;
  });
}
function grid(d) {
  const cols = Math.ceil(Math.sqrt(d.nodes.length));
  const cw = Math.max(0, ...d.nodes.map((n) => n.w)) + GAP;
  const rh = Math.max(0, ...d.nodes.map((n) => n.h)) + GAP;
  d.nodes.forEach((n, i) => {
    n.x = i % cols * cw;
    n.y = Math.floor(i / cols) * rh;
  });
}
function circle(d) {
  const cw = Math.max(0, ...d.nodes.map((n) => n.w)) + GAP;
  const r = Math.max(cw, d.nodes.length * cw / (2 * Math.PI));
  d.nodes.forEach((n, i) => {
    const a = i / d.nodes.length * 2 * Math.PI - Math.PI / 2;
    n.x = r + r * Math.cos(a) - n.w / 2;
    n.y = r + r * Math.sin(a) - n.h / 2;
  });
}
var LAYOUTS = { layered, grid, circle };
var edgeKey = (e, seen) => {
  const base = `${e.from}->${e.to}`;
  const n = seen.get(base) || 0;
  seen.set(base, n + 1);
  return n ? `${base}#${n}` : base;
};
function extractLayout(d) {
  const nodes = {};
  for (const n of d.nodes) {
    if (n.x !== void 0) nodes[n.id] = { x: n.x, y: n.y, w: n.w, h: n.h };
  }
  const edges = {};
  const seen = /* @__PURE__ */ new Map();
  for (const e of d.edges) {
    const k = edgeKey(e, seen);
    if (e.points?.length) edges[k] = e.points.map((p) => ({ x: p.x, y: p.y }));
  }
  return { nodes, edges };
}
function applyLayoutSpec(d, spec, { replace = false } = {}) {
  const s = typeof spec === "string" ? JSON.parse(spec) : spec;
  if (replace) {
    for (const n of d.nodes) {
      delete n.x;
      delete n.y;
      delete n.pinned;
    }
    for (const e of d.edges) delete e.points;
  }
  for (const n of d.nodes) {
    const p = s.nodes?.[n.id];
    if (p) Object.assign(n, p);
  }
  const seen = /* @__PURE__ */ new Map();
  for (const e of d.edges) {
    const pts = s.edges?.[edgeKey(e, seen)];
    if (pts) e.points = pts.map((p) => ({ ...p }));
  }
  return d;
}
function applyLayout(d, layout = "layered", { all = false } = {}) {
  const fn = typeof layout === "function" ? layout : LAYOUTS[layout];
  if (!fn) throw new Error(`Unknown layout: ${layout}`);
  const pending = all ? d.nodes : d.nodes.filter((n) => n.x === void 0);
  if (!pending.length) return d;
  if (all) d.nodes.forEach((n) => {
    delete n.pinned;
  });
  const saved = new Map(d.nodes.map((n) => [n.id, { x: n.x, y: n.y }]));
  fn(d);
  if (!all) {
    for (const n of d.nodes) {
      const s = saved.get(n.id);
      if (s.x !== void 0) {
        n.x = s.x;
        n.y = s.y;
      }
    }
  }
  return d;
}

// packages/core/src/svg.js
var SHAPES = ["rectangle", "rounded", "ellipse", "diamond", "note"];
var esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function shapeSVG(n) {
  const { x, y, w, h } = n;
  const a = `class="shape" fill="${esc(n.fill)}" stroke="${esc(n.stroke)}" stroke-width="1"`;
  switch (n.shape) {
    case "ellipse":
      return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" ${a}/>`;
    case "diamond":
      return `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}" ${a}/>`;
    case "rounded":
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" ${a}/>`;
    case "note": {
      const c = 14;
      return `<path d="M${x} ${y}H${x + w - c}L${x + w} ${y + c}V${y + h}H${x}ZM${x + w - c} ${y}V${y + c}H${x + w}" ${a}/>`;
    }
    default:
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" ${a}/>`;
  }
}
function labelSVG(n) {
  const lines = String(n.label).split("\n");
  const cx = n.x + n.w / 2;
  const cy = n.y + n.h / 2;
  const spans = lines.map((line, index) => `<tspan x="${cx}" dy="${index === 0 ? -(lines.length - 1) * 0.6 : 1.2}em">${esc(line)}</tspan>`).join("");
  return `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-family="'trebuchet ms', verdana, arial, sans-serif" font-size="${n.fontSize}" fill="${esc(n.fontColor)}">${spans}</text>`;
}
function anchor(n, p) {
  const cx = n.x + n.w / 2;
  const cy = n.y + n.h / 2;
  const dx = p.x - cx;
  const dy = p.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const hw = n.w / 2;
  const hh = n.h / 2;
  let t;
  if (n.shape === "ellipse") t = 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2);
  else if (n.shape === "diamond") t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  else t = Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));
  return { x: cx + dx * t, y: cy + dy * t };
}
function groupBounds(d, group) {
  const members = d.nodes.filter((node) => node.groupId === group.id && Number.isFinite(node.x) && Number.isFinite(node.y));
  if (!members.length) return group;
  const padding = group.padding ?? 20;
  const titleHeight = group.label ? 24 : 0;
  const left = Math.min(...members.map((node) => node.x));
  const top = Math.min(...members.map((node) => node.y));
  const right = Math.max(...members.map((node) => node.x + node.w));
  const bottom = Math.max(...members.map((node) => node.y + node.h));
  const x = group.x ?? left - padding;
  const y = group.y ?? top - padding - titleHeight;
  return {
    ...group,
    x,
    y,
    w: group.w ?? right + padding - x,
    h: group.h ?? bottom + padding - y
  };
}
function bounds(d) {
  const ns = d.nodes.filter((n) => n.x !== void 0);
  const groups = d.groups.map((group) => groupBounds(d, group));
  const items = [...ns, ...groups.filter((group) => group.x !== void 0)];
  if (!items.length) return { x: 0, y: 0, w: 100, h: 100 };
  const points = items.flatMap((item) => [
    { x: item.x, y: item.y },
    { x: item.x + item.w, y: item.y + item.h }
  ]);
  for (const edge of d.edges) {
    const from = d.getNode(edge.from);
    const to = d.getNode(edge.to);
    if (!from || !to || from.x === void 0 || to.x === void 0) continue;
    let pathPoints;
    let labelX;
    let labelY;
    if (from === to) {
      const right = from.x + from.w;
      const centerY = from.y + from.h / 2;
      pathPoints = [
        { x: right, y: centerY - 30 },
        { x: right + 45, y: centerY - 30 },
        { x: right + 45, y: centerY + 30 },
        { x: right, y: centerY + 30 }
      ];
      labelX = right + 40;
      labelY = centerY;
    } else if (edge.points?.length) {
      const first = edge.points[0];
      const last = edge.points[edge.points.length - 1];
      pathPoints = [anchor(from, first), ...edge.points, anchor(to, last)];
      labelX = (first.x + last.x) / 2;
      labelY = (first.y + last.y) / 2;
      if (pathPoints.length > 2) {
        const curvePoints = [];
        for (let index = 0; index < pathPoints.length - 1; index++) {
          const previous = pathPoints[index - 1] || pathPoints[index];
          const start = pathPoints[index];
          const end = pathPoints[index + 1];
          const next = pathPoints[index + 2] || end;
          curvePoints.push(
            { x: start.x + (end.x - previous.x) / 6, y: start.y + (end.y - previous.y) / 6 },
            { x: end.x - (next.x - start.x) / 6, y: end.y - (next.y - start.y) / 6 }
          );
        }
        pathPoints.push(...curvePoints);
      }
    } else {
      const fromCenter = { x: from.x + from.w / 2, y: from.y + from.h / 2 };
      const toCenter = { x: to.x + to.w / 2, y: to.y + to.h / 2 };
      const start = anchor(from, toCenter);
      const end = anchor(to, fromCenter);
      pathPoints = [start, end];
      labelX = (start.x + end.x) / 2;
      labelY = (start.y + end.y) / 2;
      if (Math.abs(start.y - end.y) < 1) labelY -= 12;
    }
    points.push(...pathPoints);
    if (edge.label) {
      const lines = String(edge.label).split("\n");
      const labelWidth = Math.max(...lines.map((line) => line.length)) * 7 + 12;
      const labelHeight = lines.length * 15 + 6;
      points.push(
        { x: labelX - labelWidth / 2, y: labelY - labelHeight / 2 },
        { x: labelX + labelWidth / 2, y: labelY + labelHeight / 2 }
      );
    }
  }
  const x1 = Math.min(...points.map((point) => point.x));
  const y1 = Math.min(...points.map((point) => point.y));
  const x2 = Math.max(...points.map((point) => point.x));
  const y2 = Math.max(...points.map((point) => point.y));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}
var DEFS = '<defs><marker id="ud-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#333"/></marker></defs>';
function smoothPolyline(points) {
  if (points.length < 3) return `M${points[0].x} ${points[0].y}L${points.at(-1).x} ${points.at(-1).y}`;
  let path = `M${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const previous = points[i - 1] || points[i];
    const start = points[i];
    const end = points[i + 1];
    const next = points[i + 2] || end;
    const control1 = { x: start.x + (end.x - previous.x) / 6, y: start.y + (end.y - previous.y) / 6 };
    const control2 = { x: end.x - (next.x - start.x) / 6, y: end.y - (next.y - start.y) / 6 };
    path += `C${control1.x} ${control1.y} ${control2.x} ${control2.y} ${end.x} ${end.y}`;
  }
  return path;
}
function edgeLabel(text, x, y, color) {
  const lines = String(text).split("\n");
  const width = Math.max(...lines.map((line) => line.length)) * 7 + 12;
  const height = lines.length * 15 + 6;
  const tspans = lines.map((line, index) => `<tspan x="${x}" dy="${index ? 15 : -((lines.length - 1) * 7.5)}">${esc(line)}</tspan>`).join("");
  return `<g class="edge-label"><rect x="${x - width / 2}" y="${y - height / 2}" width="${width}" height="${height}" rx="2" fill="#eeece8"/><text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-family="'trebuchet ms', verdana, arial, sans-serif" font-size="13" fill="${esc(color)}">${tspans}</text></g>`;
}
function edgeSVG(d, e, cls) {
  const a = d.getNode(e.from);
  const b = d.getNode(e.to);
  if (!a || !b || a.x === void 0 || b.x === void 0) return "";
  let path, lx, ly;
  if (a === b) {
    const rx = a.x + a.w;
    const cy = a.y + a.h / 2;
    path = `M${rx} ${cy - 12}C${rx + 45} ${cy - 30} ${rx + 45} ${cy + 30} ${rx} ${cy + 12}`;
    lx = rx + 40;
    ly = cy;
  } else if (e.points?.length) {
    const first = e.points[0];
    const last = e.points[e.points.length - 1];
    const p1 = anchor(a, first);
    const p2 = anchor(b, last);
    const points = [p1, ...e.points, p2];
    path = smoothPolyline(points);
    lx = (first.x + last.x) / 2;
    ly = (first.y + last.y) / 2;
  } else {
    const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
    const cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const p1 = anchor(a, cb);
    const p2 = anchor(b, ca);
    path = `M${p1.x} ${p1.y}L${p2.x} ${p2.y}`;
    lx = (p1.x + p2.x) / 2;
    ly = (p1.y + p2.y) / 2;
    if (Math.abs(p1.y - p2.y) < 1) ly -= 12;
  }
  const dash = e.style === "dashed" ? ' stroke-dasharray="6 4"' : "";
  const marker = e.arrow ? ' marker-end="url(#ud-arrow)"' : "";
  const label = e.label ? edgeLabel(e.label, lx, ly, e.fontColor || "#333333") : "";
  return `<g class="edge${cls}" data-type="edge" data-id="${esc(e.id)}"><path class="hit" d="${path}" fill="none" stroke="transparent" stroke-width="12"/><path class="line" d="${path}" fill="none" stroke="${esc(e.stroke)}" stroke-width="1.5"${dash}${marker}/>${label}</g>`;
}
function groupSVG(g) {
  const label = g.label ? `<text x="${g.x + g.w / 2}" y="${g.y + 16}" text-anchor="middle" dominant-baseline="central" font-family="'trebuchet ms', verdana, arial, sans-serif" font-size="${g.fontSize}" fill="${esc(g.fontColor)}">${esc(g.label)}</text>` : "";
  return `<g class="group" data-type="group" data-id="${esc(g.id)}"><rect class="group-shape" x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" fill="${esc(g.fill)}" stroke="${esc(g.stroke)}" stroke-width="1"/>${label}</g>`;
}
function renderContent(d, { selected } = {}) {
  const isSel = (type, id) => selected && selected.type === type && selected.id === id ? " selected" : "";
  const groups = d.groups.map((g) => groupSVG(groupBounds(d, g))).join("");
  const edges = d.edges.map((e) => edgeSVG(d, e, isSel("edge", e.id))).join("");
  const nodes = d.nodes.filter((n) => n.x !== void 0).map((n) => `<g class="node${isSel("node", n.id)}" data-type="node" data-id="${esc(n.id)}">${shapeSVG(n)}${labelSVG(n)}</g>`).join("");
  return groups + edges + nodes;
}
function renderSVG(d, { padding = 24, background } = {}) {
  const b = bounds(d);
  const w = b.w + padding * 2;
  const h = b.h + padding * 2;
  const bg = background ? `<rect x="${b.x - padding}" y="${b.y - padding}" width="${w}" height="${h}" fill="${esc(background)}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${b.x - padding} ${b.y - padding} ${w} ${h}" font-family="Helvetica, Arial, sans-serif">${DEFS}${bg}${renderContent(d)}</svg>`;
}

// packages/core/src/model.js
var DEFAULT_NODE = { shape: "rectangle", label: "", fill: "#ececff", stroke: "#d9d4f2", fontColor: "#333333", fontSize: 14 };
var DEFAULT_EDGE = { label: "", style: "solid", arrow: true, stroke: "#333333", fontColor: "#333333" };
var DEFAULT_GROUP = { label: "", fill: "#ffffd8", stroke: "#c9c94a", fontColor: "#333333", fontSize: 14 };
var Graf = class _Graf {
  constructor({ nodes = [], edges = [], groups = [], direction = "TB" } = {}) {
    this.nodes = [];
    this.edges = [];
    this.groups = [];
    this.direction = direction;
    groups.forEach((g) => this.addGroup(g));
    nodes.forEach((n) => this.addNode(n));
    edges.forEach((e) => this.addEdge(e.from, e.to, e));
  }
  uniqueId(prefix, list) {
    let i = list.length + 1;
    while (list.some((x) => x.id === prefix + i)) i++;
    return prefix + i;
  }
  addNode(props = {}) {
    const id = props.id || this.uniqueId("n", this.nodes);
    if (this.getNode(id)) throw new Error(`Duplicate node id: ${id}`);
    const label = String(props.label ?? "");
    const lines = label.split("\n");
    const longest = Math.max(...lines.map((l) => l.length));
    const shape = props.shape || "rectangle";
    const node = {
      ...DEFAULT_NODE,
      ...props,
      id,
      label,
      w: props.w ?? Math.max(shape === "diamond" ? 130 : 100, longest * 8 + 32),
      h: props.h ?? (shape === "diamond" ? 80 : Math.max(56, lines.length * 20 + 30))
    };
    this.nodes.push(node);
    return node;
  }
  addGroup(props = {}) {
    const id = props.id || this.uniqueId("g", this.groups);
    if (this.groups.some((group2) => group2.id === id)) throw new Error(`Duplicate group id: ${id}`);
    const group = { ...DEFAULT_GROUP, ...props, id, label: String(props.label ?? "") };
    this.groups.push(group);
    return group;
  }
  addEdge(from, to, props = {}) {
    if (!this.getNode(from) || !this.getNode(to)) throw new Error(`Unknown node in edge ${from} -> ${to}`);
    const edge = { ...DEFAULT_EDGE, ...props, id: props.id || this.uniqueId("e", this.edges), from, to };
    this.edges.push(edge);
    return edge;
  }
  getNode(id) {
    return this.nodes.find((n) => n.id === id);
  }
  getGroup(id) {
    return this.groups.find((group) => group.id === id);
  }
  getEdge(id) {
    return this.edges.find((e) => e.id === id);
  }
  removeNode(id) {
    this.nodes = this.nodes.filter((n) => n.id !== id);
    this.edges = this.edges.filter((e) => e.from !== id && e.to !== id);
  }
  removeGroup(id) {
    this.groups = this.groups.filter((group) => group.id !== id);
    this.nodes.forEach((node) => {
      if (node.groupId === id) delete node.groupId;
    });
  }
  removeEdge(id) {
    this.edges = this.edges.filter((e) => e.id !== id);
  }
  toJSON() {
    return { direction: this.direction, groups: this.groups, nodes: this.nodes, edges: this.edges };
  }
  static fromJSON(obj) {
    return new _Graf(typeof obj === "string" ? JSON.parse(obj) : obj);
  }
  clone() {
    return _Graf.fromJSON(JSON.parse(JSON.stringify(this)));
  }
};
function toSVG(input, { layout = "layered", ...opts } = {}) {
  const graf = input.clone();
  applyLayout(graf, layout);
  return renderSVG(graf, opts);
}
async function toPNG(input, { scale = 2, background = "#ffffff", ...opts } = {}) {
  const svg = toSVG(input, { background, ...opts });
  if (typeof document === "undefined") {
    const { Resvg } = await import("@resvg/resvg-js");
    return new Resvg(svg, { fitTo: { mode: "zoom", value: scale } }).render().asPng();
  }
  const image = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = image.width * scale;
    canvas.height = image.height * scale;
    const context = canvas.getContext("2d");
    context.scale(scale, scale);
    context.drawImage(image, 0, 0);
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
export {
  DEFAULT_EDGE,
  DEFAULT_GROUP,
  DEFAULT_NODE,
  DEFS,
  Graf,
  LAYOUTS,
  SHAPES,
  anchor,
  applyLayout,
  applyLayoutSpec,
  bounds,
  esc,
  extractLayout,
  groupBounds,
  labelSVG,
  renderContent,
  renderSVG,
  shapeSVG,
  toPNG,
  toSVG
};
