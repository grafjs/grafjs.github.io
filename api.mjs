import { readFileSync, writeFileSync } from 'node:fs';
import { Graf, applyLayout, renderSVG } from './assets/graf.core.js';
import { dotText } from './assets/graf.text.js';

for (const sample of ['flow-simple', 'flow-complex']) {
  for (const format of ['spec', 'dot']) {
    const extension = format === 'spec' ? 'json' : 'dot';
    const content = readFileSync(new URL(`./samples/${sample}.${extension}`, import.meta.url), 'utf8');
    let spec;
    if (format === 'spec') spec = JSON.parse(content);
    else {
      const parsed = dotText.parse(content);
      if (!parsed) throw new SyntaxError(`Invalid DOT graph in ${sample}`);
      if (parsed.errors.length) throw new SyntaxError(parsed.errors.join('\n'));
      spec = parsed.spec;
    }
    const graf = new Graf(spec);
    applyLayout(graf);
    const suffix = format === 'spec' ? '' : '-dot';
    const output = new URL(`./${sample}${suffix}.svg`, import.meta.url);
    writeFileSync(output, renderSVG(graf, { background: '#fff' }));
    console.log(`wrote ${output.pathname}`);
  }
}
