package com.mantenimiento.vehiculospro_api.model;

import jakarta.persistence.*;
import java.time.OffsetDateTime;

@Entity
@Table(name = "conocimiento_copilot")
public class ConocimientoCopilot {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "pregunta_ejemplo", nullable = false, length = 350)
    private String preguntaEjemplo;

    @Column(name = "palabras_clave", nullable = false, length = 450)
    private String palabrasClave;

    @Column(name = "marca_modelo", nullable = false, length = 120)
    private String marcaModelo = "GENERAL";

    @Column(nullable = false, columnDefinition = "TEXT")
    private String respuesta;

    @Column(nullable = false, length = 40)
    private String categoria = "APRENDIDA"; // MECANICA_BASE, APRENDIDA, ACUSTICA

    @Column(nullable = false)
    private Integer usos = 0;

    @Column(name = "votos_positivos", nullable = false)
    private Integer votosPositivos = 0;

    @Column(name = "votos_negativos", nullable = false)
    private Integer votosNegativos = 0;

    @Column(name = "fecha_creacion", nullable = false, updatable = false)
    private OffsetDateTime fechaCreacion = OffsetDateTime.now();

    @Column(name = "ultima_actualizacion", nullable = false)
    private OffsetDateTime ultimaActualizacion = OffsetDateTime.now();

    public ConocimientoCopilot() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getPreguntaEjemplo() { return preguntaEjemplo; }
    public void setPreguntaEjemplo(String preguntaEjemplo) { this.preguntaEjemplo = preguntaEjemplo; }

    public String getPalabrasClave() { return palabrasClave; }
    public void setPalabrasClave(String palabrasClave) { this.palabrasClave = palabrasClave; }

    public String getMarcaModelo() { return marcaModelo; }
    public void setMarcaModelo(String marcaModelo) { this.marcaModelo = marcaModelo; }

    public String getRespuesta() { return respuesta; }
    public void setRespuesta(String respuesta) { this.respuesta = respuesta; }

    public String getCategoria() { return categoria; }
    public void setCategoria(String categoria) { this.categoria = categoria; }

    public Integer getUsos() { return usos; }
    public void setUsos(Integer usos) { this.usos = usos; }

    public Integer getVotosPositivos() { return votosPositivos; }
    public void setVotosPositivos(Integer votosPositivos) { this.votosPositivos = votosPositivos; }

    public Integer getVotosNegativos() { return votosNegativos; }
    public void setVotosNegativos(Integer votosNegativos) { this.votosNegativos = votosNegativos; }

    public OffsetDateTime getFechaCreacion() { return fechaCreacion; }
    public void setFechaCreacion(OffsetDateTime fechaCreacion) { this.fechaCreacion = fechaCreacion; }

    public OffsetDateTime getUltimaActualizacion() { return ultimaActualizacion; }
    public void setUltimaActualizacion(OffsetDateTime ultimaActualizacion) { this.ultimaActualizacion = ultimaActualizacion; }
}
