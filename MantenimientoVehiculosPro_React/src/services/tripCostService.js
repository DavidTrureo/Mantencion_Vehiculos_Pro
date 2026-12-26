/**
 * Servicio Integral 100% Gratuito de Costos de Desplazamiento en Chile (0 costo de nube / 0 APIs de pago)
 * 1. Consumo de combustible por Marca, Modelo y Año (Catálogo Consumo Vehicular Chile + API gratuita EPA FuelEconomy.gov)
 * 2. Precio del combustible en tiempo real (API gratuita CNE Bencina en Línea v4 + precios referenciales editables)
 * 3. TAG urbanos y Peajes interurbanos en Chile (Motor Geoespacial gratuito sobre trazado OSRM + tarifario MOP/Concesionarias)
 * 4. Cálculo de Hora Hombre (HH) y Pago al Conductor por viaje (legislación laboral Chile, costo empresa, horas extras)
 */

import { calculateHaversineDistanceKm } from './routingService';

const STORAGE_KEYS = {
  CNE_CONFIG: 'vehiculospro_cne_config',
  CNE_CACHE: 'vehiculospro_cne_prices_cache',
  FUEL_PRICES_MANUAL: 'vehiculospro_fuel_prices_clp',
  VEHICLE_OVERRIDES: 'vehiculospro_vehicle_fuel_overrides',
  EPA_CACHE: 'vehiculospro_epa_fuel_cache',
  DRIVER_PAY_CONFIG: 'vehiculospro_driver_pay_config'
};

// Precios referenciales promedio en Chile ($ CLP/litro) - Editables y reemplazables por CNE en vivo
export const DEFAULT_CHILE_FUEL_PRICES = {
  '93': 1275,
  '95': 1315,
  '97': 1365,
  'DIESEL': 1035
};

export const FUEL_TYPE_LABELS = {
  '93': 'Gasolina 93 Oct.',
  '95': 'Gasolina 95 Oct.',
  '97': 'Gasolina 97 Oct.',
  'DIESEL': 'Petróleo Diésel'
};

export const VEHICLE_TOLL_CATEGORIES = [
  { id: 'CAT1', label: 'Cat. 1 — Auto / Camioneta / SUV', urbanMult: 1.0, interurbanMult: 1.0 },
  { id: 'CAT2', label: 'Cat. 2 — Bus / Camión 2 Ejes', urbanMult: 2.0, interurbanMult: 1.85 },
  { id: 'CAT3', label: 'Cat. 3 — Camión +2 Ejes / Remolque', urbanMult: 3.0, interurbanMult: 3.1 },
  { id: 'CAT4', label: 'Cat. 4 — Motocicleta', urbanMult: 0.45, interurbanMult: 0.35 }
];

export const TAG_TIME_BANDS = [
  { id: 'AUTO', label: 'Automático (Hora actual Chile)' },
  { id: 'BASE', label: 'Tarifa Base (Fuera de Punta)' },
  { id: 'PUNTA', label: 'Tarifa Punta (Alta Congestión)' },
  { id: 'SATURACION', label: 'Tarifa Saturación (Hora Crítica)' }
];

// Configuración por defecto de Hora Hombre (HH) y Pago al Conductor en Chile
export const DEFAULT_DRIVER_PAY_CONFIG = {
  mode: 'HOURLY',            // 'HOURLY' | 'PER_TRIP' | 'PER_KM'
  calcMethod: 'SALARY',      // 'SALARY' (desde sueldo mensual) | 'DIRECT_RATE' (valor HH manual)
  monthlySalaryClp: 750000,  // Sueldo bruto mensual referencial conductor en Chile ($ CLP)
  monthlyHours: 180,         // Jornada mensual estándar Chile (~42h semanales = ~180h/mes)
  employerCostPct: 20,       // Leyes sociales / costo empresa % (AFC, Mutual, SIS, vacaciones, gratificación)
  directHourlyRateClp: 5000, // Valor Hora Hombre directo ($ CLP/hora)
  loadingWaitMin: 30,        // Minutos adicionales de carga, descarga y espera por viaje
  isOvertime: false,         // Recargo Hora Extra +50% (Art. 32 Código del Trabajo Chile)
  fixedPerTripClp: 15000,    // Bono / pago fijo por viaje ($ CLP)
  perKmRateClp: 180          // Pago por km conducido ($ CLP/km)
};

