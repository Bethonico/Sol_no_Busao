import {createReadStream} from 'node:fs';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {distance} from './dist/solar.mjs';

const feeds = [
  {slug: 'contagem', folder: '../gtfs-contagem', label: 'Contagem', sourceName: 'TransCon',
    source: 'https://www.transcon.contagem.mg.gov.br/portal/servicos/1025/transporte-coletivo/'},
  {slug: 'bh', folder: '../gtfs-bh-oficial', agency: '37926', label: 'Belo Horizonte', sourceName: 'Prefeitura de Belo Horizonte',
    source: 'https://dados.pbh.gov.br/dataset/gtfs'},
  {slug: 'bh-sup', folder: '../gtfs-bh-sup', agency: '39102', label: 'Belo Horizonte · Suplementar', sourceName: 'Prefeitura de Belo Horizonte',
    source: 'https://dados.pbh.gov.br/dataset/gtfs'}
];
const catalog = [];
const feedDirectory = process.argv.find(arg => arg.startsWith('--feed-dir='))?.split('=')[1];
if (feedDirectory) {
  for (const feed of feeds) feed.folder = feedDirectory + '/' + (feed.slug === 'contagem' ? 'contagem' : 'bh');
}

function fields(line) {
  if (!line.includes('"')) return line.split(',');
  return Array.from((line + ',').matchAll(/(?:"((?:[^"]|"")*)"|([^,]*)),/g),
    match => match[1] === undefined ? match[2] : match[1].replaceAll('""', '"'));
}

async function readTable(feed, file, visit, select = () => true) {
  const path = feed.folder + '/' + file + '.txt';
  const input = createInterface({input: createReadStream(path), crlfDelay: Infinity});
  let header;
  for await (const line of input) {
    if (!header) header = fields(line.replace(/^\uFEFF/, ''));
    else if (line && select(line)) {
      const values = fields(line);
      visit(Object.fromEntries(header.map((key, i) => [key, values[i]])));
    }
  }
}

function timeMinutes(value) {
  const [hours, minutes, seconds] = value.split(':').map(Number);
  return hours * 60 + minutes + seconds / 60;
}

function median(values) {
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)];
}

function alignStops(points, rows, stopsInfo, measured) {
  const shape = [];
  const stops = [];
  const stopPoints = [];
  const geometryGaps = new Set();
  let nextEdge = 0, previousFraction = 0;
  for (const [index, row] of rows.entries()) {
    const stop = stopsInfo.get(row.stop_id);
    if (!stop) return;
    let best;
    for (let i = nextEdge; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      const scale = Math.cos(stop.point[0] * Math.PI / 180);
      const dy = b[0] - a[0], dx = (b[1] - a[1]) * scale;
      const stopDistance = Number(row.shape_dist_traveled);
      const withinMeasuredEdge = measured && row.shape_dist_traveled !== '' && b[2] > a[2] &&
        stopDistance >= a[2] && stopDistance <= b[2];
      const spatialFraction =
        ((stop.point[0] - a[0]) * dy + (stop.point[1] - a[1]) * scale * dx) / (dx * dx + dy * dy || 1);
      const rawFraction = withinMeasuredEdge && index > 0 ? (stopDistance - a[2]) / (b[2] - a[2]) : spatialFraction;
      const fraction = Math.max(i === nextEdge ? previousFraction : 0, Math.min(1,
        rawFraction));
      const position = [a[0] + dy * fraction, a[1] + (b[1] - a[1]) * fraction];
      const gap = distance(stop.point, position);
      if (!best || gap < best.gap) best = {i, fraction, gap, position};
    if (withinMeasuredEdge && gap < 60) {
        best = {i, fraction, gap, position};
        break;
      }
      if (!measured && gap < 3) break;
    }
    if (!best || best.gap > 100) {
      if (index > 0) geometryGaps.add(index - 1);
      if (index < rows.length - 1) geometryGaps.add(index);
    }
    if (!best || best.gap > 220) {
      // A stop may sit outside the published shape. Keep its official
      // coordinate and time without advancing the shape cursor past it.
      shape.push(shape.at(-1) ?? stop.point);
      stops.push([stop.name, shape.length - 1, row.offset]);
      stopPoints.push(stop.point);
      continue;
    }
    if (index) for (let i = nextEdge + 1; i <= best.i; i++) shape.push(points[i].slice(0, 2));
    shape.push(best.position.map(n => Number(n.toFixed(6))));
    stops.push([stop.name, shape.length - 1, row.offset]);
    stopPoints.push(stop.point);
    nextEdge = best.i;
    previousFraction = best.fraction;
  }
  return {shape, stops, note: 'Traçado e horários do GTFS da rede. O tempo real varia com o trânsito.',
    ...(geometryGaps.size && {geometryGaps: [...geometryGaps], stopPoints})};
}

