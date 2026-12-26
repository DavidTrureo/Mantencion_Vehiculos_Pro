import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Fuel,
  Receipt,
  Settings,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertCircle,
  Save,
  RotateCcw,
  Calculator,
  Gauge,
  MapPin,
  UserCheck,
  Clock
} from 'lucide-react';
import {
  FUEL_TYPE_LABELS,
  VEHICLE_TOLL_CATEGORIES,
  TAG_TIME_BANDS,
  getVehicleFuelConsumption,
  fetchChileFuelPrices,
  calculateChileTolls,
  calculateTotalTripCost,
  getCneConfig,
  saveCneConfig,
  getManualFuelPrices,
  saveManualFuelPrices,
  saveVehicleFuelOverride,
  getDriverPayConfig,
  saveDriverPayConfig
} from '../services/tripCostService';

const formatClp = (amount) => {
  const num = Math.round(Number(amount) || 0);
  return `$${num.toLocaleString('es-CL')}`;
};

const BAND_LABELS = {
  BASE: 'Base (Normal)',
  PUNTA: 'Punta',
  SATURACION: 'Saturación'
};

const RouteCostBreakdown = ({
  vehicle,
  distanceKm,
  drivingMinutes = 0,
  avgSpeedKmh = 45,
  coordinates = [],
  originCoords = null,
  routeViaHint = '',
  isRoundTrip = false,
  alternativeRoutes = [],
  selectedAltIndex = 0,
  onSelectAltIndex = null,
  onCostSummaryChange = null,
  onNotify = null
}) => {
  const [consumption, setConsumption] = useState(null);
  const [loadingConsumption, setLoadingConsumption] = useState(false);

  const [fuelType, setFuelType] = useState('95');
  const [categoryId, setCategoryId] = useState('CAT1');
  const [timeBand, setTimeBand] = useState('AUTO');
  const [customKmLInput, setCustomKmLInput] = useState('');

  const [fuelPriceInfo, setFuelPriceInfo] = useState(() => ({
    prices: getManualFuelPrices(),
    source: 'Referencial Chile (Editable)',
    isLiveCne: false,
    cheapestByFuel: {},
    warning: null
  }));
  const [loadingFuelPrices, setLoadingFuelPrices] = useState(false);

  const [driverPayConfig, setDriverPayConfig] = useState(() => getDriverPayConfig());
  const [showDriverConfig, setShowDriverConfig] = useState(false);
  const [showTollDetails, setShowTollDetails] = useState(false);
  const [showApiConfig, setShowApiConfig] = useState(false);

  // Estados del panel de configuración gratuita (CNE + Precios Referenciales)
  const [cneEmail, setCneEmail] = useState(() => getCneConfig().email);
  const [cnePassword, setCnePassword] = useState(() => getCneConfig().password);
  const [manualPricesForm, setManualPricesForm] = useState(() => getManualFuelPrices());

  const onNotifyRef = useRef(onNotify);
  const onCostSummaryChangeRef = useRef(onCostSummaryChange);
  const coordsRef = useRef(coordinates);
  coordsRef.current = coordinates;
  onNotifyRef.current = onNotify;
  onCostSummaryChangeRef.current = onCostSummaryChange;

  const originLat = originCoords?.[0] ?? null;
  const originLng = originCoords?.[1] ?? null;
  const vehicleId = vehicle?.id ?? null;
  const vehicleMarca = vehicle?.marca ?? '';
  const vehicleModelo = vehicle?.modelo ?? '';
  const vehicleAnio = vehicle?.anio ?? '';

  // 1. Obtener consumo real según marca, modelo y año del vehículo activo (100% gratuito)
  useEffect(() => {
    let active = true;
    setLoadingConsumption(true);
    setCustomKmLInput('');

    const vehTarget = vehicleId || vehicleMarca || vehicleModelo
      ? { id: vehicleId, marca: vehicleMarca, modelo: vehicleModelo, anio: vehicleAnio }
      : null;

    getVehicleFuelConsumption(vehTarget)
      .then((res) => {
        if (!active) return;
        setConsumption(res);
        setFuelType(res.fuelType || '95');
        setCategoryId(res.category || 'CAT1');
        if (res.isCustomOverride) {
          setCustomKmLInput(String(res.combinedKmL));
        }
      })
      .finally(() => {
        if (active) setLoadingConsumption(false);
      });

    return () => { active = false; };
  }, [vehicleId, vehicleMarca, vehicleModelo, vehicleAnio]);

  // 2. Obtener precios de combustible (CNE gratuito o referencial editable)
  const loadFuelPrices = useCallback(async (forceRefresh = false) => {
    setLoadingFuelPrices(true);
    try {
      const coordsArg = originLat !== null && originLng !== null ? [originLat, originLng] : null;
      const result = await fetchChileFuelPrices(coordsArg, forceRefresh);
      setFuelPriceInfo(result);
      if (forceRefresh && onNotifyRef.current) {
        if (result.isLiveCne) {
          onNotifyRef.current({ message: `Precios actualizados desde CNE Bencina en Línea (${result.stationCount} estaciones).`, type: 'success' });
        } else if (result.warning) {
          onNotifyRef.current({ message: result.warning, type: 'warning' });
        }
      }
    } finally {
      setLoadingFuelPrices(false);
    }
  }, [originLat, originLng]);

  useEffect(() => {
    loadFuelPrices(false);
  }, [loadFuelPrices]);

  // 3. Calcular TAG y Peajes con Motor Geoespacial Local Chile (100% gratuito, síncrono)
  const coordsKey = coordinates && coordinates.length > 0
    ? `${coordinates.length}:${coordinates[0]?.[0]?.toFixed(4)},${coordinates[0]?.[1]?.toFixed(4)}->${coordinates[coordinates.length - 1]?.[0]?.toFixed(4)},${coordinates[coordinates.length - 1]?.[1]?.toFixed(4)}`
    : `hint:${routeViaHint}`;

  const tollsInfo = useMemo(() => {
    if (!distanceKm || distanceKm <= 0) return null;
    // coordsKey guarantees recalculation whenever coordinates change
    void coordsKey;
    return calculateChileTolls({
      coordinates: coordsRef.current,
      routeViaHint,
      categoryId,
      timeBand,
      isRoundTrip
    });
  }, [coordsKey, routeViaHint, distanceKm, categoryId, timeBand, isRoundTrip]);

  // 4. Calcular totales consolidados (Combustible + TAG/Peajes + Pago Conductor/HH)
  const summary = useMemo(() => calculateTotalTripCost({
    distanceKm,
    drivingMinutes,
    avgSpeedKmh,
    isRoundTrip,
    consumption,
    fuelType,
    fuelPrices: fuelPriceInfo.prices,
    tolls: tollsInfo,
    driverPayConfig,
    customKmL: customKmLInput ? Number(customKmLInput) : null
  }), [distanceKm, drivingMinutes, avgSpeedKmh, isRoundTrip, consumption, fuelType, fuelPriceInfo.prices, tollsInfo, driverPayConfig, customKmLInput]);

  const tollsCount = tollsInfo?.items?.length || 0;
  const tollsSource = tollsInfo?.source || '';
  const consumptionSource = consumption?.source || '';

  // 5. Comparación en vivo de rutas alternativas (ahorro en TAG, combustible y costo total)
  const evaluatedAlternatives = useMemo(() => {
    if (!Array.isArray(alternativeRoutes) || alternativeRoutes.length < 2) return [];

    const scored = alternativeRoutes.map((route, idx) => {
      const dist = isRoundTrip ? Number((route.oneWayDistanceKm * 2).toFixed(1)) : route.oneWayDistanceKm;
      const mins = isRoundTrip ? route.oneWayDurationMin * 2 : route.oneWayDurationMin;
      const altTolls = calculateChileTolls({
        coordinates: route.coordinates,
        routeViaHint: route.summary || '',
        categoryId,
        timeBand,
        isRoundTrip
      });
      const altCost = calculateTotalTripCost({
        distanceKm: dist,
        drivingMinutes: mins,
        avgSpeedKmh: route.avgSpeedKmh,
        isRoundTrip,
        consumption,
        fuelType,
        fuelPrices: fuelPriceInfo.prices,
        tolls: altTolls,
        driverPayConfig,
        customKmL: customKmLInput ? Number(customKmLInput) : null
      });

      const h = Math.floor(mins / 60);
      const m = mins % 60;
      const durText = h > 0 ? `${h}h ${m}m` : `${m} min`;

      return {
        idx,
        route,
        dist,
        mins,
        durText,
        tolls: altTolls,
        cost: altCost
      };
    });

    const minTotal = Math.min(...scored.map((s) => s.cost.totalCostClp));
    const minTolls = Math.min(...scored.map((s) => s.cost.tollsCostClp));
    const minFuel = Math.min(...scored.map((s) => s.cost.fuelCostClp));
    const minTime = Math.min(...scored.map((s) => s.mins));
    const baseTotal = scored[0].cost.totalCostClp;
    const baseTolls = scored[0].cost.tollsCostClp;

    return scored.map((s) => {
      const badges = [];
      if (s.mins === minTime) badges.push({ text: '⚡ Más Rápida', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)' });
      if (s.cost.totalCostClp === minTotal && scored.some((o) => o.cost.totalCostClp !== minTotal)) {
        badges.push({ text: '💰 Más Económica', color: '#34d399', bg: 'rgba(16, 185, 129, 0.18)' });
      }
      if (s.cost.tollsCostClp === minTolls && s.cost.tollsCostClp < baseTolls) {
        badges.push({ text: `🛣️ Ahorras ${formatClp(baseTolls - s.cost.tollsCostClp)} TAG`, color: '#a5b4fc', bg: 'rgba(99, 102, 241, 0.22)' });
      } else if (s.cost.tollsCostClp === 0 && baseTolls > 0) {
        badges.push({ text: '🆓 Sin TAG / Peajes', color: '#6ee7b7', bg: 'rgba(16, 185, 129, 0.2)' });
      }
      if (s.cost.fuelCostClp === minFuel && scored.some((o) => o.cost.fuelCostClp > minFuel + 150)) {
        badges.push({ text: '⛽ Menor Combustible', color: '#fcd34d', bg: 'rgba(245, 158, 11, 0.18)' });
      }

      return {
        ...s,
        badges,
        savingsVsPrimary: baseTotal - s.cost.totalCostClp
      };
    });
  }, [alternativeRoutes, isRoundTrip, categoryId, timeBand, consumption, fuelType, fuelPriceInfo.prices, driverPayConfig, customKmLInput]);

  useEffect(() => {
    if (onCostSummaryChangeRef.current) {
      onCostSummaryChangeRef.current({
        ...summary,
        tollsCount,
        tollsSource,
        fuelPriceSource: fuelPriceInfo.source,
        consumptionSource
      });
    }
  }, [summary, tollsCount, tollsSource, fuelPriceInfo.source, consumptionSource]);

  const updateDriverPay = (patch) => {
    setDriverPayConfig((prev) => {
      const next = { ...prev, ...patch };
      saveDriverPayConfig(next);
      return next;
    });
  };

  const handleSaveCustomKmL = () => {
    const parsed = parseFloat(customKmLInput);
    if (!vehicle || !Number.isFinite(parsed) || parsed <= 1 || parsed > 80) {
      if (onNotifyRef.current) onNotifyRef.current({ message: 'Ingresa un rendimiento válido entre 2 y 80 km/L.', type: 'warning' });
      return;
    }
    saveVehicleFuelOverride(vehicle, {
      combinedKmL: parsed,
      cityKmL: Number((parsed * 0.88).toFixed(1)),
      highwayKmL: Number((parsed * 1.14).toFixed(1)),
      fuelType,
      category: categoryId
    });
    setConsumption({
      cityKmL: Number((parsed * 0.88).toFixed(1)),
      highwayKmL: Number((parsed * 1.14).toFixed(1)),
      combinedKmL: parsed,
      fuelType,
      category: categoryId,
      source: 'Personalizado para esta Patente',
      isCustomOverride: true
    });
    if (onNotifyRef.current) {
      onNotifyRef.current({ message: `Rendimiento guardado (${parsed} km/L · ${FUEL_TYPE_LABELS[fuelType]}) para ${vehicle.patente || vehicle.modelo}.`, type: 'success' });
    }
  };

  const handleResetCustomKmL = async () => {
    if (!vehicle) return;
    saveVehicleFuelOverride(vehicle, null);
    setCustomKmLInput('');
    setLoadingConsumption(true);
    try {
      const fresh = await getVehicleFuelConsumption(vehicle);
      setConsumption(fresh);
      setFuelType(fresh.fuelType || '95');
      setCategoryId(fresh.category || 'CAT1');
      if (onNotifyRef.current) {
        onNotifyRef.current({ message: 'Rendimiento restaurado al cálculo automático por marca, modelo y año.', type: 'info' });
      }
    } finally {
      setLoadingConsumption(false);
    }
  };

  const handleSaveApiConfig = async () => {
    saveCneConfig({ email: cneEmail, password: cnePassword });
    const savedPrices = saveManualFuelPrices(manualPricesForm);
    setManualPricesForm(savedPrices);

    await loadFuelPrices(true);

    if (onNotifyRef.current && (!cneEmail || !cnePassword)) {
      onNotifyRef.current({ message: 'Precios referenciales guardados correctamente.', type: 'success' });
    }
  };

  if (!distanceKm || distanceKm <= 0) {
    return (
      <div
        style={{
          padding: '1rem 1.15rem',
          borderRadius: '12px',
          background: 'rgba(15, 23, 42, 0.55)',
          border: '1px dashed rgba(148, 163, 184, 0.25)',
          color: 'var(--text-muted)',
          fontSize: '0.82rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.65rem'
        }}
      >
        <Calculator size={18} color="#38bdf8" />
        <span>
          Calcula o selecciona una ruta para estimar el <strong style={{ color: '#e2e8f0' }}>consumo real de combustible, pórticos TAG/peajes, pago al conductor (Hora Hombre) y costo total del viaje</strong>.
        </span>
      </div>
    );
  }

  const cheapestStation = fuelPriceInfo.cheapestByFuel?.[fuelType] || null;
  const labor = summary.labor;

  return (
    <div
      style={{
        borderRadius: '14px',
        background: 'linear-gradient(145deg, rgba(15, 23, 42, 0.85) 0%, rgba(30, 41, 59, 0.65) 100%)',
        border: '1px solid rgba(56, 189, 248, 0.28)',
        padding: '1.1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem'
      }}
    >
      {/* Encabezado */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Calculator size={18} color="#38bdf8" />
          <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: '#f8fafc' }}>
            Costos Totales de Desplazamiento
          </h4>
          <span
            style={{
              fontSize: '0.65rem',
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: '999px',
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              color: '#6ee7b7'
            }}
          >
            100% Gratis · $0 costo nube
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => loadFuelPrices(true)}
            disabled={loadingFuelPrices}
            title="Actualizar precios de combustible desde CNE (Gratis)"
            style={{ fontSize: '0.72rem', padding: '0.3rem 0.55rem', display: 'flex', alignItems: 'center', gap: '4px' }}
          >
            <RefreshCw size={12} className={loadingFuelPrices ? 'spin' : ''} />
            <span>{fuelPriceInfo.isLiveCne ? 'CNE En Vivo' : 'Actualizar'}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowApiConfig((prev) => !prev)}
            style={{
              fontSize: '0.72rem',
              padding: '0.3rem 0.6rem',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              borderColor: showApiConfig ? '#38bdf8' : undefined,
              color: showApiConfig ? '#38bdf8' : undefined
            }}
          >
            <Settings size={12} />
            <span>Precios / CNE</span>
          </button>
        </div>
      </div>

      {/* KPIs principales: Total, Combustible, TAG/Peajes y Pago Conductor */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
          gap: '0.6rem'
        }}
      >
        {/* Total Operativo del Viaje */}
        <div
          style={{
            padding: '0.75rem 0.85rem',
            borderRadius: '10px',
            background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.18) 0%, rgba(6, 95, 70, 0.24) 100%)',
            border: '1px solid rgba(16, 185, 129, 0.45)'
          }}
        >
          <span style={{ fontSize: '0.68rem', color: '#6ee7b7', textTransform: 'uppercase', fontWeight: 700, display: 'block' }}>
            Costo Total {isRoundTrip ? '(Ida/Vuelta)' : '(Solo Ida)'}
          </span>
          <div style={{ fontSize: '1.38rem', fontWeight: 800, color: '#ffffff', lineHeight: 1.2, marginTop: '3px' }}>
            {formatClp(summary.totalCostClp)}
          </div>
          <span style={{ fontSize: '0.7rem', color: '#a7f3d0', display: 'block', marginTop: '3px' }}>
            {formatClp(summary.costPerKmClp)}/km · {summary.distanceKm} km
          </span>
        </div>

        {/* Combustible */}
        <div
          style={{
            padding: '0.75rem 0.85rem',
            borderRadius: '10px',
            background: 'rgba(245, 158, 11, 0.09)',
            border: '1px solid rgba(245, 158, 11, 0.3)'
          }}
        >
          <span style={{ fontSize: '0.68rem', color: '#fcd34d', textTransform: 'uppercase', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Fuel size={12} /> Combustible
          </span>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fef3c7', lineHeight: 1.2, marginTop: '3px' }}>
            {formatClp(summary.fuelCostClp)}
          </div>
          <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'block', marginTop: '3px' }}>
            {summary.litersNeeded} L × {formatClp(summary.pricePerLiter)}/L
          </span>
        </div>

        {/* TAG y Peajes */}
        <div
          style={{
            padding: '0.75rem 0.85rem',
            borderRadius: '10px',
            background: 'rgba(99, 102, 241, 0.1)',
            border: '1px solid rgba(99, 102, 241, 0.32)'
          }}
        >
          <span style={{ fontSize: '0.68rem', color: '#a5b4fc', textTransform: 'uppercase', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Receipt size={12} /> TAG y Peajes
          </span>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#e0e7ff', lineHeight: 1.2, marginTop: '3px' }}>
            {formatClp(summary.tollsCostClp)}
          </div>
          <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'block', marginTop: '3px' }}>
            {tollsInfo && tollsInfo.items.length > 0
              ? `${tollsInfo.tagCount} TAG · ${tollsInfo.peajeCount} Peaje(s)`
              : 'Sin cobros en ruta'}
          </span>
        </div>

        {/* Pago Conductor / Hora Hombre */}
        <div
          style={{
            padding: '0.75rem 0.85rem',
            borderRadius: '10px',
            background: 'rgba(56, 189, 248, 0.1)',
            border: '1px solid rgba(56, 189, 248, 0.34)'
          }}
        >
          <span style={{ fontSize: '0.68rem', color: '#7dd3fc', textTransform: 'uppercase', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
            <UserCheck size={12} /> Conductor / HH
          </span>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#e0f2fe', lineHeight: 1.2, marginTop: '3px' }}>
            {formatClp(summary.driverCostClp)}
          </div>
          <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'block', marginTop: '3px' }}>
            {labor.mode === 'HOURLY'
              ? `${formatClp(labor.effectiveHourlyRateClp)}/h · ${labor.totalDurationText}`
              : labor.modeLabel}
          </span>
        </div>
      </div>

      {/* Selector Comparativo de Rutas Alternativas (Ahorro TAG / Combustible) */}
      {evaluatedAlternatives.length >= 2 && (
        <div
          style={{
            padding: '0.7rem',
            borderRadius: '10px',
            background: 'rgba(15, 23, 42, 0.65)',
            border: '1px solid rgba(16, 185, 129, 0.28)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.3rem' }}>
            <strong style={{ fontSize: '0.78rem', color: '#6ee7b7' }}>
              🔀 Rutas Alternativas (Ahorro en TAG y Combustible)
            </strong>
            <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
              Haz clic para cambiar trazado en el mapa
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.5rem' }}>
            {evaluatedAlternatives.map((alt) => {
              const isSelected = alt.idx === selectedAltIndex;
              return (
                <button
                  key={alt.route.id || alt.idx}
                  type="button"
                  onClick={() => onSelectAltIndex && onSelectAltIndex(alt.idx)}
                  style={{
                    textAlign: 'left',
                    padding: '0.6rem 0.7rem',
                    borderRadius: '9px',
                    cursor: 'pointer',
                    background: isSelected ? 'rgba(16, 185, 129, 0.14)' : 'rgba(255, 255, 255, 0.025)',
                    border: isSelected ? '1.5px solid #10b981' : '1px solid rgba(255, 255, 255, 0.09)',
                    color: '#f8fafc',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.3rem',
                    transition: 'all 0.15s'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 700, color: isSelected ? '#6ee7b7' : '#e2e8f0' }}>
                      {alt.route.isAvoidHighway ? '🌿 Sin Autopistas' : `Opción ${alt.idx + 1}`}
                    </span>
                    <strong style={{ fontSize: '0.82rem', color: '#ffffff' }}>
                      {formatClp(alt.cost.totalCostClp)}
                    </strong>
                  </div>

                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    Vía: {alt.route.summary || 'Alternativa'}
                  </div>

                  <div style={{ fontSize: '0.68rem', color: '#cbd5e1', display: 'flex', justifyContent: 'space-between', gap: '0.35rem' }}>
                    <span>{alt.dist} km · ⏱️ {alt.durText}</span>
                  </div>

                  <div style={{ fontSize: '0.67rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', gap: '0.3rem' }}>
                    <span>⛽ {formatClp(alt.cost.fuelCostClp)}</span>
                    <span>🛣️ TAG {formatClp(alt.cost.tollsCostClp)}</span>
                  </div>

                  {alt.badges.length > 0 && (
                    <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap', marginTop: '2px' }}>
                      {alt.badges.slice(0, 2).map((b, bIdx) => (
                        <span
                          key={bIdx}
                          style={{
                            fontSize: '0.62rem',
                            fontWeight: 700,
                            padding: '1px 5px',
                            borderRadius: '4px',
                            background: b.bg,
                            color: b.color
                          }}
                        >
                          {b.text}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Acordeón: Pago al Conductor y Cálculo de Hora Hombre (HH) */}
      <div
        style={{
          borderRadius: '8px',
          border: '1px solid rgba(56, 189, 248, 0.28)',
          background: 'rgba(56, 189, 248, 0.05)',
          overflow: 'hidden'
        }}
      >
        <button
          type="button"
          onClick={() => setShowDriverConfig((prev) => !prev)}
          style={{
            width: '100%',
            background: 'transparent',
            border: 'none',
            color: '#e0f2fe',
            padding: '0.55rem 0.8rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            cursor: 'pointer',
            fontSize: '0.78rem',
            fontWeight: 600,
            gap: '0.5rem'
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px', textAlign: 'left' }}>
            <Clock size={14} color="#38bdf8" />
            <span>
              Pago Conductor ({labor.modeLabel}): <strong>{formatClp(labor.driverCostClp)}</strong>
              <span style={{ color: '#94a3b8', fontWeight: 400, marginLeft: '6px' }}>
                ({labor.formulaText})
              </span>
            </span>
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.7rem', color: '#7dd3fc', whiteSpace: 'nowrap' }}>
            <span>Ajustar HH</span>
            {showDriverConfig ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        </button>

        {showDriverConfig && (
          <div
            style={{
              padding: '0.75rem 0.85rem',
              borderTop: '1px solid rgba(255,255,255,0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem'
            }}
          >
            {/* Selector de modalidad de pago */}
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {[
                { id: 'HOURLY', label: '⏱️ Por Hora Hombre (HH)' },
                { id: 'PER_TRIP', label: '💵 Bono Fijo por Viaje' },
                { id: 'PER_KM', label: '🛣️ Por Kilómetro ($/km)' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateDriverPay({ mode: opt.id })}
                  style={{
                    flex: 1,
                    minWidth: '130px',
                    padding: '0.4rem 0.55rem',
                    borderRadius: '7px',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: driverPayConfig.mode === opt.id ? 'rgba(56, 189, 248, 0.22)' : 'rgba(15, 23, 42, 0.6)',
                    border: driverPayConfig.mode === opt.id ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)',
                    color: driverPayConfig.mode === opt.id ? '#e0f2fe' : 'var(--text-secondary)'
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {driverPayConfig.mode === 'HOURLY' && (
              <>
                {/* Método de cálculo de Hora Hombre */}
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', fontSize: '0.74rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer', color: '#e2e8f0' }}>
                    <input
                      type="radio"
                      name="hhCalcMethod"
                      checked={driverPayConfig.calcMethod === 'SALARY'}
                      onChange={() => updateDriverPay({ calcMethod: 'SALARY' })}
                    />
                    <span>Calcular HH desde Sueldo Mensual (Chile)</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer', color: '#e2e8f0' }}>
                    <input
                      type="radio"
                      name="hhCalcMethod"
                      checked={driverPayConfig.calcMethod === 'DIRECT_RATE'}
                      onChange={() => updateDriverPay({ calcMethod: 'DIRECT_RATE' })}
                    />
                    <span>Ingresar Valor Hora Hombre Directo</span>
                  </label>
                </div>

                {driverPayConfig.calcMethod === 'SALARY' ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: '0.5rem' }}>
                    <div>
                      <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                        Sueldo Base Mensual ($)
                      </label>
                      <input
                        type="number"
                        step="10000"
                        className="input-field"
                        value={driverPayConfig.monthlySalaryClp}
                        onChange={(e) => updateDriverPay({ monthlySalaryClp: Number(e.target.value) })}
                        style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                        Horas / Mes (42h sem ≈ 180)
                      </label>
                      <input
                        type="number"
                        className="input-field"
                        value={driverPayConfig.monthlyHours}
                        onChange={(e) => updateDriverPay({ monthlyHours: Number(e.target.value) })}
                        style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                        Costo Empresa / Leyes (%)
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        max="60"
                        className="input-field"
                        value={driverPayConfig.employerCostPct}
                        onChange={(e) => updateDriverPay({ employerCostPct: Number(e.target.value) })}
                        style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                      Valor Hora Hombre Directo ($ CLP / hora)
                    </label>
                    <input
                      type="number"
                      step="500"
                      className="input-field"
                      value={driverPayConfig.directHourlyRateClp}
                      onChange={(e) => updateDriverPay({ directHourlyRateClp: Number(e.target.value) })}
                      style={{ width: '100%', maxWidth: '220px', fontSize: '0.8rem', padding: '0.35rem 0.55rem' }}
                    />
                  </div>
                )}

                {/* Tiempo de carga/descarga y recargo hora extra */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.55rem', alignItems: 'center' }}>
                  <div>
                    <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                      Tiempo carga / descarga / espera (min)
                    </label>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      className="input-field"
                      value={driverPayConfig.loadingWaitMin}
                      onChange={(e) => updateDriverPay({ loadingWaitMin: Number(e.target.value) })}
                      style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
                    />
                  </div>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      cursor: 'pointer',
                      fontSize: '0.75rem',
                      color: driverPayConfig.isOvertime ? '#fcd34d' : '#cbd5e1',
                      padding: '0.45rem 0.6rem',
                      borderRadius: '7px',
                      background: driverPayConfig.isOvertime ? 'rgba(245, 158, 11, 0.14)' : 'rgba(15, 23, 42, 0.5)',
                      border: driverPayConfig.isOvertime ? '1px solid rgba(245, 158, 11, 0.4)' : '1px solid rgba(255,255,255,0.08)',
                      marginTop: '12px'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={driverPayConfig.isOvertime}
                      onChange={(e) => updateDriverPay({ isOvertime: e.target.checked })}
                    />
                    <span>Hora Extra (+50% Art. 32 CT)</span>
                  </label>
                </div>

                {/* Resumen de la Hora Hombre calculada */}
                <div
                  style={{
                    fontSize: '0.72rem',
                    color: '#cbd5e1',
                    background: 'rgba(15, 23, 42, 0.6)',
                    padding: '0.5rem 0.7rem',
                    borderRadius: '7px',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: '0.4rem'
                  }}
                >
                  <span>
                    Valor HH: <strong style={{ color: '#38bdf8' }}>{formatClp(labor.effectiveHourlyRateClp)}/hr</strong>
                    {driverPayConfig.calcMethod === 'SALARY' && (
                      <span style={{ color: 'var(--text-muted)' }}>
                        {' '}(Base {formatClp(labor.baseHourlyRateClp)} + Leyes {formatClp(labor.employerOverheadPerHourClp)})
                      </span>
                    )}
                  </span>
                  <span>
                    Tiempo: <strong>{labor.drivingDurationText}</strong> manejo + <strong>{labor.waitMinutes}m</strong> espera = <strong>{labor.totalDurationText}</strong>
                  </span>
                </div>
              </>
            )}

            {driverPayConfig.mode === 'PER_TRIP' && (
              <div>
                <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                  Bono / Tarifa fija por viaje solo ida ($ CLP)
                </label>
                <input
                  type="number"
                  step="1000"
                  className="input-field"
                  value={driverPayConfig.fixedPerTripClp}
                  onChange={(e) => updateDriverPay({ fixedPerTripClp: Number(e.target.value) })}
                  style={{ width: '100%', maxWidth: '220px', fontSize: '0.8rem', padding: '0.35rem 0.55rem' }}
                />
              </div>
            )}

            {driverPayConfig.mode === 'PER_KM' && (
              <div>
                <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                  Pago al conductor por kilómetro recorrido ($ CLP / km)
                </label>
                <input
                  type="number"
                  step="10"
                  className="input-field"
                  value={driverPayConfig.perKmRateClp}
                  onChange={(e) => updateDriverPay({ perKmRateClp: Number(e.target.value) })}
                  style={{ width: '100%', maxWidth: '220px', fontSize: '0.8rem', padding: '0.35rem 0.55rem' }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Acordeón: Pago al Conductor y Cálculo de Hora Hombre (HH) */}
      <div
        style={{
          borderRadius: '8px',
          border: '1px solid rgba(56, 189, 248, 0.28)',
          background: 'rgba(56, 189, 248, 0.05)',
          overflow: 'hidden'
        }}
      >
        <button
          type="button"
          onClick={() => setShowDriverConfig((prev) => !prev)}
          style={{
            width: '100%',
            background: 'transparent',
            border: 'none',
            color: '#e0f2fe',
            padding: '0.55rem 0.8rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            cursor: 'pointer',
            fontSize: '0.78rem',
            fontWeight: 600,
            gap: '0.5rem'
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px', textAlign: 'left' }}>
            <Clock size={14} color="#38bdf8" />
            <span>
              Pago Conductor ({labor.modeLabel}): <strong>{formatClp(labor.driverCostClp)}</strong>
              <span style={{ color: '#94a3b8', fontWeight: 400, marginLeft: '6px' }}>
                ({labor.formulaText})
              </span>
            </span>
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.7rem', color: '#7dd3fc', whiteSpace: 'nowrap' }}>
            <span>Ajustar HH</span>
            {showDriverConfig ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        </button>

        {showDriverConfig && (
          <div
            style={{
              padding: '0.75rem 0.85rem',
              borderTop: '1px solid rgba(255,255,255,0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem'
            }}
          >
            {/* Selector de modalidad de pago */}
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {[
                { id: 'HOURLY', label: '⏱️ Por Hora Hombre (HH)' },
                { id: 'PER_TRIP', label: '💵 Bono Fijo por Viaje' },
                { id: 'PER_KM', label: '🛣️ Por Kilómetro ($/km)' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateDriverPay({ mode: opt.id })}
                  style={{
                    flex: 1,
                    minWidth: '130px',
                    padding: '0.4rem 0.55rem',
                    borderRadius: '7px',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: driverPayConfig.mode === opt.id ? 'rgba(56, 189, 248, 0.22)' : 'rgba(15, 23, 42, 0.6)',
                    border: driverPayConfig.mode === opt.id ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)',
                    color: driverPayConfig.mode === opt.id ? '#e0f2fe' : 'var(--text-secondary)'
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {driverPayConfig.mode === 'HOURLY' && (
              <>
                {/* Método de cálculo de Hora Hombre */}
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', fontSize: '0.74rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer', color: '#e2e8f0' }}>
                    <input
                      type="radio"
                      name="hhCalcMethod"
                      checked={driverPayConfig.calcMethod === 'SALARY'}
                      onChange={() => updateDriverPay({ calcMethod: 'SALARY' })}
                    />
                    <span>Calcular HH desde Sueldo Mensual (Chile)</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer', color: '#e2e8f0' }}>
                    <input
                      type="radio"
                      name="hhCalcMethod"
                      checked={driverPayConfig.calcMethod === 'DIRECT_RATE'}
                      onChange={() => updateDriverPay({ calcMethod: 'DIRECT_RATE' })}
                    />
                    <span>Ingresar Valor Hora Hombre Directo</span>
                  </label>
                </div>

                {driverPayConfig.calcMethod === 'SALARY' ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: '0.5rem' }}>
                    <div>
                      <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                        Sueldo Base Mensual ($)
                      </label>
                      <input
                        type="number"
                        step="10000"
                        className="input-field"
                        value={driverPayConfig.monthlySalaryClp}
                        onChange={(e) => updateDriverPay({ monthlySalaryClp: Number(e.target.value) })}
                        style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                        Horas / Mes (42h sem ≈ 180)
                      </label>
                      <input
                        type="number"
                        className="input-field"
                        value={driverPayConfig.monthlyHours}
                        onChange={(e) => updateDriverPay({ monthlyHours: Number(e.target.value) })}
                        style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                        Costo Empresa / Leyes (%)
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        max="60"
                        className="input-field"
                        value={driverPayConfig.employerCostPct}
                        onChange={(e) => updateDriverPay({ employerCostPct: Number(e.target.value) })}
                        style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                      Valor Hora Hombre Directo ($ CLP / hora)
                    </label>
                    <input
                      type="number"
                      step="500"
                      className="input-field"
                      value={driverPayConfig.directHourlyRateClp}
                      onChange={(e) => updateDriverPay({ directHourlyRateClp: Number(e.target.value) })}
                      style={{ width: '100%', maxWidth: '220px', fontSize: '0.8rem', padding: '0.35rem 0.55rem' }}
                    />
                  </div>
                )}

                {/* Tiempo de carga/descarga y recargo hora extra */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.55rem', alignItems: 'center' }}>
                  <div>
                    <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                      Tiempo carga / descarga / espera (min)
                    </label>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      className="input-field"
                      value={driverPayConfig.loadingWaitMin}
                      onChange={(e) => updateDriverPay({ loadingWaitMin: Number(e.target.value) })}
                      style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
                    />
                  </div>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      cursor: 'pointer',
                      fontSize: '0.75rem',
                      color: driverPayConfig.isOvertime ? '#fcd34d' : '#cbd5e1',
                      padding: '0.45rem 0.6rem',
                      borderRadius: '7px',
                      background: driverPayConfig.isOvertime ? 'rgba(245, 158, 11, 0.14)' : 'rgba(15, 23, 42, 0.5)',
                      border: driverPayConfig.isOvertime ? '1px solid rgba(245, 158, 11, 0.4)' : '1px solid rgba(255,255,255,0.08)',
                      marginTop: '12px'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={driverPayConfig.isOvertime}
                      onChange={(e) => updateDriverPay({ isOvertime: e.target.checked })}
                    />
                    <span>Hora Extra (+50% Art. 32 CT)</span>
                  </label>
                </div>

                {/* Resumen de la Hora Hombre calculada */}
                <div
                  style={{
                    fontSize: '0.72rem',
                    color: '#cbd5e1',
                    background: 'rgba(15, 23, 42, 0.6)',
                    padding: '0.5rem 0.7rem',
                    borderRadius: '7px',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: '0.4rem'
                  }}
                >
                  <span>
                    Valor HH: <strong style={{ color: '#38bdf8' }}>{formatClp(labor.effectiveHourlyRateClp)}/hr</strong>
                    {driverPayConfig.calcMethod === 'SALARY' && (
                      <span style={{ color: 'var(--text-muted)' }}>
                        {' '}(Base {formatClp(labor.baseHourlyRateClp)} + Leyes {formatClp(labor.employerOverheadPerHourClp)})
                      </span>
                    )}
                  </span>
                  <span>
                    Tiempo: <strong>{labor.drivingDurationText}</strong> manejo + <strong>{labor.waitMinutes}m</strong> espera = <strong>{labor.totalDurationText}</strong>
                  </span>
                </div>
              </>
            )}

            {driverPayConfig.mode === 'PER_TRIP' && (
              <div>
                <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                  Bono / Tarifa fija por viaje solo ida ($ CLP)
                </label>
                <input
                  type="number"
                  step="1000"
                  className="input-field"
                  value={driverPayConfig.fixedPerTripClp}
                  onChange={(e) => updateDriverPay({ fixedPerTripClp: Number(e.target.value) })}
                  style={{ width: '100%', maxWidth: '220px', fontSize: '0.8rem', padding: '0.35rem 0.55rem' }}
                />
              </div>
            )}

            {driverPayConfig.mode === 'PER_KM' && (
              <div>
                <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                  Pago al conductor por kilómetro recorrido ($ CLP / km)
                </label>
                <input
                  type="number"
                  step="10"
                  className="input-field"
                  value={driverPayConfig.perKmRateClp}
                  onChange={(e) => updateDriverPay({ perKmRateClp: Number(e.target.value) })}
                  style={{ width: '100%', maxWidth: '220px', fontSize: '0.8rem', padding: '0.35rem 0.55rem' }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Controles rápidos: Combustible, Categoría TAG, Horario y Rendimiento */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
          gap: '0.55rem',
          padding: '0.75rem',
          borderRadius: '10px',
          background: 'rgba(0, 0, 0, 0.22)',
          border: '1px solid rgba(255, 255, 255, 0.06)'
        }}
      >
        <div>
          <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
            Combustible ({formatClp(summary.pricePerLiter)}/L)
          </label>
          <select
            className="input-field"
            value={fuelType}
            onChange={(e) => setFuelType(e.target.value)}
            style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
          >
            {Object.entries(FUEL_TYPE_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl} ({formatClp(fuelPriceInfo.prices[k])})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
            Categoría Peaje / TAG
          </label>
          <select
            className="input-field"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
          >
            {VEHICLE_TOLL_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
            Horario TAG ({tollsInfo?.effectiveBand ? BAND_LABELS[tollsInfo.effectiveBand] : 'Auto'})
          </label>
          <select
            className="input-field"
            value={timeBand}
            onChange={(e) => setTimeBand(e.target.value)}
            style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
          >
            {TAG_TIME_BANDS.map((b) => (
              <option key={b.id} value={b.id}>{b.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
            Rendimiento Real (km/L)
          </label>
          <div style={{ display: 'flex', gap: '4px' }}>
            <input
              type="number"
              step="0.1"
              min="2"
              max="80"
              className="input-field"
              placeholder={`${summary.effectiveKmL} km/L`}
              value={customKmLInput}
              onChange={(e) => setCustomKmLInput(e.target.value)}
              style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.45rem', fontWeight: 700 }}
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSaveCustomKmL}
              title="Guardar este rendimiento para esta patente"
              style={{ padding: '0.3rem 0.45rem' }}
            >
              <Save size={13} />
            </button>
            {consumption?.isCustomOverride && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleResetCustomKmL}
                title="Volver al cálculo automático por marca/modelo/año"
                style={{ padding: '0.3rem 0.45rem' }}
              >
                <RotateCcw size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Ficha de Consumo por Marca / Modelo / Año + Estación CNE */}
      <div
        style={{
          fontSize: '0.74rem',
          color: 'var(--text-secondary)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.35rem',
          padding: '0.6rem 0.75rem',
          borderRadius: '8px',
          background: 'rgba(255, 255, 255, 0.025)',
          border: '1px solid rgba(255, 255, 255, 0.05)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <Gauge size={13} color="#38bdf8" />
            <strong>
              {vehicle ? `${vehicle.marca} ${vehicle.modelo} (${vehicle.anio || 'S/A'})` : 'Vehículo'}
            </strong>
            {' · '}
            {loadingConsumption
              ? 'Consultando rendimiento...'
              : `${summary.effectiveKmL} km/L efectivo (${summary.urbanSharePct}% urbano / ${summary.highwaySharePct}% carretera)`}
          </span>
          <span style={{ color: '#94a3b8', fontSize: '0.7rem' }}>
            {consumption?.source || 'Estándar'}
          </span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem', fontSize: '0.71rem', color: 'var(--text-muted)' }}>
          <span>
            Ciudad: <strong>{consumption?.cityKmL || '-'} km/L</strong> · Carretera: <strong>{consumption?.highwayKmL || '-'} km/L</strong> · Directo vehículo: <strong>{formatClp(summary.vehicleDirectCostClp)}</strong>
          </span>
          <span style={{ color: fuelPriceInfo.isLiveCne ? '#34d399' : '#fbbf24' }}>
            {fuelPriceInfo.isLiveCne ? '🟢 ' : '🟡 '}
            {fuelPriceInfo.source}
          </span>
        </div>

        {cheapestStation && (
          <div style={{ fontSize: '0.71rem', color: '#6ee7b7', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
            <MapPin size={12} />
            <span>
              Estación más económica cerca (CNE): <strong>{cheapestStation.razon}</strong> ({cheapestStation.direccion}, {cheapestStation.comuna}) — <strong>{formatClp(cheapestStation.precio)}/L</strong>
              {cheapestStation.distKm !== null ? ` a ${cheapestStation.distKm} km` : ''}
            </span>
          </div>
        )}

        {fuelPriceInfo.warning && (
          <div style={{ fontSize: '0.71rem', color: '#fbbf24', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
            <AlertCircle size={12} />
            <span>{fuelPriceInfo.warning}</span>
          </div>
        )}
      </div>

      {/* Acordeón: Detalle de Pórticos TAG y Peajes Detectados */}
      {tollsInfo && (
        <div
          style={{
            borderRadius: '8px',
            border: '1px solid rgba(99, 102, 241, 0.25)',
            background: 'rgba(99, 102, 241, 0.05)',
            overflow: 'hidden'
          }}
        >
          <button
            type="button"
            onClick={() => setShowTollDetails((prev) => !prev)}
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              color: '#e0e7ff',
              padding: '0.55rem 0.8rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              cursor: 'pointer',
              fontSize: '0.78rem',
              fontWeight: 600
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Receipt size={14} color="#818cf8" />
              {tollsInfo.items.length > 0
                ? `Ver detalle de ${tollsInfo.items.length} pórtico(s) TAG y peaje(s) en ruta`
                : 'Sin pórticos TAG ni peajes troncales en este trazado'}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.7rem', color: '#a5b4fc' }}>
              <span>Geoespacial MOP</span>
              {showTollDetails ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </span>
          </button>

          {showTollDetails && (
            <div style={{ padding: '0 0.8rem 0.75rem', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              {tollsInfo.items.length === 0 ? (
                <p style={{ margin: '0.6rem 0 0', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  El trazado vial no intersecta autopistas concesionadas con cobro TAG ni plazas de peaje troncales registradas.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.55rem' }}>
                  {tollsInfo.items.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.74rem',
                        padding: '0.4rem 0.55rem',
                        borderRadius: '6px',
                        background: 'rgba(15, 23, 42, 0.55)'
                      }}
                    >
                      <div>
                        <span
                          style={{
                            fontSize: '0.64rem',
                            fontWeight: 700,
                            padding: '1px 5px',
                            borderRadius: '4px',
                            marginRight: '6px',
                            background: item.tipo === 'TAG' ? 'rgba(56, 189, 248, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                            color: item.tipo === 'TAG' ? '#38bdf8' : '#fbbf24'
                          }}
                        >
                          {item.tipo}
                        </span>
                        <strong style={{ color: '#f1f5f9' }}>{item.name}</strong>
                        <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                          {item.concesionaria}
                        </span>
                      </div>
                      <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <strong style={{ color: '#c7d2fe' }}>{formatClp(item.totalCost)}</strong>
                        {isRoundTrip && (
                          <span style={{ display: 'block', fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                            ({formatClp(item.oneWayCost)} × 2)
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '0.55rem' }}>
                Fuente: {tollsInfo.source} · Tarifa aplicada: {BAND_LABELS[tollsInfo.effectiveBand] || 'Base'}.
              </div>
            </div>
          )}
        </div>
      )}

      {/* Panel de Configuración Gratuita: CNE Bencina en Línea + Precios Referenciales */}
      {showApiConfig && (
        <div
          style={{
            padding: '0.9rem',
            borderRadius: '10px',
            background: 'rgba(2, 6, 23, 0.72)',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.8rem'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
            <strong style={{ fontSize: '0.84rem', color: '#38bdf8' }}>
              ⚙️ Precios de Combustible y API Gratuita CNE
            </strong>
            <span style={{ fontSize: '0.68rem', color: '#6ee7b7' }}>
              Todo se guarda en tu dispositivo ($0 uso de nube)
            </span>
          </div>

          {/* 1. CNE Bencina en Línea (Gratis) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#e2e8f0' }}>
              1. API Oficial Gratuita CNE — Bencina en Línea (registro gratis en api.cne.cl)
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.5rem' }}>
              <input
                type="email"
                className="input-field"
                placeholder="Correo registrado en api.cne.cl"
                value={cneEmail}
                onChange={(e) => setCneEmail(e.target.value)}
                style={{ fontSize: '0.78rem', padding: '0.4rem 0.6rem' }}
              />
              <input
                type="password"
                className="input-field"
                placeholder="Contraseña api.cne.cl"
                value={cnePassword}
                onChange={(e) => setCnePassword(e.target.value)}
                style={{ fontSize: '0.78rem', padding: '0.4rem 0.6rem' }}
              />
            </div>
          </div>

          {/* 2. Precios Referenciales Editables CLP/L */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#e2e8f0' }}>
              2. Precios Locales de Combustible ($ CLP / Litro — respaldo inmediato sin API)
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.45rem' }}>
              {['93', '95', '97', 'DIESEL'].map((k) => (
                <div key={k}>
                  <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                    {k === 'DIESEL' ? 'Diésel' : `Gasolina ${k}`}
                  </label>
                  <input
                    type="number"
                    className="input-field"
                    value={manualPricesForm[k] || ''}
                    onChange={(e) => setManualPricesForm((prev) => ({ ...prev, [k]: e.target.value }))}
                    style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.45rem' }}
                  />
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowApiConfig(false)}
              style={{ fontSize: '0.76rem', padding: '0.4rem 0.8rem' }}
            >
              Cerrar
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSaveApiConfig}
              style={{ fontSize: '0.76rem', padding: '0.4rem 0.9rem', display: 'flex', alignItems: 'center', gap: '5px' }}
            >
              <CheckCircle2 size={14} />
              <span>Guardar y Aplicar</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default RouteCostBreakdown;
