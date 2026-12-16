import {estimate, sceneIntervals} from './solar.mjs';
import {selectTiming} from './schedule.mjs';
import {drawBoarding, drawInterior, drawMark} from './bus-art.mjs';
import {drawAvatarPortrait} from './avatars.mjs';
import {createStopPicker} from './stop-picker.mjs';
import {createTripMap} from './trip-map.mjs';

const element = id => document.getElementById(id);
const [network, line, variant, date, time, submit] =
  ['network', 'line', 'variant', 'date', 'time', 'submit'].map(element);
const busSelects = [network, line, variant];
const from = createStopPicker(element('from'), () => {
  selectDestination(to.index);
  stopsChanged();
});
const to = createStopPicker(element('to'), stopsChanged);
const timeline = element('timeline');
const forecastHero = element('forecast-hero');
const artwork = element('bus');
const avatarOptions = [...document.querySelectorAll('[data-avatar]')];
const avatarNames = {david: 'David', lucy: 'Lucy'};
const avatarKey = 'sol-no-busao.avatar';
const segmentList = element('segments');
const previousSegment = element('previous-segment');
const nextSegment = element('next-segment');
const tripMap = createTripMap({
  panel: element('map-panel'), container: element('trip-map'), status: element('map-status'),
  caption: element('map-segment'), note: element('map-note')
});
const zone = 'America/Sao_Paulo';
const clock = new Intl.DateTimeFormat('pt-BR', {timeZone: zone, hour: '2-digit', minute: '2-digit'});
const clockWithSeconds = new Intl.DateTimeFormat('pt-BR', {timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit'});
const dateParts = new Intl.DateTimeFormat('en-CA', {timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'});
const cache = new Map();
const lineShortcuts = [...document.querySelectorAll('[data-line-shortcut]')];
const favorites = [...document.querySelectorAll('[data-favorite-direction]')];
const favoriteFiles = {ida: 'routes/metro-7710.json', volta: 'routes/metro-7710-volta.json'};
const timeActions = element('time-actions');
const nowButton = element('depart-now');
const laterButton = element('depart-later');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const segmentLabels = {
  left: 'Sol à esquerda', right: 'Sol à direita', center: 'Sol lateral fraco',
  dark: 'Sem sol nesse horário', mixed: 'Luz alternando', unknown: 'Traçado incompleto'
};
const railLabels = {
  left: 'À esquerda', right: 'À direita', center: 'Lateral fraco',
  dark: 'Sem sol', mixed: 'Alternando', unknown: 'Traçado parcial'
};
const lowLightLabels = {morning: 'Amanhecendo', evening: 'Anoitecendo', night: 'Noite'};
let catalog, route, forecastController, routeRequest = 0;
let sceneFrame = null;
let activeScene = null;
let avatar = readAvatar();

function options(select, rows) {
  select.replaceChildren(...rows.map(([value, name]) => new Option(name, value)));
}

function setReady(ready) {
  for (const button of [submit, nowButton, laterButton]) button.disabled = !ready;
}

function moveTimeActions(destination) {
  if (timeActions.parentElement === destination) return;
  const focused = timeActions.contains(document.activeElement) && document.activeElement;
  destination.prepend(timeActions);
  if (focused && !focused.disabled) focused.focus({preventScroll: true});
}

function favoriteDirection() {
  return Object.keys(favoriteFiles).find(key => favoriteFiles[key] === variant.value);
}

function favoriteKey(direction) {
  return 'sol-no-busao.7710.' + direction;
}

function readFavorite(direction) {
  if (!direction) return null;
  try {
    return JSON.parse(localStorage.getItem(favoriteKey(direction)));
  } catch {
    return null;
  }
}

function savedIndex(stop) {
  if (!stop || typeof stop.name !== 'string') return -1;
  if (route.stops[stop.index]?.[0] === stop.name) return Number(stop.index);
  return route.stops.findIndex(([name]) => name === stop.name);
}

function updateFavoriteAction() {
  const direction = favoriteDirection();
  element('favorite-edit').hidden = !direction || submit.disabled;
  if (!direction || submit.disabled) return;
  const saved = readFavorite(direction);
  const matches = savedIndex(saved?.from) === from.index && savedIndex(saved?.to) === to.index;
  const save = element('save-favorite');
  save.textContent = matches ? (direction === 'ida' ? 'Ida salva' : 'Volta salva') : 'Salvar ' + direction;
  save.disabled = matches;
}

function stopsChanged() {
  element('favorite-status').textContent = '';
  updateFavoriteAction();
  resetResult();
}

function selectDestination(current) {
  const first = from.index;
  const count = route.stops.length;
  const market = line.selectedOptions[0]?.text.startsWith('7710') &&
    route.stops.findIndex(([name], index) => index > first && /Mercado Novo/i.test(name));
  const fallback = market > first ? market : count - 1;
  const selected = current > first && current < count ? current : fallback;
  to.setStops(route.stops, first + 1, count, selected);
}

function lineCode() {
  return line.selectedOptions[0]?.text.split(' · ')[0] || '7710';
}

function readAvatar() {
  try {
    const saved = localStorage.getItem(avatarKey);
    if (Object.hasOwn(avatarNames, saved)) return saved;
  } catch {
    // The current page still supports choosing a character without browser storage.
  }
  return 'david';
}

function stopSceneAnimation() {
  if (sceneFrame === null) return;
  cancelAnimationFrame(sceneFrame);
  sceneFrame = null;
}

function paintScene(glance = 0) {
  if (activeScene) {
    const {segment, seat} = activeScene;
    drawInterior(artwork, segment.side, segment.phase, seat, avatar, glance, segment.minutes);
  } else {
    drawBoarding(artwork, lineCode(), avatar);
  }
}

function describeScene() {
  const name = avatarNames[avatar];
  const positions = {left: 'no assento à esquerda', right: 'no assento à direita', aisle: 'no corredor'};
  artwork.setAttribute('aria-label', activeScene
    ? 'Interior do ônibus em pixel art. ' + name + ' ' + positions[activeScene.seat] + '.'
    : name + ' embarcando no ônibus em pixel art.');
}

function updateAvatarOptions() {
  for (const button of avatarOptions) {
    button.setAttribute('aria-pressed', String(button.dataset.avatar === avatar));
  }
}

function showBoarding() {
  stopSceneAnimation();
  activeScene = null;
  const code = lineCode();
  paintScene();
  describeScene();
  artwork.dataset.route = code;
  element('scene-note').textContent = 'Embarque na linha ' + code;
}

function resetResult() {
  if (element('details').hidden) return;
  forecastController?.abort();
  tripMap.setTrip(null);
  element('details').hidden = true;
  element('trip-minutes').hidden = true;
  element('result-scope').hidden = true;
  element('result-advantage').hidden = true;
  element('weather').hidden = true;
  forecastHero.dataset.phase = 'day';
  timeline.open = false;
  element('result-title').textContent = 'Sol nas janelas';
  element('summary').textContent = 'Calcule sua viagem para ver o sol em cada lado.';
  element('result-direction').hidden = true;
  moveTimeActions(element('form-time-actions'));
  showBoarding();
}

async function loadRoute() {
  for (const select of busSelects) {
    select.nextElementSibling.textContent = select.selectedOptions[0]?.text ?? '';
  }
  setReady(false);
  element('favorite-status').textContent = '';
  updateFavoriteAction();
  resetResult();
  if (artwork.dataset.route !== lineCode()) showBoarding();
  element('error').textContent = '';
  const file = variant.value;
  for (const button of favorites) {
    button.setAttribute('aria-pressed', String(favoriteFiles[button.dataset.favoriteDirection] === file));
  }
  const request = ++routeRequest;
  try {
    if (!cache.has(file)) {
      const response = await fetch(file);
      if (!response.ok) throw new Error('trajeto indisponível');
      cache.set(file, await response.json());
    }
    if (request !== routeRequest) return;
    route = cache.get(file);
    const saved = readFavorite(favoriteDirection());
    const savedFrom = savedIndex(saved?.from);
    const first = savedFrom >= 0 && savedFrom < route.stops.length - 1 ? savedFrom : 0;
    from.setStops(route.stops, 0, route.stops.length - 1, first);
    selectDestination(savedIndex(saved?.to));
    setReady(true);
    updateFavoriteAction();
    return true;
  } catch {
    if (request === routeRequest) element('error').textContent = 'Não foi possível carregar o itinerário.';
  }
}

function showVariants(preferOutbound = false, file = null) {
  const items = catalog[network.value].lines[line.value].variants;
  const selectedLine = line.selectedOptions[0].text.split(' · ')[0];
  for (const button of lineShortcuts) {
    button.setAttribute('aria-pressed', String(button.dataset.lineShortcut === selectedLine));
  }
  options(variant, items.map(item => [
    item.file, item.label.replace(/^Sentido Belo Horizonte/u, 'Contagem → Belo Horizonte')
  ]));
  const preferred = items.find(item => item.file === file || (preferOutbound && /^RI\d*-/i.test(item.label)));
  if (preferred) variant.value = preferred.file;
  return loadRoute();
}

function loadLines() {
  options(line, catalog[network.value].lines.map((item, index) => [index, item.label]));
  return showVariants();
}

function configureShortcuts() {
  for (const button of [...lineShortcuts, ...favorites]) {
    const file = favoriteFiles[button.dataset.favoriteDirection];
    const prefix = (file ? '7710' : button.dataset.lineShortcut) + ' · ';
    const networkIndex = catalog.findIndex(entry => entry.lines.some(item => item.label.startsWith(prefix)));
    if (networkIndex < 0) continue;
    const {lines} = catalog[networkIndex];
    const index = lines.findIndex(item => item.label.startsWith(prefix));
    if (file && !lines[index].variants.some(item => item.file === file)) continue;
    button.disabled = false;
    button.addEventListener('click', async () => {
      network.value = networkIndex;
      options(line, lines.map((item, i) => [i, item.label]));
      line.value = index;
      const loaded = await showVariants(!file, file);
      if (loaded && !file) variant.focus();
    });
  }
}

async function start() {
  drawMark(element('brand-sun'));
  for (const button of avatarOptions) {
    const id = button.dataset.avatar;
    drawAvatarPortrait(button.querySelector('canvas'), id);
    button.addEventListener('click', () => {
      if (avatar === id) return;
      avatar = id;
      try {
        localStorage.setItem(avatarKey, id);
      } catch {
        // Keep the selection available for this page session.
      }
      stopSceneAnimation();
      paintScene();
      describeScene();
      updateAvatarOptions();
    });
  }
  updateAvatarOptions();
  showBoarding();
  setDeparture(new Date());
  try {
    const response = await fetch('catalog.json');
    if (!response.ok) throw new Error('catálogo indisponível');
    catalog = await response.json();
    options(network, catalog.map(({label}, i) => [i, label]));
    configureShortcuts();
    await loadLines();
  } catch {
    element('error').textContent = 'Não foi possível carregar as linhas disponíveis.';
  }
}

async function showWeather(departure, {elapsed, path, totals}) {
  forecastController?.abort();
  const controller = new AbortController();
  forecastController = controller;
  const weather = element('weather');
  const now = new Date();
  const end = new Date(+departure + elapsed * 60000);
  if (totals.dark >= elapsed - .01) {
    weather.hidden = true;
    return;
  }
  if (dateParts.format(departure) < dateParts.format(now) || end - now > 15 * 86400000) {
    weather.textContent = 'Previsão do tempo indisponível para essa data.';
    return;
  }
  weather.textContent = 'Consultando a previsão…';
  const bands = elapsed >= 20 ? 3 : 1;
  const points = Array.from({length: bands}, (_, index) => {
    const middle = elapsed * (index + .5) / bands;
    return path.find(item => item.minute >= middle)?.point ?? path.at(-1).point;
  });
  const params = new URLSearchParams({
    latitude: points.map(point => point[0].toFixed(3)).join(','),
    longitude: points.map(point => point[1].toFixed(3)).join(','),
    hourly: 'cloud_cover,direct_normal_irradiance', timeformat: 'unixtime', timezone: zone, forecast_days: '16'
  });
  try {
    const response = await fetch('https://api.open-meteo.com/v1/forecast?' + params, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8500)])
    });
    if (!response.ok) throw new Error('previsão indisponível');
    const data = await response.json();
    if (controller.signal.aborted) return;
    const forecasts = Array.isArray(data) ? data : [data];
    let weightedCloud = 0, measuredCloud = 0, weightedSun = 0, measuredSun = 0;
    for (const [band, {hourly}] of forecasts.entries()) {
      const from = +departure + (end - departure) * band / bands;
      const to = +departure + (end - departure) * (band + 1) / bands;
      const overlap = start => Math.max(0, Math.min(to, start + 3600000) - Math.max(from, start));
      for (const [index, timestamp] of hourly.time.entries()) {
        const time = timestamp * 1000;
        const cover = hourly.cloud_cover[index];
        const sun = hourly.direct_normal_irradiance[index];
        if (Number.isFinite(cover)) {
          weightedCloud += cover * overlap(time);
          measuredCloud += overlap(time);
        }
        // Radiation is the average of the hour preceding the API timestamp.
        if (Number.isFinite(sun)) {
          weightedSun += sun * overlap(time - 3600000);
          measuredSun += overlap(time - 3600000);
        }
      }
    }
    if (measuredSun >= (end - departure) * .9 && weightedSun / measuredSun < 100) {
      weather.textContent = 'Previsão · Pouco sol direto';
    } else if (measuredCloud) {
      const cover = Math.round(weightedCloud / measuredCloud);
      const label = cover >= 75 ? 'Céu nublado' : cover >= 30 ? 'Parcialmente nublado' : 'Poucas nuvens';
      weather.textContent = 'Previsão · ' + label;
    } else {
      throw new Error('dados ausentes');
    }
  } catch {
    if (!controller.signal.aborted) weather.textContent = 'Previsão do tempo indisponível nesta consulta.';
  }
}

