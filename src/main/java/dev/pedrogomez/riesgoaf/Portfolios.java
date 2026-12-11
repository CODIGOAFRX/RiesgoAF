package dev.pedrogomez.riesgoaf;

import dev.pedrogomez.riesgoaf.RiskEngine.*;
import java.math.BigDecimal;
import java.util.*;

final class Portfolios {
    private Portfolios() {}

    static List<Position> parse(String csv) {
        if (csv.length()>32768) throw new IllegalArgumentException("El CSV supera el tamaño admitido.");
        String[] lines=csv.replace("\uFEFF","").trim().split("[\\r\\n]+");
        if (!lines[0].equals("codigo,nombre,tipo,divisa,valor_eur,exposicion,vol_propia_pct"))
            throw new IllegalArgumentException("Cabecera incorrecta. Usa la plantilla CSV y conserva la primera fila.");
        List<Position> rows=new ArrayList<>();
        for(int i=1;i<lines.length;i++) {
            String[] c=lines[i].split(",",-1);
            try {
                if(c.length!=7) throw new IllegalArgumentException("Se esperan siete columnas separadas por comas.");
                for(int j=0;j<c.length;j++) c[j]=c[j].trim();
                for(int j=4;j<=6;j++) if(!c[j].matches("[0-9]{1,10}(\\.[0-9]{1,6})?"))
                    throw new IllegalArgumentException("Usa números sin separador de miles y punto decimal.");
                var p=new Position(c[0],c[1],Kind.valueOf(c[2]),Fx.valueOf(c[3]),new BigDecimal(c[4]),
                        Double.parseDouble(c[5]),Double.parseDouble(c[6]));
                p.validate();
                rows.add(p);
            } catch (IllegalArgumentException ex) {
                String reason=ex.getMessage().startsWith("No enum")?"Tipo o divisa desconocidos.":ex.getMessage();
                throw new IllegalArgumentException("Fila "+(i+1)+". "+reason);
            }
        }
        new Portfolio(rows,10,95).validate();
        return rows;
    }

    // Largest remainder allocation with exact cent arithmetic.
    static Portfolio resize(Portfolio p, BigDecimal capital) {
        if(capital.signum()<=0 || capital.scale()>2 || capital.scale()<0
                || capital.compareTo(BigDecimal.valueOf(40_000_000_000L))>0)
            throw new IllegalArgumentException("Indica un capital positivo con un máximo de dos decimales.");
        var total=p.positions().stream().map(Position::value).reduce(BigDecimal.ZERO,BigDecimal::add);
        BigDecimal cents=capital.movePointRight(2);
        long left=cents.longValueExact();
        int n=p.positions().size();
        long[] values=new long[n];
        BigDecimal[] remainders=new BigDecimal[n];
        Integer[] order=new Integer[n];
        for(int i=0;i<n;i++) {
            var division=cents.multiply(p.positions().get(i).value()).divideAndRemainder(total);
            values[i]=division[0].longValueExact();
            remainders[i]=division[1];
            order[i]=i;
            left-=values[i];
        }
        Arrays.sort(order,(i,j)->remainders[j].compareTo(remainders[i]));
        for(int i=0;i<left;i++) values[order[i]]++;
        List<Position> scaled=new ArrayList<>();
        for(int i=0;i<n;i++) {
            Position a=p.positions().get(i);
            if(values[i]==0) throw new IllegalArgumentException("El capital es demasiado bajo para mantener todas las posiciones con al menos un céntimo.");
            scaled.add(new Position(a.code(),a.name(),a.kind(),a.currency(),BigDecimal.valueOf(values[i],2),
                    a.exposure(),a.residual()));
        }
        Portfolio result=new Portfolio(scaled,p.days(),p.confidence());
        result.validate();
        return result;
    }
}
