// packages/editor/src/editor.js
import { Graf, LAYOUTS, applyLayout, groupBounds, SHAPES, renderSVG } from "@grafjs/core";
import { Viewer } from "@grafjs/viewer";
var svgIcon = (body) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
var ICONS = {
  select: '<path d="M5 3l14 8-6 2-2 6z"/>',
  connect: '<path d="M4 20L20 4M20 4h-7M20 4v7"/>',
  rectangle: '<rect x="4" y="6" width="16" height="12"/>',
  rounded: '<rect x="4" y="6" width="16" height="12" rx="5"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="8" ry="6"/>',
  diamond: '<path d="M12 3l9 9-9 9-9-9z"/>',
  note: '<path d="M5 4h10l4 4v12H5zM15 4v4h4"/>',
  group: '<rect x="4" y="5" width="16" height="14"/><path d="M8 5V3h8v2"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  undo: '<path d="M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3"/>',
  redo: '<path d="M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3"/>',
  layout: '<rect x="9" y="3" width="6" height="5"/><rect x="3" y="16" width="6" height="5"/><rect x="15" y="16" width="6" height="5"/><path d="M12 8v4M6 16v-4h12v4"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  import: '<path d="M12 15V3M7 8l5-5 5 5M4 20h16"/>',
  export: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>'
};
var LAYOUT_NAMES = Object.keys(LAYOUTS);
function download(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1e3);
}
var Editor = class extends Viewer {
  constructor(container, opts = {}) {
    const shell = document.createElement("div");
    shell.className = "ud-editor";
    const canvas = document.createElement("div");
    canvas.className = "ud-canvas";
    const toolbar = document.createElement("div");
    toolbar.className = "ud-toolbar";
    const props = document.createElement("div");
    props.className = "ud-props";
    props.hidden = true;
    const main = document.createElement("div");
    main.className = "ud-main";
    main.append(canvas);
    shell.append(main, toolbar, props);
    container.append(shell);
    super(canvas, opts);
    Object.assign(this, {
      shell,
      main,
      toolbar,
      props,
      mode: "select",
      undoStack: [],
      redoStack: [],
      buttons: {}
    });
    this._buildToolbar();
    this._setMode("select");
    this.on("render", () => this._sync());
    this.on("select", () => this._sync());
    shell.tabIndex = 0;
    shell.addEventListener("keydown", (event) => this._key(event));
    this._sync();
  }
  _buildToolbar() {
    const button = (key, title, action) => {
      const element = document.createElement("button");
      element.type = "button";
      element.title = title;
      element.setAttribute("aria-label", title);
      element.innerHTML = svgIcon(ICONS[key]);
      element.addEventListener("click", action);
      this.toolbar.append(element);
      this.buttons[key] = element;
      return element;
    };
    const separator = () => {
      const element = document.createElement("span");
      element.className = "ud-sep";
      this.toolbar.append(element);
    };
    button("select", "Select", () => this._setMode("select"));
    button("connect", "Connect", () => this._setMode(this.mode === "connect" ? "select" : "connect"));
    separator();
    SHAPES.forEach((shape) => button(shape, `Add ${shape}`, () => this._addNode(shape)));
    button("group", "Add group", () => this._addGroup());
    separator();
    button("trash", "Delete", () => this._delete());
    button("undo", "Undo", () => this.undo());
    button("redo", "Redo", () => this.redo());
    separator();
    let layoutIndex = 0;
    button("layout", "Auto layout", () => {
      this._push();
      this.relayout(LAYOUT_NAMES[layoutIndex++ % LAYOUT_NAMES.length]);
      this.emit("change", this.graf);
    });
    button("fit", "Fit to screen", () => this.fit());
    separator();
    const file = document.createElement("input");
    file.type = "file";
    file.accept = ".json";
    file.hidden = true;
    file.addEventListener("change", async () => {
      const selectedFile = file.files[0];
      if (selectedFile) this.load(await selectedFile.text());
      file.value = "";
    });
    this.fileInput = file;
    this.toolbar.append(file);
    button("import", "Import", () => file.click());
    const menu = document.createElement("div");
    menu.className = "ud-menu";
    menu.hidden = true;
    this.exportMenu = menu;
    this.addExportFormat("SVG", "svg");
    this.addExportFormat("JSON", "json");
    const exportButton = button("export", "Export", () => {
      menu.hidden = !menu.hidden;
    });
    exportButton.after(menu);
  }
  addToolbarButton(key, title, icon, action, afterKey) {
    const button = document.createElement("button");
    button.type = "button";
    button.title = title;
    button.setAttribute("aria-label", title);
    button.innerHTML = svgIcon(icon);
    button.addEventListener("click", action);
    const anchor = afterKey ? this.buttons[afterKey] : null;
    if (anchor) anchor.after(button);
    else this.toolbar.append(button);
    this.buttons[key] = button;
    return button;
  }
  addExportFormat(label, format) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", () => {
      this.exportMenu.hidden = true;
      this.export(format);
    });
    this.exportMenu.append(button);
    return button;
  }
  _setMode(mode) {
    this.mode = mode;
    this._src = null;
    this.buttons.select.classList.toggle("active", mode === "select");
    this.buttons.connect.classList.toggle("active", mode === "connect");
    this.container.classList.toggle("ud-connecting", mode === "connect");
  }
  load(content) {
    this._push();
    const graf = Graf.fromJSON(content);
    this._propsKey = null;
    this.selection = null;
    this.setGraf(graf, { fit: true });
    this.emit("change", graf);
  }
  export(format) {
    const graf = this.graf.clone();
    if (format === "svg") {
      applyLayout(graf);
      download("graf.svg", renderSVG(graf), "image/svg+xml");
    } else if (format === "json") {
      download("graf.json", JSON.stringify(this.graf, null, 2), "application/json");
    }
  }
  undo() {
    this._restore(this.undoStack, this.redoStack);
  }
  redo() {
    this._restore(this.redoStack, this.undoStack);
  }
  _push() {
    const state = JSON.stringify(this.graf);
    if (this.undoStack[this.undoStack.length - 1] === state) return;
    this.undoStack.push(state);
    this.redoStack.length = 0;
    if (this.undoStack.length > 100) this.undoStack.shift();
  }
  _restore(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(this.graf));
    this._propsKey = null;
    this.setGraf(Graf.fromJSON(from.pop()));
    this.emit("change", this.graf);
  }
  _edit(action) {
    action();
    this.render();
    this.emit("change", this.graf);
  }
  _addNode(shape) {
    this._push();
    const rect = this.svg.getBoundingClientRect();
    const center = this.toWorld({ clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 });
    const node = this.graf.addNode({ shape, label: "Text" });
    const offset = this.graf.nodes.length % 5 * 20;
    node.x = Math.round(center.x - node.w / 2 + offset);
    node.y = Math.round(center.y - node.h / 2 + offset);
    node.pinned = true;
    this.selection = { type: "node", id: node.id };
    this._propsKey = null;
    this.render();
    this.emit("change", this.graf);
  }
  _addGroup() {
    this._push();
    const rect = this.svg.getBoundingClientRect();
    const center = this.toWorld({ clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 });
    const group = this.graf.addGroup({ label: "System", x: Math.round(center.x - 220), y: Math.round(center.y - 140), w: 440, h: 280 });
    this.selection = { type: "group", id: group.id };
    this._propsKey = null;
    this.render();
    this.emit("change", this.graf);
  }
  _delete() {
    const selection = this.selection;
    if (!selection) return;
    this._push();
    if (selection.type === "node") this.graf.removeNode(selection.id);
    else if (selection.type === "group") this.graf.removeGroup(selection.id);
    else this.graf.removeEdge(selection.id);
    this.selection = null;
    this.render();
    this.emit("change", this.graf);
  }
  _key(event) {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
    if ((event.ctrlKey || event.metaKey) && !typing) {
      if (event.key === "z") {
        event.preventDefault();
        this.undo();
      } else if (event.key === "y") {
        event.preventDefault();
        this.redo();
      }
    } else if ((event.key === "Delete" || event.key === "Backspace") && !typing) {
      this._delete();
    } else if (event.key === "Escape") {
      this._setMode("select");
    }
  }
  _down(event, hit) {
    this.shell.focus({ preventScroll: true });
    if (this.mode === "connect") {
      if (hit?.type !== "node") {
        this._src = null;
        this.select(null);
        return;
      }
      if (!this._src) {
        this._src = hit.id;
        this.select(hit);
        return;
      }
      const from = this._src;
      this._setMode("select");
      this._push();
      const edge = this.graf.addEdge(from, hit.id);
      this.selection = { type: "edge", id: edge.id };
      this._propsKey = null;
      this.render();
      this.emit("change", this.graf);
      return;
    }
    if (hit?.type === "node" || hit?.type === "group") {
      this.select(hit);
      this._beginItemDrag(hit, event);
    } else {
      super._down(event, hit);
    }
  }
  _beginItemDrag(hit, event) {
    const item = hit.type === "node" ? this.graf.getNode(hit.id) : this.graf.getGroup(hit.id);
    const pointer = this.toWorld(event);
    const position = hit.type === "group" ? groupBounds(this.graf, item) : item;
    const members = hit.type === "group" ? this.graf.nodes.filter((node) => node.groupId === item.id) : [item];
    const memberIds = new Set(members.map((node) => node.id));
    const routes = this.graf.edges.filter((edge) => (memberIds.has(edge.from) || memberIds.has(edge.to)) && edge.points?.length).map((edge) => ({ edge, points: edge.points.map((point) => ({ ...point })) }));
    this._drag = {
      item,
      type: hit.type,
      startX: position.x,
      startY: position.y,
      fixedX: hit.type === "group" && item.x !== void 0,
      fixedY: hit.type === "group" && item.y !== void 0,
      dx: pointer.x - position.x,
      dy: pointer.y - position.y,
      members: members.map((node) => ({ node, x: node.x, y: node.y })),
      memberIds,
      routes,
      moved: false
    };
  }
  _pushUngroupedNodesFromGroup(groupId) {
    const group = this.graf.getGroup(groupId);
    if (!group) return;
    const bounds = groupBounds(this.graf, group);
    const gap = 20;
    for (const node of this.graf.nodes) {
      if (node.groupId || !Number.isFinite(node.x) || !Number.isFinite(node.y)) continue;
      const overlaps = node.x < bounds.x + bounds.w && node.x + node.w > bounds.x && node.y < bounds.y + bounds.h && node.y + node.h > bounds.y;
      if (!overlaps) continue;
      const offsets = [
        { x: bounds.x - gap - (node.x + node.w), y: 0 },
        { x: bounds.x + bounds.w + gap - node.x, y: 0 },
        { x: 0, y: bounds.y - gap - (node.y + node.h) },
        { x: 0, y: bounds.y + bounds.h + gap - node.y }
      ];
      const offset = offsets.reduce((best, candidate) => Math.abs(candidate.x) + Math.abs(candidate.y) < Math.abs(best.x) + Math.abs(best.y) ? candidate : best);
      node.x += offset.x;
      node.y += offset.y;
      node.pinned = true;
      for (const edge of this.graf.edges) {
        if (!edge.points?.length || edge.from !== node.id && edge.to !== node.id) continue;
        const movesFrom = edge.from === node.id;
        const movesTo = edge.to === node.id;
        edge.points = edge.points.map((point, index) => {
          const movePoint = movesFrom && movesTo || movesFrom && index === 0 || movesTo && index === edge.points.length - 1;
          return movePoint ? { x: point.x + offset.x, y: point.y + offset.y } : point;
        });
      }
    }
  }
  _move(event) {
    const drag = this._drag;
    if (!drag) return super._move(event);
    if (!drag.moved) {
      this._push();
      drag.moved = true;
    }
    const pointer = this.toWorld(event);
    const x = Math.round(pointer.x - drag.dx);
    const y = drag.horizontalOnly ? drag.startY : Math.round(pointer.y - drag.dy);
    if (drag.type === "node" || drag.fixedX) drag.item.x = x;
    else delete drag.item.x;
    if (drag.type === "node" || drag.fixedY) drag.item.y = y;
    else delete drag.item.y;
    if (drag.type === "node" || drag.fixedX || drag.fixedY) drag.item.pinned = true;
    const dx = x - drag.startX;
    const dy = y - drag.startY;
    if (drag.type === "group" || drag.members.length > 1) {
      for (const member of drag.members) {
        member.node.x = member.x + dx;
        member.node.y = member.y + dy;
        member.node.pinned = true;
      }
    }
    for (const route of drag.routes) {
      const movesFrom = drag.memberIds.has(route.edge.from);
      const movesTo = drag.memberIds.has(route.edge.to);
      route.edge.points = route.points.map((point, index) => {
        const movePoint = movesFrom && movesTo || movesFrom && index === 0 || movesTo && index === route.points.length - 1;
        return movePoint ? { x: point.x + dx, y: point.y + dy } : { ...point };
      });
    }
    const groupId = drag.type === "group" ? drag.item.id : drag.item.groupId;
    if (groupId) this._pushUngroupedNodesFromGroup(groupId);
    this.render();
    this.emit("change", this.graf);
  }
  _up(event) {
    this._drag = null;
    super._up(event);
  }
  _sync() {
    if (!this.buttons.undo) return;
    this.buttons.undo.disabled = !this.undoStack.length;
    this.buttons.redo.disabled = !this.redoStack.length;
    this.buttons.trash.disabled = !this.selection;
    const key = this.selection ? `${this.selection.type}:${this.selection.id}` : "";
    if (key !== this._propsKey) {
      this._propsKey = key;
      this._buildProps();
    }
  }
  _buildProps() {
    const panel = this.props;
    panel.innerHTML = "";
    const selection = this.selection;
    const item = selection && (selection.type === "node" ? this.graf.getNode(selection.id) : selection.type === "group" ? this.graf.getGroup(selection.id) : this.graf.getEdge(selection.id));
    panel.hidden = !item;
    if (!item) return;
    const add = (title, property, kind, options, parent = panel) => {
      let element;
      if (kind === "select") {
        element = document.createElement("select");
        options.forEach((option) => element.append(new Option(option, option)));
      } else if (kind === "textarea") {
        element = document.createElement("textarea");
        element.rows = 2;
      } else {
        element = document.createElement("input");
        element.type = kind;
      }
      element.title = title;
      element.placeholder = title;
      element.setAttribute("aria-label", title);
      if (kind === "checkbox") element.checked = !!item[property];
      else element.value = item[property];
      element.addEventListener("focus", () => this._push());
      const eventName = kind === "select" || kind === "checkbox" ? "change" : "input";
      element.addEventListener(eventName, () => {
        const value = kind === "checkbox" ? element.checked : kind === "number" ? Math.max(20, +element.value || 20) : element.value;
        this._edit(() => {
          item[property] = value;
        });
      });
      parent.append(element);
      return element;
    };
    const row = () => {
      const element = document.createElement("div");
      element.className = "ud-row";
      panel.append(element);
      return element;
    };
    add("Label", "label", "textarea");
    if (selection.type === "node" || selection.type === "group") {
      if (selection.type === "node") add("Shape", "shape", "select", SHAPES);
      const colors = row();
      add("Fill", "fill", "color", null, colors);
      add("Stroke", "stroke", "color", null, colors);
      add("Text color", "fontColor", "color");
      const size = row();
      add("Width", "w", "number", null, size);
      add("Height", "h", "number", null, size);
    } else {
      add("Line style", "style", "select", ["solid", "dashed"]);
      const rowElement = row();
      add("Stroke", "stroke", "color", null, rowElement);
      add("Arrow", "arrow", "checkbox", null, rowElement);
      add("Text color", "fontColor", "color");
      const route = add("Route points (JSON)", "points", "textarea");
      route.value = item.points ? JSON.stringify(item.points) : "";
      route.addEventListener("change", () => {
        try {
          const points = route.value.trim() ? JSON.parse(route.value) : void 0;
          if (points !== void 0 && (!Array.isArray(points) || points.some((point) => typeof point.x !== "number" || typeof point.y !== "number"))) throw new Error("Invalid route");
          this._push();
          this._edit(() => {
            if (points) item.points = points;
            else delete item.points;
          });
        } catch {
          route.value = item.points ? JSON.stringify(item.points) : "";
        }
      });
    }
  }
};
export {
  Editor
};