function scrollTo(elementToShow) {
  elementToShow.scrollIntoView({block: 'start', behavior: reducedMotion.matches ? 'instant' : 'smooth'});
}

function animateLightReaction(waitForScroll) {
  let started;
  let requested;
  let previousFrame = -1;
  const glances = [1, 2, 2, 1, 0];
  const frame = now => {
    requested ??= now;
    if (started === undefined && waitForScroll && now - requested < 450) {
      const {top, height} = artwork.getBoundingClientRect();
      if (top < 0 || top + height * .7 > window.innerHeight) {
        sceneFrame = requestAnimationFrame(frame);
        return;
      }
    }
    started ??= now;
    const index = Math.floor((now - started) / 85);
    if (index >= glances.length || reducedMotion.matches) {
      sceneFrame = null;
      paintScene();
      return;
    }
    if (index !== previousFrame) {
      paintScene(glances[index]);
      previousFrame = index;
    }
    sceneFrame = requestAnimationFrame(frame);
  };
  sceneFrame = requestAnimationFrame(frame);
}

function showActiveTime() {
  const selected = segmentList.querySelector('[aria-pressed="true"]');
  if (!timeline.open || !selected) return;
  const rail = segmentList.getBoundingClientRect();
  const tile = selected.getBoundingClientRect();
  if (tile.left < rail.left) segmentList.scrollLeft += tile.left - rail.left - 4;
  else if (tile.right > rail.right) segmentList.scrollLeft += tile.right - rail.right + 4;
}