const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function sampleIds(ids, limit) {
  const count = Math.min(ids.length, limit);
  return Array.from({length: count}, (_, index) =>
    ids[Math.round(index * (ids.length - 1) / Math.max(1, count - 1))]);
}

function tripOffsets(rows) {
  const start = timeMinutes(rows[0].departure_time);
  return rows.map(row => Math.round((timeMinutes(row.departure_time) - start) * 100) / 100);
}

function tripProfiles(samples, calendars) {
  const serviceIds = [...new Set(samples.map(sample => sample.service))].filter(id => calendars.has(id));
  if (!serviceIds.length) return undefined;
  const profiles = [];
  for (const sample of samples) {
    const service = serviceIds.indexOf(sample.service);
    if (service === -1) continue;
    const offsets = tripOffsets(sample.rows);
    if (!offsets.every(Number.isFinite) || offsets.at(-1) <= 0 ||
        offsets.some((offset, i) => i > 0 && offset < offsets[i - 1])) continue;
    profiles.push([service, timeMinutes(sample.rows[0].departure_time), offsets]);
  }
  return profiles.length ? {services: serviceIds.map(id => calendars.get(id)), profiles} : undefined;
}

async function importFeed(feed, exclude = new Set(), filePrefix = feed.slug) {
  const routes = new Map(), shapes = new Map(), stopsInfo = new Map(), groups = new Map(), calendars = new Map();
  let feedVersion;
  await readTable(feed, 'feed_info', row => { feedVersion = row.feed_version; });
  const feedDate = /^\d{8}/.test(feedVersion) ? Number(feedVersion.slice(0, 8)) : 0;
  await readTable(feed, 'calendar', row => {
    calendars.set(row.service_id, [Number(row.start_date), Number(row.end_date),
      weekdays.map(key => row[key]).join(''), {}]);
  });
  await readTable(feed, 'calendar_dates', row => {
    if (!calendars.has(row.service_id)) calendars.set(row.service_id, [0, 0, '0000000', {}]);
    calendars.get(row.service_id)[3][row.date] = Number(row.exception_type);
  });
  await readTable(feed, 'routes', row => {
    if (row.route_type === '3' && (!feed.agency || row.agency_id === feed.agency) && !exclude.has(row.route_short_name)) {
      routes.set(row.route_id, {label: row.route_short_name + ' · ' + row.route_long_name, variants: []});
    }
  });
  await readTable(feed, 'shapes', row => {
    if (!shapes.has(row.shape_id)) shapes.set(row.shape_id, []);
    shapes.get(row.shape_id).push([Number(row.shape_pt_sequence), Number(row.shape_pt_lat), Number(row.shape_pt_lon), Number(row.shape_dist_traveled)]);
  });
  await readTable(feed, 'stops', row => stopsInfo.set(row.stop_id, {name: row.stop_name, point: [Number(row.stop_lat), Number(row.stop_lon)]}));
  await readTable(feed, 'trips', row => {
    if (!routes.has(row.route_id) || !shapes.has(row.shape_id)) return;
    const calendar = calendars.get(row.service_id);
    if (calendar && calendar[1] < feedDate &&
        !Object.entries(calendar[3]).some(([date, type]) => Number(date) >= feedDate && type === 1)) return;
    const key = [row.route_id, row.shape_id, row.direction_id].join('|');
    if (!groups.has(key)) groups.set(key, {row, ids: [], services: new Map()});
    const group = groups.get(key);
    group.ids.push([row.trip_id, row.service_id]);
    if (!group.services.has(row.service_id)) group.services.set(row.service_id, []);
    group.services.get(row.service_id).push([row.trip_id, row.service_id]);
  });
  const trips = new Map();
  for (const group of groups.values()) {
    const selected = new Map(sampleIds(group.ids, 11));
    for (const ids of group.services.values()) {
      for (const [id, service] of sampleIds(ids, 6)) selected.set(id, service);
    }
    group.selected = selected;
    for (const id of selected.keys()) trips.set(id, []);
  }
  await readTable(feed, 'stop_times', row => trips.get(row.trip_id).push(row),
    line => trips.has(line.slice(0, line.indexOf(',')).replace(/^"|"$/g, '')));
  let files = 0;
  for (const {row, selected} of groups.values()) {
    const stopPatterns = new Map();
    for (const [id, service] of selected) {
      const rows = trips.get(id);
      if (!rows || rows.length < 2 || rows.some(x => !x.departure_time)) continue;
      rows.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
      const pattern = rows.map(x => x.stop_id).join('|');
      if (!stopPatterns.has(pattern)) stopPatterns.set(pattern, []);
      stopPatterns.get(pattern).push({rows, service});
    }
    const order = shapes.get(row.shape_id).sort((a, b) => a[0] - b[0]).map(([, lat, lon, shapeDistance]) => [lat, lon, shapeDistance]);
    if (order.length < 2) continue;
    for (const samples of stopPatterns.values()) {
      const rows = samples[0].rows.map((item, i) => ({...item, offset: Math.round(median(samples.map(({rows: sample}) =>
        timeMinutes(sample[i].departure_time) - timeMinutes(sample[0].departure_time))) * 100) / 100}));
      const distances = rows.filter(row => row.shape_dist_traveled !== '' && Number.isFinite(Number(row.shape_dist_traveled)));
      const measured = distances.length > rows.length / 2
        ? alignStops(order, rows, stopsInfo, true) : undefined;
      const geographic = !measured || measured.geometryGaps ? alignStops(order, rows, stopsInfo) : undefined;
      const route = geographic && (!measured || (geographic.geometryGaps?.length ?? 0) < measured.geometryGaps.length)
        ? geographic : measured;
      if (!route) continue;
      route.schedule = tripProfiles(samples, calendars);
      const record = routes.get(row.route_id);
      const terminal = row.trip_headsign || route.stops.at(-1)[0];
      const terminalLabel = terminal + ' · ' + route.stops.length + ' paradas';
      const duplicates = record.variants.filter(x => x.label.startsWith(terminalLabel)).length;
      const label = duplicates ? terminalLabel + ' · opção ' + (duplicates + 1) : terminalLabel;
      const file = 'routes/' + filePrefix + '-' + ++files + '.json';
      await writeFile('dist/' + file, JSON.stringify(route));
      record.variants.push({label, file});
    }
  }
  const lines = [...routes.values()].filter(x => x.variants.length).sort((a, b) =>
    a.label.localeCompare(b.label, 'pt-BR', {numeric: true}));
  console.log(feed.label, {lines: lines.length, variants: files});
  return {label: feed.label, source: feed.source, sourceName: feed.sourceName, feedVersion, lines};
}