// ============================================================================
// 1. CATÁLOGO HOMOLOGADO CONSUMO VEHICULAR CHILE (MINISTERIO DE ENERGÍA)
// Rendimientos en km/L (ciudad, carretera, mixto) para modelos populares en Chile
// ============================================================================
const CHILE_CONSUMO_CATALOG = [
  // Camionetas / Pickups (Flotas en Chile)
  { marca: 'toyota', modelo: 'hilux', city: 9.8, highway: 12.6, combined: 11.4, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'mitsubishi', modelo: 'l200', city: 10.2, highway: 13.4, combined: 12.0, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'nissan', modelo: 'navara', city: 9.9, highway: 13.2, combined: 11.8, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'nissan', modelo: 'np300', city: 10.0, highway: 13.1, combined: 11.7, fuel: 'DIESEL', category: 'CAT1', baseYear: 2020 },
  { marca: 'ford', modelo: 'ranger', city: 9.4, highway: 12.4, combined: 11.1, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'ford', modelo: 'f-150', city: 6.8, highway: 9.6, combined: 8.2, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'chevrolet', modelo: 'd-max', city: 10.4, highway: 13.5, combined: 12.1, fuel: 'DIESEL', category: 'CAT1', baseYear: 2020 },
  { marca: 'isuzu', modelo: 'd-max', city: 10.5, highway: 13.6, combined: 12.2, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'chevrolet', modelo: 'silverado', city: 6.5, highway: 9.4, combined: 8.0, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'maxus', modelo: 't60', city: 9.7, highway: 12.9, combined: 11.5, fuel: 'DIESEL', category: 'CAT1', baseYear: 2022 },
  { marca: 'maxus', modelo: 't90', city: 9.6, highway: 12.8, combined: 11.4, fuel: 'DIESEL', category: 'CAT1', baseYear: 2023 },
  { marca: 'volkswagen', modelo: 'amarok', city: 9.5, highway: 12.5, combined: 11.2, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'mazda', modelo: 'bt-50', city: 10.1, highway: 13.2, combined: 11.8, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'peugeot', modelo: 'landtrek', city: 10.0, highway: 13.1, combined: 11.7, fuel: 'DIESEL', category: 'CAT1', baseYear: 2022 },
  { marca: 'great wall', modelo: 'poer', city: 9.6, highway: 12.6, combined: 11.3, fuel: 'DIESEL', category: 'CAT1', baseYear: 2022 },
  { marca: 'great wall', modelo: 'wingle', city: 9.4, highway: 12.3, combined: 11.0, fuel: 'DIESEL', category: 'CAT1', baseYear: 2020 },
  { marca: 'ssangyong', modelo: 'musso', city: 9.5, highway: 12.7, combined: 11.3, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'ram', modelo: '700', city: 11.5, highway: 15.8, combined: 13.8, fuel: '93', category: 'CAT1', baseYear: 2022 },
  { marca: 'ram', modelo: '1500', city: 6.4, highway: 9.2, combined: 7.8, fuel: '95', category: 'CAT1', baseYear: 2021 },

  // Furgones, Vans y Utilitarios de Carga
  { marca: 'peugeot', modelo: 'partner', city: 15.8, highway: 20.4, combined: 18.4, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'citroen', modelo: 'berlingo', city: 15.9, highway: 20.5, combined: 18.5, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'peugeot', modelo: 'boxer', city: 10.2, highway: 13.2, combined: 11.9, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'citroen', modelo: 'jumper', city: 10.2, highway: 13.2, combined: 11.9, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'fiat', modelo: 'fiorino', city: 11.8, highway: 15.6, combined: 13.9, fuel: '93', category: 'CAT1', baseYear: 2021 },
  { marca: 'fiat', modelo: 'ducato', city: 10.1, highway: 13.0, combined: 11.7, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'renault', modelo: 'kangoo', city: 14.5, highway: 18.8, combined: 16.9, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'renault', modelo: 'master', city: 9.8, highway: 12.6, combined: 11.4, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'mercedes-benz', modelo: 'sprinter', city: 9.5, highway: 12.4, combined: 11.1, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'mercedes-benz', modelo: 'vito', city: 11.8, highway: 15.4, combined: 13.8, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'ford', modelo: 'transit', city: 10.3, highway: 13.3, combined: 12.0, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'maxus', modelo: 'deliver', city: 9.2, highway: 12.1, combined: 10.8, fuel: 'DIESEL', category: 'CAT1', baseYear: 2022 },
  { marca: 'maxus', modelo: 'v80', city: 9.6, highway: 12.5, combined: 11.2, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'toyota', modelo: 'hiace', city: 9.6, highway: 12.8, combined: 11.4, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'hyundai', modelo: 'h-1', city: 9.8, highway: 13.1, combined: 11.6, fuel: 'DIESEL', category: 'CAT1', baseYear: 2020 },
  { marca: 'hyundai', modelo: 'staria', city: 10.2, highway: 13.5, combined: 12.0, fuel: 'DIESEL', category: 'CAT1', baseYear: 2022 },
  { marca: 'hyundai', modelo: 'porter', city: 9.4, highway: 12.2, combined: 10.9, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'kia', modelo: 'frontier', city: 9.5, highway: 12.3, combined: 11.0, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'chevrolet', modelo: 'n400', city: 11.4, highway: 15.1, combined: 13.4, fuel: '93', category: 'CAT1', baseYear: 2022 },
  { marca: 'suzuki', modelo: 'carry', city: 12.1, highway: 15.5, combined: 13.9, fuel: '93', category: 'CAT1', baseYear: 2021 },

  // Camiones Livianos y Medianos
  { marca: 'isuzu', modelo: 'npr', city: 6.2, highway: 8.4, combined: 7.4, fuel: 'DIESEL', category: 'CAT2', baseYear: 2021 },
  { marca: 'isuzu', modelo: 'nqr', city: 5.8, highway: 7.9, combined: 6.9, fuel: 'DIESEL', category: 'CAT2', baseYear: 2021 },
  { marca: 'hino', modelo: '300', city: 6.4, highway: 8.6, combined: 7.6, fuel: 'DIESEL', category: 'CAT2', baseYear: 2021 },
  { marca: 'hino', modelo: '500', city: 4.5, highway: 6.2, combined: 5.4, fuel: 'DIESEL', category: 'CAT2', baseYear: 2021 },
  { marca: 'fuso', modelo: 'canter', city: 6.3, highway: 8.5, combined: 7.5, fuel: 'DIESEL', category: 'CAT2', baseYear: 2021 },
  { marca: 'jac', modelo: 'sunray', city: 9.2, highway: 12.0, combined: 10.8, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },

  // Sedanes, Hatchbacks y SUVs populares en Chile
  { marca: 'toyota', modelo: 'yaris', city: 14.2, highway: 19.6, combined: 17.2, fuel: '93', category: 'CAT1', baseYear: 2021 },
  { marca: 'toyota', modelo: 'corolla', city: 13.5, highway: 18.8, combined: 16.4, fuel: '93', category: 'CAT1', baseYear: 2021 },
  { marca: 'toyota', modelo: 'rav4', city: 12.1, highway: 16.5, combined: 14.5, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'suzuki', modelo: 'swift', city: 16.4, highway: 21.8, combined: 19.4, fuel: '93', category: 'CAT1', baseYear: 2021 },
  { marca: 'suzuki', modelo: 'baleno', city: 15.5, highway: 20.6, combined: 18.3, fuel: '93', category: 'CAT1', baseYear: 2022 },
  { marca: 'suzuki', modelo: 'jimny', city: 12.8, highway: 16.2, combined: 14.7, fuel: '93', category: 'CAT1', baseYear: 2021 },
  { marca: 'suzuki', modelo: 'vitara', city: 13.8, highway: 18.2, combined: 16.3, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'chevrolet', modelo: 'sail', city: 13.6, highway: 18.9, combined: 16.5, fuel: '93', category: 'CAT1', baseYear: 2021 },
  { marca: 'chevrolet', modelo: 'onix', city: 14.8, highway: 20.5, combined: 17.9, fuel: '93', category: 'CAT1', baseYear: 2022 },
  { marca: 'chevrolet', modelo: 'tracker', city: 12.8, highway: 17.6, combined: 15.4, fuel: '95', category: 'CAT1', baseYear: 2022 },
  { marca: 'kia', modelo: 'morning', city: 15.8, highway: 21.4, combined: 18.9, fuel: '93', category: 'CAT1', baseYear: 2021 },
  { marca: 'kia', modelo: 'rio', city: 13.5, highway: 18.8, combined: 16.4, fuel: '93', category: 'CAT1', baseYear: 2021 },
  { marca: 'kia', modelo: 'soluto', city: 13.4, highway: 18.6, combined: 16.2, fuel: '93', category: 'CAT1', baseYear: 2022 },
  { marca: 'kia', modelo: 'sportage', city: 10.6, highway: 15.2, combined: 13.1, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'hyundai', modelo: 'accent', city: 13.6, highway: 19.0, combined: 16.5, fuel: '93', category: 'CAT1', baseYear: 2021 },
  { marca: 'hyundai', modelo: 'grand i10', city: 15.6, highway: 21.0, combined: 18.6, fuel: '93', category: 'CAT1', baseYear: 2021 },
  { marca: 'hyundai', modelo: 'tucson', city: 10.8, highway: 15.4, combined: 13.3, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'hyundai', modelo: 'creta', city: 12.2, highway: 16.9, combined: 14.8, fuel: '93', category: 'CAT1', baseYear: 2022 },
  { marca: 'nissan', modelo: 'versa', city: 13.8, highway: 19.2, combined: 16.8, fuel: '93', category: 'CAT1', baseYear: 2021 },
  { marca: 'nissan', modelo: 'kicks', city: 13.1, highway: 17.9, combined: 15.8, fuel: '93', category: 'CAT1', baseYear: 2021 },
  { marca: 'nissan', modelo: 'x-trail', city: 10.4, highway: 14.8, combined: 12.8, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'peugeot', modelo: '208', city: 15.5, highway: 21.2, combined: 18.7, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'peugeot', modelo: '2008', city: 14.8, highway: 19.8, combined: 17.6, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'peugeot', modelo: '3008', city: 14.2, highway: 19.2, combined: 17.0, fuel: 'DIESEL', category: 'CAT1', baseYear: 2021 },
  { marca: 'chery', modelo: 'tiggo 2', city: 11.8, highway: 16.2, combined: 14.2, fuel: '93', category: 'CAT1', baseYear: 2022 },
  { marca: 'chery', modelo: 'tiggo 7', city: 10.9, highway: 15.4, combined: 13.4, fuel: '95', category: 'CAT1', baseYear: 2022 },
  { marca: 'chery', modelo: 'tiggo 8', city: 10.2, highway: 14.6, combined: 12.6, fuel: '95', category: 'CAT1', baseYear: 2022 },
  { marca: 'mg', modelo: 'zs', city: 12.0, highway: 16.5, combined: 14.5, fuel: '93', category: 'CAT1', baseYear: 2022 },
  { marca: 'mg', modelo: '3', city: 13.2, highway: 18.1, combined: 15.9, fuel: '93', category: 'CAT1', baseYear: 2022 },
  { marca: 'mazda', modelo: 'cx-5', city: 11.4, highway: 16.1, combined: 14.0, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'mazda', modelo: '3', city: 12.6, highway: 17.8, combined: 15.5, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'honda', modelo: 'cr-v', city: 11.8, highway: 16.4, combined: 14.3, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'subaru', modelo: 'forester', city: 10.6, highway: 15.2, combined: 13.1, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'subaru', modelo: 'xv', city: 11.4, highway: 16.0, combined: 13.9, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'volkswagen', modelo: 'gol', city: 12.8, highway: 17.9, combined: 15.6, fuel: '93', category: 'CAT1', baseYear: 2020 },
  { marca: 'volkswagen', modelo: 'polo', city: 13.8, highway: 19.1, combined: 16.7, fuel: '95', category: 'CAT1', baseYear: 2021 },
  { marca: 'volkswagen', modelo: 't-cross', city: 13.2, highway: 18.2, combined: 15.9, fuel: '95', category: 'CAT1', baseYear: 2022 }
];

