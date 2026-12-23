import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { inputs, pkg } from './inputs.mjs';

// Count queue entries in a separate, untimed process. No files are modified.
const root = process.argv[2];
const target = pathToFileURL(resolve(root, pkg, 'dist/index.js')).href;
let counters;
globalThis.recordQueue = (length) => {
  counters.peak = Math.max(counters.peak, length);
  counters.entries += length;
};
globalThis.recordQuery = () => { counters.queries++; };
globalThis.recordDistance = () => { counters.distanceCalls++; };
let baseline;
registerHooks({
  load(url, context, next) {
    const r = next(url, context);
    if (url !== target) return r;
    let source = r.source.toString();
    const array = source.includes('neighbors.push(...nextNeighbors)') ? 'neighbors' : 'queue';
    baseline = array === 'neighbors';
    const end = /\n    };\s*\/\/ Main DBSCAN clustering algorithm/;
    const query = 'const regionQuery = (index) => {';
    const measure = 'const distanceToNeighbor = distance(';
    assert.ok(end.test(source) && source.includes(query) && source.includes(measure), 'check compiled source anchors');
    source = source.replace(measure, 'globalThis.recordDistance(); ' + measure);
    source = source.replace(end, '\n        globalThis.recordQueue(' + array + '.length);$&')
      .replace(query, query + ' globalThis.recordQuery();');
    return { ...r, source };
  },
});
const {clustersDbscan} = await import(target);
const results = {};
const cases = {...inputs(root), ...inputs(root, 'routes')};
for (const [name, [data, radius, , options]] of Object.entries(cases)) {
  counters = { n: data.features.length, peak: 0, entries: 0, queries: 0, distanceCalls: 0 };
  const output = clustersDbscan(data, radius, options);
  assert.ok(counters.queries >= counters.n);
  if (!baseline || process.argv.includes('--check-bound')) {
    assert.ok(counters.entries <= counters.n, name + ': ' + counters.entries + ' > ' + counters.n);
  }
  counters.clusters = new Set(output.features.map(f => f.properties.cluster).filter(x => x != null)).size;
  results[name] = counters;
}
console.log(JSON.stringify(results, null, 2));
