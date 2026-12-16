import {pathBetween} from './solar.mjs';

const tilesUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const credit = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
let loadingLeaflet;

function loadLeaflet() {
  if (!loadingLeaflet) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = new URL('./vendor/leaflet/leaflet.css', import.meta.url).href;
    const script = document.createElement('script');
    script.src = new URL('./vendor/leaflet/leaflet.js', import.meta.url).href;
    loadingLeaflet = Promise.all([css, script].map(asset => new Promise((resolve, reject) => {
      asset.addEventListener('load', resolve, {once: true});
      asset.addEventListener('error', reject, {once: true});
      document.head.append(asset);
    }))).then(() => window.L).catch(error => {
      css.remove();
      script.remove();
      loadingLeaflet = undefined;
      throw error;
    });
  }
  return loadingLeaflet;
}

export function createTripMap({panel, container, status, caption, note}) {
  let map, L, layers, routePath, segmentPath, outline, activeMarker, stops, displayed;
  let trip, selected;

  function drawSelection(pan) {
    if (!map || !panel.open || !trip || displayed !== trip || !selected) return;
    const parts = pathBetween(trip.path, selected.start, selected.end);
    outline.setLatLngs(parts);
    segmentPath.setLatLngs(parts);
    caption.textContent = selected.label;
    if (!parts.length) {
      layers.removeLayer(activeMarker);
      return;
    }
    const points = parts[Math.floor(parts.length / 2)];
    const middle = points[Math.floor(points.length / 2)];
    activeMarker.setLatLng(middle).addTo(layers);
    stops.eachLayer(marker => marker.bringToFront());
    if (pan) map.panInside(middle, {padding: [24, 24], animate: false});
  }

  function createMap() {
    map = L.map(container, {scrollWheelZoom: false, zoomControl: false});
    map.attributionControl.setPrefix(false);
    L.control.zoom({zoomInTitle: 'Aumentar zoom', zoomOutTitle: 'Diminuir zoom'}).addTo(map);
    const tiles = L.tileLayer(tilesUrl, {maxZoom: 19, attribution: credit, referrerPolicy: 'strict-origin-when-cross-origin'});
    let loadedTiles = false;
    tiles.on('loading', () => { loadedTiles = false; });
    tiles.on('tileload', () => {
      loadedTiles = true;
      status.textContent = '';
    });
    tiles.on('load', () => {
      if (!loadedTiles) status.textContent = 'O fundo do mapa está indisponível. O trajeto ainda aparece.';
    });
    tiles.addTo(map);
    layers = L.layerGroup().addTo(map);
    routePath = L.polyline([], {color: '#6cecf4', weight: 5, interactive: false}).addTo(layers);
    outline = L.polyline([], {color: '#27304a', weight: 10, interactive: false}).addTo(layers);
    segmentPath = L.polyline([], {color: '#ffd263', weight: 6, interactive: false}).addTo(layers);
    activeMarker = L.circleMarker([0, 0], {color: '#27304a', weight: 2, fillColor: '#ffd263',
      fillOpacity: 1, radius: 5, interactive: false});
    stops = L.layerGroup().addTo(layers);
  }

  function drawTrip() {
    displayed = trip;
    routePath.setLatLngs(pathBetween(trip.path));
    stops.clearLayers();
    for (const [key, title, color] of [['boarding', 'Embarque', '#6de5ba'], ['arrival', 'Desembarque', '#ff90be']]) {
      const stop = trip[key];
      const label = document.createElement('span');
      label.textContent = title + ' · ' + stop.name;
      L.circleMarker(stop.point, {color: '#fff', weight: 2, fillColor: color, fillOpacity: 1, radius: 7})
        .bindTooltip(label).addTo(stops);
    }
    note.hidden = !trip.approximate && !trip.partial;
    note.textContent = trip.partial
      ? 'O mapa destaca as partes com traçado conhecido.'
      : 'Traçado aproximado entre as paradas.';
    const bounds = routePath.getBounds().extend(trip.boarding.point).extend(trip.arrival.point);
    map.fitBounds(bounds, {padding: [27, 27], maxZoom: 16, animate: false});
  }

  panel.addEventListener('toggle', async () => {
    if (!panel.open || !trip) return;
    try {
      if (!map) {
        status.textContent = 'Carregando mapa…';
        L = await loadLeaflet();
        if (!panel.open || !trip) return;
        if (!map) createMap();
        status.textContent = '';
      }
      map.invalidateSize({pan: false});
      if (displayed !== trip) drawTrip();
      drawSelection(false);
    } catch {
      status.textContent = 'Não foi possível abrir o mapa. Feche e abra para tentar de novo.';
    }
  });

  return {
    setTrip(value) {
      trip = value;
      selected = undefined;
      caption.textContent = '';
      status.textContent = '';
      panel.open = false;
    },
    setSegment(value) {
      selected = value;
      drawSelection(true);
    }
  };
}