function showSegments(departure, rows, seat) {
  let selected = 0;
  stopSceneAnimation();
  const dateAt = minute => new Date(+departure + Math.round(minute * 60) * 1000);
  const interval = segment => {
    const start = dateAt(segment.start);
    const end = dateAt(segment.end);
    const format = clock.format(start) === clock.format(end) ? clockWithSeconds : clock;
    return format.format(start) + '–' + format.format(end);
  };
  const description = segment => segmentLabels[segment.side] + (segment.predominant ? ' na maior parte' : '');
  const select = (index, scroll) => {
    const segment = rows[index];
    if (!segment) return;
    const changed = index !== selected;
    const old = segmentList.children[selected].firstElementChild;
    old.setAttribute('aria-pressed', 'false');
    old.tabIndex = -1;
    selected = index;
    const current = segmentList.children[selected].firstElementChild;
    current.setAttribute('aria-pressed', 'true');
    current.tabIndex = 0;
    previousSegment.disabled = selected === 0;
    nextSegment.disabled = selected === rows.length - 1;
    forecastHero.dataset.phase = segment.phase;
    if (changed) stopSceneAnimation();
    activeScene = {segment, seat};
    if (sceneFrame === null) paintScene();
    describeScene();
    const label = interval(segment) + ' · ' + description(segment);
    element('scene-note').textContent = label;
    tripMap.setSegment({...segment, label});
    const scene = element('scene');
    const rect = scene.getBoundingClientRect();
    const revealScene = scroll && (rect.top < 0 || rect.bottom > window.innerHeight);
    if (revealScene) scrollTo(scene);
    if (changed && (segment.side === 'left' || segment.side === 'right' || segment.side === 'mixed') &&
        !reducedMotion.matches) animateLightReaction(revealScene);
    showActiveTime();
  };
  segmentList.replaceChildren(...rows.map((segment, index) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    const time = document.createElement('time');
    const label = document.createElement('span');
    time.textContent = clock.format(dateAt(segment.start));
    const lowLight = segment.side === 'dark' && lowLightLabels[segment.phase];
    label.textContent = lowLight || railLabels[segment.side];
    button.type = 'button';
    button.dataset.side = segment.side;
    button.tabIndex = -1;
    button.setAttribute('aria-label', interval(segment) + ' · ' + description(segment) +
      (lowLight ? ' · ' + lowLight : ''));
    button.setAttribute('aria-pressed', 'false');
    button.append(time, label);
    button.addEventListener('click', event => select(index, event.detail > 0));
    item.append(button);
    return item;
  }));
  segmentList.scrollLeft = 0;
  segmentList.onkeydown = event => {
    const destinations = {ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: rows.length - 1};
    const index = destinations[event.key];
    if (!Number.isInteger(index) || !rows[index]) return;
    event.preventDefault();
    select(index, false);
    segmentList.children[index].firstElementChild.focus({preventScroll: true});
  };
  previousSegment.onclick = event => select(selected - 1, event.detail > 0);
  nextSegment.onclick = event => select(selected + 1, event.detail > 0);
  select(0, false);
  timeline.open = false;
}

