/**
 * Radar de Ruta en Vivo 100% Gratuito (OpenStreetMap Overpass API + Alertas Colaborativas de Flota)
 * Detecta a lo largo del trazado real de la ruta:
 * - ⛽ Bencineras / Estaciones de servicio (Copec, Shell, Petrobras/Aramco, etc.)
 * - 🛏️ Zonas de descanso y áreas de servicio carretero
 * - 🚻 Baños públicos y estaciones con servicios higiénicos
 * - 🍔 Comida, cafeterías y restaurantes en ruta (Pronto, Upa, restaurantes de carretera)
 * - 🚔 Comisarías, Tenencias y Retenes de Carabineros fijos
 * - 📋 Plazas de pesaje MOP, controles viales y radares/cámaras de velocidad registrados
 * - 🚨 Reportes en tiempo real de la flota (Carabineros móviles, fiscalizadores MTT, accidentes, congestión)
 */

import { calculateHaversineDistanceKm } from './routingService';

const FLEET_ALERTS_KEY = 'vehiculospro_live_route_alerts_v1';
const ALERT_TTL_MS = 2 * 60 * 60 * 1000; // 2 horas de vigencia para alertas en ruta

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
];

// Caché en memoria (15 min) para evitar consultas repetidas y ser respetuoso con Overpass gratuito
const poiMemoryCache = new Map();

export const RADAR_CATEGORIES = {
  FUEL: { id: 'FUEL', label: 'Bencineras', icon: '⛽', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.16)' },
  REST: { id: 'REST', label: 'Zonas de Descanso', icon: '🛏️', color: '#10b981', bg: 'rgba(16, 185, 129, 0.16)' },
  BATHROOM: { id: 'BATHROOM', label: 'Baños', icon: '🚻', color: '#06b6d4', bg: 'rgba(6, 182, 212, 0.16)' },
  FOOD: { id: 'FOOD', label: 'Comida', icon: '🍔', color: '#fb923c', bg: 'rgba(251, 146, 60, 0.16)' },
  POLICE: { id: 'POLICE', label: 'Carabineros', icon: '🚔', color: '#22c55e', bg: 'rgba(34, 197, 94, 0.18)' },
  FISCAL: { id: 'FISCAL', label: 'Fiscalización / Radar', icon: '📋', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.16)' },
  ALERT: { id: 'ALERT', label: 'Alertas Flota', icon: '🚨', color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.2)' }
};

export const FLEET_ALERT_TYPES = [
  { id: 'CARABINEROS', label: '🚔 Control Carabineros', category: 'POLICE', defaultNote: 'Control policial / Carabineros en ruta' },
  { id: 'FISCALIZADOR', label: '📋 Fiscalizador MTT / Pesaje', category: 'FISCAL', defaultNote: 'Control de fiscalización transporte / documentación' },
  { id: 'ACCIDENTE', label: '⚠️ Accidente / Congestión', category: 'ALERT', defaultNote: 'Tránsito lento o accidente reportado' },
  { id: 'DESCANSO_CERRADO', label: '⛽ Bencinera / Área cerrada', category: 'ALERT', defaultNote: 'Estación sin combustible o área de descanso cerrada' }
];

// Proyección de un punto sobre la polilínea para obtener distancia al camino (m) y km de avance
const projectPointOnPolyline = (lat, lng, coordinates) => {
  if (!coordinates || coordinates.length < 2) {
    return { distanceFromRouteM: Infinity, kmAlongRoute: 0 };
  }

  // Muestreo rápido para no iterar miles de puntos por cada POI
  const stride = Math.max(1, Math.floor(coordinates.length / 120));
  const sampled = [];
  for (let i = 0; i < coordinates.length; i += stride) {
    sampled.push(coordinates[i]);
  }
  if (sampled[sampled.length - 1] !== coordinates[coordinates.length - 1]) {
    sampled.push(coordinates[coordinates.length - 1]);
  }

  let cumulativeKm = 0;
  let bestDistM = Infinity;
  let bestKmAlong = 0;

  for (let i = 0; i < sampled.length - 1; i++) {
    const [aLat, aLng] = sampled[i];
    const [bLat, bLng] = sampled[i + 1];
    const segLenKm = calculateHaversineDistanceKm(aLat, aLng, bLat, bLng);

    const cosLat = Math.cos((lat * Math.PI) / 180);
    const mPerDegLat = 111320;
    const mPerDegLng = 111320 * cosLat;

    const px = lng * mPerDegLng;
    const py = lat * mPerDegLat;
    const ax = aLng * mPerDegLng;
    const ay = aLat * mPerDegLat;
    const bx = bLng * mPerDegLng;
    const by = bLat * mPerDegLat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;

    const distM = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    if (distM < bestDistM) {
      bestDistM = distM;
      bestKmAlong = cumulativeKm + segLenKm * t;
    }

    cumulativeKm += segLenKm;
  }

  return {
    distanceFromRouteM: Math.round(bestDistM),
    kmAlongRoute: Number(bestKmAlong.toFixed(1))
  };
};

