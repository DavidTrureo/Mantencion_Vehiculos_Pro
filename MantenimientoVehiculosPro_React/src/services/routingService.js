/**
 * Servicio de Geocodificación y Ruteo GPS en tiempo real para Chile
 * Utiliza OpenStreetMap Nominatim y OSRM (Open Source Routing Machine)
 */

export const CHILE_PRESET_LOCATIONS = [
  { id: 'casa_matriz', name: '🏢 Casa Matriz (Santiago Centro - Alameda 1302)', address: 'Alameda 1302, Santiago, Chile', lat: -33.4445, lng: -70.6550 },
  { id: 'bodega_renca', name: '🏭 Bodega Central Renca (Av. Las Esteras 2501)', address: 'Av Las Esteras 2501, Renca, Chile', lat: -33.3650, lng: -70.7350 },
  { id: 'cd_pudahuel', name: '📦 Centro Logístico Enea (Pudahuel)', address: 'Av Americo Vespucio 1001, Pudahuel, Chile', lat: -33.4280, lng: -70.7820 },
  { id: 'san_bernardo', name: '🚛 Terminal Sur San Bernardo (Nos)', address: 'Panamericana Sur km 23, San Bernardo, Chile', lat: -33.6050, lng: -70.7150 },
  { id: 'providencia', name: '🏙️ Sucursal Providencia (Av. Providencia 1234)', address: 'Av Providencia 1234, Providencia, Chile', lat: -33.4290, lng: -70.6211 },
  { id: 'las_condes', name: '🏢 Torre Apoquindo (Las Condes)', address: 'Av Apoquindo 4500, Las Condes, Chile', lat: -33.4140, lng: -70.5820 }
];

/**
 * Fórmula de Haversine para distancia en línea recta en km
 */
export const calculateHaversineDistanceKm = (lat1, lon1, lat2, lon2) => {
  const R = 6371; // Radio de la Tierra en km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

/**
 * Geocodifica una dirección en Chile (Calle, Número, Comuna) mediante Nominatim OSM
 */
export const geocodeAddress = async (addressQuery) => {
  if (!addressQuery || !addressQuery.trim()) {
    throw new Error('Debe ingresar una dirección.');
  }

  // Si ya es un preset de ubicación
  const preset = CHILE_PRESET_LOCATIONS.find(p => 
    p.name.toLowerCase().includes(addressQuery.toLowerCase()) || 
    addressQuery.toLowerCase().includes(p.id)
  );
  if (preset) {
    return {
      lat: preset.lat,
      lng: preset.lng,
      displayName: preset.name
    };
  }

  // Asegurar contexto chileno si no lo tiene
  let query = addressQuery.trim();
  if (!query.toLowerCase().includes('chile')) {
    query = `${query}, Chile`;
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&countrycodes=cl&limit=1`;
    const res = await fetch(url, {
      headers: {
        'Accept': 'application/json'
      }
    });

    if (!res.ok) {
      throw new Error(`Error en servidor de geocodificación (${res.status})`);
    }

    const data = await res.json();
    if (data && data.length > 0) {
      return {
        lat: parseFloat(data[0].lat),
        lng: parseFloat(data[0].lon),
        displayName: data[0].display_name
      };
    } else {
      // Intento secundario más amplio si no encontró con número exacto
      const queryParts = query.split(',');
      if (queryParts.length > 1) {
        const fallbackQuery = `${queryParts[queryParts.length - 2].trim()}, Chile`;
        const resFallback = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(fallbackQuery)}&countrycodes=cl&limit=1`);
        const dataFallback = await resFallback.json();
        if (dataFallback && dataFallback.length > 0) {
          return {
            lat: parseFloat(dataFallback[0].lat),
            lng: parseFloat(dataFallback[0].lon),
            displayName: `${addressQuery} (${dataFallback[0].display_name})`
          };
        }
      }
      throw new Error(`No se encontró la dirección "${addressQuery}". Intente agregando la comuna (Ej: Av. Providencia 1234, Providencia).`);
    }
  } catch (err) {
    console.warn("Fallo al geocodificar dirección con OSM:", err);
    throw err;
  }
};

/**
 * Normaliza una ruta devuelta por OSRM a formato estándar de VehículosPro
 */
const normalizeOsrmRoute = (osrmRoute, origCoords, destCoords, origName, destName, isRoundTrip, idx = 0, isAvoidHighway = false) => {
  const oneWayDistanceKm = parseFloat((osrmRoute.distance / 1000).toFixed(1));
  const oneWayDurationMin = Math.max(1, Math.round(osrmRoute.duration / 60));
  const avgSpeedKmh = oneWayDurationMin > 0
    ? parseFloat(((oneWayDistanceKm / oneWayDurationMin) * 60).toFixed(1))
    : 45;

  let distanceKm = oneWayDistanceKm;
  let durationMin = oneWayDurationMin;

  if (isRoundTrip) {
    distanceKm = parseFloat((distanceKm * 2).toFixed(1));
    durationMin = durationMin * 2;
  }

  const leafletCoords = osrmRoute.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
  const hours = Math.floor(durationMin / 60);
  const mins = durationMin % 60;
  const durationText = hours > 0 ? `${hours}h ${mins}m` : `${mins} min`;

  return {
    id: isAvoidHighway ? `alt-no-hwy-${idx}` : `route-${idx}`,
    success: true,
    distanceKm,
    oneWayDistanceKm,
    durationMin,
    oneWayDurationMin,
    avgSpeedKmh,
    durationText,
    coordinates: leafletCoords,
    originCoords: [origCoords.lat, origCoords.lng],
    destCoords: [destCoords.lat, destCoords.lng],
    originName: origName,
    destName: destName,
    summary: osrmRoute.legs?.[0]?.summary || (isAvoidHighway ? 'Vías Secundarias (Alternativa sin autopista)' : 'Ruta Optimizada'),
    isAvoidHighway,
    isVerifiedGps: true
  };
};

