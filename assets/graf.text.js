// packages/text/src/text.js
var unescapeLabel = (value) => value.replace(/\\n/g, "\n");
function applyNode(spec, node, errors, lineNumber, duplicate, inferred) {
  const current = spec.nodes.find((item) => item.id === node.id);
  if (!current) {
    spec.nodes.push(node);
    return;
  }
  if (inferred.has(node.id)) {
    Object.assign(current, node);
    inferred.delete(node.id);
    return;
  }
  if (!duplicate && current.label === node.id) {
    Object.assign(current, node);
    return;
  }
  errors.push(`Line ${lineNumber}: duplicate id ${node.id}`);
}
function applyGroup(spec, group) {
  spec.groups.push(group);
}
function applyEdge(spec, edge, inferred) {
  if (!spec.nodes.some((node) => node.id === edge.from)) {
    spec.nodes.push(edge.fromNode || { id: edge.from, label: edge.from });
    inferred.add(edge.from);
  }
  if (!spec.nodes.some((node) => node.id === edge.to)) {
    spec.nodes.push(edge.toNode || { id: edge.to, label: edge.to });
    inferred.add(edge.to);
  }
  spec.edges.push({
    label: edge.label,
    style: edge.style,
    arrow: edge.arrow,
    points: edge.points,
    fontColor: edge.fontColor,
    from: edge.from,
    to: edge.to
  });
}
function parseCore(text, parseLine, {
  consumeAction = () => false,
  finalize = () => {
  },
  isIgnoredLine = (line) => !line
} = {}) {
  const spec = { direction: "TB", groups: [], nodes: [], edges: [] };
  const errors = [];
  const inferred = /* @__PURE__ */ new Set();
  const groupStack = [];
  const lines = String(text).split(/\r?\n/);
  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (isIgnoredLine(line)) return;
    const lineNumber = index + 1;
    const action = parseLine(line, unescapeLabel);
    if (!action) {
      errors.push(`Line ${lineNumber}: cannot parse "${line}"`);
      return;
    }
    if (consumeAction(action, { spec, errors, lineNumber, groupStack })) return;
    if (action.type === "group-start") {
      applyGroup(spec, action.group);
      groupStack.push(action.group.id);
    } else if (action.type === "group-end") {
      if (groupStack.length) groupStack.pop();
      else errors.push(`Line ${lineNumber}: unexpected group end`);
    } else if (action.type === "direction") spec.direction = action.direction;
    else if (action.type === "group") applyGroup(spec, action.group);
    else if (action.type === "node") {
      if (groupStack.length && !action.node.groupId) action.node.groupId = groupStack.at(-1);
      applyNode(spec, action.node, errors, lineNumber, action.duplicate, inferred);
    } else {
      if (groupStack.length) {
        if (action.fromNode && !action.fromNode.groupId) action.fromNode.groupId = groupStack.at(-1);
        if (action.toNode && !action.toNode.groupId) action.toNode.groupId = groupStack.at(-1);
      }
      applyEdge(spec, action, inferred);
    }
  });
  if (groupStack.length) errors.push(`Unclosed group ${groupStack.at(-1)}`);
  finalize(spec);
  return { spec, errors };
}