// Muestrea N puntos espaciados de forma uniforme sobre la polilínea para construir la consulta Overpass
const sampleRouteWaypoints = (coordinates, maxPoints = 18) => {
  if (!coordinates || coordinates.length === 0) return [];
  if (coordinates.length <= maxPoints) return coordinates;
  const result = [];
  const step = (coordinates.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    result.push(coordinates[Math.round(i * step)]);
  }
  return result;
};

// Clasifica un nodo/way de OpenStreetMap en nuestras categorías
const classifyOsmElement = (el) => {
  const tags = el.tags || {};
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (lat === undefined || lng === undefined) return null;

  const name = tags.name || tags.brand || tags.operator || '';
  const amenity = tags.amenity || '';
  const highway = tags.highway || '';
  const barrier = tags.barrier || '';

  if (amenity === 'police') {
    return {
      category: 'POLICE',
      name: name || 'Carabineros de Chile (Unidad en ruta)',
      subtitle: tags['addr:street'] || 'Comisaría / Tenencia / Retén',
      hasBathrooms: false,
      lat,
      lng
    };
  }

  if (highway === 'speed_camera' || amenity === 'weighbridge' || barrier === 'border_control' || tags.enforcement) {
    const label = amenity === 'weighbridge'
      ? (name || 'Plaza de Pesaje / Control MOP')
      : (highway === 'speed_camera' ? (name || 'Cámara / Radar de Velocidad') : (name || 'Control Vial / Fiscalización'));
    return {
      category: 'FISCAL',
      name: label,
      subtitle: tags.maxspeed ? `Límite: ${tags.maxspeed} km/h` : 'Punto fijo de control vial',
      hasBathrooms: false,
      lat,
      lng
    };
  }

  if (highway === 'rest_area' || highway === 'services' || tags.tourism === 'picnic_site') {
    return {
      category: 'REST',
      name: name || (highway === 'services' ? 'Área de Servicio Carretero' : 'Zona de Descanso en Ruta'),
      subtitle: tags.toilets === 'yes' ? 'Estacionamiento + Baños disponibles' : 'Área habilitada para detención y descanso',
      hasBathrooms: tags.toilets === 'yes' || highway === 'services',
      lat,
      lng
    };
  }

  if (amenity === 'fuel') {
    const brand = tags.brand || tags.operator || '';
    const displayName = name || (brand ? `Bencinera ${brand}` : 'Estación de Servicio');
    const isMajorChain = /(copec|shell|petrobras|aramco|terpel|pronto|upa)/i.test(`${displayName} ${brand}`);
    return {
      category: 'FUEL',
      name: displayName,
      subtitle: isMajorChain ? 'Combustible · Baños y Tienda (Pronto/Upa)' : (tags['addr:street'] || 'Estación de combustible'),
      hasBathrooms: isMajorChain || tags.toilets === 'yes',
      hasFood: /(pronto|upa|spacio|copec|shell)/i.test(`${displayName} ${brand}`),
      lat,
      lng
    };
  }

  if (amenity === 'toilets') {
    return {
      category: 'BATHROOM',
      name: name || 'Baños Públicos en Ruta',
      subtitle: tags.fee === 'no' ? 'Acceso gratuito' : (tags.fee === 'yes' ? 'Baño pagado' : 'Servicios higiénicos'),
      hasBathrooms: true,
      lat,
      lng
    };
  }

  if (amenity === 'fast_food' || amenity === 'restaurant' || amenity === 'cafe') {
    const typeLbl = amenity === 'cafe' ? 'Cafetería' : (amenity === 'fast_food' ? 'Comida Rápida / Al Paso' : 'Restaurante');
    return {
      category: 'FOOD',
      name: name || typeLbl,
      subtitle: tags.cuisine ? `${typeLbl} · ${tags.cuisine}` : typeLbl,
      hasBathrooms: false,
      lat,
      lng
    };
  }

  return null;
};