// ============================================================================
// 2. RED GEOESPACIAL DE PÓRTICOS TAG Y PEAJES DE CHILE (TARIFARIO MOP/CONCESIONARIAS)
// 100% Local y Gratuito - Valores en CLP para Categoría 1 (Auto / Camioneta)
// ============================================================================
export const CHILE_TOLL_POINTS = [
  // --- AUTOPISTA CENTRAL (EJE NORTE-SUR) ---
  { id: 'AC_PA1', concesionaria: 'Autopista Central', name: 'Pórtico Lo Blanco / San Bernardo (PA1)', tipo: 'TAG', lat: -33.5620, lng: -70.7065, radiusM: 180, base: 430, punta: 860, saturacion: 1290 },
  { id: 'AC_PA3', concesionaria: 'Autopista Central', name: 'Pórtico El Parrón / Departamental (PA3)', tipo: 'TAG', lat: -33.5020, lng: -70.6695, radiusM: 180, base: 490, punta: 980, saturacion: 1470 },
  { id: 'AC_PA5', concesionaria: 'Autopista Central', name: 'Pórtico Carlos Valdovinos / Rondizzoni (PA5)', tipo: 'TAG', lat: -33.4655, lng: -70.6620, radiusM: 180, base: 520, punta: 1040, saturacion: 1560 },
  { id: 'AC_PA7', concesionaria: 'Autopista Central', name: 'Pórtico Alameda / Mapocho Centro (PA7)', tipo: 'TAG', lat: -33.4400, lng: -70.6612, radiusM: 180, base: 560, punta: 1120, saturacion: 1680 },
  { id: 'AC_PA9', concesionaria: 'Autopista Central', name: 'Pórtico Dorsal / 14 de la Fama (PA9)', tipo: 'TAG', lat: -33.3955, lng: -70.6745, radiusM: 180, base: 490, punta: 980, saturacion: 1470 },
  { id: 'AC_PA11', concesionaria: 'Autopista Central', name: 'Pórtico Quilicura / Vespucio Norte (PA11)', tipo: 'TAG', lat: -33.3560, lng: -70.7070, radiusM: 200, base: 440, punta: 880, saturacion: 1320 },
  { id: 'AC_GV1', concesionaria: 'Autopista Central (G. Velásquez)', name: 'Pórtico Gral. Velásquez / Alameda', tipo: 'TAG', lat: -33.4570, lng: -70.6925, radiusM: 180, base: 470, punta: 940, saturacion: 1410 },
  { id: 'AC_GV2', concesionaria: 'Autopista Central (G. Velásquez)', name: 'Pórtico Gral. Velásquez / Lo Espejo', tipo: 'TAG', lat: -33.5160, lng: -70.6980, radiusM: 180, base: 450, punta: 900, saturacion: 1350 },

  // --- COSTANERA NORTE ---
  { id: 'CN_P1', concesionaria: 'Costanera Norte', name: 'Pórtico Enlace Ruta 68 / Pudahuel', tipo: 'TAG', lat: -33.4375, lng: -70.7795, radiusM: 200, base: 410, punta: 820, saturacion: 1230 },
  { id: 'CN_P2', concesionaria: 'Costanera Norte', name: 'Pórtico Carrascal / Gral. Velásquez', tipo: 'TAG', lat: -33.4282, lng: -70.7145, radiusM: 180, base: 480, punta: 960, saturacion: 1440 },
  { id: 'CN_P3', concesionaria: 'Costanera Norte', name: 'Pórtico Autopista Central / Independencia', tipo: 'TAG', lat: -33.4310, lng: -70.6625, radiusM: 180, base: 540, punta: 1080, saturacion: 1620 },
  { id: 'CN_P4', concesionaria: 'Costanera Norte', name: 'Pórtico Bellavista / Salvador', tipo: 'TAG', lat: -33.4318, lng: -70.6280, radiusM: 180, base: 590, punta: 1180, saturacion: 1770 },
  { id: 'CN_P5', concesionaria: 'Costanera Norte', name: 'Pórtico Lo Saldes / Pedro de Valdivia', tipo: 'TAG', lat: -33.4148, lng: -70.6068, radiusM: 180, base: 620, punta: 1240, saturacion: 1860 },
  { id: 'CN_P6', concesionaria: 'Costanera Norte', name: 'Pórtico Kennedy / Estoril - Tabancura', tipo: 'TAG', lat: -33.3895, lng: -70.5475, radiusM: 200, base: 550, punta: 1100, saturacion: 1650 },

  // --- VESPUCIO NORTE EXPRESS ---
  { id: 'VN_1', concesionaria: 'Vespucio Norte', name: 'Pórtico Ruta 78 / Ruta 68 (Pudahuel)', tipo: 'TAG', lat: -33.4525, lng: -70.7715, radiusM: 200, base: 440, punta: 880, saturacion: 1320 },
  { id: 'VN_2', concesionaria: 'Vespucio Norte', name: 'Pórtico Aeropuerto / Enea', tipo: 'TAG', lat: -33.4180, lng: -70.7830, radiusM: 200, base: 490, punta: 980, saturacion: 1470 },
  { id: 'VN_3', concesionaria: 'Vespucio Norte', name: 'Pórtico Miraflores / Ruta 5 Norte', tipo: 'TAG', lat: -33.3685, lng: -70.7425, radiusM: 200, base: 510, punta: 1020, saturacion: 1530 },
  { id: 'VN_4', concesionaria: 'Vespucio Norte', name: 'Pórtico Independencia / Guanaco', tipo: 'TAG', lat: -33.3692, lng: -70.6730, radiusM: 200, base: 470, punta: 940, saturacion: 1410 },
  { id: 'VN_5', concesionaria: 'Vespucio Norte', name: 'Pórtico Recoleta / El Salto', tipo: 'TAG', lat: -33.3755, lng: -70.6310, radiusM: 200, base: 460, punta: 920, saturacion: 1380 },

  // --- VESPUCIO SUR EXPRESS ---
  { id: 'VS_1', concesionaria: 'Vespucio Sur', name: 'Pórtico Maipú / Pajaritos', tipo: 'TAG', lat: -33.4890, lng: -70.7535, radiusM: 200, base: 450, punta: 900, saturacion: 1350 },
  { id: 'VS_2', concesionaria: 'Vespucio Sur', name: 'Pórtico Cerrillos / Gral. Velásquez', tipo: 'TAG', lat: -33.5180, lng: -70.7130, radiusM: 200, base: 460, punta: 920, saturacion: 1380 },
  { id: 'VS_3', concesionaria: 'Vespucio Sur', name: 'Pórtico Gran Avenida / Santa Rosa', tipo: 'TAG', lat: -33.5338, lng: -70.6540, radiusM: 200, base: 480, punta: 960, saturacion: 1440 },
  { id: 'VS_4', concesionaria: 'Vespucio Sur', name: 'Pórtico Vicuña Mackenna / La Florida', tipo: 'TAG', lat: -33.5175, lng: -70.5990, radiusM: 200, base: 490, punta: 980, saturacion: 1470 },
  { id: 'VS_5', concesionaria: 'Vespucio Sur', name: 'Pórtico Quilín / Grecia', tipo: 'TAG', lat: -33.4795, lng: -70.5785, radiusM: 200, base: 470, punta: 940, saturacion: 1410 },

  // --- AVO I & TÚNEL SAN CRISTÓBAL ---
  { id: 'AVO_1', concesionaria: 'AVO I', name: 'Tramo El Salto / La Pirámide', tipo: 'TAG', lat: -33.3940, lng: -70.6065, radiusM: 220, base: 680, punta: 1360, saturacion: 1950 },
  { id: 'AVO_2', concesionaria: 'AVO I', name: 'Tramo Kennedy / Príncipe de Gales', tipo: 'TAG', lat: -33.4245, lng: -70.5795, radiusM: 220, base: 720, punta: 1440, saturacion: 2050 },
  { id: 'TSC_1', concesionaria: 'Túnel San Cristóbal', name: 'Pórtico Túnel San Cristóbal', tipo: 'TAG', lat: -33.4085, lng: -70.6195, radiusM: 220, base: 790, punta: 1380, saturacion: 1380 },

  // --- PEAJES INTERURBANOS (RUTAS 68, 78, 5 SUR, 5 NORTE, LOS LIBERTADORES, NORORIENTE) ---
  { id: 'R68_LP', concesionaria: 'Rutas del Pacífico (Ruta 68)', name: 'Peaje Troncal Lo Prado', tipo: 'PEAJE', lat: -33.4518, lng: -70.9355, radiusM: 450, base: 2600, punta: 3900, saturacion: 3900 },
  { id: 'R68_ZP', concesionaria: 'Rutas del Pacífico (Ruta 68)', name: 'Peaje Troncal Zapata', tipo: 'PEAJE', lat: -33.3865, lng: -71.2640, radiusM: 450, base: 2600, punta: 3900, saturacion: 3900 },

  { id: 'R78_RN', concesionaria: 'Autopista del Sol (Ruta 78)', name: 'Pórtico Free-Flow Rinconada / Américo Vespucio', tipo: 'TAG', lat: -33.5030, lng: -70.7890, radiusM: 350, base: 650, punta: 950, saturacion: 950 },
  { id: 'R78_ML', concesionaria: 'Autopista del Sol (Ruta 78)', name: 'Peaje Troncal Melipilla', tipo: 'PEAJE', lat: -33.6795, lng: -71.2015, radiusM: 500, base: 3400, punta: 5100, saturacion: 5100 },

  { id: 'R5S_AN', concesionaria: 'Ruta del Maipo (Ruta 5 Sur)', name: 'Peaje Troncal Angostura', tipo: 'PEAJE', lat: -33.9035, lng: -70.7205, radiusM: 500, base: 3700, punta: 5500, saturacion: 5500 },
  { id: 'R5S_AS', concesionaria: 'Ruta del Maipo (Acceso Sur)', name: 'Peaje Acceso Sur (Río Maipo)', tipo: 'PEAJE', lat: -33.6660, lng: -70.6485, radiusM: 450, base: 1400, punta: 2100, saturacion: 2100 },
  { id: 'R5S_QT', concesionaria: 'Ruta del Maipo (Ruta 5 Sur)', name: 'Peaje Troncal Quinta', tipo: 'PEAJE', lat: -34.7775, lng: -71.0935, radiusM: 500, base: 3500, punta: 3500, saturacion: 3500 },

  { id: 'R5N_LM', concesionaria: 'Autopista del Aconcagua (Ruta 5 Norte)', name: 'Peaje Troncal Lampa', tipo: 'PEAJE', lat: -33.2495, lng: -70.7685, radiusM: 500, base: 1050, punta: 1550, saturacion: 1550 },
  { id: 'R5N_LV', concesionaria: 'Autopista del Aconcagua (Ruta 5 Norte)', name: 'Peaje Troncal Las Vegas', tipo: 'PEAJE', lat: -32.8285, lng: -70.9920, radiusM: 500, base: 2900, punta: 4300, saturacion: 4300 },

  { id: 'R57_LC', concesionaria: 'Autopista Los Libertadores (Ruta 57)', name: 'Peaje Las Canteras / Colina', tipo: 'PEAJE', lat: -33.2680, lng: -70.6920, radiusM: 450, base: 1150, punta: 1650, saturacion: 1650 },
  { id: 'R57_CH', concesionaria: 'Autopista Los Libertadores (Ruta 57)', name: 'Peaje Túnel Chacabuco', tipo: 'PEAJE', lat: -32.9895, lng: -70.6845, radiusM: 550, base: 3600, punta: 5400, saturacion: 5400 },

  { id: 'RNO_1', concesionaria: 'Autopista Nororiente', name: 'Peaje Enlace Nororiente / Chamisero', tipo: 'PEAJE', lat: -33.3210, lng: -70.6250, radiusM: 450, base: 2900, punta: 4350, saturacion: 4350 }
];

