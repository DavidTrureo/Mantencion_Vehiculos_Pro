package com.mantenimiento.vehiculospro_api.controller;

import com.mantenimiento.vehiculospro_api.service.StorageCleanupService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/almacenamiento")
public class AlmacenamientoController {

    private final StorageCleanupService storageCleanupService;

    public AlmacenamientoController(StorageCleanupService storageCleanupService) {
        this.storageCleanupService = storageCleanupService;
    }

    @GetMapping("/resumen")
    public ResponseEntity<Map<String, Object>> resumen() {
        return ResponseEntity.ok(storageCleanupService.obtenerResumenAlmacenamiento());
    }

    @PostMapping("/limpiar")
    public ResponseEntity<Map<String, Object>> limpiar() {
        return ResponseEntity.ok(storageCleanupService.ejecutarLimpieza(false));
    }
}
