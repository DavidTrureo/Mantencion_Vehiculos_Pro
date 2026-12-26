// Servicio de Análisis Acústico Automotriz (Web Audio API + FFT)
// 100% gratuito en el dispositivo: mide bandas de frecuencia y ritmo mecánico.

export const ACOUSTIC_ZONES = [
  { id: 'motor', label: 'Motor / Capó' },
  { id: 'correas', label: 'Correas / Poleas' },
  { id: 'frenos_ruedas', label: 'Ruedas / Frenos' },
  { id: 'escape', label: 'Escape / Bajos' }
];

/**
 * Convierte un Blob de audio a Base64 (sin prefijo data:...)
 */
export const blobToBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el audio grabado.'));
    reader.readAsDataURL(blob);
  });

/**
 * Determina el MIME soportado por MediaRecorder en el navegador/WebView actual
 */
export const getSupportedAudioMimeType = () => {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus'
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
};

/**
 * Calcula las bandas de frecuencia (Bajas, Medias, Altas) a partir de un espectro FFT
 */
export const extractFrequencyBands = (frequencyData, sampleRate, fftSize) => {
  const binHz = sampleRate / fftSize;
  let lowSum = 0;
  let lowCount = 0;
  let midSum = 0;
  let midCount = 0;
  let highSum = 0;
  let highCount = 0;

  let maxVal = 0;
  let maxIdx = 0;

  for (let i = 1; i < frequencyData.length; i++) {
    const hz = i * binHz;
    const val = frequencyData[i];

    if (val > maxVal) {
      maxVal = val;
      maxIdx = i;
    }

    if (hz >= 20 && hz < 180) {
      lowSum += val;
      lowCount++;
    } else if (hz >= 180 && hz < 1500) {
      midSum += val;
      midCount++;
    } else if (hz >= 1500 && hz <= 8000) {
      highSum += val;
      highCount++;
    }
  }

  const lowAvg = lowCount ? lowSum / lowCount : 0;
  const midAvg = midCount ? midSum / midCount : 0;
  const highAvg = highCount ? highSum / highCount : 0;
  const total = lowAvg + midAvg + highAvg || 1;

  return {
    lowPct: Math.round((lowAvg / total) * 100),
    midPct: Math.round((midAvg / total) * 100),
    highPct: Math.round((highAvg / total) * 100),
    dominantHz: Math.round(maxIdx * binHz),
    level: Math.min(100, Math.round(((lowAvg + midAvg + highAvg) / 3 / 255) * 160))
  };
};

/**
 * Resume múltiples muestras FFT capturadas durante la grabación
 */
export const summarizeAcousticSamples = (samples, durationSec) => {
  if (!samples || samples.length === 0) {
    return {
      lowPct: 34,
      midPct: 33,
      highPct: 33,
      dominantHz: 0,
      avgLevel: 0,
      isRhythmic: false,
      dominantBand: 'MEDIA',
      durationSec
    };
  }

  const n = samples.length;
  const lowPct = Math.round(samples.reduce((acc, s) => acc + s.lowPct, 0) / n);
  const midPct = Math.round(samples.reduce((acc, s) => acc + s.midPct, 0) / n);
  const highPct = Math.round(samples.reduce((acc, s) => acc + s.highPct, 0) / n);
  const avgLevel = Math.round(samples.reduce((acc, s) => acc + s.level, 0) / n);

  // Frecuencia dominante promedio ponderada por muestras con señal
  const activeSamples = samples.filter(s => s.level > 10);
  const dominantHz = activeSamples.length
    ? Math.round(activeSamples.reduce((acc, s) => acc + s.dominantHz, 0) / activeSamples.length)
    : Math.round(samples.reduce((acc, s) => acc + s.dominantHz, 0) / n);

  // Coeficiente de variación del nivel para detectar golpeteo rítmico vs sonido continuo
  const mean = avgLevel || 1;
  const variance = samples.reduce((acc, s) => acc + Math.pow(s.level - mean, 2), 0) / n;
  const stdDev = Math.sqrt(variance);
  const isRhythmic = stdDev / mean > 0.28;

  let dominantBand = 'MEDIA';
  if (lowPct >= midPct && lowPct >= highPct) dominantBand = 'BAJA';
  else if (highPct >= lowPct && highPct >= midPct) dominantBand = 'ALTA';

  return {
    lowPct,
    midPct,
    highPct,
    dominantHz,
    avgLevel,
    isRhythmic,
    dominantBand,
    durationSec
  };
};

/**
 * Motor empírico local de diagnóstico acústico (funciona 100% gratis y sin API Key)
 */
