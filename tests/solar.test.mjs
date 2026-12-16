import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {estimate, pathBetween, sceneIntervals} from '../dist/solar.mjs';
import {selectTiming} from '../dist/schedule.mjs';

const date = (day, time) => new Date(day + 'T' + time + ':00-03:00');
const december = hour => date('2026-12-15', hour);
const nearly = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
const points = [[-19.92, -43.94], [-19.91, -43.94], [-19.90, -43.94], [-19.89, -43.94]];
const model = (shape, times, extra = {}) => ({
  shape, stops: times.map((time, i) => [String(i), i, time]), ...extra
});

test('the sun moves from right to left for a northbound bus, and the sides reverse southbound', () => {
  const north = model(points.slice(0, 2), [0, 1]);
  const south = model([...north.shape].reverse(), [0, 1]);
  for (const [time, sunSide, opposite] of [['07:30', 'right', 'left'], ['17:00', 'left', 'right']]) {
    const departure = date('2026-03-20', time);
    nearly(estimate(north, 0, 1, departure).totals[sunSide], 1);
    nearly(estimate(south, 0, 1, departure).totals[opposite], 1);
  }
  nearly(estimate(north, 0, 1, december('22:00')).totals.dark, 1);
});

test('sun nearly overhead is weak on a vertical side window', () => {
  const route = model(points.slice(0, 2), [0, 1]);
  const result = estimate(route, 0, 1, date('2026-11-21', '11:39'));
  nearly(result.totals.center, 1);
});

test('equal timetable offsets are distributed without adding travel time', () => {
  const route = model(points, [0, 1, 1, 2]);
  nearly(estimate(route, 0, 3, december('07:30')).elapsed, 2);
  nearly(estimate(route, 2, 3, december('07:30')).elapsed, .5);
  nearly(estimate(model(points, [0, 1, 1, 1]), 0, 3, december('07:30')).elapsed, 1);
});

test('unknown geometry retains elapsed time and breaks the map line', () => {
  const route = model(points, [0, 1, 13, 14], {geometryGaps: [1]});
  const result = estimate(route, 0, 3, december('07:30'));
  nearly(result.elapsed, 14);
  nearly(result.totals.unknown, 12);
  assert.equal(pathBetween(result.path).length, 2);
  assert.deepEqual(pathBetween(result.path, 2, 11), []);
  assert.match(sceneIntervals(result.segments, result.elapsed).map(row => row.side).join('/'), /unknown/);

  const repeated = model([points[0], points[0]], [0, 12]);
  nearly(estimate(repeated, 0, 1, december('07:30')).totals.unknown, 12);
});

test('mixed intervals keep both exposures and exact elapsed time', () => {
  const route = model([points[0], points[1], points[0], points[1]], [0, .2, .8, 1]);
  const result = estimate(route, 0, 3, december('07:30'));
  const [row] = sceneIntervals(result.segments, result.elapsed);
  assert.equal(row.side, 'mixed');
  nearly(row.minutes.left, result.totals.left);
  nearly(row.minutes.right, result.totals.right);
});

test('schedule uses weekday, holiday exceptions, and service after midnight', () => {
  const route = {schedule: {
    services: [
      [20260101, 20261231, '0111110', {20261225: 2}],
      [0, 0, '0000000', {20261225: 1}]
    ],
    profiles: [[0, 480, [0, 12]], [0, 1470, [0, 25]], [1, 480, [0, 18]]]
  }};
  assert.deepEqual(selectTiming(route, '2026-12-15', '08:12', 1).offsets, [0, 12]);
  assert.deepEqual(selectTiming(route, '2026-12-25', '08:18', 1).offsets, [0, 18]);
  assert.deepEqual(selectTiming(route, '2026-12-19', '00:55', 1).offsets, [0, 25]);
  assert.equal(selectTiming(route, '2026-12-20', '08:00', 0).noService, true);
});

test('every catalog variant conserves time across the scene, map, and solar totals', () => {
  const read = name => JSON.parse(readFileSync(new URL('../dist/' + name, import.meta.url), 'utf8'));
  const catalog = read('catalog.json');
  assert.equal(catalog.length, 4);
  for (const network of catalog) for (const line of network.lines) for (const {file} of line.variants) {
    const route = read(file);
    const timing = selectTiming(route, '2026-12-15', '07:30', 0);
    const last = route.stops.length - 1;
    const estimateAt = hour => estimate(route, 0, last, december(hour), timing);
    const result = estimateAt('07:30');
    assert.ok(result.elapsed > 0, file);
    nearly(result.path.at(-1).minute, result.elapsed);
    const offsets = timing.offsets ?? route.stops.map(stop => stop[2]);
    if (!result.timingEstimated) nearly(result.elapsed, offsets.at(-1) - offsets[0]);
    const rows = sceneIntervals(result.segments, result.elapsed);
    nearly(rows.at(-1).end, result.elapsed);
    for (const [side, minutes] of Object.entries(result.totals)) {
      nearly(rows.reduce((sum, row) => sum + row.minutes[side], 0), minutes);
    }
    nearly(Object.values(result.totals).reduce((sum, minutes) => sum + minutes, 0), result.elapsed);
    const night = estimateAt('22:00').totals;
    nearly(night.left + night.right, 0);
  }
});
