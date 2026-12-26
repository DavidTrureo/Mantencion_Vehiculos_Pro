package com.mantenimiento.vehiculospro_api.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Filtro perimetral de seguridad Anti-Fuerza Bruta, Anti-Scripts, Anti-Escaneo y Anti-DDoS.
 * Protege todos los endpoints de la API y bloquea sondeos maliciosos antes de llegar a los controladores.
 */
@Component
public class RateLimitingFilter extends OncePerRequestFilter {

    private static final int MAX_LOGIN_REQUESTS_PER_MINUTE = 15;
    private static final int MAX_CHECK_USER_REQUESTS_PER_MINUTE = 20;
    private static final int MAX_HEAVY_REQUESTS_PER_MINUTE = 25;   // Subida de archivos, exportaciones CSV y alertas
    private static final int MAX_GENERAL_REQUESTS_PER_MINUTE = 150; // Límite global por IP para evitar saturación
    private static final long WINDOW_MS = 60_000L;
    private static final long SUSPICIOUS_BAN_MS = 300_000L; // Bloqueo temporal de 5 min para bots/escáneres
    private static final long STALE_EVICT_MS = 300_000L;
    private static final int MAX_TRACKED_KEYS = 10_000;

    private static final List<String> SUSPICIOUS_PATH_FRAGMENTS = List.of(
            "/.env", "/.git", "/wp-login", "/wp-admin", "/wp-content", "/phpmyadmin",
            "/xmlrpc.php", "/cgi-bin/", "/vendor/phpunit", "/actuator/env",
            "/actuator/heapdump", "/actuator/beans", "/actuator/mappings",
            "..", "%2e%2e", "\\", "<script", "%3cscript"
    );

    private static final List<String> SUSPICIOUS_QUERY_FRAGMENTS = List.of(
            "<script", "%3cscript", "union+select", "union%20select",
            "sleep(", "benchmark(", "information_schema", "../", "..\\"
    );

    private final Map<String, RequestCounter> requestCountsPerKey = new ConcurrentHashMap<>();
    private final Map<String, Long> blockedIps = new ConcurrentHashMap<>();
    private volatile long lastCleanupTime = System.currentTimeMillis();

    private static class RequestCounter {
        final AtomicInteger count = new AtomicInteger(0);
        volatile long windowStartTime = System.currentTimeMillis();

        synchronized boolean allowRequest(int maxRequests, long now) {
            if (now - windowStartTime > WINDOW_MS) {
                count.set(1);
                windowStartTime = now;
                return true;
            }
            return count.incrementAndGet() <= maxRequests;
        }
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {

        String method = request.getMethod();
        // Permitir preflight CORS sin consumir cuota
        if ("OPTIONS".equalsIgnoreCase(method)) {
            filterChain.doFilter(request, response);
            return;
        }

        long now = System.currentTimeMillis();
        cleanupIfNeeded(now);

        String clientIp = getClientIp(request);

        // 1. Verificar si la IP está temporalmente bloqueada por comportamiento malicioso
        Long banUntil = blockedIps.get(clientIp);
        if (banUntil != null) {
            if (now < banUntil) {
                writeJsonError(response, HttpStatus.TOO_MANY_REQUESTS,
                        "Acceso bloqueado temporalmente por actividad sospechosa. Reintente en unos minutos.", true);
                return;
            }
            blockedIps.remove(clientIp);
        }

        String rawUri = request.getRequestURI() != null ? request.getRequestURI() : "";
        String lowerUri = rawUri.toLowerCase();
        String query = request.getQueryString() != null ? request.getQueryString().toLowerCase() : "";

        // 2. Bloquear de inmediato sondeos de bots, escáneres de vulnerabilidades o payloads obvios
        if (isSuspiciousRequest(lowerUri, query)) {
            blockedIps.put(clientIp, now + SUSPICIOUS_BAN_MS);
            writeJsonError(response, HttpStatus.FORBIDDEN,
                    "Solicitud bloqueada por política de seguridad perimetral.", false);
            return;
        }

        // 3. Rate limiting por categoría de endpoint
        String bucketKey;
        int limit;

        if ("POST".equalsIgnoreCase(method) && lowerUri.startsWith("/api/auth/login")) {
            bucketKey = "login:" + clientIp;
            limit = MAX_LOGIN_REQUESTS_PER_MINUTE;
        } else if ("POST".equalsIgnoreCase(method) && lowerUri.startsWith("/api/auth/check-username")) {
            bucketKey = "check:" + clientIp;
            limit = MAX_CHECK_USER_REQUESTS_PER_MINUTE;
        } else if (lowerUri.startsWith("/api/files/upload")
                || lowerUri.startsWith("/api/export/")
                || lowerUri.startsWith("/api/alertas/")) {
            bucketKey = "heavy:" + clientIp;
            limit = MAX_HEAVY_REQUESTS_PER_MINUTE;
        } else {
            bucketKey = "global:" + clientIp;
            limit = MAX_GENERAL_REQUESTS_PER_MINUTE;
        }

        RequestCounter counter = requestCountsPerKey.computeIfAbsent(bucketKey, k -> new RequestCounter());
        if (!counter.allowRequest(limit, now)) {
            writeJsonError(response, HttpStatus.TOO_MANY_REQUESTS,
                    "Demasiadas solicitudes desde esta dirección IP. Por seguridad, espere 1 minuto antes de reintentar.", true);
            return;
        }

        filterChain.doFilter(request, response);
    }

    private boolean isSuspiciousRequest(String lowerUri, String lowerQuery) {
        for (String fragment : SUSPICIOUS_PATH_FRAGMENTS) {
            if (lowerUri.contains(fragment)) {
                return true;
            }
        }
        if (!lowerQuery.isEmpty()) {
            for (String fragment : SUSPICIOUS_QUERY_FRAGMENTS) {
                if (lowerQuery.contains(fragment)) {
                    return true;
                }
            }
        }
        return false;
    }

    private void writeJsonError(HttpServletResponse response, HttpStatus status, String message, boolean includeRetryAfter) throws IOException {
        response.setStatus(status.value());
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        if (includeRetryAfter) {
            response.setHeader("Retry-After", "60");
        }
        response.getWriter().write("{\"error\": \"" + message + "\", \"success\": false}");
    }

    private void cleanupIfNeeded(long now) {
        if ((now - lastCleanupTime) > STALE_EVICT_MS || requestCountsPerKey.size() > MAX_TRACKED_KEYS) {
            lastCleanupTime = now;
            requestCountsPerKey.entrySet().removeIf(entry -> (now - entry.getValue().windowStartTime) > STALE_EVICT_MS);
            blockedIps.entrySet().removeIf(entry -> now >= entry.getValue());
        }
    }

    /**
     * Obtiene la IP real evitando falsificación de cabecera X-Forwarded-For.
     * En Google Cloud Run (GFE), la IP real del cliente se agrega al final de X-Forwarded-For.
     */
    private String getClientIp(HttpServletRequest request) {
        String xfHeader = request.getHeader("X-Forwarded-For");
        if (xfHeader != null && !xfHeader.isBlank() && !"unknown".equalsIgnoreCase(xfHeader)) {
            String[] parts = xfHeader.split(",");
            for (int i = parts.length - 1; i >= 0; i--) {
                String candidate = parts[i].trim();
                if (!candidate.isEmpty() && !"unknown".equalsIgnoreCase(candidate)) {
                    return candidate;
                }
            }
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown";
    }
}
