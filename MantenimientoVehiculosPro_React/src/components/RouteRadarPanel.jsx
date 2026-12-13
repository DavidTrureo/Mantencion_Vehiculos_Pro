import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Radar,
  RefreshCw,
  MapPin,
  PlusCircle,
  ExternalLink,
  Trash2,
  Eye,
  EyeOff,
  AlertTriangle
} from 'lucide-react';
import {
  RADAR_CATEGORIES,
  FLEET_ALERT_TYPES,
  fetchRoutePoisAndAlerts,
  reportFleetAlert,
  dismissFleetAlert,
  buildWazeNavigationUrl
} from '../services/routeRadarService';

const formatTimeAgo = (ts) => {
  const mins = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (mins < 60) return `hace ${mins} min`;
  const h = Math.floor(mins / 60);
  return `hace ${h}h ${mins % 60}m`;
};

const RouteRadarPanel = ({
  coordinates = [],
  destCoords = null,
  routeDistanceKm = 0,
  reporterName = 'Conductor',
  onVisiblePoisChange = null,
  onFocusPoi = null,
  onNotify = null
}) => {
  const [loading, setLoading] = useState(false);
  const [radarData, setRadarData] = useState({ items: [], counts: {}, source: '', error: null });
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [showOnMap, setShowOnMap] = useState(true);
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportTypeId, setReportTypeId] = useState(FLEET_ALERT_TYPES[0].id);
  const [reportNote, setReportNote] = useState('');
  const [reportPositionPct, setReportPositionPct] = useState(50);
  const [reloadNonce, setReloadNonce] = useState(0);

  const coordsRef = useRef(coordinates);
  const onVisiblePoisChangeRef = useRef(onVisiblePoisChange);
  coordsRef.current = coordinates;
  onVisiblePoisChangeRef.current = onVisiblePoisChange;

  const coordsKey = coordinates && coordinates.length >= 2
    ? `${coordinates.length}:${coordinates[0]?.[0]?.toFixed(4)},${coordinates[0]?.[1]?.toFixed(4)}->${coordinates[coordinates.length - 1]?.[0]?.toFixed(4)},${coordinates[coordinates.length - 1]?.[1]?.toFixed(4)}`
    : '';

  useEffect(() => {
    let active = true;
    if (!coordsKey) {
      setRadarData({ items: [], counts: {}, source: '', error: null });
      return;
    }

    setLoading(true);
    fetchRoutePoisAndAlerts(coordsRef.current, routeDistanceKm)
      .then((res) => {
        if (active) setRadarData(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [coordsKey, routeDistanceKm, reloadNonce]);

  const filteredItems = useMemo(() => {
    const list = radarData.items || [];
    if (activeFilter === 'ALL') return list;
    if (activeFilter === 'BATHROOM') {
      return list.filter((i) => i.category === 'BATHROOM' || i.hasBathrooms);
    }
    if (activeFilter === 'FOOD') {
      return list.filter((i) => i.category === 'FOOD' || i.hasFood);
    }
    if (activeFilter === 'ALERT') {
      return list.filter((i) => i.isLiveFleetAlert);
    }
    return list.filter((i) => i.category === activeFilter);
  }, [radarData.items, activeFilter]);

  // Sincronizar marcadores visibles en el mapa Leaflet
  useEffect(() => {
    if (onVisiblePoisChangeRef.current) {
      onVisiblePoisChangeRef.current(showOnMap ? filteredItems.slice(0, 45) : []);
    }
  }, [filteredItems, showOnMap]);

  const handleCreateFleetAlert = (e) => {
    e.preventDefault();
    const pts = coordsRef.current;
    if (!pts || pts.length < 2) return;

    const idx = Math.min(pts.length - 1, Math.max(0, Math.round((reportPositionPct / 100) * (pts.length - 1))));
    const [lat, lng] = pts[idx];

    reportFleetAlert({
      typeId: reportTypeId,
      note: reportNote,
      lat,
      lng,
      reporterName
    });

    setReportNote('');
    setShowReportForm(false);
    setReloadNonce((n) => n + 1);
    if (onNotify) {
      onNotify({ message: '🚨 Aviso en ruta publicado para toda la flota (vigente 2 horas).', type: 'success' });
    }
  };

  const handleDismissAlert = (alertId) => {
    dismissFleetAlert(alertId);
    setReloadNonce((n) => n + 1);
  };

  if (!coordsKey) {
    return null;
  }

  const filterChips = [
    { id: 'ALL', icon: '🗺️', label: 'Todos', count: radarData.counts?.ALL || 0, color: '#38bdf8' },
    { id: 'FUEL', icon: '⛽', label: 'Bencineras', count: radarData.counts?.FUEL || 0, color: '#f59e0b' },
    { id: 'REST', icon: '🛏️', label: 'Descanso', count: radarData.counts?.REST || 0, color: '#10b981' },
    { id: 'BATHROOM', icon: '🚻', label: 'Baños', count: radarData.counts?.BATHROOM || 0, color: '#06b6d4' },
    { id: 'FOOD', icon: '🍔', label: 'Comida', count: radarData.counts?.FOOD || 0, color: '#fb923c' },
    { id: 'POLICE', icon: '🚔', label: 'Carabineros', count: radarData.counts?.POLICE || 0, color: '#22c55e' },
    { id: 'FISCAL', icon: '📋', label: 'Fiscaliz. / Radar', count: radarData.counts?.FISCAL || 0, color: '#ef4444' },
    { id: 'ALERT', icon: '🚨', label: 'Alertas Flota', count: radarData.counts?.ALERT || 0, color: '#f43f5e' }
  ];

  const wazeUrl = buildWazeNavigationUrl(destCoords || coordinates[coordinates.length - 1]);

  return (
    <div
      style={{
        borderRadius: '14px',
        background: 'linear-gradient(145deg, rgba(15, 23, 42, 0.85) 0%, rgba(17, 24, 39, 0.72) 100%)',
        border: '1px solid rgba(16, 185, 129, 0.28)',
        padding: '1.05rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem'
      }}
    >
      {/* Header del Radar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Radar size={18} color="#10b981" />
          <h4 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 700, color: '#f8fafc' }}>
            Radar de Servicios y Alertas en Ruta
          </h4>
          {loading && (
            <span style={{ fontSize: '0.7rem', color: '#38bdf8' }}>Escaneando vía...</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowOnMap((v) => !v)}
            style={{ fontSize: '0.7rem', padding: '0.28rem 0.55rem', display: 'flex', alignItems: 'center', gap: '4px' }}
            title="Mostrar u ocultar íconos en el mapa"
          >
            {showOnMap ? <Eye size={12} color="#10b981" /> : <EyeOff size={12} />}
            <span>{showOnMap ? 'Mapa ON' : 'Mapa OFF'}</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowReportForm((v) => !v)}
            style={{
              fontSize: '0.7rem',
              padding: '0.28rem 0.55rem',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              borderColor: 'rgba(244, 63, 94, 0.45)',
              color: '#fda4af'
            }}
          >
            <PlusCircle size={12} />
            <span>Reportar Aviso</span>
          </button>

          <a
            href={wazeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary"
            style={{
              fontSize: '0.7rem',
              padding: '0.28rem 0.55rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              textDecoration: 'none',
              color: '#7dd3fc',
              borderColor: 'rgba(56, 189, 248, 0.35)'
            }}
            title="Abrir destino en Waze Live para contrastar alertas comunitarias en tiempo real"
          >
            <ExternalLink size={12} />
            <span>Waze Live</span>
          </a>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setReloadNonce((n) => n + 1)}
            disabled={loading}
            style={{ fontSize: '0.7rem', padding: '0.28rem 0.45rem' }}
            title="Re-escanear ruta"
          >
            <RefreshCw size={12} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {/* Formulario rápido para publicar reporte de flota en vivo */}
      {showReportForm && (
        <form
          onSubmit={handleCreateFleetAlert}
          style={{
            padding: '0.75rem',
            borderRadius: '10px',
            background: 'rgba(244, 63, 94, 0.08)',
            border: '1px solid rgba(244, 63, 94, 0.32)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem'
          }}
        >
          <strong style={{ fontSize: '0.78rem', color: '#fda4af' }}>
            🚨 Publicar aviso en tiempo real en esta ruta (vigencia 2 hrs · gratis)
          </strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.5rem' }}>
            <select
              className="input-field"
              value={reportTypeId}
              onChange={(e) => setReportTypeId(e.target.value)}
              style={{ fontSize: '0.76rem', padding: '0.35rem 0.5rem' }}
            >
              {FLEET_ALERT_TYPES.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>

            <input
              type="text"
              className="input-field"
              placeholder="Referencia (Ej: Salida Lampa, km 32, control papeles)"
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
              style={{ fontSize: '0.76rem', padding: '0.35rem 0.55rem' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <label style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', flex: 1, minWidth: '180px' }}>
              Ubicación aproximada en ruta: <strong>km {((routeDistanceKm * reportPositionPct) / 100).toFixed(1)}</strong> ({reportPositionPct}%)
              <input
                type="range"
                min="0"
                max="100"
                value={reportPositionPct}
                onChange={(e) => setReportPositionPct(Number(e.target.value))}
                style={{ width: '100%', marginTop: '3px' }}
              />
            </label>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowReportForm(false)}
                style={{ fontSize: '0.72rem', padding: '0.35rem 0.65rem' }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ fontSize: '0.72rem', padding: '0.35rem 0.8rem', background: '#e11d48', border: 'none' }}
              >
                Publicar Alerta
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filtros por categoría */}
      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
        {filterChips.map((chip) => {
          const isSelected = activeFilter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => setActiveFilter(chip.id)}
              style={{
                padding: '0.28rem 0.58rem',
                borderRadius: '999px',
                fontSize: '0.71rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                background: isSelected ? `${chip.color}26` : 'rgba(255,255,255,0.03)',
                border: isSelected ? `1px solid ${chip.color}` : '1px solid rgba(255,255,255,0.1)',
                color: isSelected ? '#ffffff' : 'var(--text-secondary)'
              }}
            >
              <span>{chip.icon}</span>
              <span>{chip.label}</span>
              <span
                style={{
                  fontSize: '0.65rem',
                  padding: '0 5px',
                  borderRadius: '999px',
                  background: 'rgba(0,0,0,0.35)',
                  color: chip.count > 0 ? chip.color : 'var(--text-muted)'
                }}
              >
                {chip.count}
              </span>
            </button>
          );
        })}
      </div>

      {radarData.error && (
        <div style={{ fontSize: '0.72rem', color: '#fbbf24', display: 'flex', alignItems: 'center', gap: '5px' }}>
          <AlertTriangle size={13} />
          <span>{radarData.error}</span>
        </div>
      )}

      {/* Listado scrolleable de puntos ordenados por km de avance */}
      <div
        style={{
          maxHeight: '220px',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.4rem',
          paddingRight: '2px'
        }}
      >
        {loading && filteredItems.length === 0 ? (
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', padding: '0.75rem', textAlign: 'center' }}>
            Buscando bencineras, zonas de descanso, baños, comida, Carabineros y puntos de control en OpenStreetMap...
          </div>
        ) : filteredItems.length === 0 ? (
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', padding: '0.7rem', textAlign: 'center', background: 'rgba(0,0,0,0.2)', borderRadius: '8px' }}>
            No se encontraron puntos en esta categoría a lo largo del trazado. Prueba con <strong>Todos</strong> o reporta un aviso en ruta.
          </div>
        ) : (
          filteredItems.map((poi) => {
            const meta = RADAR_CATEGORIES[poi.category] || RADAR_CATEGORIES.ALERT;
            return (
              <div
                key={poi.id}
                onClick={() => onFocusPoi && onFocusPoi(poi)}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.6rem',
                  padding: '0.48rem 0.65rem',
                  borderRadius: '8px',
                  background: poi.isLiveFleetAlert ? 'rgba(244, 63, 94, 0.12)' : 'rgba(15, 23, 42, 0.55)',
                  border: poi.isLiveFleetAlert ? '1px solid rgba(244, 63, 94, 0.38)' : '1px solid rgba(255,255,255,0.06)',
                  cursor: 'pointer'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                  <span
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '8px',
                      background: meta.bg,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.9rem',
                      flexShrink: 0
                    }}
                  >
                    {poi.isLiveFleetAlert ? '🚨' : meta.icon}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.77rem', fontWeight: 700, color: '#f1f5f9', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {poi.name}
                    </div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {poi.subtitle}
                      {poi.isLiveFleetAlert && ` · Por ${poi.reporterName} (${formatTimeAgo(poi.createdAt)})`}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ fontSize: '0.73rem', fontWeight: 700, color: meta.color, display: 'block' }}>
                      km {poi.kmAlongRoute}
                    </span>
                    <span style={{ fontSize: '0.64rem', color: 'var(--text-muted)' }}>
                      {poi.distanceFromRouteM < 1000 ? `a ${poi.distanceFromRouteM}m` : `a ${(poi.distanceFromRouteM / 1000).toFixed(1)}km`}
                    </span>
                  </div>

                  {poi.isLiveFleetAlert ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDismissAlert(poi.id);
                      }}
                      title="Eliminar aviso"
                      style={{ background: 'transparent', border: 'none', color: '#fda4af', cursor: 'pointer', padding: '2px' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  ) : (
                    <MapPin size={13} color="#64748b" />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.3rem' }}>
        <span>Servicios y unidades fijas: OpenStreetMap Overpass API (Gratis) · Controles móviles: Alertas de Flota + Waze Live.</span>
      </div>
    </div>
  );
};

export default RouteRadarPanel;
