import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { inputs, pkg } from './inputs.mjs';

const [first, second, pairs = '16', order = 'normal', suite = 'standard'] = process.argv.slice(2);
if (first === '--sample') {
  const cases = inputs(second, suite);
  const { clustersDbscan } = await import(pathToFileURL(resolve(second, pkg, 'dist/index.js')));
  const [tiny, r] = cases.tiny ?? inputs(second).tiny;
  let check = 0;
  function batch(data, radius, count, options) {
    const start = performance.now();
    for (let i = 0; i < count; i++) {
      const result = clustersDbscan(data, radius, options);
      check += result.features.at(-1).properties.cluster ?? -1;
    }
    return (performance.now() - start) / count;
  }
  // Imports, file I/O and creating the input are outside the timer.
  const result = { firstTiny: batch(tiny, r, 1) };
  for (const name of (order === 'reverse' ? Object.keys(cases).reverse() : Object.keys(cases))) {
    const [data, radius, count, options] = cases[name];
    for (let i = 0; i < 2; i++) batch(data, radius, count, options);
    global.gc();
    result[name] = batch(data, radius, count, options);
  }
  result.maxRssMiB = process.resourceUsage().maxRSS / 1024;
  result.check = check;
  console.log(JSON.stringify(result));
} else {
  if (!second || !Number.isInteger(+pairs) || +pairs < 2 || +pairs % 2) {
    throw Error('Usage: node bench.mjs BASE CANDIDATE [even pair count] [normal|reverse] [standard|routes]');
  }
  const roots = { base: first, candidate: second };
  const rows = [];
  for (let i = 0; i < +pairs; i++) {
    const sides = ['base', 'candidate'];
    if ((i % 2 === 1) !== (order === 'reverse')) sides.reverse();
    const row = {first: sides[0]};
    for (const side of sides) {
      const worker = spawnSync(process.execPath, [
        ...process.execArgv.filter(arg => arg !== '--allow-child-process'),
        '--expose-gc', fileURLToPath(import.meta.url), '--sample', roots[side], '1', order, suite,
      ], {encoding:'utf8', windowsHide:true});
      if (worker.status !== 0) throw Error(worker.stderr || worker.error?.message);
      row[side] = JSON.parse(worker.stdout);
    }
    if (row.base.check !== row.candidate.check) throw Error('Mismatched output checksum');
    rows.push(row);
  }
  const median = a => {
    const v = [...a].sort((x,y) => x-y);
    return (v[Math.floor(v.length/2)] + v[Math.floor((v.length-1)/2)])/2;
  };
  const summary = {};
  for (const key of Object.keys(rows[0].base)) {
    if (key === 'check') continue;
    function stats(side) {
      const series = rows.map(row => row[side][key]);
      const med = median(series);
      return {med, mad:median(series.map(v => Math.abs(v - med)))};
    }
    const base = stats('base'), candidate = stats('candidate');
    const ratios = rows.map(row => row.candidate[key] / row.base[key]);
    summary[key] = {base, candidate, changePct:100 * (candidate.med/base.med-1),
      pairedChangePct:100*(median(ratios)-1), lower:ratios.filter(x => x < 1).length};
  }
  console.log(JSON.stringify({node:process.version, system:process.platform, arch:process.arch,
    order, suite, summary, rows}, null, 2));
}