export const buildAcousticDiagnosis = (vehicle, profile, zone = 'motor') => {
  const marca = vehicle?.marca || 'Vehículo de Flota';
  const modelo = vehicle?.modelo || '';
  const km = vehicle?.kilometraje ? Number(vehicle.kilometraje) : 100000;
  const zoneLabel = ACOUSTIC_ZONES.find(z => z.id === zone)?.label || 'Motor / Capó';

  const { lowPct, midPct, highPct, dominantHz, avgLevel, isRhythmic, dominantBand, durationSec } = profile;

  if (avgLevel < 8) {
    return `🎙️ **Lectura Acústica Muy Baja (${durationSec}s en ${zoneLabel}):**\n\nEl micrófono captó un nivel de señal muy bajo (${avgLevel}%). Acerca el teléfono a 30–50 cm de la zona (${zoneLabel}) con el motor encendido (evitando tocar partes móviles o calientes) y vuelve a grabar.`;
  }

  const patternDesc = isRhythmic
    ? 'Patrón **rítmico / pulsante** (compatible con golpeteo mecánico cíclico por RPM)'
    : 'Patrón **continuo / sostenido** (compatible con roce, rodamiento o flujo constante)';

  const header = `🎙️ **Análisis Acústico Local — ${marca} ${modelo} (${km.toLocaleString('es-CL')} km)**
• **Zona medida:** ${zoneLabel} (${durationSec}s)
• **Perfil espectral:** Bajas ${lowPct}% · Medias ${midPct}% · Altas ${highPct}% (Pico aprox: **${dominantHz} Hz**)
• **Comportamiento:** ${patternDesc}\n\n`;

  if (dominantBand === 'ALTA') {
    if (zone === 'frenos_ruedas') {
      return `${header}🔧 **Pronóstico Probable (Frecuencia Alta — Frenos / Rodamientos):**
- **Desgaste de pastillas de freno o testigo metálico** rozando el disco, o **rodamiento de masa** con falta de lubricación.
- A los ${km.toLocaleString('es-CL')} km es habitual revisar espesor de pastillas y juego axial de masa.

📋 **Verificación recomendada:**
1. Inspeccionar espesor de pastillas (mínimo 3 mm) y estado de discos.
2. Girar la rueda elevada para detectar zumbido o juego en rodamiento.

💰 **Presupuesto estimado en Chile:** **$35.000 - $95.000 CLP** (pastillas o kit de rodamiento).`;
    }

    return `${header}🔧 **Pronóstico Probable (Frecuencia Alta — Correas / Poleas):**
- **Correa de accesorios (alternador/aire acondicionado)** cristalizada o destensada, o **rodamiento de polea tensora / bomba de agua** reseco.
- Si el chillido aumenta al acelerar o encender el A/C, prioriza revisión de correa y tensor.

📋 **Verificación recomendada:**
1. Revisar grietas o brillo excesivo en la correa Poly-V.
2. Comprobar juego y ruido en polea tensora, alternador y compresor.

💰 **Presupuesto estimado en Chile:** **$28.000 - $85.000 CLP** (correa + tensor/mano de obra).`;
  }

  if (dominantBand === 'BAJA') {
    if (zone === 'escape') {
      return `${header}🔧 **Pronóstico Probable (Frecuencia Baja — Escape / Soportes):**
- **Fuga en múltiple, junta flexible o silenciador**, o vibración de **soporte de goma/motor** fatigado.

📋 **Verificación recomendada:**
1. Revisar hollín o fuga de gases en flexibles y uniones del escape.
2. Inspeccionar soportes de motor y caja bajo carga.

💰 **Presupuesto estimado en Chile:** **$25.000 - $90.000 CLP** (soldadura/flexible o soporte).`;
    }

    return `${header}🔧 **Pronóstico Probable (Frecuencia Baja — Golpeteo / Vibración Grave):**
- ${isRhythmic
    ? 'Posible **golpeteo en tren alternativo (biela/bancada)**, **volante bimasa** fatigado o **soporte de motor** roto transmitiendo vibración grave.'
    : 'Posible **fuga en sistema de escape**, **admisión suelta** o **soporte de motor** vencido.'}
- ⚠️ **Precaución:** Si el golpeteo grave aumenta al acelerar en vacío, evita exigir el motor y revisa presión de aceite de inmediato.

📋 **Verificación recomendada:**
1. Medir presión de aceite en caliente y revisar nivel/estado del lubricante.
2. Inspeccionar soportes de motor y posibles fugas en múltiple de escape.

💰 **Presupuesto estimado en Chile:** **$45.000 - $180.000+ CLP** según origen (soporte vs. ajuste interno).`;
  }

  return `${header}🔧 **Pronóstico Probable (Frecuencia Media — Tren Valvular / Inyección):**
- ${isRhythmic
    ? 'Tictac o golpeteo rítmico compatible con **taqués hidráulicos**, **holgura de válvulas**, **cadena de distribución** con tensor fatigado o **inyectores** con suciedad.'
    : 'Zumbido medio compatible con **bomba de dirección/combustible**, **alternador** o **ventilador/electroventilador**.'}
- En vehículos con ${km.toLocaleString('es-CL')} km conviene verificar calidad/viscosidad de aceite y realizar escaneo OBD-II.

📋 **Verificación recomendada:**
1. Comprobar nivel y viscosidad del aceite de motor.
2. Escaneo OBD-II para descartar códigos de falla de encendido (**P0300**) o distribución (**P0016**).

💰 **Presupuesto estimado en Chile:** **$25.000 - $120.000 CLP** (diagnóstico, limpieza de inyectores o mantención de distribución).`;
};