function render(departure, result, timing, first, last, reveal) {
  const {totals, segments, elapsed, path} = result;
  const noSide = totals.left + totals.right < .01;
  const difference = totals.right - totals.left;
  const minuteDifference = Math.abs(Math.round(totals.right) - Math.round(totals.left));
  const partial = totals.unknown > .01;
  const stable = Math.abs(difference) - totals.unknown > 3 && [.85, 1.15].every(scale => {
    const {totals: scenario} = estimate(route, first, last, departure, {...timing, scale});
    const scenarioDifference = scenario.right - scenario.left;
    return Math.sign(scenarioDifference) === Math.sign(difference) && Math.abs(scenarioDifference) - scenario.unknown > 3;
  });
  const seat = stable ? (difference > 0 ? 'left' : 'right') : 'aisle';
  let title = 'Quase o mesmo sol';
  if (partial && !stable) title = 'Sem vantagem clara';
  else if (noSide) title = 'Sem sol lateral estimado';
  else if (seat !== 'aisle') title = 'Sente à ' + (seat === 'left' ? 'esquerda' : 'direita');
  else if (Math.abs(difference) > 3) title = 'Sem vantagem clara';
  element('result-title').textContent = title;
  const advantage = element('result-advantage');
  advantage.hidden = !partial && (noSide || minuteDifference === 0);
  advantage.textContent = partial && !stable ? 'Falta traçado em parte da viagem'
    : stable ? minuteDifference + ' min a menos de sol estimado'
      : Math.abs(difference) > 3 ? 'A vantagem depende da duração da viagem'
        : minuteDifference + ' min de diferença';
  const end = new Date(+departure + elapsed * 60000);
  const range = clock.format(departure) + '–' + clock.format(end);
  const favorite = favoriteDirection();
  const tripName = line.selectedOptions[0].text;
  const direction = variant.selectedOptions[0].text;
  const fullTrip = first === 0 && last === route.stops.length - 1;
  const resultDirection = element('result-direction');
  const shortDirection = favorite === 'ida' ? 'Sapucaias a Mercado Novo' : 'Mercado Novo a Sapucaias';
  resultDirection.textContent = favorite
    ? '7710 ' + (favorite === 'ida' ? 'Ida' : 'Volta') + ' · ' + (fullTrip ? shortDirection : direction.split(' · ')[0])
    : tripName + ' · ' + direction.split(' · ')[0];
  const timingLabel = result.timingEstimated && !timing.noService ? 'Tempo estimado' : timing.label;
  element('summary').textContent = range + ' · ' + timingLabel;
  resultDirection.hidden = false;
  element('result-scope').textContent = partial ? 'Sol nos trechos conhecidos' : 'Sol com céu aberto';
  element('result-scope').hidden = false;
  element('trip-minutes').hidden = false;
  element('weather').hidden = false;
  for (const side of ['left', 'right']) {
    element(side).textContent = partial && noSide ? '—' : Math.round(totals[side]) + ' min de sol';
  }
  tripMap.setTrip({
    path,
    approximate: route.note?.includes('OpenStreetMap'),
    partial,
    boarding: {name: route.stops[first][0], point: route.stopPoints?.[first] ?? route.shape[route.stops[first][1]]},
    arrival: {name: route.stops[last][0], point: route.stopPoints?.[last] ?? route.shape[route.stops[last][1]]}
  });
  showSegments(departure, sceneIntervals(segments, elapsed), seat);
  const method = element('method');
  const source = document.createElement('a');
  source.textContent = route.sourceName || catalog[network.value].sourceName;
  source.href = route.source || catalog[network.value].source;
  method.replaceChildren('Minutos de exposição possível com céu aberto. Horários aproximados. Fonte do itinerário: ', source, '.');
  if (route.note?.includes('OpenStreetMap')) {
    const credit = document.createElement('a');
    credit.textContent = '© OpenStreetMap contributors';
    credit.href = 'https://www.openstreetmap.org/copyright';
    method.append(' Traçado aproximado entre as paradas com OSRM e dados ', credit, '.');
    if (route.timingNote) method.append(' ' + route.timingNote);
  } else if (route.note) method.append(' ' + route.note);
  if (route.timingSource) {
    const timetable = document.createElement('a');
    timetable.href = route.timingSource;
    timetable.textContent = 'Tabela de referência';
    method.append(' ', timetable, '.');
  }
  element('details').hidden = false;
  moveTimeActions(element('result-time-actions'));
  if (reveal && matchMedia('(max-width: 43rem)').matches) {
    element('result-title').focus({preventScroll: true});
    scrollTo(forecastHero);
  }
}

