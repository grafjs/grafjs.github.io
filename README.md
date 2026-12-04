# grafjs

`grafjs` is a lightweight JavaScript framework for creating, laying out, rendering, viewing, and editing node-edge grafs.

## Features

- A mutable model for nodes, edges, and groups
- Automatic node sizing from labels
- Layered, grid, circle, and custom layouts
- Reusable layout specs for saved or hand-tuned positions and routes
- Static SVG rendering in the browser or Node.js
- PNG rendering in browsers and Node.js with an optional renderer
- Interactive SVG viewer with selection, pan, zoom, and fit-to-screen
- Browser editor with shapes, groups, connections, undo/redo, import, and export
- DOT parsing through the text package


## Quick start


Create a graf from a plain object. Nodes and edges may be given explicit IDs; IDs are generated when omitted.

```js
import { Graf, toSVG } from '@grafjs/core';

const graf = new Graf({
	direction: 'LR',
	nodes: [
		{ id: 'client', label: 'Client', shape: 'rounded' },
		{ id: 'server', label: 'Server' },
	],
	edges: [
		{ from: 'client', to: 'server', label: 'request' },
	],
});

const svg = toSVG(graf, { layout: 'layered', background: '#ffffff' });
```

The core package exports:

| Export | Purpose |
| --- | --- |
| `Graf` | Create and mutate the graf model. |
| `toSVG(graf, options)` | Clone, lay out, and render a graf as SVG markup. |
| `toPNG(graf, options)` | Render a graf as a PNG `Blob` in a browser or `Buffer` in Node.js. |
| `LAYOUTS` | Access the built-in `layered`, `grid`, and `circle` layout functions. |
| `applyLayout(graf, layout, options)` | Apply a named or custom layout to a graf. |
| `extractLayout(graf)` | Extract node positions and edge routes as a serializable layout spec. |
| `applyLayoutSpec(graf, spec, options)` | Apply a saved layout spec to a graf. |
| `renderSVG(graf, options)` | Render an already-positioned graf without applying a layout. |

`toSVG` clones its input before laying it out. Use `applyLayout` and `renderSVG` directly when you need to keep or inspect the positioned model.

## Model

A graf has `nodes`, `edges`, `groups`, and a layout `direction`:

```js
const graf = new Graf({
	groups: [{ id: 'backend', label: 'Backend' }],
	nodes: [
		{ id: 'api', label: 'API', groupId: 'backend' },
		{ id: 'db', label: 'Database', shape: 'ellipse' },
	],
	edges: [{ from: 'api', to: 'db', style: 'dashed' }],
});
```

Supported node shapes are `rectangle`, `rounded`, `ellipse`, `diamond`, and `note`. Node and group styles include `fill`, `stroke`, `fontColor`, and `fontSize`; nodes also support `w`, `h`, `x`, and `y`. Edges support `label`, `style`, `arrow`, `stroke`, `fontColor`, and optional routed `points`.

Useful model methods include:

```js
graf.addNode({ label: 'New node' });
graf.addGroup({ label: 'New group' });
graf.addEdge('client', 'server', { label: 'next' });
graf.removeNode('client');
graf.toJSON();
const copy = graf.clone();
```

`Graf.fromJSON(value)` accepts either a parsed object or a JSON string. Removing a node also removes its connected edges; removing a group clears that group from its member nodes.

## Layouts

Built-in layouts are `layered`, `grid`, and `circle`. The direction affects the layered layout and accepts `TB`, `BT`, `LR`, or `RL`.

```js
import { applyLayout } from '@grafjs/core';

applyLayout(graf, 'grid');
applyLayout(graf, (current) => {
	current.nodes.forEach((node, index) => {
		node.x = index * 180;
		node.y = 40;
	});
});
```

By default, existing node positions are preserved. Pass `{ all: true }` to recompute every node position:

```js
applyLayout(graf, 'layered', { all: true });
```

Save and restore positions independently of the graf data:

```js
import { applyLayoutSpec, extractLayout } from '@grafjs/core';

const savedLayout = extractLayout(graf);
applyLayoutSpec(otherGraf, savedLayout);
```

## DOT input

Use `@grafjs/text` to parse DOT or Graphviz-style input. The parser supports `graph` and `digraph` declarations, node and edge attributes, defaults, chained edges, `rankdir`, and `cluster` subgraphs.

```js
import { Graf } from '@grafjs/core';
import { parseDot } from '@grafjs/text';

const result = parseDot(`
	digraph {
		rankdir=LR;
		client [shape=box, label="Client"];
		client -> server [label="request", style=dashed];
	}
`);

if (result.errors.length) throw new SyntaxError(result.errors.join('\n'));
const graf = new Graf(result.spec);
```

## Browser tools

The viewer renders a `Graf` into an SVG canvas with selection, panning, zooming, and fitting:

```js
import { Graf } from '@grafjs/core';
import { Viewer } from '@grafjs/viewer';
import '@grafjs/viewer/viewer.css';

const viewer = new Viewer(document.querySelector('#graf'), {
	graf: new Graf({ nodes: [{ id: 'a', label: 'A' }] }),
});

viewer.on('select', (item) => console.log(item));
```

The editor extends the viewer with node and group creation, connection mode, dragging, property editing, undo/redo, JSON import, and SVG or JSON export:

```js
import { Editor } from '@grafjs/editor';
import '@grafjs/editor/editor.css';

const editor = new Editor(document.querySelector('#editor'));
editor.load(JSON.stringify({ nodes: [], edges: [], groups: [] }));
editor.on('change', (graf) => console.log(graf.toJSON()));
```

## PNG output

Browser PNG output uses `canvas`. Node.js output requires the optional `@resvg/resvg-js` package:

```sh
npm install @resvg/resvg-js
```

```js
import { toPNG } from '@grafjs/core';

const png = await toPNG(graf, { scale: 2, background: '#ffffff' });
```

To try the browser demos, serve the repository with any static file server, then open:

- [API](api.html) to render JSON specs and DOT input.
- [Viewer](viewer.html) to explore an interactive graf.
- [Editor](editor.html) to create, connect, arrange, import, and export grafs.