package dev.pedrogomez.riesgoaf;

import java.math.BigDecimal;
import java.util.*;
import java.util.regex.Pattern;

/** Pure, reproducible portfolio analytics. All currency amounts are EUR. */
public final class RiskEngine {
    public static final int RUNS = 50_000;
    public static final int BATCH = 1_000;
    public static final long SEED = 721_031L;
    private static final Pattern CODE = Pattern.compile("[A-Z0-9][A-Z0-9._-]{0,15}");
    public enum Kind { EQUITY, BOND, GOLD, CASH }
    public enum Fx { EUR, USD }

    public record Position(String code, String name, Kind kind, Fx currency,
                           BigDecimal value, double exposure, double residual) {
        double euros() { return value.doubleValue(); }
        void validate() {
            check(code!=null && CODE.matcher(code).matches(), "Código no válido. Usa mayúsculas, números, punto o guion.");
            check(validName(name), "Nombre de posición no válido.");
            check(kind!=null && currency!=null, "Selecciona un tipo y una divisa.");
            check(value!=null && value.signum()>0 && value.scale()>=0 && value.scale()<=2 &&
                value.compareTo(BigDecimal.valueOf(1_000_000_000L))<=0,
                "El valor debe ser positivo, de hasta 1.000 millones de euros y con dos decimales como máximo.");
            check(switch(kind) {
                case EQUITY -> exposure>=0 && exposure<=3;
                case BOND -> exposure>0 && exposure<=40;
                case GOLD -> exposure==1;
                case CASH -> exposure==0;
            }, "Revisa la beta o la duración de "+code+".");
            check(residual>=0 && residual<=80 && (kind!=Kind.CASH || residual==0),
                "La volatilidad propia debe estar entre 0 y 80 % y ser cero para efectivo.");
        }
    }

    private static boolean validName(String name) {
        if(name==null || name.isEmpty() || name.length()>60)return false;
        for(int i=0;i<name.length();){
            int cp=name.codePointAt(i);
            int type=Character.getType(cp);
            boolean mark=type==Character.NON_SPACING_MARK || type==Character.COMBINING_SPACING_MARK
                    || type==Character.ENCLOSING_MARK;
            boolean number=type==Character.LETTER_NUMBER || type==Character.OTHER_NUMBER;
            if(!Character.isLetterOrDigit(cp) && !number && (i==0 || (!mark && " .&/()_+%'-".indexOf(cp)<0)))return false;
            i+=Character.charCount(cp);
        }
        return true;
    }

    public record Portfolio(List<Position> positions, int days, double confidence) {
        public void validate() {
            check(positions!=null && !positions.isEmpty() && positions.size()<=40, "Se admiten de 1 a 40 posiciones.");
            check(days==1 || days==10 || days==21 || days==63, "Horizonte no válido.");
            check(confidence==95 || confidence==97.5 || confidence==99, "Confianza no válida.");
            Set<String> seen = new HashSet<>();
            for (Position p:positions) {
                check(p!=null,"Falta una posición.");
                p.validate();
                check(seen.add(p.code), "Código repetido: "+p.code);
            }
        }
        double total() {
            return positions.stream().map(Position::value).reduce(BigDecimal.ZERO,BigDecimal::add).doubleValue();
        }
    }
    public record Shock(double equity, double rates, double usd, double gold) {
        void validate() {
            check(Math.abs(equity)<=50 && Math.abs(rates)<=500 && Math.abs(usd)<=30 && Math.abs(gold)<=50,
                "Escenario fuera de los límites del modelo.");
        }
    }
    public record Repricing(String code, double localPnl, double currencyPnl, double pnl, double after) {}
    public record Stress(double pnl, double after, List<Repricing> rows) {}
    public record Contribution(String code, double weight, double volatility, double tailLoss) {}
    public record Bin(double lower, double upper, int count, int tail) {}
    public record Analysis(double value, double var, double es, double annualVol, int simulations, int tailCount,
                           long seed, List<Contribution> rows, Double[][] correlation, List<Bin> histogram) {}
    private record Outcome(int path, double pnl) {}
    private static void check(boolean valid,String message) {
        if (!valid) throw new IllegalArgumentException(message);
    }

    // Orthogonal drivers: equity, yield, USD in EUR, gold, then one independent residual per position.
    // The four shared shocks are correlated by their loadings. Covariance is B * B^T by construction.
    private static double[] loadings(Position p) {
        double eq=0, rate=0, gold=0;
        switch (p.kind) {
            case EQUITY -> eq = .18*p.exposure;
            case BOND -> rate = -.01*p.exposure;
            case GOLD -> gold = .16;
            case CASH -> { }
        }
        double usd = p.currency==Fx.USD ? .09 : 0;
        return new double[]{
            eq+.20*rate-.20*usd-.10*gold,
            Math.sqrt(.96)*rate+.10*usd-.28*gold,
            Math.sqrt(.95)*usd-.20*gold,
            Math.sqrt(.8716)*gold,
            p.residual/100
        };
    }

    private static double dot(double[] a, double[] b, int n) {
        double sum=0;
        for (int j=0;j<n;j++) sum+=a[j]*b[j];
        return sum;
    }

    public Analysis analyze(Portfolio portfolio) {
        return new Simulation(portfolio,SEED).advance(true);
    }

