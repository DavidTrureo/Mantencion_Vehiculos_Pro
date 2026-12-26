package com.mantenimiento.vehiculospro_api.service;

import com.mantenimiento.vehiculospro_api.exception.BadRequestException;
import com.mantenimiento.vehiculospro_api.exception.ResourceNotFoundException;
import com.mantenimiento.vehiculospro_api.model.ConocimientoCopilot;
import com.mantenimiento.vehiculospro_api.model.Incidente;
import com.mantenimiento.vehiculospro_api.model.Mantenimiento;
import com.mantenimiento.vehiculospro_api.model.TurnoJornada;
import com.mantenimiento.vehiculospro_api.model.Vehiculo;
import com.mantenimiento.vehiculospro_api.repository.ConocimientoCopilotRepository;
import com.mantenimiento.vehiculospro_api.repository.IncidenteRepository;
import com.mantenimiento.vehiculospro_api.repository.MantenimientoRepository;
import com.mantenimiento.vehiculospro_api.repository.TurnoJornadaRepository;
import com.mantenimiento.vehiculospro_api.repository.VehiculoRepository;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class CopilotService {

    private final ConocimientoCopilotRepository conocimientoRepository;
    private final VehiculoRepository vehiculoRepository;
    private final MantenimientoRepository mantenimientoRepository;
    private final IncidenteRepository incidenteRepository;
    private final TurnoJornadaRepository turnoRepository;

    public CopilotService(ConocimientoCopilotRepository conocimientoRepository,
                          VehiculoRepository vehiculoRepository,
                          MantenimientoRepository mantenimientoRepository,
                          IncidenteRepository incidenteRepository,
                          TurnoJornadaRepository turnoRepository) {
        this.conocimientoRepository = conocimientoRepository;
        this.vehiculoRepository = vehiculoRepository;
        this.mantenimientoRepository = mantenimientoRepository;
        this.incidenteRepository = incidenteRepository;
        this.turnoRepository = turnoRepository;
    }

    @PostConstruct
    public void inicializarBaseMecanica() {
        if (conocimientoRepository.count() > 0) return;

        List<ConocimientoCopilot> base = List.of(
                crearBase(
                        "¿Cada cuántos kilómetros cambiar la correa o cadena de distribución?",
                        "correa,distribucion,cadena,tensor,bomba de agua,kilometros,cambio",
                        "GENERAL",
                        "MECANICA_BASE",
                        "En vehículos comerciales y camionetas en Chile, la **correa de distribución** se reemplaza preventivamente entre los **60.000 y 90.000 km** (junto al kit de tensor y bomba de agua). En motores con **cadena de distribución**, se inspeccionan tensores y guías a partir de los **120.000–150.000 km** o ante ruido metálico en arranque en frío."
                ),
                crearBase(
                        "¿Cuándo cambiar el aceite sintético en motores diésel con DPF?",
                        "aceite,sintetico,dpf,filtro,5w30,5w40,acea c3,lubricacion",
                        "GENERAL",
                        "MECANICA_BASE",
                        "Para motores **diésel Common Rail con DPF** (ej. Hilux, L200, Maxus, Sprinter), usa aceite **100% sintético bajo en cenizas (ACEA C3 / C2, 5W-30 o 5W-40)** cada **8.000 a 10.000 km** en trabajo pesado. Extender el intervalo satura el DPF y fatiga el eje del turbo."
                ),
                crearBase(
                        "¿Cuál es el espesor mínimo seguro de pastillas de freno y líquido DOT 4?",
                        "freno,pastilla,disco,liquido,dot 4,espesor,chirrido,seguridad",
                        "GENERAL",
                        "MECANICA_BASE",
                        "El espesor mínimo operativo de seguridad en **pastillas de freno** es de **3 mm**; por debajo de eso el testigo acústico raya el disco. El **líquido de frenos DOT 4** debe renovarse cada **40.000 km o 2 años** para evitar ebullición y pedal esponjoso por humedad."
                ),
                crearBase(
                        "¿Qué documentos legales son obligatorios para circular en Chile?",
                        "prt,revision tecnica,soap,permiso circulacion,documentos,multa,vencimiento",
                        "GENERAL",
                        "MECANICA_BASE",
                        "Para operar sin multas ni retención en Chile se exige: **1) Revisión Técnica (PRT) y Gases vigentes**, **2) SOAP vigente**, **3) Permiso de Circulación al día** y **4) Padrón / Certificado de Inscripción**. VehículosPro te alerta automáticamente antes del vencimiento."
                ),
                crearBase(
                        "¿Qué revisar si el motor hace un chillido agudo al encender o acelerar?",
                        "chillido,agudo,correa,alternador,polea,tensor,rodamiento,ruido",
                        "GENERAL",
                        "ACUSTICA",
                        "Un chillido agudo (> 1.500 Hz) al arrancar en frío o encender el aire acondicionado suele deberse a **correa de accesorios (Poly-V) cristalizada/destensada** o **rodamiento de polea tensora reseco**. Revisa grietas en la correa y juego axial en las poleas."
                )
        );
        conocimientoRepository.saveAll(base);
    }

    private ConocimientoCopilot crearBase(String pregunta, String claves, String marcaModelo, String categoria, String respuesta) {
        ConocimientoCopilot c = new ConocimientoCopilot();
        c.setPreguntaEjemplo(pregunta);
        c.setPalabrasClave(claves);
        c.setMarcaModelo(marcaModelo);
        c.setCategoria(categoria);
        c.setRespuesta(respuesta);
        c.setUsos(1);
        c.setVotosPositivos(1);
        return c;
    }

    @Transactional
    public Map<String, Object> consultar(String preguntaRaw, String marcaModeloVehiculo) {
        String pregunta = preguntaRaw != null ? preguntaRaw.trim() : "";
        String norm = normalizar(pregunta);
        String normMarca = normalizar(marcaModeloVehiculo);

        // 1. Consultas en vivo sobre datos reales de la flota en PostgreSQL
        if (contieneAlguno(norm, "estado de la flota", "cuantos vehiculos", "flota activa", "vehiculos activos", "resumen flota")) {
            List<Vehiculo> vehiculos = vehiculoRepository.findAll();
            long activos = vehiculos.stream().filter(v -> Boolean.TRUE.equals(v.getActivo())).count();
            long inactivos = vehiculos.size() - activos;
            long incidentesAbiertos = incidenteRepository.findAll().stream().filter(i -> !Boolean.TRUE.equals(i.getResuelto())).count();
            long turnosActivos = turnoRepository.findByEstadoOrderByFechaHoraInicioDesc(TurnoJornada.EstadoTurno.EN_RUTA).size();

            return respuestaEnVivo(
                    "📊 **Resumen en Vivo de tu Flota (PostgreSQL):**\n"
                            + "• Vehículos totales: **" + vehiculos.size() + "** (**" + activos + "** operativos, **" + inactivos + "** fuera de servicio)\n"
                            + "• Turnos GPS en curso ahora: **" + turnosActivos + "**\n"
                            + "• Incidentes abiertos por resolver: **" + incidentesAbiertos + "**",
                    "FLOTA_EN_VIVO"
            );
        }

        if (contieneAlguno(norm, "vencen pronto", "por vencer", "documentos vencidos", "estado prt", "estado soap", "revisar vencimientos")) {
            List<Vehiculo> vehiculos = vehiculoRepository.findAll();
            LocalDate hoy = LocalDate.now();
            List<String> alertas = new ArrayList<>();

            for (Vehiculo v : vehiculos) {
                if (!Boolean.TRUE.equals(v.getActivo())) continue;
                verificarFecha(v, "PRT", v.getRevisionTecnicaVencimiento(), hoy, alertas);
                verificarFecha(v, "SOAP", v.getSoapVencimiento(), hoy, alertas);
                verificarFecha(v, "Permiso Circulación", v.getPermisoCirculacionVencimiento(), hoy, alertas);
            }

            if (alertas.isEmpty()) {
                return respuestaEnVivo("✅ **Documentación al día:** Ningún vehículo operativo presenta documentos (PRT, SOAP o Permiso) vencidos o próximos a vencer en los próximos 30 días.", "FLOTA_EN_VIVO");
            }
            String detalle = String.join("\n• ", alertas.stream().limit(8).toList());
            return respuestaEnVivo("⚠️ **Alertas Documentales en Vivo (" + alertas.size() + "):**\n• " + detalle, "FLOTA_EN_VIVO");
        }

        if (contieneAlguno(norm, "incidentes abiertos", "ultimos incidentes", "fallas reportadas", "reportes pendientes")) {
            List<Incidente> abiertos = incidenteRepository.findAllByOrderByTimestampDesc().stream()
                    .filter(i -> !Boolean.TRUE.equals(i.getResuelto()))
                    .limit(5)
                    .toList();
            if (abiertos.isEmpty()) {
                return respuestaEnVivo("✅ No hay incidentes pendientes de resolución en la flota.", "FLOTA_EN_VIVO");
            }
            StringBuilder sb = new StringBuilder("🚨 **Incidentes Abiertos Recientes:**\n");
            for (Incidente i : abiertos) {
                sb.append("• **").append(i.getPatente() != null ? i.getPatente() : "S/P")
                        .append("** (").append(i.getTipoEvento() != null ? i.getTipoEvento() : "Incidente").append("): ")
                        .append(i.getDescripcion() != null ? i.getDescripcion() : "").append("\n");
            }
            return respuestaEnVivo(sb.toString().trim(), "FLOTA_EN_VIVO");
        }

        if (contieneAlguno(norm, "ultimos mantenimientos", "historial mantenciones", "gasto mantencion", "cuanto se ha gastado")) {
            List<Mantenimiento> todos = mantenimientoRepository.findAll();
            double totalCosto = todos.stream()
                    .mapToDouble(m -> m.getCosto() != null ? m.getCosto() : 0.0)
                    .sum();
            return respuestaEnVivo(
                    "🔧 **Resumen de Mantenimientos en Vivo:**\n"
                            + "• Total de registros históricos: **" + todos.size() + "**\n"
                            + "• Inversión acumulada registrada: **$" + String.format("%,.0f", totalCosto) + " CLP**",
                    "FLOTA_EN_VIVO"
            );
        }

        // 2. Búsqueda en Base de Conocimiento Aprendida en PostgreSQL
        List<ConocimientoCopilot> conocimientos = conocimientoRepository.findAllByOrderByUsosDescVotosPositivosDescIdAsc();
        ConocimientoCopilot mejor = null;
        int mejorPuntaje = 0;

        for (ConocimientoCopilot c : conocimientos) {
            int puntaje = calcularCoincidencia(norm, normMarca, c);
            if (puntaje > mejorPuntaje) {
                mejorPuntaje = puntaje;
                mejor = c;
            }
        }

        // Exigimos al menos puntaje >= 3 (ej. una palabra clave + contexto o 2 palabras clave) y balance de votos no negativo
        if (mejor != null && mejorPuntaje >= 3 && (mejor.getVotosPositivos() - mejor.getVotosNegativos()) >= -1) {
            mejor.setUsos(mejor.getUsos() + 1);
            mejor.setUltimaActualizacion(OffsetDateTime.now());
            conocimientoRepository.save(mejor);

            Map<String, Object> res = new LinkedHashMap<>();
            res.put("encontrado", true);
            res.put("respuesta", mejor.getRespuesta());
            res.put("fuente", mejor.getCategoria());
            res.put("conocimientoId", mejor.getId());
            res.put("usos", mejor.getUsos());
            res.put("votosPositivos", mejor.getVotosPositivos());
            res.put("marcaModelo", mejor.getMarcaModelo());
            res.put("aprendible", false);
            return res;
        }

        // 3. No encontrado en memoria: el frontend puede consultar Gemini / motor empírico y luego guardarlo
        Map<String, Object> noMatch = new LinkedHashMap<>();
        noMatch.put("encontrado", false);
        noMatch.put("fuente", "SIN_COINCIDENCIA");
        noMatch.put("aprendible", true);
        return noMatch;
    }

    @Transactional
    public ConocimientoCopilot enseniar(String pregunta, String palabrasClave, String respuesta, String marcaModelo, String categoria) {
        if (pregunta == null || pregunta.isBlank() || respuesta == null || respuesta.isBlank()) {
            throw new BadRequestException("La pregunta y la respuesta son obligatorias.");
        }
        String cleanPregunta = pregunta.trim();
        if (cleanPregunta.length() > 350) cleanPregunta = cleanPregunta.substring(0, 350);

        String kw = (palabrasClave != null && !palabrasClave.isBlank())
                ? normalizar(palabrasClave)
                : extraerPalabrasClave(cleanPregunta);

        String mm = (marcaModelo != null && !marcaModelo.isBlank()) ? marcaModelo.trim() : "GENERAL";
        String cat = (categoria != null && !categoria.isBlank()) ? categoria.trim().toUpperCase(Locale.ROOT) : "APRENDIDA";

        ConocimientoCopilot nuevo = new ConocimientoCopilot();
        nuevo.setPreguntaEjemplo(cleanPregunta);
        nuevo.setPalabrasClave(kw.length() > 450 ? kw.substring(0, 450) : kw);
        nuevo.setMarcaModelo(mm.length() > 120 ? mm.substring(0, 120) : mm);
        nuevo.setRespuesta(respuesta.trim());
        nuevo.setCategoria(cat);
        nuevo.setUsos(1);
        nuevo.setVotosPositivos(1);
        nuevo.setVotosNegativos(0);
        nuevo.setFechaCreacion(OffsetDateTime.now());
        nuevo.setUltimaActualizacion(OffsetDateTime.now());

        return conocimientoRepository.save(nuevo);
    }

    @Transactional
    public ConocimientoCopilot votar(Long id, boolean util) {
        ConocimientoCopilot c = conocimientoRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Conocimiento no encontrado: " + id));
        if (util) {
            c.setVotosPositivos(c.getVotosPositivos() + 1);
        } else {
            c.setVotosNegativos(c.getVotosNegativos() + 1);
        }
        c.setUltimaActualizacion(OffsetDateTime.now());
        return conocimientoRepository.save(c);
    }

    public List<String> listarSugerencias() {
        List<String> base = new ArrayList<>();
        base.add("¿Cuál es el estado actual de la flota?");
        base.add("¿Qué documentos vencen pronto?");
        conocimientoRepository.findAllByOrderByUsosDescVotosPositivosDescIdAsc().stream()
                .limit(4)
                .map(ConocimientoCopilot::getPreguntaEjemplo)
                .forEach(base::add);
        return base;
    }

    public Map<String, Object> obtenerEstadisticas() {
        List<ConocimientoCopilot> todos = conocimientoRepository.findAll();
        long aprendidos = todos.stream().filter(c -> "APRENDIDA".equals(c.getCategoria()) || "ACUSTICA".equals(c.getCategoria())).count();
        long totalUsos = todos.stream().mapToLong(c -> c.getUsos() != null ? c.getUsos() : 0).sum();
        return Map.of(
                "totalConocimientos", todos.size(),
                "aprendidosPorEquipo", aprendidos,
                "totalUsos", totalUsos
        );
    }

    private void verificarFecha(Vehiculo v, String doc, String fechaStr, LocalDate hoy, List<String> alertas) {
        if (fechaStr == null || fechaStr.isBlank()) return;
        try {
            LocalDate fecha = LocalDate.parse(fechaStr.trim().substring(0, 10));
            long dias = ChronoUnit.DAYS.between(hoy, fecha);
            if (dias <= 30) {
                String estado = dias < 0 ? "VENCIDO hace " + Math.abs(dias) + "d" : "vence en " + dias + "d";
                alertas.add((v.getPatente() != null ? v.getPatente() : v.getMarca()) + " (" + doc + "): **" + estado + "**");
            }
        } catch (Exception ignored) {}
    }

    private Map<String, Object> respuestaEnVivo(String texto, String fuente) {
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("encontrado", true);
        res.put("respuesta", texto);
        res.put("fuente", fuente);
        res.put("aprendible", false);
        return res;
    }

    private int calcularCoincidencia(String normPregunta, String normMarca, ConocimientoCopilot c) {
        int score = 0;
        String[] kws = normalizar(c.getPalabrasClave()).split(",");
        for (String kw : kws) {
            String k = kw.trim();
            if (k.length() >= 3 && normPregunta.contains(k)) {
                score += 2;
            }
        }
        String normEj = normalizar(c.getPreguntaEjemplo());
        for (String word : normPregunta.split("\\s+")) {
            if (word.length() >= 4 && normEj.contains(word)) {
                score += 1;
            }
        }
        String cMarca = normalizar(c.getMarcaModelo());
        if (!normMarca.isEmpty() && !"general".equals(cMarca) && (normMarca.contains(cMarca) || cMarca.contains(normMarca))) {
            score += 2;
        }
        return score;
    }

    private String extraerPalabrasClave(String pregunta) {
        String norm = normalizar(pregunta).replaceAll("[^a-z0-9\\s]", " ");
        List<String> tokens = Arrays.stream(norm.split("\\s+"))
                .filter(w -> w.length() >= 4)
                .distinct()
                .limit(8)
                .toList();
        return String.join(",", tokens);
    }

    private boolean contieneAlguno(String texto, String... claves) {
        for (String c : claves) {
            if (texto.contains(c)) return true;
        }
        return false;
    }

    private String normalizar(String input) {
        if (input == null) return "";
        String n = Normalizer.normalize(input, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return n.toLowerCase(Locale.ROOT).trim();
    }
}