// ============================================================================
// CONFIGURACIÓN Y PERSISTENCIA LOCAL (0 COSTO DE SERVIDOR / BASE DE DATOS)
// ============================================================================
export const getCneConfig = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CNE_CONFIG);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return {
    email: import.meta.env.VITE_CNE_EMAIL || '',
    password: import.meta.env.VITE_CNE_PASSWORD || ''
  };
};

export const saveCneConfig = (config) => {
  localStorage.setItem(STORAGE_KEYS.CNE_CONFIG, JSON.stringify({
    email: (config.email || '').trim(),
    password: config.password || ''
  }));
  localStorage.removeItem(STORAGE_KEYS.CNE_CACHE);
};

export const getManualFuelPrices = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.FUEL_PRICES_MANUAL);
    if (raw) {
      return { ...DEFAULT_CHILE_FUEL_PRICES, ...JSON.parse(raw) };
    }
  } catch { /* ignore */ }
  return { ...DEFAULT_CHILE_FUEL_PRICES };
};

export const saveManualFuelPrices = (prices) => {
  const clean = {
    '93': Math.max(100, Number(prices['93']) || DEFAULT_CHILE_FUEL_PRICES['93']),
    '95': Math.max(100, Number(prices['95']) || DEFAULT_CHILE_FUEL_PRICES['95']),
    '97': Math.max(100, Number(prices['97']) || DEFAULT_CHILE_FUEL_PRICES['97']),
    'DIESEL': Math.max(100, Number(prices['DIESEL']) || DEFAULT_CHILE_FUEL_PRICES['DIESEL'])
  };
  localStorage.setItem(STORAGE_KEYS.FUEL_PRICES_MANUAL, JSON.stringify(clean));
  return clean;
};