    /** A run owns its random streams. Pausing never consumes or regenerates a sample. */
    public static final class Simulation {
        private final Portfolio portfolio;
        private final int n;
        private final long seed;
        private final double total,time,scale,annualVol;
        private final double[][] b,profits;
        private final double[] vols,weights;
        private final Double[][] correlation;
        private final Random shared;
        private final Random[] specific;
        private final Outcome[] outcomes=new Outcome[RUNS];
        private int done;

        public Simulation(Portfolio portfolio,long seed) {
            portfolio.validate();
            this.portfolio=portfolio;
            this.seed=seed;
            n=portfolio.positions.size();
            total=portfolio.total();
            time=portfolio.days/252.0;
            scale=Math.sqrt(time);
            b=portfolio.positions.stream().map(RiskEngine::loadings).toArray(double[][]::new);
            vols=new double[n];
            weights=new double[n];
            correlation=new Double[n][n];
            profits=new double[n][RUNS];
            shared=new Random(seed);
            specific=portfolio.positions.stream().map(p->new Random(residualSeed(p.code,seed))).toArray(Random[]::new);
            annualVol=initialize();
        }

        private double initialize() {
            for (int i=0;i<n;i++) {
                vols[i]=Math.sqrt(dot(b[i],b[i],5));
                weights[i]=portfolio.positions.get(i).euros()/total;
            }
            double variance=0;
            for (int i=0;i<n;i++) for (int j=0;j<n;j++) {
                double covariance=dot(b[i],b[j],i==j?5:4);
                variance+=weights[i]*weights[j]*covariance;
                if (vols[i]>0 && vols[j]>0)
                    correlation[i][j]=Math.clamp(covariance/(vols[i]*vols[j]),-1,1);
            }

            return Math.sqrt(Math.max(0,variance));
        }

        public int completed() { return done; }

        public Analysis advance(boolean finish) {
            if (done==RUNS) throw new IllegalStateException("Simulación completada");
            int next=finish?RUNS:Math.min(done+BATCH,RUNS);
            double[] z=new double[4];
            for (int k=done;k<next;k++) {
                for (int j=0;j<4;j++) z[j]=shared.nextGaussian();
                double sum=0;
                for (int i=0;i<n;i++) {
                    double d=dot(b[i],z,4);
                    if (b[i][4]!=0) d+=specific[i].nextGaussian()*b[i][4];
                    double logReturn=d*scale-.5*vols[i]*vols[i]*time;
                    profits[i][k]=portfolio.positions.get(i).euros()*Math.expm1(logReturn);
                    sum+=profits[i][k];
                }
                outcomes[k]=new Outcome(k,sum);
            }
            done=next;
            // The sorted prefix still references each original path for ES attribution.
            Arrays.sort(outcomes,0,done,Comparator.comparingDouble(Outcome::pnl));
            int tail=(int)Math.round(done*(100-portfolio.confidence)/100);
            double es=0;
            List<Contribution> rows=new ArrayList<>();
            for (int i=0;i<n;i++) {
                double loss=0;
                for(int k=0;k<tail;k++) loss-=profits[i][outcomes[k].path];
                rows.add(new Contribution(portfolio.positions.get(i).code,weights[i],vols[i],loss/tail));
                es+=loss/tail;
            }
            // Nearest rank on the ascending loss series, loss = -P&L.
            return new Analysis(total,-outcomes[tail].pnl,es,annualVol,done,tail,
                    seed,rows,correlation,histogram(outcomes,done,tail,3.2*total*annualVol*scale));
        }
    }

    private static long residualSeed(String code,long seed) {
        long hash=seed;
        for (int i=0;i<code.length();i++) hash=(hash^code.charAt(i))*0x100000001b3L;
        return hash;
    }

    private static List<Bin> histogram(Outcome[] sorted,int done,int tail,double bound) {
        double low=sorted[0].pnl, high=sorted[done-1].pnl;
        if (bound==0) return List.of(new Bin(low,high,done,tail));
        // Fixed edges for all batches, so bin additions are exact differences of counts.
        int count=100;
        double step=2*bound/count;
        int[] freq=new int[count], extreme=new int[count];
        for(int i=0;i<done;i++) {
            int bin=Math.clamp((int)((sorted[i].pnl+bound)/step),0,count-1);
            freq[bin]++;
            if(i<tail) extreme[bin]++;
        }
        List<Bin> result=new ArrayList<>();
        for(int i=0;i<count;i++) result.add(new Bin(i==0?Math.min(low,-bound):i*step-bound,
                i==count-1?Math.max(high,bound):(i+1)*step-bound,freq[i],extreme[i]));
        return result;
    }

    public Stress stress(Portfolio portfolio, Shock shock) {
        portfolio.validate();
        check(shock!=null,"Falta el escenario.");
        shock.validate();
        List<Repricing> rows=new ArrayList<>();
        double pnl=0;
        for(Position p:portfolio.positions) {
            double ratio=switch(p.kind) {
                case EQUITY -> Math.pow(1+shock.equity/100,p.exposure);
                case BOND -> Math.exp(-p.exposure*shock.rates/10_000);
                case GOLD -> 1+shock.gold/100;
                case CASH -> 1;
            };
            double price=p.euros()*(ratio-1);
            double currency=p.currency==Fx.USD ? p.euros()*ratio*shock.usd/100 : 0;
            double change=price+currency;
            rows.add(new Repricing(p.code,price,currency,change,p.euros()+change));
            pnl+=change;
        }
        return new Stress(pnl,portfolio.total()+pnl,rows);
    }
}