/**
 * Calcula ruta principal y rutas alternativas reales (incluyendo intento sin autopistas para ahorrar TAG)
 * 100% gratuito mediante OSRM público
 */
export const calculateAlternativeRoutes = async (origin, dest, isRoundTrip = false) => {
  let origCoords = origin;
  let destCoords = dest;

  let origName = origin.displayName || origin.name || (typeof origin === 'string' ? origin : 'Origen');
  let destName = dest.displayName || dest.name || (typeof dest === 'string' ? dest : 'Destino');

  if (typeof origin === 'string' || (!origin.lat && origin.address)) {
    const geo = await geocodeAddress(origin.address || origin);
    origCoords = { lat: geo.lat, lng: geo.lng };
    origName = geo.displayName;
  }

  if (typeof dest === 'string' || (!dest.lat && dest.address)) {
    const geo = await geocodeAddress(dest.address || dest);
    destCoords = { lat: geo.lat, lng: geo.lng };
    destName = geo.displayName;
  }

  const coordPair = `${origCoords.lng},${origCoords.lat};${destCoords.lng},${destCoords.lat}`;
  const mainUrl = `https://router.project-osrm.org/route/v1/driving/${coordPair}?overview=full&geometries=geojson&alternatives=3`;
  const noHighwayUrl = `https://router.project-osrm.org/route/v1/driving/${coordPair}?overview=full&geometries=geojson&exclude=motorway`;

  const collected = [];

  try {
    const [mainRes, noHwyRes] = await Promise.allSettled([
      fetch(mainUrl),
      fetch(noHighwayUrl)
    ]);

    if (mainRes.status === 'fulfilled' && mainRes.value.ok) {
      const data = await mainRes.value.json();
      if (data.code === 'Ok' && Array.isArray(data.routes)) {
        data.routes.forEach((r, idx) => {
          collected.push(normalizeOsrmRoute(r, origCoords, destCoords, origName, destName, isRoundTrip, idx, false));
        });
      }
    }

    if (noHwyRes.status === 'fulfilled' && noHwyRes.value.ok) {
      const dataNoHwy = await noHwyRes.value.json();
      if (dataNoHwy.code === 'Ok' && Array.isArray(dataNoHwy.routes) && dataNoHwy.routes.length > 0) {
        const alt = normalizeOsrmRoute(dataNoHwy.routes[0], origCoords, destCoords, origName, destName, isRoundTrip, 0, true);
        // Deduplicar si es prácticamente idéntica a una ruta ya recolectada
        const isDuplicate = collected.some(
          (c) => Math.abs(c.oneWayDistanceKm - alt.oneWayDistanceKm) <= 0.4 &&
                 Math.abs(c.oneWayDurationMin - alt.oneWayDurationMin) <= 2 &&
                 c.summary === alt.summary
        );
        if (!isDuplicate) {
          collected.push(alt);
        }
      }
    }
  } catch (err) {
    console.warn("Fallo al obtener rutas alternativas OSRM:", err);
  }

  if (collected.length > 0) {
    // Deduplicar rutas casi idénticas manteniendo máximo 3 alternativas claras
    const uniqueRoutes = [];
    for (const r of collected) {
      const dup = uniqueRoutes.some(
        (u) => Math.abs(u.oneWayDistanceKm - r.oneWayDistanceKm) <= 0.3 &&
               Math.abs(u.oneWayDurationMin - r.oneWayDurationMin) <= 1 &&
               u.summary === r.summary
      );
      if (!dup) uniqueRoutes.push(r);
    }
    return {
      success: true,
      routes: uniqueRoutes.slice(0, 3),
      primary: uniqueRoutes[0]
    };
  }

  // Fallback vial si OSRM no responde
  const directDistance = calculateHaversineDistanceKm(origCoords.lat, origCoords.lng, destCoords.lat, destCoords.lng);
  const oneWayDistanceKm = Math.max(1, parseFloat((directDistance * 1.32).toFixed(1)));
  const oneWayDurationMin = Math.max(1, Math.round(oneWayDistanceKm * 2.2));
  const distanceKm = isRoundTrip ? parseFloat((oneWayDistanceKm * 2).toFixed(1)) : oneWayDistanceKm;
  const durationMin = isRoundTrip ? oneWayDurationMin * 2 : oneWayDurationMin;

  const fallback = {
    id: 'fallback-0',
    success: true,
    distanceKm: Math.max(1, distanceKm),
    oneWayDistanceKm,
    durationMin,
    oneWayDurationMin,
    avgSpeedKmh: parseFloat(((oneWayDistanceKm / oneWayDurationMin) * 60).toFixed(1)),
    durationText: `${durationMin} min`,
    coordinates: [[origCoords.lat, origCoords.lng], [destCoords.lat, destCoords.lng]],
    originCoords: [origCoords.lat, origCoords.lng],
    destCoords: [destCoords.lat, destCoords.lng],
    originName: origName,
    destName: destName,
    summary: 'Distancia Vial Estimada',
    isAvoidHighway: false,
    isVerifiedGps: false
  };

  return {
    success: true,
    routes: [fallback],
    primary: fallback
  };
};

/**
 * Calcula la ruta de conducción real calle por calle con OSRM (compatibilidad)
 */
export const calculateDrivingRoute = async (origin, dest, isRoundTrip = false) => {
  const { primary } = await calculateAlternativeRoutes(origin, dest, isRoundTrip);
  return primary;
};
