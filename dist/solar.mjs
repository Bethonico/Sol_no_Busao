import {getPosition} from './sun.mjs';

const radians = Math.PI / 180;
const degrees = 1 / radians;
const epsilon = 1e-8;
const lateralFloor = .12;
const emptyTotals = () => ({left: 0, right: 0, center: 0, dark: 0, unknown: 0});

export function distance([lat1, lon1], [lat2, lon2]) {
  return Math.hypot(lat2 - lat1, (lon2 - lon1) * Math.cos((lat1 + lat2) * radians / 2)) * 111195;
}

export function direction([lat1, lon1], [lat2, lon2]) {
  return Math.atan2((lon2 - lon1) * Math.cos((lat1 + lat2) * radians / 2), lat2 - lat1) * degrees;
}

function skyPhase(sun) {
  if (sun.altitude < -6) return 'night';
  if (sun.azimuth < 180 && sun.altitude < 35) return 'morning';
  if (sun.azimuth >= 180 && sun.altitude < 28) return 'evening';
  return 'day';
}

function exposure(sun, heading) {
  if (sun.altitude <= 0) return 'dark';
  // Project the sun ray onto the normal of a vertical, side-facing window.
  const lateral = Math.cos(sun.altitude * radians) * Math.sin((sun.azimuth - heading) * radians);
  if (lateral > lateralFloor) return 'right';
  if (lateral < -lateralFloor) return 'left';
  return 'center';
}

function pointOnEdge(a, b, minute) {
  const fraction = (minute - a.minute) / (b.minute - a.minute);
  return a.point.map((value, axis) => value + (b.point[axis] - value) * fraction);
}

export function pathBetween(path, start = 0, end = Infinity) {
  const parts = [];
  let line;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    if (b.gap) {
      line = undefined;
      continue;
    }
    const from = Math.max(start, a.minute);
    const to = Math.min(end, b.minute);
    if (from >= to) continue;
    if (!line) {
      line = [pointOnEdge(a, b, from)];
      parts.push(line);
    }
    line.push(pointOnEdge(a, b, to));
  }
  return parts;
}

export function sceneIntervals(segments, elapsed) {
  const intervals = [];
  let index = 0;
  for (let start = 0; start < elapsed - epsilon; start++) {
    const end = Math.min(start + 1, elapsed);
    const minutes = emptyTotals();
    const middle = (start + end) / 2;
    let phase;
    while (segments[index]?.start < end - epsilon) {
      const segment = segments[index];
      const overlap = Math.min(end, segment.end) - Math.max(start, segment.start);
      if (overlap > epsilon) minutes[segment.side] += overlap;
      if (middle >= segment.start && middle < segment.end) phase = segment.phase;
      if (segment.end > end + epsilon) break;
      index++;
    }
    const sides = Object.keys(minutes).filter(side => minutes[side] > epsilon);
    const mainSide = ['left', 'right'].find(side => minutes[side] >= (end - start) * .8);
    const side = sides.includes('unknown') ? 'unknown' : sides.length === 1 ? sides[0] : mainSide ?? 'mixed';
    const predominant = sides.length > 1 && side === mainSide;
    const previous = intervals.at(-1);
    if (previous?.side === side && previous.phase === phase && previous.predominant === predominant) {
      previous.end = end;
      for (const key of sides) previous.minutes[key] += minutes[key];
    } else {
      intervals.push({start, end, side, phase, minutes, predominant});
    }
  }
  return intervals;
}

function routeLegs(route) {
  return route.stops.slice(1).map((stop, i) => {
    const edges = [];
    let length = 0;
    for (let j = route.stops[i][1]; j < stop[1]; j++) {
      const a = route.shape[j], b = route.shape[j + 1];
      const meters = distance(a, b);
      if (meters > 0) {
        edges.push({a, b, meters});
        length += meters;
      }
    }
    const gap = !length || route.geometryGaps?.includes(i) === true;
    return {edges, length, gap};
  });
}

function travelMinutes(legs, offsets) {
  const minutes = Array(legs.length).fill(0);
  if (!offsets.every(Number.isFinite) || offsets.some((time, i) => i > 0 && time < offsets[i - 1]) ||
      offsets.at(-1) <= offsets[0]) {
    return {minutes: legs.map(leg => leg.gap ? .5 : Math.max(.05, leg.length / 380)), timingEstimated: true};
  }
  // Equal stop times often mean that the timetable only gives a minute-level
  // checkpoint. Spread the surrounding interval over those legs without adding time.
  let first = 0;
  for (let next = 1; next < offsets.length; next++) {
    if (offsets[next] <= offsets[first]) continue;
    const last = offsets[next] === offsets.at(-1) ? legs.length : next;
    const weights = legs.slice(first, last).map(leg => leg.gap ? 150 : Math.max(1, leg.length));
    const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
    const duration = offsets[next] - offsets[first];
    for (const [index, weight] of weights.entries()) minutes[first + index] = duration * weight / weightSum;
    first = last;
    if (first === legs.length) break;
  }
  return {minutes, timingEstimated: false};
}

export function estimate(route, first, last, departure, options = {}) {
  const totals = emptyTotals();
  const segments = [];
  const path = [{point: route.shape[route.stops[first][1]], minute: 0}];
  const legs = routeLegs(route);
  const offsets = options.offsets ?? route.stops.map(stop => stop[2]);
  const {minutes, timingEstimated} = travelMinutes(legs, offsets);
  let elapsed = 0;

  function add(side, phase, duration) {
    totals[side] += duration;
    const previous = segments.at(-1);
    if (previous?.side === side && previous.phase === phase) previous.end = elapsed + duration;
    else segments.push({side, phase, start: elapsed, end: elapsed + duration});
    elapsed += duration;
  }

  for (let i = first; i < last; i++) {
    const {edges, length, gap} = legs[i];
    const duration = minutes[i] * (options.scale ?? 1);
    if (duration <= epsilon) continue;
    if (gap) {
      const point = route.shape[route.stops[i + 1][1]];
      const sun = getPosition(new Date(+departure + (elapsed + duration / 2) * 60000), ...point);
      add('unknown', skyPhase(sun), duration);
      path.push({point, minute: elapsed, gap: true});
      continue;
    }
    for (const {a, b, meters} of edges) {
      const edgeDuration = duration * meters / length;
      const samples = Math.ceil(edgeDuration * 3);
      const step = edgeDuration / samples;
      const heading = direction(a, b);
      for (let k = 0; k < samples; k++) {
        const fraction = (k + .5) / samples;
        const time = new Date(+departure + (elapsed + step / 2) * 60000);
        const sun = getPosition(time, a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction);
        add(exposure(sun, heading), skyPhase(sun), step);
      }
      path.push({point: b, minute: elapsed});
    }
  }
  return {totals, segments, elapsed, path, timingEstimated};
}
