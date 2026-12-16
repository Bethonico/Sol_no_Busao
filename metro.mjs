import {readFile, writeFile} from 'node:fs/promises';
import {distance} from './dist/solar.mjs';
import {setTimeout} from 'node:timers/promises';

const routes = [
  {line: '7710', name: 'Sapucaias / Belo Horizonte', slug: '7710-sapucaia-belo-horizonte', start: /Jatobá/i, end: /Mercado Novo/i, duration: 58},
  {line: '7700', name: 'Tropical / Belo Horizonte', slug: '7700-tropical-belo-horizonte', start: /Final do Tropical/i, end: /Mercado Novo/i},
  {line: '7711', name: 'Sapucaias via Tropical / Belo Horizonte', slug: '7711-sapucaia-via-tropical-belo-horizonte', start: /Jatobá/i, end: /Mercado Novo/i},
  {line: '2290', name: 'Nacional / Belo Horizonte', slug: '2290-bairro-nacional-belo-horizonte', start: /Rua da União/i, end: /Parada Rodoviária/i, terminal: 'Rodoviária'},
  {line: '2550', name: 'Contagem / Belo Horizonte', slug: '2550-contagem-alvorada-belo-horizonte', start: /Beethoven/i, end: /Mercado Novo/i},
  {line: '2560', name: 'Contagem via Via Expressa / Belo Horizonte', slug: '2560-contagem-via-av-helena-vasconcelos-alvorada-belo-horizonte', start: /Beethoven/i, end: /Mercado Novo/i}
];
const endpoints = [
  'https://routing.openstreetmap.de/routed-car/route/v1/driving/',
  'https://router.project-osrm.org/route/v1/driving/'
];

const references = {
  '7710': {minutes: [58, 57], table: '42868044-5866552'},
  '7700': {minutes: [70, 62], table: '42868043-5866551'},
  '7711': {minutes: [88, 88], table: '42868045-5310211', nearby: true},
  '2290': {minutes: [51, 59], table: '42867851-5310222'},
  '2550': {minutes: [50, 49], table: '42867855-6585309'},
  '2560': {minutes: [65, 65], table: '42867856-6147642'}
};

// Checkpoints read from the same 7710 journey. Between them use the
// relative travel times of the approximate streets already in the catalog.
const checkpoints7710 = [
  [[/Crisopácio, 685/i, 3], [/Expressa.*7401/i, 22], [/Expressa.*5701/i, 25],
    [/Expressa.*3115/i, 30], [/Expressa.*2001/i, 32], [/Expressa.*1103/i, 34],
    [/Kubitschek, 5629/i, 40], [/Kubitschek, 5059/i, 42], [/Amazonas, 2585/i, 53], [/Maciel, 454/i, 57]],
  [[/Amazonas, 2900/i, 3], [/Amazonas, 4554/i, 7], [/Amazonas, 5100/i, 8],
    [/Pereira Carneiro, 40$/i, 9], [/Tulipas, 225$/i, 51]]
];

function referenceTiming(result, line, returnTrip) {
  const direction = returnTrip ? 1 : 0;
  const reference = references[line];
  if (!reference) return result;
  const last = result.stops.length - 1;
  const anchors = [[0, 0]];
  for (const [pattern, minutes] of line === '7710' ? checkpoints7710[direction] : []) {
    const index = result.stops.findIndex(([name], i) => i > anchors.at(-1)[0] && i < last && pattern.test(name));
    if (index !== -1) anchors.push([index, minutes]);
  }
  anchors.push([last, reference.minutes[direction]]);
  const offsets = result.stops.map(stop => stop[2]);
  const stops = result.stops.map(stop => [...stop]);
  for (let i = 1; i < anchors.length; i++) {
    const [first, start] = anchors[i - 1];
    const [end, finish] = anchors[i];
    const duration = offsets[end] - offsets[first];
    for (let j = first; j <= end; j++) {
      const fraction = duration > 0 ? (offsets[j] - offsets[first]) / duration : (j - first) / (end - first);
      stops[j][2] = Math.round((start + fraction * (finish - start)) * 100) / 100;
    }
  }
  return {...result, stops,
    timingSource: 'https://moovitapp.com/index/pt-br/transporte_p%C3%BAblico-time-' + line +
      '-Belo_Horizonte-843-858226-' + reference.table + '-0',
    timingNote: reference.nearby
      ? 'Tempo de referência em paradas próximas. Horários intermediários aproximados.'
      : 'Duração de referência pela tabela pública. Horários intermediários aproximados.'
  };
}

async function requestRoute(stops) {
  const coordinates = stops.map(({point: [lat, lon]}) => lon + ',' + lat).join(';');
  for (const base of endpoints) {
    try {
      const response = await fetch(base + coordinates + '?steps=true&geometries=geojson&overview=false', {
        headers: {'User-Agent': 'SolNoBusao/1.0 research prototype'},
        signal: AbortSignal.timeout(18000)
      });
      const result = await response.json();
      if (result.code === 'Ok' && result.waypoints.every(point => point.distance <= 120)) return result.routes[0].legs;
    } catch {
      // Retry with the other public OSRM instance.
    }
  }
  throw new Error('Sem traçado compatível com as paradas.');
}