function setDeparture(value) {
  const parts = Object.fromEntries(dateParts.formatToParts(value).map(part => [part.type, part.value]));
  date.value = parts.year + '-' + parts.month + '-' + parts.day;
  time.value = clock.format(value);
}

function readDeparture() {
  return new Date(date.value + 'T' + time.value + ':00-03:00');
}

function calculate(departure, reveal) {
  if (submit.disabled || !Number.isFinite(+departure)) return;
  const first = from.index, last = to.index;
  const timing = selectTiming(route, date.value, time.value, first);
  const result = estimate(route, first, last, departure, timing);
  if (!result.elapsed) {
    element('error').textContent = 'Não há caminho suficiente entre essas paradas.';
    return;
  }
  element('error').textContent = '';
  render(departure, result, timing, first, last, reveal);
  showWeather(departure, result);
}

function shiftDeparture(value) {
  if (submit.disabled || !Number.isFinite(+value)) return;
  const reveal = element('details').hidden;
  setDeparture(value);
  calculate(readDeparture(), reveal);
}

network.addEventListener('change', loadLines);
line.addEventListener('change', () => showVariants());
variant.addEventListener('change', loadRoute);
timeline.addEventListener('toggle', showActiveTime);
for (const input of [date, time]) input.addEventListener('change', resetResult);
element('save-favorite').addEventListener('click', () => {
  const direction = favoriteDirection();
  if (!direction || submit.disabled) return;
  const stop = index => ({index, name: route.stops[index][0]});
  const status = element('favorite-status');
  try {
    localStorage.setItem(favoriteKey(direction), JSON.stringify({from: stop(from.index), to: stop(to.index)}));
    status.textContent = 'Neste navegador.';
    updateFavoriteAction();
  } catch {
    status.textContent = 'O navegador não permitiu salvar.';
  }
});
nowButton.addEventListener('click', () => shiftDeparture(new Date()));
laterButton.addEventListener('click', () => {
  if (element('trip').reportValidity()) shiftDeparture(new Date(+readDeparture() + 15 * 60000));
});
element('trip').addEventListener('submit', event => {
  event.preventDefault();
  calculate(readDeparture(), true);
});

start();
