import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inputs, pkg, collection, fixture } from './inputs.mjs';

const [base, candidate] = process.argv.slice(2);
const [a, b] = await Promise.all([base, candidate].map(async dir =>
  (await import(pathToFileURL(resolve(dir, pkg, 'dist/index.js')))).clustersDbscan));
let cases = 0;
function compare(input, radius, options = {}) {
  const x = structuredClone(input);
  const y = structuredClone(input);
  const old = a(x, radius, { ...options });
  const current = b(y, radius, { ...options });
  assert.deepEqual(current, old);
  assert.deepEqual(y, x);
  assert.equal(current === y, options.mutate === true);
  if (!options.mutate) assert.deepEqual(y, input);
  cases++;
}
for (const name of readdirSync(resolve(base, pkg, 'test/in'))) {
  const data = fixture(base, name.replace(/\.geojson$/, ''));
  const { distance = 100, minPoints, units } = data.properties ?? {};
  compare(data, distance, {minPoints, units});
}
for (const suite of ['standard', 'routes']) {
  for (const [data, radius, , options] of Object.values(inputs(base, suite))) {
    compare(data, radius, options);
  }
}
const shared = [0, -10, -18, -19, -20, 10, 18, 19, 20, 29].map(x => [x / 1000, 0]);
for (let order = 0; order < shared.length; order++) {
  shared.push(shared.shift());
  compare(collection(shared), 1.25, {minPoints: 4});
  compare(collection([...shared].reverse()), 1.25, {minPoints: 4});
}
for (const n of [0, 1, 2, 3, 4, 32, 64]) {
  for (const minPoints of [1, 3, n + 1]) {
    compare(collection(Array.from({length:n}, () => [0, 0])), 0, {minPoints});
  }
}
let state = 183;
function random() {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return state / 4294967296;
}
for (let i = 0; i < 1000; i++) {
  const lon = [0, 179.99, -122][i % 3];
  const lat = [37, 0, -81, 89.95][i % 4];
  const coords = Array.from({length: Math.floor(random() * 90)}, () =>
    [lon + Math.floor(random()*10)/1000, lat + Math.floor(random()*10)/1000]);
  const input = collection(coords);
  const units = ['kilometers', 'miles', 'meters', 'degrees'][Math.floor(random()*4)];
  const radius = random() * ({ kilometers: 1, miles: 0.6, meters: 1000, degrees: 0.01 })[units];
  compare(input, radius, {mutate: i % 2 === 0, units, minPoints: 1 + Math.floor(random()*12)});
}
console.log(JSON.stringify({cases, result:'identical', seed:183}));
