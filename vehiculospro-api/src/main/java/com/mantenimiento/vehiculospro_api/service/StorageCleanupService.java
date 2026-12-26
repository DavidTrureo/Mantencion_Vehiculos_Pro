package com.mantenimiento.vehiculospro_api.service;

import com.google.api.gax.paging.Page;
import com.google.cloud.storage.Blob;
import com.google.cloud.storage.Bucket;
import com.google.cloud.storage.Storage;
import com.google.firebase.cloud.StorageClient;
import com.mantenimiento.vehiculospro_api.model.DocumentoVehiculo;
import com.mantenimiento.vehiculospro_api.model.Incidente;
import com.mantenimiento.vehiculospro_api.model.Mantenimiento;
import com.mantenimiento.vehiculospro_api.model.Usuario;
import com.mantenimiento.vehiculospro_api.model.Vehiculo;
import com.mantenimiento.vehiculospro_api.repository.DocumentoVehiculoRepository;
import com.mantenimiento.vehiculospro_api.repository.IncidenteRepository;
import com.mantenimiento.vehiculospro_api.repository.MantenimientoRepository;
import com.mantenimiento.vehiculospro_api.repository.UsuarioRepository;
import com.mantenimiento.vehiculospro_api.repository.VehiculoRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/**
 * Servicio de autolimpieza de almacenamiento en Firebase Storage.
 * Detecta y elimina archivos huérfanos en `vehiculos_pro/` que ya no están referenciados
 * en ninguna tabla de PostgreSQL (por reemplazo de fotos, cancelaciones o eliminación de registros),
 * respetando un período de gracia de 24 horas para evitar borrar archivos en proceso de guardado.
 */
@Service
public class StorageCleanupService {

    private static final Logger log = LoggerFactory.getLogger(StorageCleanupService.class);
    private static final String PREFIX = "vehiculos_pro/";
    private static final long GRACE_PERIOD_MS = 24L * 60L * 60L * 1000L; // 24 horas

    private final VehiculoRepository vehiculoRepository;
    private final DocumentoVehiculoRepository documentoRepository;
    private final MantenimientoRepository mantenimientoRepository;
    private final IncidenteRepository incidenteRepository;
    private final UsuarioRepository usuarioRepository;
    private final FirebaseService firebaseService;

    public StorageCleanupService(VehiculoRepository vehiculoRepository,
                                 DocumentoVehiculoRepository documentoRepository,
                                 MantenimientoRepository mantenimientoRepository,
                                 IncidenteRepository incidenteRepository,
                                 UsuarioRepository usuarioRepository,
                                 FirebaseService firebaseService) {
        this.vehiculoRepository = vehiculoRepository;
        this.documentoRepository = documentoRepository;
        this.mantenimientoRepository = mantenimientoRepository;
        this.incidenteRepository = incidenteRepository;
        this.usuarioRepository = usuarioRepository;
        this.firebaseService = firebaseService;
    }

    /**
     * Limpieza automática programada todos los días a las 03:00 AM (hora Chile).
     */
    @Scheduled(cron = "${app.storage.cleanup-cron:0 0 3 * * *}", zone = "America/Santiago")
    public void ejecutarLimpiezaProgramada() {
        log.info("🧹 [AUTOLIMPIEZA STORAGE] Iniciando barrido de archivos huérfanos en Firebase Storage...");
        Map<String, Object> resultado = ejecutarLimpieza(false);
        log.info("🧹 [AUTOLIMPIEZA STORAGE] Resultado: {}", resultado);
    }

    public Map<String, Object> obtenerResumenAlmacenamiento() {
        return ejecutarLimpieza(true);
    }

    public Map<String, Object> ejecutarLimpieza(boolean dryRun) {
        Set<String> objetosActivos = recolectarObjetosReferenciados();
        long now = System.currentTimeMillis();

        int totalArchivos = 0;
        int activosEnUso = 0;
        int huerfanosEnGracia = 0;
        int huerfanosEliminados = 0;
        long bytesTotales = 0;
        long bytesLiberados = 0;

        try {
            Bucket bucket = StorageClient.getInstance().bucket();
            Page<Blob> blobs = bucket.list(Storage.BlobListOption.prefix(PREFIX));

            for (Blob blob : blobs.iterateAll()) {
                String name = blob.getName();
                if (name == null || name.endsWith("/")) continue;

                totalArchivos++;
                long size = blob.getSize() != null ? blob.getSize() : 0L;
                bytesTotales += size;

                if (objetosActivos.contains(name)) {
                    activosEnUso++;
                    continue;
                }

                long createTime = blob.getCreateTimeOffsetDateTime() != null
                        ? blob.getCreateTimeOffsetDateTime().toInstant().toEpochMilli()
                        : now;

                if ((now - createTime) < GRACE_PERIOD_MS) {
                    huerfanosEnGracia++;
                    continue;
                }

                if (!dryRun) {
                    if (blob.delete()) {
                        huerfanosEliminados++;
                        bytesLiberados += size;
                    }
                } else {
                    huerfanosEliminados++;
                    bytesLiberados += size;
                }
            }
        } catch (Exception e) {
            log.warn("No se pudo inspeccionar Firebase Storage: {}", e.getMessage());
            return Map.of(
                    "status", "ERROR",
                    "mensaje", "No se pudo acceder a Firebase Storage en este entorno."
            );
        }

        Map<String, Object> reporte = new LinkedHashMap<>();
        reporte.put("modo", dryRun ? "SIMULACION" : "LIMPIEZA_EJECUTADA");
        reporte.put("totalArchivosStorage", totalArchivos);
        reporte.put("archivosActivosEnBD", activosEnUso);
        reporte.put("huerfanosEnGracia24h", huerfanosEnGracia);
        reporte.put(dryRun ? "huerfanosLimpiables" : "huerfanosEliminados", huerfanosEliminados);
        reporte.put("espacioTotalMB", Math.round((bytesTotales / (1024.0 * 1024.0)) * 100.0) / 100.0);
        reporte.put(dryRun ? "espacioRecuperableMB" : "espacioLiberadoMB", Math.round((bytesLiberados / (1024.0 * 1024.0)) * 100.0) / 100.0);
        return reporte;
    }

    private Set<String> recolectarObjetosReferenciados() {
        Set<String> refs = new HashSet<>();

        for (Vehiculo v : vehiculoRepository.findAll()) {
            agregarSiValido(refs, v.getRevisionTecnicaImagen());
            agregarSiValido(refs, v.getSoapImagen());
            agregarSiValido(refs, v.getPermisoCirculacionImagen());
            agregarSiValido(refs, v.getPadronImagen());
        }

        for (DocumentoVehiculo d : documentoRepository.findAll()) {
            agregarSiValido(refs, d.getArchivoUrl());
        }

        for (Mantenimiento m : mantenimientoRepository.findAll()) {
            agregarSiValido(refs, m.getFacturaImagen());
            agregarSiValido(refs, m.getEvidenciaFotoUrl());
            agregarSiValido(refs, m.getAudioUrl());
        }

        for (Incidente i : incidenteRepository.findAll()) {
            agregarSiValido(refs, i.getFoto());
        }

        for (Usuario u : usuarioRepository.findAll()) {
            agregarSiValido(refs, u.getProfileImageUrl());
        }

        return refs;
    }

    private void agregarSiValido(Set<String> refs, String url) {
        String objectName = firebaseService.extractObjectName(url);
        if (objectName != null && !objectName.isBlank()) {
            refs.add(objectName);
        }
    }
}
