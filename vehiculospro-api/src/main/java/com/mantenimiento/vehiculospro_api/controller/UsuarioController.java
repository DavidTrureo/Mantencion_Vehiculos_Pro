package com.mantenimiento.vehiculospro_api.controller;

import com.mantenimiento.vehiculospro_api.dto.CreateUserRequestDTO;
import com.mantenimiento.vehiculospro_api.dto.UserResponseDTO;
import com.mantenimiento.vehiculospro_api.exception.ForbiddenException;
import com.mantenimiento.vehiculospro_api.exception.ResourceNotFoundException;
import com.mantenimiento.vehiculospro_api.model.UserRole;
import com.mantenimiento.vehiculospro_api.model.Usuario;
import com.mantenimiento.vehiculospro_api.repository.UsuarioRepository;
import com.mantenimiento.vehiculospro_api.service.UsuarioService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/usuarios")
public class UsuarioController {

    @Autowired
    private UsuarioService usuarioService;

    @Autowired
    private UsuarioRepository usuarioRepository;

    private Usuario getAuthenticatedUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof Usuario usuario)) {
            throw new ForbiddenException("Sesión autenticada requerida para realizar esta operación.");
        }
        return usuario;
    }

    @PostMapping
    public ResponseEntity<UserResponseDTO> crearUsuario(
            @RequestParam(required = false) Long creatorId,
            @RequestBody CreateUserRequestDTO request) {
        // Ignorar creatorId de la URL y tomar siempre la identidad real verificada en el JWT
        Usuario actor = getAuthenticatedUser();
        return new ResponseEntity<>(usuarioService.crearUsuario(actor.getId(), request), HttpStatus.CREATED);
    }

    @PutMapping("/{id}")
    public ResponseEntity<UserResponseDTO> actualizarUsuario(
            @PathVariable Long id,
            @RequestParam(required = false) Long editorId,
            @RequestBody CreateUserRequestDTO request) {
        Usuario actor = getAuthenticatedUser();
        return ResponseEntity.ok(usuarioService.actualizarUsuario(actor.getId(), id, request));
    }

    @PatchMapping("/{id}/profile-image")
    public ResponseEntity<UserResponseDTO> actualizarFotoPerfil(
            @PathVariable Long id,
            @RequestParam String url) {
        Usuario actor = getAuthenticatedUser();
        if (!actor.getId().equals(id) && actor.getRole() != UserRole.ADMIN) {
            throw new ForbiddenException("No tienes permisos para modificar la foto de perfil de otro usuario.");
        }
        UserResponseDTO actualizado = usuarioService.actualizarFotoPerfil(id, url);
        return ResponseEntity.ok(actualizado);
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<UserResponseDTO> cambiarEstado(
            @PathVariable Long id,
            @RequestParam(required = false) Long editorId,
            @RequestParam Integer status) {
        Usuario actor = getAuthenticatedUser();
        return ResponseEntity.ok(usuarioService.cambiarEstado(actor.getId(), id, status));
    }

    @PatchMapping("/{id}/toggle-status")
    public ResponseEntity<UserResponseDTO> toggleStatus(
            @PathVariable Long id,
            @RequestParam(required = false) Long editorId) {
        Usuario actor = getAuthenticatedUser();
        Usuario targetUser = usuarioRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Usuario no encontrado con ID: " + id));

        Integer nuevoEstado = (targetUser.getStatus() == 1) ? 0 : 1;
        return ResponseEntity.ok(usuarioService.cambiarEstado(actor.getId(), id, nuevoEstado));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, String>> eliminarUsuario(
            @PathVariable Long id,
            @RequestParam(required = false) Long editorId) {
        Usuario actor = getAuthenticatedUser();
        usuarioService.eliminarUsuario(actor.getId(), id);
        return ResponseEntity.ok(Map.of("mensaje", "Usuario desactivado correctamente (status 0)"));
    }

    @GetMapping
    public ResponseEntity<?> listarTodos() {
        return ResponseEntity.ok(usuarioService.listarTodos());
    }

    @GetMapping("/{id}")
    public ResponseEntity<UserResponseDTO> obtenerPorId(@PathVariable Long id) {
        return ResponseEntity.ok(usuarioService.obtenerPorId(id));
    }

    @GetMapping("/role/{role}")
    public ResponseEntity<?> obtenerPorRol(@PathVariable String role) {
        try {
            UserRole roleEnum = UserRole.valueOf(role.toUpperCase());
            return ResponseEntity.ok(usuarioService.obtenerPorRol(roleEnum));
        } catch (IllegalArgumentException e) {
            return new ResponseEntity<>(
                    Map.of("error", "El rol '" + role + "' no es válido. Use ADMIN, MECANICO o CONDUCTOR."),
                    HttpStatus.BAD_REQUEST
            );
        }
    }

    @PutMapping("/{id}/fcm-token")
    public ResponseEntity<?> actualizarFcmToken(
            @PathVariable Long id,
            @RequestParam String token) {
        Usuario actor = getAuthenticatedUser();
        if (!actor.getId().equals(id) && actor.getRole() != UserRole.ADMIN) {
            throw new ForbiddenException("No tienes permisos para modificar el token FCM de otro usuario.");
        }
        Usuario usuario = usuarioRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Usuario no encontrado con ID: " + id));
        usuario.setFcmToken(token);
        usuarioRepository.save(usuario);
        return ResponseEntity.ok(Map.of("message", "Token FCM actualizado correctamente"));
    }
}