// ============================================================================
// ALERTAS COLABORATIVAS DE FLOTA EN TIEMPO REAL (LOCAL / 0 COSTO DE NUBE)
// ============================================================================
export const getActiveFleetAlerts = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(FLEET_ALERTS_KEY) || '[]');
    const now = Date.now();
    const active = raw.filter((a) => (now - a.createdAt) < ALERT_TTL_MS);
    if (active.length !== raw.length) {
      localStorage.setItem(FLEET_ALERTS_KEY, JSON.stringify(active));
    }
    return active;
  } catch {
    return [];
  }
};

export const reportFleetAlert = ({ typeId, note, lat, lng, reporterName = 'Conductor' }) => {
  const typeObj = FLEET_ALERT_TYPES.find((t) => t.id === typeId) || FLEET_ALERT_TYPES[0];
  const newAlert = {
    id: `fleet_alert_${Date.now()}`,
    typeId: typeObj.id,
    category: typeObj.category,
    name: typeObj.label,
    subtitle: (note && note.trim()) ? note.trim() : typeObj.defaultNote,
    reporterName,
    lat,
    lng,
    createdAt: Date.now(),
    isLiveFleetAlert: true
  };
  const current = getActiveFleetAlerts();
  const updated = [newAlert, ...current].slice(0, 40);
  localStorage.setItem(FLEET_ALERTS_KEY, JSON.stringify(updated));
  return newAlert;
};

export const dismissFleetAlert = (alertId) => {
  const current = getActiveFleetAlerts().filter((a) => a.id !== alertId);
  localStorage.setItem(FLEET_ALERTS_KEY, JSON.stringify(current));
  return current;
};

export const buildWazeNavigationUrl = (destCoords) => {
  if (!destCoords || destCoords.length < 2) return 'https://www.waze.com/live-map';
  return `https://waze.com/ul?ll=${destCoords[0]},${destCoords[1]}&navigate=yes`;
};

