package dev.pedrogomez.riesgoaf;

import dev.pedrogomez.riesgoaf.RiskEngine.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api")
public class RiskController {
    private final RiskEngine engine = new RiskEngine();

    public record StressRequest(Portfolio portfolio, Shock shock) {}

    @PostMapping("/analysis")
    public Analysis analysis(@RequestBody Portfolio portfolio) {
        return engine.analyze(portfolio);
    }

    @PostMapping("/stress")
    public Stress stress(@RequestBody StressRequest request) {
        if(request.portfolio==null) throw new IllegalArgumentException("Falta la cartera.");
        return engine.stress(request.portfolio,request.shock);
    }

    @PostMapping(value="/import",consumes="text/plain")
    public List<Position> parse(@RequestBody String csv) {
        return Portfolios.parse(csv);
    }

    @ResponseStatus(HttpStatus.BAD_REQUEST)
    @ExceptionHandler(IllegalArgumentException.class)
    public Map<String,String> invalid(IllegalArgumentException ex) {
        return Map.of("error",ex.getMessage());
    }

    @ResponseStatus(HttpStatus.BAD_REQUEST)
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public Map<String,String> unreadable() {
        return Map.of("error","Revisa los valores de la cartera y del escenario.");
    }
}
