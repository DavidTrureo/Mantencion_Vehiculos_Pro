package com.mantenimiento.vehiculospro_api.config;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

@Configuration
public class SecurityConfig {

    @Autowired
    private JwtAuthenticationFilter jwtAuthenticationFilter;

    @Autowired
    private RateLimitingFilter rateLimitingFilter;

    @Value("${app.cors.allowed-origins:http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173,https://localhost,capacitor://localhost,https://mantenimiento-vehiculos-pro.web.app,https://mantenimiento-vehiculos-pro.firebaseapp.com}")
    private String allowedOriginsString;

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        Set<String> origins = new LinkedHashSet<>();
        Arrays.stream(allowedOriginsString.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty() && !"*".equals(s))
                .forEach(origins::add);
        // Asegurar siempre los orígenes nativos seguros de Capacitor Android/iOS
        origins.add("https://localhost");
        origins.add("capacitor://localhost");

        configuration.setAllowedOrigins(List.copyOf(origins));
        configuration.setAllowedMethods(Arrays.asList("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(Arrays.asList("Authorization", "Content-Type", "Accept", "X-Requested-With", "Origin"));
        configuration.setExposedHeaders(Arrays.asList("Authorization"));
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http.csrf(csrf -> csrf.disable())
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .headers(headers -> headers
                        .frameOptions(frame -> frame.deny()) // Anti-Clickjacking
                        .contentTypeOptions(content -> {})  // Anti-MIME Sniffing
                        .xssProtection(xss -> {})           // Anti-XSS
                        .httpStrictTransportSecurity(hsts -> hsts.includeSubDomains(true).maxAgeInSeconds(31536000)) // HSTS
                        .referrerPolicy(referrer -> referrer.policy(org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                        .permissionsPolicy(permissions -> permissions.policy("camera=(self), geolocation=(self), microphone=(self), payment=(), usb=()"))
                )
                .authorizeHttpRequests(auth -> auth
                        // 1. Endpoints públicos de autenticación (protegidos por RateLimitingFilter)
                        .requestMatchers("/api/auth/**").permitAll()
                        // 2. Recursos estáticos locales de evidencia
                        .requestMatchers("/uploads/**").permitAll()
                        // 3. Operaciones sensibles de usuarios: solo ADMIN o MECANICO (verificado además por JWT en UsuarioController)
                        .requestMatchers(HttpMethod.POST, "/api/usuarios").hasAnyRole("ADMIN", "MECANICO")
                        .requestMatchers(HttpMethod.DELETE, "/api/usuarios/**").hasAnyRole("ADMIN", "MECANICO")
                        .requestMatchers(HttpMethod.PATCH, "/api/usuarios/*/status", "/api/usuarios/*/toggle-status").hasAnyRole("ADMIN", "MECANICO")
                        // 4. Alta, baja y cambio de estado de vehículos: solo ADMIN o MECANICO
                        .requestMatchers(HttpMethod.POST, "/api/vehiculos/**", "/vehiculos/**").hasAnyRole("ADMIN", "MECANICO")
                        .requestMatchers(HttpMethod.DELETE, "/api/vehiculos/**", "/vehiculos/**").hasAnyRole("ADMIN", "MECANICO")
                        .requestMatchers(HttpMethod.PATCH, "/api/vehiculos/*/toggle-activo", "/vehiculos/*/toggle-activo").hasAnyRole("ADMIN", "MECANICO")
                        // 5. Mantenimientos: escritura solo ADMIN o MECANICO
                        .requestMatchers(HttpMethod.POST, "/api/mantenimientos/**", "/mantenimientos/**").hasAnyRole("ADMIN", "MECANICO")
                        .requestMatchers(HttpMethod.PUT, "/api/mantenimientos/**", "/mantenimientos/**").hasAnyRole("ADMIN", "MECANICO")
                        .requestMatchers(HttpMethod.DELETE, "/api/mantenimientos/**", "/mantenimientos/**").hasAnyRole("ADMIN", "MECANICO")
                        // 6. Resolución de incidentes, exportación CSV y alertas de vencimientos: solo ADMIN o MECANICO
                        .requestMatchers(HttpMethod.PUT, "/api/incidentes/*/resolver").hasAnyRole("ADMIN", "MECANICO")
                        .requestMatchers("/api/export/**").hasAnyRole("ADMIN", "MECANICO")
                        .requestMatchers("/api/alertas/**").hasAnyRole("ADMIN", "MECANICO")
                        .requestMatchers("/api/almacenamiento/**").hasAnyRole("ADMIN", "MECANICO")
                        // 7. Todo lo demás requiere usuario autenticado con JWT válido
                        .anyRequest().authenticated()
                );

        http.addFilterBefore(rateLimitingFilter, UsernamePasswordAuthenticationFilter.class);
        http.addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    @Bean
    public UserDetailsService userDetailsService() {
        return new InMemoryUserDetailsManager();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