// ============================================================================
// CONSULTA PRINCIPAL OVERPASS OSM + FUSIÓN CON ALERTAS ACTIVAS DE FLOTA
// ============================================================================
export const fetchRoutePoisAndAlerts = async (coordinates = [], routeDistanceKm = 0) => {
  if (!coordinates || coordinates.length < 2) {
    return { items: [], counts: {}, source: 'Sin trazado', error: null };
  }

  const start = coordinates[0];
  const end = coordinates[coordinates.length - 1];
  const cacheKey = `${start[0].toFixed(3)},${start[1].toFixed(3)}->${end[0].toFixed(3)},${end[1].toFixed(3)}:${coordinates.length}`;

  let osmItems = null;
  const cached = poiMemoryCache.get(cacheKey);
  if (cached && (Date.now() - cached.fetchedAt) < 15 * 60 * 1000) {
    osmItems = cached.items;
  }

  let fetchError = null;

  if (!osmItems) {
    // Muestreo ligero sobre la ruta real para consulta Overpass súper rápida (< 2s)
    const isLongHighway = routeDistanceKm >= 35;
    const maxWaypoints = isLongHighway ? 18 : 12;
    const aroundMeters = isLongHighway ? 950 : 450;
    const maxOffRouteM = isLongHighway ? 1100 : 450;

    const waypoints = sampleRouteWaypoints(coordinates, maxWaypoints);
    const polyCoordsStr = waypoints.map(([lat, lng]) => `${lat.toFixed(4)},${lng.toFixed(4)}`).join(',');

    const overpassQuery = `
      [out:json][timeout:12];
      (
        node["amenity"="fuel"](around:${aroundMeters},${polyCoordsStr});
        way["amenity"="fuel"](around:${aroundMeters},${polyCoordsStr});
        node["highway"~"rest_area|services"](around:${aroundMeters},${polyCoordsStr});
        way["highway"~"rest_area|services"](around:${aroundMeters},${polyCoordsStr});
        node["amenity"="police"](around:${aroundMeters},${polyCoordsStr});
        way["amenity"="police"](around:${aroundMeters},${polyCoordsStr});
        node["highway"="speed_camera"](around:${aroundMeters},${polyCoordsStr});
        node["amenity"="weighbridge"](around:${aroundMeters},${polyCoordsStr});
        node["amenity"="toilets"](around:${aroundMeters},${polyCoordsStr});
        node["amenity"~"fast_food|restaurant|cafe"](around:${Math.round(aroundMeters * 0.55)},${polyCoordsStr});
      );
      out center 120;
    `;

    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: `data=${encodeURIComponent(overpassQuery)}`
        });
        if (!res.ok) continue;
        const json = await res.json();
        const elements = Array.isArray(json?.elements) ? json.elements : [];

        const classified = [];
        const seenNames = new Set();

        for (const el of elements) {
          const item = classifyOsmElement(el);
          if (!item) continue;

          const proj = projectPointOnPolyline(item.lat, item.lng, coordinates);
          if (proj.distanceFromRouteM > maxOffRouteM) continue;

          // Evitar duplicados muy cercanos con mismo nombre/categoría
          const dedupKey = `${item.category}:${item.name.toLowerCase().slice(0, 18)}:${Math.round(proj.kmAlongRoute)}`;
          if (seenNames.has(dedupKey)) continue;
          seenNames.add(dedupKey);

          classified.push({
            id: `osm_${el.type}_${el.id}`,
            ...item,
            kmAlongRoute: proj.kmAlongRoute,
            distanceFromRouteM: proj.distanceFromRouteM,
            isLiveFleetAlert: false
          });
        }

        // Balancear categorías para que restaurantes urbanos no opaquen bencineras/policía/descanso
        const caps = { FUEL: 18, REST: 12, BATHROOM: 12, POLICE: 12, FISCAL: 12, FOOD: 14 };
        const byCat = { FUEL: [], REST: [], BATHROOM: [], POLICE: [], FISCAL: [], FOOD: [] };
        for (const c of classified) {
          if (byCat[c.category]) byCat[c.category].push(c);
        }

        const balanced = [];
        Object.entries(byCat).forEach(([cat, arr]) => {
          arr.sort((a, b) => a.kmAlongRoute - b.kmAlongRoute);
          // Si hay más que el tope, distribuir a lo largo de la ruta
          const cap = caps[cat] || 12;
          if (arr.length <= cap) {
            balanced.push(...arr);
          } else {
            const step = arr.length / cap;
            for (let i = 0; i < cap; i++) {
              balanced.push(arr[Math.floor(i * step)]);
            }
          }
        });

        osmItems = balanced;
        poiMemoryCache.set(cacheKey, { fetchedAt: Date.now(), items: osmItems });
        break;
      } catch (err) {
        fetchError = err?.message || 'Sin conexión con OpenStreetMap Overpass';
      }
    }
  }

  // Combinar con alertas colaborativas activas de la flota dentro de 2.5 km de la ruta
  const fleetAlerts = getActiveFleetAlerts()
    .map((alert) => {
      const proj = projectPointOnPolyline(alert.lat, alert.lng, coordinates);
      return {
        ...alert,
        kmAlongRoute: proj.kmAlongRoute,
        distanceFromRouteM: proj.distanceFromRouteM
      };
    })
    .filter((a) => a.distanceFromRouteM <= 2500);

  const combined = [...fleetAlerts, ...(osmItems || [])].sort((a, b) => a.kmAlongRoute - b.kmAlongRoute);

  // Contar por categoría (incluyendo estaciones de servicio grandes en el conteo de baños y comida si aplica)
  const counts = {
    ALL: combined.length,
    FUEL: combined.filter((i) => i.category === 'FUEL').length,
    REST: combined.filter((i) => i.category === 'REST').length,
    BATHROOM: combined.filter((i) => i.category === 'BATHROOM' || i.hasBathrooms).length,
    FOOD: combined.filter((i) => i.category === 'FOOD' || i.hasFood).length,
    POLICE: combined.filter((i) => i.category === 'POLICE').length,
    FISCAL: combined.filter((i) => i.category === 'FISCAL').length,
    ALERT: fleetAlerts.length
  };

  return {
    items: combined,
    fleetAlerts,
    counts,
    source: osmItems ? 'OpenStreetMap Overpass API (En Vivo · Gratis) + Red Flota' : 'Red Flota Local',
    error: !osmItems ? (fetchError || 'Overpass ocupado temporalmente, reintenta en unos segundos.') : null
  };
};
