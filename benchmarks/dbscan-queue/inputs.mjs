import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const pkg = 'packages/turf-clusters-dbscan';
export const fixture = (root, name) => JSON.parse(readFileSync(resolve(root, pkg, 'test/in', name + '.geojson'), 'utf8'));

export function collection(coords) {
  return {
    type: 'FeatureCollection',
    features: coords.map((coordinates, i) => ({
      type: 'Feature', properties: { sample: i },
      geometry: { type: 'Point', coordinates },
    })),
  };
}

// A stop has a small deterministic cloud of samples within a 100 m radius.
// Adjacent stops are about 880 m apart at this latitude.
function stops(n, size) {
  return collection(Array.from({ length: n }, (_, i) => [
    -122 + Math.floor(i / size) * 0.01 + ((i * 13) % 31 - 15) * 0.00001,
    37 + ((i * 29) % 59 - 29) * 0.00001,
  ]));
}

export function inputs(root, suite = 'standard') {
  if (suite === 'routes') {
    const file = resolve(root, 'packages/turf-directional-mean/test/in/bus_route_gps.json');
    const routes = JSON.parse(readFileSync(file, 'utf8')).features.slice(0, 4);
    const data = collection(routes.flatMap(route => route.geometry.coordinates));
    return {
      route100m: [data, 0.1, 2],
      route1km: [data, 1, 2],
      highThreshold: [stops(500, 500), 0.1, 2, { minPoints: 501 }],
    };
  }
  const many = fixture(root, 'many-points');
  return {
    tiny: [stops(12, 4), 0.1, 800],
    sparse: [stops(1200, 1), 0.1, 6],
    fixture: [many, many.properties.distance, 10],
    stops: [stops(2400, 200), 0.1, 1],
    dense: [stops(1600, 1600), 0.1, 1],
  };
}
