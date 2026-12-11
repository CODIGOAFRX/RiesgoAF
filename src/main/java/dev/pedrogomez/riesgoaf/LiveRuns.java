package dev.pedrogomez.riesgoaf;

import dev.pedrogomez.riesgoaf.RiskEngine.*;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.*;

@RestController
@EnableScheduling
@RequestMapping("/api/runs")
public class LiveRuns {
    public record Start(Portfolio portfolio, BigDecimal capital, long seed) {}
    public record Frame(UUID id, int target, Portfolio portfolio, Analysis analysis, List<Analysis> intermediate) {}
    private record Session(Simulation engine, long touched) {}
    private static final long TTL=Duration.ofMinutes(5).toNanos();
    private final Map<UUID,Session> active=new LinkedHashMap<>();

    @PostMapping
    public synchronized Frame start(@RequestBody Start input) {
        if (input.portfolio==null) throw new IllegalArgumentException("Falta la cartera.");
        input.portfolio.validate();
        Portfolio p=input.capital==null?input.portfolio:Portfolios.resize(input.portfolio,input.capital);
        UUID id=UUID.randomUUID();
        expire();
        // Keep memory bounded even if tabs close before sending the cancellation.
        if (active.size()>=6) active.remove(active.keySet().iterator().next());
        Simulation run=new Simulation(p,input.seed);
        Analysis first=run.advance(false);
        active.put(id,new Session(run,System.nanoTime()));
        return new Frame(id,RiskEngine.RUNS,p,first,List.of());
    }

    @PostMapping("/{id}")
    public synchronized Frame next(@PathVariable UUID id, @RequestParam int offset,
                                   @RequestParam(defaultValue="false") boolean finish) {
        Session session=active.get(id);
        if(session==null) throw new IllegalArgumentException("La sesión ha caducado. Inicia otra simulación.");
        Simulation run=session.engine;
        if(offset!=run.completed()) throw new IllegalArgumentException("El lote ya se procesó. Reinicia el cálculo.");
        // Even fast-forward keeps the measured distribution for every row of the 3D view.
        List<Analysis> intermediate=new ArrayList<>();
        Analysis result=run.advance(false);
        while(finish && run.completed()<RiskEngine.RUNS) {
            intermediate.add(result);
            result=run.advance(false);
        }
        active.remove(id);
        if(run.completed()<RiskEngine.RUNS) active.put(id,new Session(run,System.nanoTime()));
        return new Frame(id,RiskEngine.RUNS,null,result,intermediate);
    }

    @DeleteMapping("/{id}")
    public synchronized void cancel(@PathVariable UUID id) { active.remove(id); }

    @Scheduled(fixedDelay=60_000)
    synchronized void expire() {
        long now=System.nanoTime();
        active.values().removeIf(s->now-s.touched>TTL);
    }

    @ExceptionHandler(IllegalArgumentException.class)
    @ResponseStatus(org.springframework.http.HttpStatus.BAD_REQUEST)
    public Map<String,String> invalid(IllegalArgumentException ex) {
        return Map.of("error",ex.getMessage());
    }
}