export const getDriverPayConfig = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.DRIVER_PAY_CONFIG);
    if (raw) {
      return { ...DEFAULT_DRIVER_PAY_CONFIG, ...JSON.parse(raw) };
    }
  } catch { /* ignore */ }
  return { ...DEFAULT_DRIVER_PAY_CONFIG };
};

export const saveDriverPayConfig = (config) => {
  const clean = {
    ...DEFAULT_DRIVER_PAY_CONFIG,
    ...config,
    monthlySalaryClp: Math.max(0, Number(config.monthlySalaryClp) || 0),
    monthlyHours: Math.max(1, Number(config.monthlyHours) || 180),
    employerCostPct: Math.max(0, Math.min(100, Number(config.employerCostPct) || 0)),
    directHourlyRateClp: Math.max(0, Number(config.directHourlyRateClp) || 0),
    loadingWaitMin: Math.max(0, Number(config.loadingWaitMin) || 0),
    fixedPerTripClp: Math.max(0, Number(config.fixedPerTripClp) || 0),
    perKmRateClp: Math.max(0, Number(config.perKmRateClp) || 0),
    isOvertime: Boolean(config.isOvertime)
  };
  localStorage.setItem(STORAGE_KEYS.DRIVER_PAY_CONFIG, JSON.stringify(clean));
  return clean;
};

export const getVehicleFuelOverride = (vehicle) => {
  if (!vehicle) return null;
  try {
    const map = JSON.parse(localStorage.getItem(STORAGE_KEYS.VEHICLE_OVERRIDES) || '{}');
    const key = vehicle.id ? `id:${vehicle.id}` : `spec:${(vehicle.marca || '').toLowerCase()}|${(vehicle.modelo || '').toLowerCase()}|${vehicle.anio || ''}`;
    return map[key] || null;
  } catch {
    return null;
  }
};

export const saveVehicleFuelOverride = (vehicle, overrideData) => {
  if (!vehicle) return;
  try {
    const map = JSON.parse(localStorage.getItem(STORAGE_KEYS.VEHICLE_OVERRIDES) || '{}');
    const key = vehicle.id ? `id:${vehicle.id}` : `spec:${(vehicle.marca || '').toLowerCase()}|${(vehicle.modelo || '').toLowerCase()}|${vehicle.anio || ''}`;
    if (!overrideData) {
      delete map[key];
    } else {
      map[key] = { ...overrideData, updatedAt: Date.now() };
    }
    localStorage.setItem(STORAGE_KEYS.VEHICLE_OVERRIDES, JSON.stringify(map));
  } catch { /* ignore */ }
};

// ============================================================================
// 3. API GRATUITA CNE BENCINA EN LÍNEA — COMBUSTIBLE EN TIEMPO REAL CHILE
// ============================================================================
const parseCnePrice = (val) => {
  if (val === null || val === undefined) return null;
  const num = Number(String(val).replace(/[^0-9.]/g, ''));
  return Number.isFinite(num) && num > 200 && num < 5000 ? Math.round(num) : null;
};

