package com.mantenimiento.vehiculospro_api.repository;

import com.mantenimiento.vehiculospro_api.model.ConocimientoCopilot;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ConocimientoCopilotRepository extends JpaRepository<ConocimientoCopilot, Long> {
    List<ConocimientoCopilot> findAllByOrderByUsosDescVotosPositivosDescIdAsc();
}