function parseStops(html) {
  const decoder = text => text.replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
  const matches = [...html.matchAll(/<a[^>]*href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&(?:amp;)?query=(-?[\d.]+),(-?[\d.]+)"[^>]*>([^<]+)<\/a>/g)];
  return matches.map(([, lat, lon, name]) => ({name: decoder(name.trim()), point: [Number(lat), Number(lon)]}));
}

function referenceStops(found, route, returnTrip) {
  const last = found.findIndex(stop => route.end.test(stop.name));
  if (last < 5 || !route.start.test(found[0].name)) throw new Error('Paradas inicial ou final não reconhecidas.');
  if (returnTrip && (found.length - last < 6 || !route.start.test(found.at(-1).name))) {
    throw new Error('Trecho de volta ou parada final em Contagem não reconhecidos.');
  }
  return returnTrip ? found.slice(last) : found.slice(0, last + 1);
}

async function traceRoute(route, returnTrip = false, found) {
  const selected = referenceStops(found ?? parseStops(await readFile('../' + route.line, 'utf8')), route, returnTrip);
  const publishedDuration = returnTrip ? null : route.duration;
  const legs = [];
  for (let offset = 0; offset < selected.length - 1; offset += 75) {
    legs.push(...await requestRoute(selected.slice(offset, offset + 76)));
    await setTimeout(1150);
  }
  const shape = [];
  const stops = [[selected[0].name, 0, 0]];
  let elapsed = 0;
  const weight = leg => leg.duration * 1.12 + 15;
  const total = legs.reduce((sum, leg) => sum + weight(leg), 0);
  for (const [index, leg] of legs.entries()) {
    for (const step of leg.steps) {
      for (const [lon, lat] of step.geometry.coordinates) {
        const point = [lat, lon];
        if (!shape.length || distance(shape.at(-1), point) > .3) shape.push(point);
      }
    }
    elapsed += publishedDuration ? weight(leg) * publishedDuration / total : weight(leg) / 60;
    stops.push([selected[index + 1].name, shape.length - 1, Math.round(elapsed * 100) / 100]);
  }
  const note = 'Traçado aproximado entre as paradas com OSRM e dados © OpenStreetMap contributors.';
  const source = 'https://seuhorario.com.br/onibus/' + route.slug + '/';
  const timingNote = publishedDuration ? '' : 'Duração estimada pelo trajeto e pelo número de paradas.';
  console.log(route.line, returnTrip ? 'volta' : 'ida', {stops: stops.length, points: shape.length, minutes: Math.round(elapsed)});
  return referenceTiming({shape, stops, stopPoints: selected.map(stop => stop.point),
    note, source, sourceName: 'Seu Horário · paradas da ' + route.line, timingNote}, route.line, returnTrip);
}

if (process.argv.includes('--refresh-timing')) {
  for (const route of routes) {
    const {line} = route;
    const source = 'https://seuhorario.com.br/onibus/' + route.slug + '/';
    let found;
    if (process.argv.includes('--verify-stops')) {
      const response = await fetch(source, {signal: AbortSignal.timeout(15000)});
      if (!response.ok) throw new Error('Não foi possível verificar as paradas da linha ' + line);
      found = parseStops(await response.text());
    }
    for (const returnTrip of [false, true]) {
      const file = 'dist/routes/metro-' + line + (returnTrip ? '-volta' : '') + '.json';
      const data = JSON.parse(await readFile(file, 'utf8'));
      data.source = source;
      data.sourceName = 'Seu Horário · paradas da ' + line;
      let corrected;
      if (found) {
        const current = referenceStops(found, route, returnTrip);
        const needsTrace = current.length !== data.stops.length ||
          current.some((stop, i) => stop.name !== data.stops[i][0] ||
            distance(stop.point, data.shape[data.stops[i][1]]) > 120);
        if (needsTrace) corrected = await traceRoute(route, returnTrip, found);
        else data.stopPoints = current.map(stop => stop.point);
        console.log(line, returnTrip ? 'volta' : 'ida', current.length,
          needsTrace ? 'traçado recalculado' : 'paradas conferidas');
      }
      await writeFile(file, JSON.stringify(corrected ?? referenceTiming(data, line, returnTrip)));
    }
  }
  await writeFile('metro.json', await readFile('dist/routes/metro-7710.json'));
} else if (process.argv.includes('--volta')) {
  const catalog = JSON.parse(await readFile('dist/catalog.json', 'utf8'));
  const network = catalog.find(item => item.label === 'Contagem ↔ Belo Horizonte');
  for (const route of routes) {
    const line = network.lines.find(entry => entry.label.startsWith(route.line + ' · '));
    if (!line) throw new Error('Linha ausente no catálogo: ' + route.line);
    const result = await traceRoute(route, true);
    const file = 'routes/metro-' + route.line + '-volta.json';
    await writeFile('dist/' + file, JSON.stringify(result));
    line.variants = line.variants.filter(variant => variant.file !== file);
    line.variants.push({label: 'Belo Horizonte → Contagem · de ' + (route.terminal || 'Mercado Novo'), file});
  }
  await writeFile('dist/catalog.json', JSON.stringify(catalog));
} else if (process.argv.includes('--expand')) {
  const catalog = JSON.parse(await readFile('dist/catalog.json', 'utf8'));
  const network = catalog.find(item => item.label === 'Contagem ↔ Belo Horizonte');
  for (const route of routes.slice(1)) {
    try {
      const result = await traceRoute(route);
      const file = 'routes/metro-' + route.line + '.json';
      await writeFile('dist/' + file, JSON.stringify(result));
      network.lines = network.lines.filter(line => !line.label.startsWith(route.line + ' · '));
      network.lines.push({label: route.line + ' · ' + route.name,
        variants: [{label: 'Sentido Belo Horizonte · até ' + (route.terminal || 'Mercado Novo'), file}]});
    } catch (error) {
      console.error(route.line, error.message);
    }
  }
  await writeFile('dist/catalog.json', JSON.stringify(catalog));
} else {
  await writeFile('metro.json', JSON.stringify(await traceRoute(routes[0])));
}
