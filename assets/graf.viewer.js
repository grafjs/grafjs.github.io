// packages/viewer/src/viewer.js
import { Graf, applyLayout, bounds, renderContent, DEFS } from "@grafjs/core";
var NS = "http://www.w3.org/2000/svg";
var Viewer = class {
  /**
   * @param {HTMLElement} container
  * @param {{graf?: Graf, layout?: string|Function}} opts
   */
  constructor(container, { graf, layout = "layered" } = {}) {
    this.layout = layout;
    this.listeners = {};
    this.selection = null;
    this.view = { x: 0, y: 0, k: 1 };
    this.container = container;
    container.classList.add("ud-viewer");
    this.svg = document.createElementNS(NS, "svg");
    this.svg.setAttribute("font-family", "Helvetica, Arial, sans-serif");
    container.append(this.svg);
    this.svg.addEventListener("pointerdown", (e) => {
      this.svg.setPointerCapture(e.pointerId);
      this._down(e, this._hit(e));
    });
    this.svg.addEventListener("pointermove", (e) => this._move(e));
    this.svg.addEventListener("pointerup", (e) => this._up(e));
    this.svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      this._wheel(e);
    }, { passive: false });
    this.setGraf(graf || new Graf(), { fit: true });
  }
  on(name, fn) {
    var _a;
    ((_a = this.listeners)[name] || (_a[name] = [])).push(fn);
    return this;
  }
  emit(name, arg) {
    (this.listeners[name] || []).forEach((fn) => fn(arg));
  }
  setGraf(graf, { fit = false } = {}) {
    this.graf = graf;
    applyLayout(graf, this.layout);
    const s = this.selection;
    if (s && !(s.type === "node" ? graf.getNode(s.id) : s.type === "group" ? graf.getGroup(s.id) : graf.getEdge(s.id))) this.selection = null;
    this.render();
    if (fit) this.fit();
  }
  relayout(layout = this.layout) {
    applyLayout(this.graf, layout, { all: true });
    this.render();
    this.fit();
  }
  select(item) {
    const s = this.selection;
    if (s?.id === item?.id && s?.type === item?.type) return;
    this.selection = item;
    this.render();
    this.emit("select", item);
  }
  render() {
    this.svg.innerHTML = `${DEFS}<g class="ud-vp" transform="translate(${this.view.x} ${this.view.y}) scale(${this.view.k})">${renderContent(this.graf, { selected: this.selection })}</g>`;
    this.emit("render");
  }
  fit(pad = 48) {
    const r = this.svg.getBoundingClientRect();
    const b = bounds(this.graf);
    if (!r.width || !r.height) return;
    const k = Math.min((r.width - 2 * pad) / b.w, (r.height - 2 * pad) / b.h, 1.5);
    this.view = {
      k,
      x: (r.width - b.w * k) / 2 - b.x * k,
      y: (r.height - b.h * k) / 2 - b.y * k
    };
    this._applyView();
  }
  zoomBy(f, cx, cy) {
    const r = this.svg.getBoundingClientRect();
    const mx = cx ?? r.width / 2;
    const my = cy ?? r.height / 2;
    const v = this.view;
    const k = Math.min(4, Math.max(0.1, v.k * f));
    this.view = { k, x: mx - (mx - v.x) / v.k * k, y: my - (my - v.y) / v.k * k };
    this._applyView();
  }
  toWorld(e) {
    const r = this.svg.getBoundingClientRect();
    return { x: (e.clientX - r.left - this.view.x) / this.view.k, y: (e.clientY - r.top - this.view.y) / this.view.k };
  }
  _applyView() {
    const { x, y, k } = this.view;
    this.svg.querySelector(".ud-vp")?.setAttribute("transform", `translate(${x} ${y}) scale(${k})`);
  }
  _hit(e) {
    const g = e.target.closest?.("[data-id]");
    return g ? { type: g.dataset.type, id: g.dataset.id } : null;
  }
  _wheel(e) {
    const r = this.svg.getBoundingClientRect();
    this.zoomBy(Math.exp(-e.deltaY * 1e-3), e.clientX - r.left, e.clientY - r.top);
  }
  _down(e, hit) {
    this.select(hit);
    if (!hit) this._pan = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y };
  }
  _move(e) {
    if (!this._pan) return;
    this.view.x = this._pan.vx + e.clientX - this._pan.x;
    this.view.y = this._pan.vy + e.clientY - this._pan.y;
    this._applyView();
  }
  _up() {
    this._pan = null;
  }
};
export {
  Viewer
};