await mkdir('dist/routes', {recursive: true});
if (process.argv.includes('--refresh-municipal')) {
  const current = JSON.parse(await readFile('dist/catalog.json', 'utf8'));
  catalog.push(...current.filter(network => network.label === 'Contagem ↔ Belo Horizonte'));
  for (const feed of feeds) catalog.push(await importFeed(feed));
  await writeFile('dist/catalog.json', JSON.stringify(catalog));
  process.exit(0);
}
if (process.argv.includes('--complete-contagem')) {
  const current = JSON.parse(await readFile('dist/catalog.json', 'utf8'));
  const municipal = current.find(network => network.label === 'Contagem');
  const existing = new Set(municipal.lines.map(line => line.label.split(' · ')[0]));
  const updated = await importFeed(feeds[0], existing, 'contagem-extra');
  municipal.lines.push(...updated.lines);
  municipal.lines.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', {numeric: true}));
  await writeFile('dist/catalog.json', JSON.stringify(current));
  console.log('Novas linhas municipais:', updated.lines.map(line => line.label.split(' · ')[0]).join(', '));
  process.exit(0);
}
try {
  const metro = await readFile('metro.json');
  await writeFile('dist/routes/metro-7710.json', metro);
  catalog.push({label: 'Contagem ↔ Belo Horizonte', sourceName: 'Seu Horário · paradas da 7710',
    source: 'https://seuhorario.com.br/onibus/7710-sapucaia-belo-horizonte/',
    lines: [{label: '7710 · Sapucaias / Belo Horizonte',
      variants: [{label: 'Sentido Belo Horizonte · até Mercado Novo', file: 'routes/metro-7710.json'}]}]});
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
for (const feed of feeds) {
  try {
    const entry = await importFeed(feed);
    if (entry.lines.length) catalog.push(entry);
  } catch (error) {
    if (feed.slug !== 'bh-sup' || error.code !== 'ENOENT') throw error;
  }
}
await writeFile('dist/catalog.json', JSON.stringify(catalog));