// packages/text/src/text.dot.js
var EMPTY_SPEC = () => ({ direction: "TB", groups: [], nodes: [], edges: [] });
var PUNCTUATION = new Set("{}[];=,:+");
function tokenize(source) {
  const tokens = [];
  let index = 0;
  let line = 1;
  const push = (type, value, tokenLine = line) => tokens.push({ type, value, line: tokenLine });
  while (index < source.length) {
    const char = source[index];
    if (/\s/.test(char)) {
      if (char === "\n") line++;
      index++;
      continue;
    }
    const lineStart = source.lastIndexOf("\n", index - 1) + 1;
    if (source.startsWith("//", index) || char === "#" && !source.slice(lineStart, index).trim()) {
      while (index < source.length && source[index] !== "\n") index++;
      continue;
    }
    if (source.startsWith("/*", index)) {
      const end = source.indexOf("*/", index + 2);
      if (end < 0) throw new Error(`line ${line}: unclosed block comment`);
      line += (source.slice(index, end + 2).match(/\n/g) || []).length;
      index = end + 2;
      continue;
    }
    if (char === '"') {
      const tokenLine2 = line;
      let value2 = "";
      index++;
      let closed = false;
      while (index < source.length) {
        const current = source[index++];
        if (current === '"') {
          closed = true;
          break;
        }
        if (current === "\n") line++;
        if (current !== "\\") {
          value2 += current;
          continue;
        }
        if (index >= source.length) break;
        const escaped = source[index++];
        if (escaped === "\n") {
          line++;
          continue;
        }
        if (escaped === "\r" && source[index] === "\n") {
          index++;
          line++;
          continue;
        }
        if (escaped === "n" || escaped === "l" || escaped === "r") value2 += "\n";
        else if (escaped === "t") value2 += "	";
        else if (escaped === '"' || escaped === "\\") value2 += escaped;
        else value2 += `\\${escaped}`;
      }
      if (!closed) throw new Error(`line ${tokenLine2}: unclosed quoted string`);
      push("string", value2, tokenLine2);
      continue;
    }
    if (char === "<") {
      const tokenLine2 = line;
      let depth = 0;
      let value2 = "";
      while (index < source.length) {
        const current = source[index++];
        if (current === "<") depth++;
        if (current === ">") depth--;
        if (current === "\n") line++;
        if (depth === 0) break;
        value2 += current;
      }
      if (depth !== 0) throw new Error(`line ${tokenLine2}: unclosed HTML-like identifier`);
      push("string", value2, tokenLine2);
      continue;
    }
    if (source.startsWith("->", index) || source.startsWith("--", index)) {
      push("operator", source.slice(index, index + 2));
      index += 2;
      continue;
    }
    if (PUNCTUATION.has(char)) {
      push("punctuation", char);
      index++;
      continue;
    }
    const tokenLine = line;
    let value = "";
    while (index < source.length) {
      const current = source[index];
      if (/\s/.test(current) || PUNCTUATION.has(current) || current === '"' || current === "<" || source.startsWith("//", index) || source.startsWith("/*", index) || source.startsWith("->", index) || source.startsWith("--", index)) break;
      value += current;
      index++;
    }
    if (!value) throw new Error(`line ${line}: unexpected character "${char}"`);
    push("identifier", value, tokenLine);
  }
  return tokens;
}
function contextFrom(parent, groupId = parent?.groupId) {
  return {
    groupId,
    nodeDefaults: { ...parent?.nodeDefaults || {} },
    edgeDefaults: { ...parent?.edgeDefaults || {} },
    graphAttrs: { ...parent?.graphAttrs || {} }
  };
}
function attrValue(attrs, key) {
  const value = attrs[key];
  return value === void 0 || value === true ? void 0 : String(value);
}
function applyNodeAttrs(node, attrs) {
  const label = attrValue(attrs, "label");
  if (label !== void 0 && label !== "\\N") node.label = label;
  const shape = (attrValue(attrs, "shape") || "").toLowerCase();
  const style = (attrValue(attrs, "style") || "").toLowerCase().split(/[ ,]+/);
  if (shape === "ellipse" || shape === "oval" || shape === "circle") node.shape = "ellipse";
  else if (shape === "diamond") node.shape = "diamond";
  else if (shape === "note") node.shape = "note";
  else if (style.includes("rounded")) node.shape = "rounded";
  else if (shape) node.shape = "rectangle";
  const fill = attrValue(attrs, "fillcolor");
  const stroke = attrValue(attrs, "color");
  const fontColor = attrValue(attrs, "fontcolor");
  const fontSize = Number(attrValue(attrs, "fontsize"));
  const width = Number(attrValue(attrs, "width"));
  const height = Number(attrValue(attrs, "height"));
  const position = (attrValue(attrs, "pos") || "").match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:!)?$/);
  if (fill !== void 0) node.fill = fill;
  if (stroke !== void 0) node.stroke = stroke;
  if (fontColor !== void 0) node.fontColor = fontColor;
  if (Number.isFinite(fontSize) && fontSize > 0) node.fontSize = fontSize;
  if (Number.isFinite(width) && width > 0) node.w = Number((width * 72).toFixed(6));
  if (Number.isFinite(height) && height > 0) node.h = Number((height * 72).toFixed(6));
  if (position) {
    node.x = Number(position[1]) - node.w / 2;
    node.y = -Number(position[2]) - node.h / 2;
    node.pinned = true;
  }
}
function applyGroupAttrs(group, attrs) {
  const label = attrValue(attrs, "label");
  const fill = attrValue(attrs, "fillcolor");
  const stroke = attrValue(attrs, "color");
  const fontColor = attrValue(attrs, "fontcolor");
  if (label !== void 0) group.label = label;
  if (fill !== void 0) group.fill = fill;
  if (stroke !== void 0) group.stroke = stroke;
  if (fontColor !== void 0) group.fontColor = fontColor;
}
function edgeSpec(from, to, attrs, operator) {
  const edge = { from, to, arrow: operator === "->" };
  const label = attrValue(attrs, "label");
  const stroke = attrValue(attrs, "color");
  const fontColor = attrValue(attrs, "fontcolor");
  const style = (attrValue(attrs, "style") || "").toLowerCase();
  const arrowHead = (attrValue(attrs, "arrowhead") || "").toLowerCase();
  const direction = (attrValue(attrs, "dir") || "").toLowerCase();
  const position = attrValue(attrs, "pos");
  if (label !== void 0) edge.label = label;
  if (stroke !== void 0) edge.stroke = stroke;
  if (fontColor !== void 0) edge.fontColor = fontColor;
  if (style.includes("dashed") || style.includes("dotted")) edge.style = "dashed";
  if (arrowHead === "none" || direction === "none") edge.arrow = false;
  if (position) {
    edge.points = position.split(/\s+/).flatMap((point) => {
      if (/^[es],/i.test(point)) return [];
      const coordinates = point.match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
      return coordinates ? [{ x: Number(coordinates[1]), y: -Number(coordinates[2]) }] : [];
    });
  }
  return edge;
}
var DotParser = class {
  constructor(tokens) {
    this.tokens = tokens;
    this.index = 0;
    this.spec = EMPTY_SPEC();
    this.nodeMap = /* @__PURE__ */ new Map();
    this.groupMap = /* @__PURE__ */ new Map();
    this.directed = true;
  }
  current() {
    return this.tokens[this.index];
  }
  is(value) {
    return this.current()?.value.toLowerCase() === value.toLowerCase();
  }
  take() {
    return this.tokens[this.index++];
  }
  expect(value) {
    if (!this.is(value)) {
      const token = this.current();
      throw new Error(`line ${token?.line ?? "end"}: expected "${value}"`);
    }
    return this.take();
  }
  parse() {
    if (this.is("strict")) this.take();
    const kind = this.take();
    this.directed = kind.value.toLowerCase() === "digraph";
    if (this.current()?.value !== "{") this.take();
    this.expect("{");
    this.parseStatements(contextFrom());
    this.expect("}");
    if (this.current()) throw new Error(`line ${this.current().line}: unexpected content after graph`);
    return { spec: this.spec, errors: [] };
  }
  parseStatements(context) {
    while (this.current() && !this.is("}")) {
      if (this.is(";") || this.is(",")) {
        this.take();
        continue;
      }
      if (this.is("subgraph")) {
        this.parseSubgraph(context);
        continue;
      }
      if (this.is("{")) {
        this.take();
        this.parseStatements(contextFrom(context));
        this.expect("}");
        continue;
      }
      this.parseStatement(context);
      if (this.is(";")) this.take();
    }
  }
  parseSubgraph(parent) {
    this.take();
    const id = this.is("{") ? void 0 : this.readId();
    this.expect("{");
    let groupId = parent.groupId;
    if (id && /^cluster(?:_|$)/i.test(id)) {
      groupId = id;
      if (!this.groupMap.has(id)) {
        const group = { id, label: id };
        this.spec.groups.push(group);
        this.groupMap.set(id, group);
      }
    }
    const child = contextFrom(parent, groupId);
    this.parseStatements(child);
    this.expect("}");
    const attrs = this.parseAttrLists();
    if (id && this.groupMap.has(id)) applyGroupAttrs(this.groupMap.get(id), attrs);
  }
  parseStatement(context) {
    if ((this.is("graph") || this.is("node") || this.is("edge")) && this.tokens[this.index + 1]?.value === "[") {
      const kind = this.take().value.toLowerCase();
      const attrs2 = this.parseAttrLists();
      if (kind === "node") Object.assign(context.nodeDefaults, attrs2);
      else if (kind === "edge") Object.assign(context.edgeDefaults, attrs2);
      else this.applyGraphAttrs(context, attrs2);
      return;
    }
    const first = this.readEndpoint();
    if (this.is("=")) {
      this.take();
      const value = this.readId();
      this.applyGraphAttrs(context, { [first]: value });
      return;
    }
    if (this.current()?.type === "operator") {
      const endpoints = [first];
      const operators = [];
      while (this.current()?.type === "operator") {
        operators.push(this.take().value);
        endpoints.push(this.readEndpoint());
      }
      const attrs2 = { ...context.edgeDefaults, ...this.parseAttrLists() };
      for (let index = 0; index < endpoints.length - 1; index++) {
        this.ensureNode(endpoints[index], context);
        this.ensureNode(endpoints[index + 1], context);
        this.spec.edges.push(edgeSpec(endpoints[index], endpoints[index + 1], attrs2, operators[index]));
      }
      return;
    }
    const attrs = this.parseAttrLists();
    let node = this.nodeMap.get(first);
    if (!node) {
      node = { id: first, label: first, shape: "rectangle" };
      applyNodeAttrs(node, context.nodeDefaults);
      if (context.groupId) node.groupId = context.groupId;
      this.spec.nodes.push(node);
      this.nodeMap.set(first, node);
    }
    applyNodeAttrs(node, attrs);
    if (context.groupId && !node.groupId) node.groupId = context.groupId;
  }
  readId() {
    const token = this.take();
    if (!token || !["identifier", "string"].includes(token.type)) {
      throw new Error(`line ${token?.line ?? "end"}: expected graph identifier`);
    }
    return token.value;
  }
  readEndpoint() {
    const id = this.readId();
    while (this.is(":")) {
      this.take();
      if (this.current() && !["operator", "punctuation"].includes(this.current().type)) this.take();
    }
    return id;
  }
  parseAttrLists() {
    const attrs = {};
    while (this.is("[")) {
      this.take();
      while (this.current() && !this.is("]")) {
        if (this.is(",") || this.is(";")) {
          this.take();
          continue;
        }
        const key = this.readId().toLowerCase();
        let value = true;
        if (this.is("=")) {
          this.take();
          value = this.readId();
          while (this.is("+")) {
            this.take();
            value += this.readId();
          }
        }
        attrs[key] = value;
      }
      this.expect("]");
    }
    return attrs;
  }
  ensureNode(id, context) {
    if (this.nodeMap.has(id)) return;
    const node = { id, label: id, shape: "rectangle" };
    applyNodeAttrs(node, context.nodeDefaults);
    if (context.groupId) node.groupId = context.groupId;
    this.spec.nodes.push(node);
    this.nodeMap.set(id, node);
  }
  applyGraphAttrs(context, attrs) {
    Object.assign(context.graphAttrs, attrs);
    if (!context.groupId) {
      const rankdir = (attrValue(attrs, "rankdir") || "").toUpperCase();
      if (rankdir === "TB" || rankdir === "BT" || rankdir === "LR" || rankdir === "RL") this.spec.direction = rankdir;
    }
    const group = this.groupMap.get(context.groupId);
    if (group) applyGroupAttrs(group, attrs);
  }
};
function parseDot(text) {
  const source = String(text);
  let index = 0;
  let lineStart = 0;
  while (index < source.length) {
    if (/\s/.test(source[index])) {
      if (source[index] === "\n") lineStart = index + 1;
      index++;
      continue;
    }
    if (source.startsWith("//", index) || source[index] === "#" && !source.slice(lineStart, index).trim()) {
      const newline = source.indexOf("\n", index);
      index = newline < 0 ? source.length : newline + 1;
      lineStart = index;
      continue;
    }
    if (source.startsWith("/*", index)) {
      const end = source.indexOf("*/", index + 2);
      if (end < 0) return null;
      const newline = source.lastIndexOf("\n", end);
      if (newline >= 0) lineStart = newline + 1;
      index = end + 2;
      continue;
    }
    break;
  }
  if (!/^(?:strict\s+)?(?:di)?graph\b/i.test(source.slice(index))) return null;
  try {
    return new DotParser(tokenize(source)).parse();
  } catch (error) {
    return { spec: EMPTY_SPEC(), errors: [error.message] };
  }
}
export {
  parseCore,
  parseDot,
  unescapeLabel
};
