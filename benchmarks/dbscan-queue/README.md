# How much work does Turf repeat when nearby points share neighbors?

[Original code](https://github.com/Turfjs/turf/tree/2a848d933366ce1fc3427d989fbbda4eacf53d19/packages/turf-clusters-dbscan) · [Proposed code](https://github.com/plumspace/turf/tree/c9159158c777ad53e05ff16d1fafb9947adb5d57/packages/turf-clusters-dbscan) · [Diff](https://github.com/plumspace/turf/compare/2a848d933366ce1fc3427d989fbbda4eacf53d19...c9159158c777ad53e05ff16d1fafb9947adb5d57)

Users reported [slow clustering](https://github.com/Turfjs/turf/issues/2492) and [trouble with large GPS inputs](https://github.com/Turfjs/turf/issues/2817). A previous index replacement [was reverted](https://github.com/Turfjs/turf/pull/3049). This experiment keeps RBush and the distance calculation. I did not reproduce the reported segmentation fault or use the reporter's GPS data.

## What changed

The original expansion loop appended the entire neighborhood of each core point. With 1,600 mutually adjacent samples, that produced 2,560,000 queue entries. Assigning each point to its first cluster when it enters the queue reduced this to 1,600. The existing cluster IDs take the place of a separate assignment array.

An assigned point can still determine whether a new neighborhood meets `minPoints`. The filter stops calculating distances to assigned points only after finding that many actual neighbors. It always checks unassigned candidates. Assignment order and the existing edge labels are preserved. RBush still enumerates candidates. A fully connected input can still take quadratic time.

## Results

At 1 km, the same 1,142 bus-route vertices took 11.54 → 5.79 ms in one run and 13.35 → 6.31 ms with case order reversed. At 100 m the reduction was smaller and more variable. The strongest gains came from overlapping neighborhoods. For 1,200 isolated points, median time increased by 0.7% and 7.1%. First-call time also rose in three of the four comparisons. The unreachable threshold left the distance count unchanged.

Times in ms per call, reported as median ± median absolute deviation across 16 independent process pairs per order. Changes compare the two medians. Negative values mean a reduction. The last column counts pairs with a lower value in the patch across both runs. RSS is each process's high-water mark across its whole suite, including input creation, V8 and warm-up. It cannot isolate the size of the queue.

### Generated stops and Turf fixture

| Case | Original | Patch | Change | Reverse order, original | Reverse order, patch | Change | Lower in pairs |
|---|---:|---:|---:|---:|---:|---:|---:|
| First call (12 points) | 0.932 ± 0.04235 | 0.970 ± 0.04005 | +4.0% | 0.923 ± 0.03570 | 0.939 ± 0.01875 | +1.7% | 11/32 |
| 12 points, 3 stops | 0.01786 ± 0.00051 | 0.01014 ± 0.00040 | -43.2% | 0.01463 ± 0.00086 | 0.01018 ± 0.00044 | -30.4% | 31/32 |
| 1,200 isolated points | 4.508 ± 0.128 | 4.539 ± 0.126 | +0.7% | 4.132 ± 0.09743 | 4.425 ± 0.08697 | +7.1% | 11/32 |
| Turf many-points (500) | 2.537 ± 0.134 | 1.910 ± 0.04751 | -24.7% | 2.217 ± 0.07777 | 2.100 ± 0.08309 | -5.3% | 30/32 |
| 12 stops, 200 samples each | 74.969 ± 1.171 | 27.675 ± 0.309 | -63.1% | 74.444 ± 1.636 | 24.326 ± 1.446 | -67.3% | 32/32 |
| 1,600 points at one stop | 322.408 ± 7.501 | 39.265 ± 1.334 | -87.8% | 312.770 ± 4.991 | 37.066 ± 1.594 | -88.1% | 32/32 |
| Peak RSS (MiB) | 291.602 ± 0.178 | 91.740 ± 0.205 | -68.5% | 266.650 ± 0.305 | 90.885 ± 0.193 | -65.9% | 32/32 |

### Bus routes and an unreachable threshold

| Case | Original | Patch | Change | Reverse order, original | Reverse order, patch | Change | Lower in pairs |
|---|---:|---:|---:|---:|---:|---:|---:|
| First call (12 points) | 0.956 ± 0.04930 | 0.951 ± 0.03350 | -0.4% | 0.959 ± 0.07245 | 0.968 ± 0.02755 | +0.9% | 16/32 |
| Bus routes, 100 m | 6.516 ± 0.159 | 6.274 ± 0.193 | -3.7% | 7.686 ± 0.277 | 5.644 ± 0.162 | -26.6% | 26/32 |
| Bus routes, 1 km | 11.544 ± 0.404 | 5.789 ± 0.128 | -49.8% | 13.352 ± 0.348 | 6.307 ± 0.127 | -52.8% | 32/32 |
| 500 points, minPoints 501 | 31.276 ± 1.020 | 31.253 ± 0.988 | -0.1% | 29.995 ± 0.720 | 30.084 ± 0.730 | +0.3% | 14/32 |
| Peak RSS (MiB) | 127.912 ± 0.389 | 126.660 ± 0.232 | -1.0% | 130.578 ± 0.184 | 130.738 ± 0.05078 | +0.1% | 22/32 |

## Work counts

The separate [probe](queue.mjs) instruments the compiled function in memory. Peak entries count the longest array used for one cluster, including processed entries still retained. Total entries sum the final lengths over all clusters. Queries count calls to the neighborhood search. Distance calls count exact checks after the bounding-box search.

| Case | Peak entries before → after | Total entries before → after | Distance calls before → after | Region queries, both |
|---|---:|---:|---:|---:|
| 12 points, 3 stops | 16 → 4 | 48 → 12 | 48 → 39 | 12 |
| 1,200 isolated points | 0 → 0 | 0 → 0 | 1,200 → 1,200 | 1,200 |
| Turf many-points (500) | 1,591 → 287 | 2,479 → 481 | 3,141 → 2,051 | 505 |
| 12 stops, 200 samples each | 40,000 → 200 | 480,000 → 2,400 | 480,000 → 9,564 | 2,400 |
| 1,600 points at one stop | 2,560,000 → 1,600 | 2,560,000 → 1,600 | 2,560,000 → 6,397 | 1,600 |
| Bus routes, 100 m | 1,335 → 137 | 5,537 → 1,003 | 6,392 → 4,173 | 1,171 |
| Bus routes, 1 km | 56,981 → 939 | 60,435 → 1,141 | 67,898 → 8,956 | 1,142 |
| 500 points, minPoints 501 | 0 → 0 | 0 → 0 | 250,000 → 250,000 | 500 |

## Reproduction

Tested on Windows x64, Ryzen 5 7600, Node 24.24.0, pnpm 11.25.0 and TypeScript 6.0.3. The clock, scheduler, garbage collector and JIT can change the wall times. The counts are deterministic for these builds. A local Node permission profile limited access to the study and tool directories during the measurements.

Run the following from this directory with Git, Node and pnpm on PATH. Use fresh directories. The two builds use the same lockfile. The scripts read only the built packages and pinned fixtures, and print their results to stdout.

```sh
git clone --no-checkout https://github.com/plumspace/turf.git original
git -C original checkout --detach 2a848d933366ce1fc3427d989fbbda4eacf53d19
git -C original worktree add --detach ../patch c9159158c777ad53e05ff16d1fafb9947adb5d57
for dir in original patch; do
  (cd "$dir" && pnpm install --frozen-lockfile --ignore-scripts && pnpm --filter @turf/clusters-dbscan build)
done
node compare.mjs original patch
node queue.mjs original
node queue.mjs patch --check-bound
for suite in standard routes; do
  for order in normal reverse; do
    node bench.mjs original patch 16 "$order" "$suite" > "local-$suite-$order.json"
  done
done
```

- [Generated inputs](inputs.mjs) are deterministic. Each synthetic stop has samples in a small cloud with radius below 100 m. The threshold control sets `minPoints` to 501 for 500 nearby samples. The isolated case uses one sample per stop. All use 100 m.
- The [500-point fixture](https://github.com/Turfjs/turf/blob/2a848d933366ce1fc3427d989fbbda4eacf53d19/packages/turf-clusters-dbscan/test/in/many-points.geojson) uses its original 75 km radius. The [bus fixture](https://github.com/Turfjs/turf/blob/2a848d933366ce1fc3427d989fbbda4eacf53d19/packages/turf-directional-mean/test/in/bus_route_gps.json) supplies 1,142 vertices from the first four route lines, in file order. They are route geometry, not passenger observations. They are tested at 100 m and 1 km. Unless specified, `minPoints` is 3 and mutation is off.
- [Timing harness](bench.mjs) starts a fresh Node process for each side of every pair, alternating AB and BA. The repeat reverses both the initial side and case order. The first call on 12 points excludes imports. Each warm result uses two untimed batches and an explicit GC before one timed batch. Batch sizes are in [inputs.mjs](inputs.mjs). Timing includes cloning, building the index, clustering and reading the last output label. The timer excludes data generation and disk I/O.
- Raw samples and summaries are in [standard](standard-normal.json), [standard reversed](standard-reverse.json), [routes](routes-normal.json) and [routes reversed](routes-reverse.json). [Original](queue-base.json) and [patched](queue-candidate.json) counts come from separate runs. The optional `--check-bound` assertion fails on the original with 48 enqueues for 12 samples.
- [Output comparison](compare.mjs) found [identical results](equivalence.json) in 1,055 cases, including the six original fixtures, benchmark inputs, rotated and reversed border cases, coincident points and 1,000 seeded cases with varying units and mutation. A separate Tape test covers first-cluster ownership and expansion through an intermediate point.
- Validation used `pnpm build`, `pnpm run docs --write-all`, `pnpm --filter @turf/clusters-dbscan test` and root `pnpm test`. The package passed all 16 Tape assertions and its type check. The root run covered 122 workspaces with the upstream skips retained. On Windows, monorepolint failed to import a drive-letter path in both checkouts. Once loaded, both reported the same 115 tsconfig path mismatches. A local loader converted the config path to a file URL and normalized generated reference separators to forward slashes for the lint run. The sandbox used Node with the tsx import hook in place of the tsx CLI to avoid its IPC pipe. These accommodations only affect local tooling. Benchmark workers ran the compiled JavaScript directly.

AI assistance was used for implementation, tests and measurements.
