package com.mantenimiento.vehiculospro_api.config;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.security.Keys;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.Key;
import java.util.Date;
import java.util.function.Function;

@Component
public class JwtUtil {

    private static final String DEV_PLACEHOLDER = "jwt-secret-placeholder-for-dev-only-32bytes";

    @Value("${jwt.secret}")
    private String secretKeyString;

    @Value("${jwt.expiration-ms:36000000}")
    private long expirationTime;

    @Value("${spring.profiles.active:dev}")
    private String activeProfile;

    private Key key;

    @PostConstruct
    public void init() {
        if (secretKeyString == null || secretKeyString.trim().length() < 32) {
            throw new IllegalStateException("JWT_SECRET debe estar configurado con al menos 32 caracteres.");
        }
        if ("prod".equalsIgnoreCase(activeProfile) && DEV_PLACEHOLDER.equals(secretKeyString.trim())) {
            throw new IllegalStateException("No se permite iniciar en producción con la clave JWT de desarrollo.");
        }
        this.key = Keys.hmacShaKeyFor(secretKeyString.getBytes(StandardCharsets.UTF_8));
    }

    public String generateToken(String username) {
        return Jwts.builder()
                .setSubject(username)
                .setIssuedAt(new Date(System.currentTimeMillis()))
                .setExpiration(new Date(System.currentTimeMillis() + expirationTime))
                .signWith(key, SignatureAlgorithm.HS256)
                .compact();
    }

    public String extractUsername(String token) {
        return extractClaim(token, Claims::getSubject);
    }

    public Date extractExpiration(String token) {
        return extractClaim(token, Claims::getExpiration);
    }

    public <T> T extractClaim(String token, Function<Claims, T> claimsResolver) {
        final Claims claims = extractAllClaims(token);
        return claimsResolver.apply(claims);
    }

    private Claims extractAllClaims(String token) {
        return Jwts.parserBuilder()
                .setSigningKey(key)
                .build()
                .parseClaimsJws(token)
                .getBody();
    }

    public Boolean isTokenExpired(String token) {
        return extractExpiration(token).before(new Date());
    }

    public Boolean validateToken(String token, String username) {
        final String extractedUsername = extractUsername(token);
        return (extractedUsername.equals(username) && !isTokenExpired(token));
    }
}