export const fetchChileFuelPrices = async (originCoords = null, forceRefresh = false) => {
  const manualPrices = getManualFuelPrices();
  const cneConfig = getCneConfig();

  if (!cneConfig.email || !cneConfig.password) {
    return {
      prices: manualPrices,
      source: 'Referencial Chile (Editable)',
      isLiveCne: false,
      cheapestByFuel: {},
      updatedAt: null,
      warning: null
    };
  }

  // Caché local de 45 minutos para evitar peticiones repetitivas
  let stations = null;
  let cachedAt = null;
  if (!forceRefresh) {
    try {
      const cached = JSON.parse(localStorage.getItem(STORAGE_KEYS.CNE_CACHE) || 'null');
      if (cached && cached.stations && (Date.now() - cached.fetchedAt) < 45 * 60 * 1000) {
        stations = cached.stations;
        cachedAt = cached.fetchedAt;
      }
    } catch { /* ignore */ }
  }

  if (!stations) {
    try {
      const baseUrl = 'https://api.cne.cl';
      const loginRes = await fetch(`${baseUrl}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ email: cneConfig.email, password: cneConfig.password })
      });

      if (!loginRes.ok) {
        throw new Error(`Autenticación CNE rechazada (${loginRes.status}). Verifica tus credenciales gratuitas de api.cne.cl.`);
      }

      const loginData = await loginRes.json();
      const token = loginData?.token || loginData?.access_token || loginData?.data?.token;
      if (!token) {
        throw new Error('La API de la CNE no devolvió un token válido.');
      }

      const estRes = await fetch(`${baseUrl}/v4/combustibles/vehicular/estaciones`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/json'
        }
      });

      if (!estRes.ok) {
        throw new Error(`Error al consultar estaciones CNE (${estRes.status}).`);
      }

      const estJson = await estRes.json();
      const rawList = Array.isArray(estJson) ? estJson : (estJson?.data || estJson?.estaciones || []);
      if (!Array.isArray(rawList) || rawList.length === 0) {
        throw new Error('CNE devolvió un listado vacío de estaciones.');
      }

      stations = rawList.map(st => {
        const precios = st.precios || st.combustible || {};
        const p93 = parseCnePrice(precios['93']?.precio ?? precios['gasolina 93']?.precio ?? st.gasolina_93);
        const p95 = parseCnePrice(precios['95']?.precio ?? precios['gasolina 95']?.precio ?? st.gasolina_95);
        const p97 = parseCnePrice(precios['97']?.precio ?? precios['gasolina 97']?.precio ?? st.gasolina_97);
        const pDiesel = parseCnePrice(precios['DI']?.precio ?? precios['petroleo diesel']?.precio ?? precios['diesel']?.precio ?? st.petroleo_diesel);

        const lat = Number(st.ubicacion?.latitud ?? st.latitud ?? st.lat);
        const lng = Number(st.ubicacion?.longitud ?? st.longitud ?? st.lng);

        return {
          razon: st.razon_social || st.distribuidor?.nombre || 'Estación',
          direccion: st.ubicacion?.direccion || st.direccion || '',
          comuna: st.ubicacion?.nombre_comuna || st.comuna || '',
          lat: Number.isFinite(lat) ? lat : null,
          lng: Number.isFinite(lng) ? lng : null,
          prices: { '93': p93, '95': p95, '97': p97, 'DIESEL': pDiesel }
        };
      }).filter(s => s.prices['93'] || s.prices['95'] || s.prices['97'] || s.prices['DIESEL']);

      cachedAt = Date.now();
      try {
        localStorage.setItem(STORAGE_KEYS.CNE_CACHE, JSON.stringify({
          fetchedAt: cachedAt,
          stations: stations.slice(0, 600)
        }));
      } catch { /* quota ignore */ }
    } catch (err) {
      const isCorsOrNetwork = err?.name === 'TypeError' || String(err?.message || '').toLowerCase().includes('fetch');
      return {
        prices: manualPrices,
        source: 'Referencial Chile (Editable)',
        isLiveCne: false,
        cheapestByFuel: {},
        updatedAt: null,
        warning: isCorsOrNetwork
          ? 'El navegador bloqueó el acceso directo a api.cne.cl por CORS (en la App móvil APK funciona directo). Usando tus precios editables.'
          : err.message
      };
    }
  }

  let relevantStations = stations;
  let zoneLabel = 'Promedio Nacional CNE';
  if (originCoords && originCoords.length === 2) {
    const [oLat, oLng] = originCoords;
    const withDist = stations
      .filter(s => s.lat !== null && s.lng !== null)
      .map(s => ({ ...s, distKm: calculateHaversineDistanceKm(oLat, oLng, s.lat, s.lng) }))
      .sort((a, b) => a.distKm - b.distKm);

    const nearby = withDist.filter(s => s.distKm <= 20);
    if (nearby.length >= 3) {
      relevantStations = nearby.slice(0, 40);
      zoneLabel = nearby[0].comuna ? `CNE en vivo · Zona ${nearby[0].comuna}` : 'CNE en vivo · Estaciones cercanas';
    } else if (withDist.length > 0) {
      relevantStations = withDist.slice(0, 25);
      zoneLabel = 'CNE en vivo · Zona más cercana';
    }
  }

  const computedPrices = { ...manualPrices };
  const cheapestByFuel = {};

  ['93', '95', '97', 'DIESEL'].forEach(fuelKey => {
    const valid = relevantStations.filter(s => s.prices[fuelKey]);
    if (valid.length > 0) {
      const avg = valid.reduce((sum, s) => sum + s.prices[fuelKey], 0) / valid.length;
      computedPrices[fuelKey] = Math.round(avg);

      const cheapest = valid.reduce((min, s) => (s.prices[fuelKey] < min.prices[fuelKey] ? s : min), valid[0]);
      cheapestByFuel[fuelKey] = {
        razon: cheapest.razon,
        direccion: cheapest.direccion,
        comuna: cheapest.comuna,
        precio: cheapest.prices[fuelKey],
        distKm: cheapest.distKm !== undefined ? Number(cheapest.distKm.toFixed(1)) : null
      };
    }
  });

  return {
    prices: computedPrices,
    source: zoneLabel,
    isLiveCne: true,
    cheapestByFuel,
    stationCount: relevantStations.length,
    updatedAt: cachedAt,
    warning: null
  };
};

// ============================================================================
// 4. CONSUMO DE COMBUSTIBLE REAL POR MARCA, MODELO Y AÑO (100% GRATUITO)
// ============================================================================
const normalizeText = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

const fetchFromEpaApi = async (marca, modelo, anio) => {
  const year = Number(anio) || new Date().getFullYear();
  if (year < 1984 || year > new Date().getFullYear() + 1) return null;

  const cacheKey = `${year}|${normalizeText(marca)}|${normalizeText(modelo)}`;
  try {
    const cache = JSON.parse(localStorage.getItem(STORAGE_KEYS.EPA_CACHE) || '{}');
    if (cache[cacheKey]) return cache[cacheKey];
  } catch { /* ignore */ }

  try {
    const modelsRes = await fetch(
      `https://www.fueleconomy.gov/ws/rest/vehicle/menu/model?year=${encodeURIComponent(year)}&make=${encodeURIComponent(marca)}`,
      { headers: { 'Accept': 'application/json' } }
    );
    if (!modelsRes.ok) return null;
    const modelsData = await modelsRes.json();
    const rawItems = modelsData?.menuItem;
    const items = Array.isArray(rawItems) ? rawItems : (rawItems ? [rawItems] : []);
    if (items.length === 0) return null;

    const targetNorm = normalizeText(modelo);
    const matchedModel = items.find(i => normalizeText(i.value) === targetNorm)
      || items.find(i => normalizeText(i.value).includes(targetNorm) || targetNorm.includes(normalizeText(i.value)));

    if (!matchedModel) return null;

    const optRes = await fetch(
      `https://www.fueleconomy.gov/ws/rest/vehicle/menu/options?year=${encodeURIComponent(year)}&make=${encodeURIComponent(marca)}&model=${encodeURIComponent(matchedModel.value)}`,
      { headers: { 'Accept': 'application/json' } }
    );
    if (!optRes.ok) return null;
    const optData = await optRes.json();
    const rawOpts = optData?.menuItem;
    const opts = Array.isArray(rawOpts) ? rawOpts : (rawOpts ? [rawOpts] : []);
    if (opts.length === 0) return null;

    const vehicleId = opts[0].value;
    const vehRes = await fetch(`https://www.fueleconomy.gov/ws/rest/vehicle/${vehicleId}`, {
      headers: { 'Accept': 'application/json' }
    });
    if (!vehRes.ok) return null;
    const veh = await vehRes.json();

    const mpgToKmL = 0.425144;
    const cityKmL = Number((Number(veh.city08) * mpgToKmL).toFixed(1));
    const highwayKmL = Number((Number(veh.highway08) * mpgToKmL).toFixed(1));
    const combinedKmL = Number((Number(veh.comb08) * mpgToKmL).toFixed(1));

    if (!combinedKmL || combinedKmL <= 1) return null;

    const rawFuel = normalizeText(veh.fuelType1 || veh.fuelType || '');
    let fuelType = '93';
    if (rawFuel.includes('diesel')) fuelType = 'DIESEL';
    else if (rawFuel.includes('premium')) fuelType = '97';
    else if (rawFuel.includes('midgrade')) fuelType = '95';

    const result = {
      cityKmL,
      highwayKmL,
      combinedKmL,
      fuelType,
      category: 'CAT1',
      trimLabel: opts[0].text || `${marca} ${matchedModel.value} ${year}`,
      source: 'API Gratuita EPA FuelEconomy.gov'
    };

    try {
      const cache = JSON.parse(localStorage.getItem(STORAGE_KEYS.EPA_CACHE) || '{}');
      cache[cacheKey] = result;
      localStorage.setItem(STORAGE_KEYS.EPA_CACHE, JSON.stringify(cache));
    } catch { /* ignore */ }

    return result;
  } catch {
    return null;
  }
};

export const getVehicleFuelConsumption = async (vehicle) => {
  if (!vehicle) {
    return {
      cityKmL: 10.5,
      highwayKmL: 14.0,
      combinedKmL: 12.2,
      fuelType: '95',
      category: 'CAT1',
      source: 'Estándar Flota'
    };
  }

  // 1. Override guardado por el usuario para esta patente
  const override = getVehicleFuelOverride(vehicle);
  if (override && override.combinedKmL > 1) {
    return {
      cityKmL: override.cityKmL || Number((override.combinedKmL * 0.86).toFixed(1)),
      highwayKmL: override.highwayKmL || Number((override.combinedKmL * 1.15).toFixed(1)),
      combinedKmL: Number(override.combinedKmL),
      fuelType: override.fuelType || '95',
      category: override.category || 'CAT1',
      source: 'Personalizado para esta Patente',
      isCustomOverride: true
    };
  }

  const marcaNorm = normalizeText(vehicle.marca);
  const modeloNorm = normalizeText(vehicle.modelo);
  const anio = Number(vehicle.anio) || 2021;

  // 2. Catálogo Homologado Consumo Vehicular Chile (100% local, 0 costo)
  const chileMatch = CHILE_CONSUMO_CATALOG.find(item =>
    marcaNorm.includes(item.marca) &&
    (modeloNorm.includes(item.modelo) || item.modelo.includes(modeloNorm))
  );

  if (chileMatch) {
    const yearDelta = Math.max(-10, Math.min(5, anio - chileMatch.baseYear));
    const ageFactor = 1 + (yearDelta * 0.006);
    return {
      cityKmL: Number((chileMatch.city * ageFactor).toFixed(1)),
      highwayKmL: Number((chileMatch.highway * ageFactor).toFixed(1)),
      combinedKmL: Number((chileMatch.combined * ageFactor).toFixed(1)),
      fuelType: chileMatch.fuel,
      category: chileMatch.category,
      source: `Consumo Vehicular Chile (${vehicle.marca} ${vehicle.modelo} ${anio})`
    };
  }

  // 3. API pública gratuita EPA FuelEconomy.gov (sin API key)
  if (vehicle.marca && vehicle.modelo) {
    const epaResult = await fetchFromEpaApi(vehicle.marca, vehicle.modelo, anio);
    if (epaResult) return epaResult;
  }

  // 4. Respaldo local por segmento de vehículo
  const fullDesc = `${marcaNorm} ${modeloNorm}`;
  if (/(camion|truck|hino|fuso|scania|volvo fh|actros|atego|npr|nqr|cargo)/.test(fullDesc)) {
    return { cityKmL: 5.5, highwayKmL: 7.5, combinedKmL: 6.5, fuelType: 'DIESEL', category: 'CAT2', source: 'Estimación Segmento Camión' };
  }
  if (/(furgon|van|sprinter|transit|boxer|master|ducato|deliver|partner|berlingo|porter|frontier|hiace)/.test(fullDesc)) {
    return { cityKmL: 10.0, highwayKmL: 13.0, combinedKmL: 11.5, fuelType: 'DIESEL', category: 'CAT1', source: 'Estimación Segmento Utilitario' };
  }
  if (/(pickup|camioneta|4x4|hilux|l200|ranger|navara|amarok|d-max|t60|poer|f-150|ram|silverado)/.test(fullDesc)) {
    return { cityKmL: 9.4, highwayKmL: 12.5, combinedKmL: 11.0, fuelType: 'DIESEL', category: 'CAT1', source: 'Estimación Segmento Camioneta' };
  }
  if (/(moto|yamaha|kawasaki|ducati|ktm|honda cb|bajaj)/.test(fullDesc)) {
    return { cityKmL: 28.0, highwayKmL: 34.0, combinedKmL: 31.0, fuelType: '93', category: 'CAT4', source: 'Estimación Segmento Moto' };
  }

  return {
    cityKmL: 11.5,
    highwayKmL: 15.8,
    combinedKmL: 13.7,
    fuelType: '95',
    category: 'CAT1',
    source: `Estimación Estándar (${vehicle.marca || 'Vehículo'} ${anio})`
  };
};

// ============================================================================
// 5. MOTOR GEOESPACIAL GRATUITO DE TAG Y PEAJES EN CHILE (0 COSTO)
// ============================================================================
export const detectCurrentChileTimeBand = () => {
  const now = new Date();
  const day = now.getDay();
  const hour = now.getHours() + now.getMinutes() / 60;

  if (day === 0 || day === 6) {
    return (day === 0 && hour >= 16 && hour <= 21) ? 'PUNTA' : 'BASE';
  }
  if ((hour >= 7.75 && hour <= 8.75) || (hour >= 18.0 && hour <= 19.25)) {
    return 'SATURACION';
  }
  if ((hour >= 7.0 && hour <= 9.5) || (hour >= 17.0 && hour <= 20.5)) {
    return 'PUNTA';
  }
  return 'BASE';
};

const pointToSegmentDistanceMeters = (pLat, pLng, aLat, aLng, bLat, bLng) => {
  const cosLat = Math.cos((pLat * Math.PI) / 180);
  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * cosLat;

  const px = pLng * mPerDegLng;
  const py = pLat * mPerDegLat;
  const ax = aLng * mPerDegLng;
  const ay = aLat * mPerDegLat;
  const bx = bLng * mPerDegLng;
  const by = bLat * mPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  let t = 0;
  if (lenSq > 0) {
    t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  }
  const projX = ax + t * dx;
  const projY = ay + t * dy;

  return Math.hypot(px - projX, py - projY);
};

export const calculateChileTolls = ({
  coordinates = [],
  routeViaHint = '',
  categoryId = 'CAT1',
  timeBand = 'AUTO',
  isRoundTrip = false
}) => {
  const effectiveBand = timeBand === 'AUTO' ? detectCurrentChileTimeBand() : timeBand;
  const catObj = VEHICLE_TOLL_CATEGORIES.find(c => c.id === categoryId) || VEHICLE_TOLL_CATEGORIES[0];
  const matched = [];

  if (coordinates && coordinates.length >= 2) {
    for (const toll of CHILE_TOLL_POINTS) {
      let minDist = Infinity;
      let hitSegmentIdx = -1;

      for (let i = 0; i < coordinates.length - 1; i++) {
        const [aLat, aLng] = coordinates[i];
        const [bLat, bLng] = coordinates[i + 1];
        const distM = pointToSegmentDistanceMeters(toll.lat, toll.lng, aLat, aLng, bLat, bLng);
        if (distM < minDist) {
          minDist = distM;
          hitSegmentIdx = i;
        }
      }

      if (minDist <= toll.radiusM) {
        const baseFare = effectiveBand === 'SATURACION'
          ? toll.saturacion
          : (effectiveBand === 'PUNTA' ? toll.punta : toll.base);
        const mult = toll.tipo === 'TAG' ? catObj.urbanMult : catObj.interurbanMult;
        const oneWayCost = Math.round((baseFare * mult) / 10) * 10;

        matched.push({
          ...toll,
          hitSegmentIdx,
          oneWayCost,
          totalCost: oneWayCost * (isRoundTrip ? 2 : 1)
        });
      }
    }

    matched.sort((a, b) => a.hitSegmentIdx - b.hitSegmentIdx);
  } else if (routeViaHint) {
    const hint = normalizeText(routeViaHint);
    const fallbackIds = [];
    if (hint.includes('ruta 78') || hint.includes('sol')) fallbackIds.push('R78_RN', 'R78_ML');
    if (hint.includes('ruta 68')) fallbackIds.push('R68_LP', 'R68_ZP');
    if (hint.includes('ruta 5 sur')) fallbackIds.push('AC_PA1', 'R5S_AN');
    if (hint.includes('libertadores')) fallbackIds.push('R57_LC', 'R57_CH');
    if (hint.includes('vespucio')) fallbackIds.push('VN_1', 'VS_1', 'VS_2');

    for (const id of fallbackIds) {
      const toll = CHILE_TOLL_POINTS.find(t => t.id === id);
      if (toll) {
        const baseFare = effectiveBand === 'SATURACION' ? toll.saturacion : (effectiveBand === 'PUNTA' ? toll.punta : toll.base);
        const mult = toll.tipo === 'TAG' ? catObj.urbanMult : catObj.interurbanMult;
        const oneWayCost = Math.round((baseFare * mult) / 10) * 10;
        matched.push({ ...toll, oneWayCost, totalCost: oneWayCost * (isRoundTrip ? 2 : 1) });
      }
    }
  }

  const oneWayTotal = matched.reduce((sum, item) => sum + item.oneWayCost, 0);
  const totalCost = oneWayTotal * (isRoundTrip ? 2 : 1);

  return {
    items: matched,
    oneWayTotal,
    totalCost,
    tagCount: matched.filter(i => i.tipo === 'TAG').length,
    peajeCount: matched.filter(i => i.tipo === 'PEAJE').length,
    effectiveBand,
    source: 'Motor Geoespacial Local Chile (Tarifario MOP · Gratis)'
  };
};

// ============================================================================
// 6. CÁLCULO DE HORA HOMBRE (HH) Y PAGO AL CONDUCTOR POR VIAJE (CHILE)
// ============================================================================
export const formatDurationMinutes = (minutes) => {
  const safeMin = Math.max(0, Math.round(Number(minutes) || 0));
  const h = Math.floor(safeMin / 60);
  const m = safeMin % 60;
  return h > 0 ? `${h}h ${m}m` : `${m} min`;
};

export const calculateDriverLaborCost = ({
  drivingMinutes = 0,
  distanceKm = 0,
  isRoundTrip = false,
  config = DEFAULT_DRIVER_PAY_CONFIG
}) => {
  const cfg = { ...DEFAULT_DRIVER_PAY_CONFIG, ...config };
  const safeDrivingMin = Math.max(0, Math.round(Number(drivingMinutes) || 0));
  const waitMin = Math.max(0, Math.round(Number(cfg.loadingWaitMin) || 0));
  const totalMinutes = safeDrivingMin + waitMin;
  const totalHours = Number((totalMinutes / 60).toFixed(2));

  // Valor Hora Hombre (HH)
  let baseHourlyRateClp = 0;
  let employerOverheadPerHourClp = 0;
  let hourlyRateClp = 0;

  if (cfg.calcMethod === 'DIRECT_RATE') {
    baseHourlyRateClp = Math.round(Number(cfg.directHourlyRateClp) || 0);
    hourlyRateClp = baseHourlyRateClp;
  } else {
    const monthlyHours = Math.max(1, Number(cfg.monthlyHours) || 180);
    const salary = Math.max(0, Number(cfg.monthlySalaryClp) || 0);
    const employerPct = Math.max(0, Number(cfg.employerCostPct) || 0);
    baseHourlyRateClp = Math.round(salary / monthlyHours);
    employerOverheadPerHourClp = Math.round((salary * (employerPct / 100)) / monthlyHours);
    hourlyRateClp = baseHourlyRateClp + employerOverheadPerHourClp;
  }

  // Recargo Hora Extra +50% (Art. 32 Código del Trabajo Chile)
  const overtimeMultiplier = cfg.isOvertime ? 1.5 : 1.0;
  const effectiveHourlyRateClp = Math.round(hourlyRateClp * overtimeMultiplier);

  let driverCostClp = 0;
  let modeLabel = 'Por Hora Hombre (HH)';
  let formulaText = '';

  if (cfg.mode === 'PER_TRIP') {
    const baseTrip = Math.round(Number(cfg.fixedPerTripClp) || 0);
    driverCostClp = isRoundTrip ? baseTrip * 2 : baseTrip;
    modeLabel = 'Tarifa Fija por Viaje';
    formulaText = isRoundTrip
      ? `$${baseTrip.toLocaleString('es-CL')} × 2 (Ida y Vuelta)`
      : `Bono fijo por despacho ($${baseTrip.toLocaleString('es-CL')})`;
  } else if (cfg.mode === 'PER_KM') {
    const perKm = Math.round(Number(cfg.perKmRateClp) || 0);
    const safeDist = Math.max(0, Number(distanceKm) || 0);
    driverCostClp = Math.round(safeDist * perKm);
    modeLabel = 'Por Kilómetro Recorrido';
    formulaText = `${safeDist} km × $${perKm.toLocaleString('es-CL')}/km`;
  } else {
    driverCostClp = Math.round(totalHours * effectiveHourlyRateClp);
    modeLabel = cfg.isOvertime ? 'Hora Hombre + Extra (+50%)' : 'Por Hora Hombre (HH)';
    formulaText = `${formatDurationMinutes(totalMinutes)} (${totalHours}h) × $${effectiveHourlyRateClp.toLocaleString('es-CL')}/h`;
  }

  return {
    driverCostClp,
    baseHourlyRateClp,
    employerOverheadPerHourClp,
    hourlyRateClp,
    effectiveHourlyRateClp,
    drivingMinutes: safeDrivingMin,
    waitMinutes: waitMin,
    totalMinutes,
    totalHours,
    totalDurationText: formatDurationMinutes(totalMinutes),
    drivingDurationText: formatDurationMinutes(safeDrivingMin),
    mode: cfg.mode,
    modeLabel,
    isOvertime: cfg.isOvertime,
    formulaText
  };
};

// ============================================================================
// 7. CÁLCULO INTEGRADO DE COSTO TOTAL DE DESPLAZAMIENTO
// ============================================================================
export const calculateTotalTripCost = ({
  distanceKm,
  drivingMinutes = 0,
  avgSpeedKmh = 45,
  isRoundTrip = false,
  consumption,
  fuelType,
  fuelPrices,
  tolls,
  driverPayConfig = DEFAULT_DRIVER_PAY_CONFIG,
  customKmL = null
}) => {
  const safeDist = Math.max(0, Number(distanceKm) || 0);
  const selectedFuel = fuelType || consumption?.fuelType || '95';
  const pricePerLiter = Number(fuelPrices?.[selectedFuel]) || DEFAULT_CHILE_FUEL_PRICES[selectedFuel] || 1300;

  const clampedSpeed = Math.max(20, Math.min(95, Number(avgSpeedKmh) || 45));
  let highwayShare = 0.5;
  if (clampedSpeed <= 32) highwayShare = 0.15;
  else if (clampedSpeed >= 78) highwayShare = 0.85;
  else highwayShare = 0.15 + ((clampedSpeed - 32) / (78 - 32)) * 0.70;

  const urbanShare = 1 - highwayShare;

  const cityKmL = consumption?.cityKmL || 11.0;
  const highwayKmL = consumption?.highwayKmL || 15.0;

  const effectiveKmL = (customKmL && Number(customKmL) > 1)
    ? Number(customKmL)
    : Number((cityKmL * urbanShare + highwayKmL * highwayShare).toFixed(1));

  const litersNeeded = safeDist > 0 && effectiveKmL > 0 ? Number((safeDist / effectiveKmL).toFixed(2)) : 0;
  const fuelCostClp = Math.round(litersNeeded * pricePerLiter);
  const tollsCostClp = Math.round(tolls?.totalCost || 0);

  const estimatedDrivingMin = drivingMinutes > 0
    ? drivingMinutes
    : (safeDist > 0 ? Math.max(5, Math.round((safeDist / clampedSpeed) * 60)) : 0);

  const labor = calculateDriverLaborCost({
    drivingMinutes: estimatedDrivingMin,
    distanceKm: safeDist,
    isRoundTrip,
    config: driverPayConfig
  });

  const vehicleDirectCostClp = fuelCostClp + tollsCostClp;
  const totalCostClp = vehicleDirectCostClp + labor.driverCostClp;
  const costPerKmClp = safeDist > 0 ? Math.round(totalCostClp / safeDist) : 0;

  return {
    distanceKm: safeDist,
    effectiveKmL,
    urbanSharePct: Math.round(urbanShare * 100),
    highwaySharePct: Math.round(highwayShare * 100),
    selectedFuel,
    pricePerLiter,
    litersNeeded,
    fuelCostClp,
    tollsCostClp,
    vehicleDirectCostClp,
    driverCostClp: labor.driverCostClp,
    labor,
    totalCostClp,
    costPerKmClp
  };
};
