package com.mantenimiento.vehiculospro_api.controller;

import com.mantenimiento.vehiculospro_api.model.ConocimientoCopilot;
import com.mantenimiento.vehiculospro_api.service.CopilotService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/copilot")
public class CopilotController {

    private final CopilotService copilotService;

    public CopilotController(CopilotService copilotService) {
        this.copilotService = copilotService;
    }

    @PostMapping("/consultar")
    public ResponseEntity<Map<String, Object>> consultar(@RequestBody Map<String, String> payload) {
        return ResponseEntity.ok(copilotService.consultar(
                payload.get("pregunta"),
                payload.get("marcaModelo")
        ));
    }

    @PostMapping("/enseniar")
    public ResponseEntity<ConocimientoCopilot> enseniar(@RequestBody Map<String, String> payload) {
        return ResponseEntity.ok(copilotService.enseniar(
                payload.get("pregunta"),
                payload.get("palabrasClave"),
                payload.get("respuesta"),
                payload.get("marcaModelo"),
                payload.get("categoria")
        ));
    }

    @PostMapping("/{id}/votar")
    public ResponseEntity<ConocimientoCopilot> votar(@PathVariable Long id, @RequestBody Map<String, Boolean> payload) {
        boolean util = Boolean.TRUE.equals(payload.get("util"));
        return ResponseEntity.ok(copilotService.votar(id, util));
    }

    @GetMapping("/sugerencias")
    public ResponseEntity<List<String>> sugerencias() {
        return ResponseEntity.ok(copilotService.listarSugerencias());
    }

    @GetMapping("/stats")
    public ResponseEntity<Map<String, Object>> stats() {
        return ResponseEntity.ok(copilotService.obtenerEstadisticas());
    }
}
