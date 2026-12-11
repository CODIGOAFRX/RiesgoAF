package dev.pedrogomez.riesgoaf;

import dev.pedrogomez.riesgoaf.RiskEngine.*;
import java.util.List;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class RiskEngineTest {
    final RiskEngine engine=new RiskEngine();
    final Position usd=new Position("USA","Bolsa",Kind.EQUITY,Fx.USD,BigDecimal.valueOf(100_000),1,0);
    final Position bond=new Position("BND","Bono",Kind.BOND,Fx.EUR,BigDecimal.valueOf(40_000),7,1);
    final Position cash=new Position("EUR","Caja",Kind.CASH,Fx.EUR,BigDecimal.TEN,0,0);
    final Portfolio mix=new Portfolio(List.of(usd,bond,cash),10,95);
    @Test void fxIsAppliedOnceAfterLocalShock() {
        var test=engine.stress(mix,new Shock(-20,100,-10,0));
        assertEquals(-28000,test.rows().getFirst().pnl(),1e-8);
        assertEquals(40000*Math.exp(-.07),test.rows().get(1).after(),1e-8);
        assertEquals(test.pnl(),test.rows().stream().mapToDouble(Repricing::pnl).sum(),1e-8);
        assertEquals(mix.total()+test.pnl(),test.after(),1e-8);
        assertEquals(0,engine.stress(mix,new Shock(0,0,0,0)).pnl(),1e-8);
    }
    @Test void eurCashHasNoRisk() {
        var a=engine.analyze(new Portfolio(List.of(cash),1,99));
        assertNull(a.correlation()[0][0]);
        assertEquals(0,a.var(),0);
        assertEquals(0,a.es(),0);
        assertEquals(1,a.histogram().size());
    }
    @Test void aggregateAndTailReconcile() {
        var a=engine.analyze(mix);
        assertEquals(2500,a.tailCount());
        assertTrue(a.es()>=a.var() && a.var()>0);
        assertEquals(a.es(),a.rows().stream().mapToDouble(Contribution::tailLoss).sum(),1e-8);
        assertEquals(50000,a.histogram().stream().mapToInt(Bin::count).sum());
        assertEquals(a.tailCount(),a.histogram().stream().mapToInt(Bin::tail).sum());
        assertEquals(a.correlation()[0][1],a.correlation()[1][0]);
        assertEquals(1,a.correlation()[0][0],1e-10);
        assertNull(a.correlation()[1][2]);
        var b=engine.analyze(new Portfolio(mix.positions().reversed(),10,95));
        assertEquals(a.var(),b.var(),1e-8);
        assertEquals(a.es(),b.es(),1e-8);
        assertEquals(a.histogram(),engine.analyze(mix).histogram());
    }
    @Test void gaussianBenchmarkAt99Percent() {
        var p=new Position("EQ","Bolsa",Kind.EQUITY,Fx.EUR,BigDecimal.valueOf(100_000),1,0);
        var a=engine.analyze(new Portfolio(List.of(p),21,99));
        double sigma=.18*Math.sqrt(21./252);
        double expected=-100_000*Math.expm1(-2.326347874*sigma-.5*sigma*sigma);
        assertEquals(expected,a.var(),expected*.04);
        assertEquals(.18,a.annualVol(),1e-9);
        assertEquals(500,a.tailCount());
    }
    @Test void importAndValidation() {
        var c=new RiskController();
        String csv="codigo,nombre,tipo,divisa,valor_eur,exposicion,vol_propia_pct\nX,Índice,EQUITY,EUR,42.01,1,12";
        assertEquals("Índice",c.parse(csv).getFirst().name());
        assertThrows(IllegalArgumentException.class,()->c.parse(csv.replace("42.01","42.012")));
        assertThrows(IllegalArgumentException.class,()->c.parse(csv+"\nX,Índice,EQUITY,EUR,20,1,0"));
        assertThrows(IllegalArgumentException.class,()->engine.analyze(new Portfolio(List.of(usd),4,99)));
        assertThrows(IllegalArgumentException.class,()->engine.stress(mix,new Shock(0,501,0,0)));
    }

    @Test void diversificationAndNegativeContribution() {
        var eq=new Position("EQ","Bolsa",Kind.EQUITY,Fx.EUR,BigDecimal.valueOf(500000),1,0);
        var a=engine.analyze(new Portfolio(List.of(eq,bond),63,97.5));
        assertEquals(1250,a.tailCount());
        assertTrue(a.rows().get(1).tailLoss()<0);
        assertTrue(a.annualVol()<.18);
        assertEquals(-.2,a.correlation()[0][1]*Math.hypot(.07,.01)/.07,1e-10);
    }

    @Test void dollarExposureIncludesCashAndGold() {
        var usdCash=new Position("USD","Caja",Kind.CASH,Fx.USD,BigDecimal.valueOf(100),0,0);
        var gold=new Position("XAU","Oro",Kind.GOLD,Fx.USD,BigDecimal.valueOf(100),1,0);
        var p=new Portfolio(List.of(usdCash,gold),1,95);
        var s=engine.stress(p,new Shock(30,100,-10,20));
        assertEquals(90,s.rows().getFirst().after(),1e-8);
        assertEquals(108,s.rows().getLast().after(),1e-8);
        assertEquals(-2,s.pnl(),1e-8);
        assertEquals(.09,engine.analyze(p).rows().getFirst().volatility(),1e-10);
    }

    @Test void everyBatchHasExactlyOneThousandNewResults() {
        var sessions=new LiveRuns();
        var frame=sessions.start(new LiveRuns.Start(mix,null,RiskEngine.SEED));
        var id=frame.id();
        int[] previous=new int[100];
        for(int batch=1;batch<=50;batch++){
            if(batch>1)frame=sessions.next(id,(batch-1)*1000,false);
            var a=frame.analysis();
            assertEquals(batch*1000,a.simulations());
            assertEquals(batch*50,a.tailCount());
            assertEquals(a.tailCount(),a.histogram().stream().mapToInt(Bin::tail).sum());
            int added=0;
            for(int i=0;i<100;i++){
                int now=a.histogram().get(i).count();
                assertTrue(now>=previous[i]);
                added+=now-previous[i];
                previous[i]=now;
            }
            assertEquals(1000,added);
            assertEquals(a.es(),a.rows().stream().mapToDouble(Contribution::tailLoss).sum(),1e-8);
        }
        var full=engine.analyze(mix);
        assertEquals(full.var(),frame.analysis().var());
        assertEquals(full.es(),frame.analysis().es());
        assertEquals(full.histogram(),frame.analysis().histogram());
        assertEquals(full.rows(),frame.analysis().rows());
        assertThrows(IllegalArgumentException.class,()->sessions.next(id,50000,true));
    }

    @Test void finishAndCancelRespectSessionState() {
        var sessions=new LiveRuns();
        var first=sessions.start(new LiveRuns.Start(mix,null,47));
        assertThrows(IllegalArgumentException.class,()->sessions.next(first.id(),0,false));
        var finished=sessions.next(first.id(),1000,true);
        assertEquals(48,finished.intermediate().size());
        for(int i=0;i<48;i++)assertEquals((i+2)*1000,finished.intermediate().get(i).simulations());
        var full=finished.analysis();
        assertEquals(50000,full.simulations());
        assertNotEquals(engine.analyze(mix).var(),full.var());
        var other=sessions.start(new LiveRuns.Start(mix,null,47));
        assertEquals(first.analysis().histogram(),other.analysis().histogram());
        sessions.cancel(other.id());
        assertThrows(IllegalArgumentException.class,()->sessions.next(other.id(),1000,false));
    }

    @Test void capitalIsConservedToTheCent() {
        var p=Portfolios.resize(mix,new BigDecimal("4950.33"));
        assertEquals(new BigDecimal("4950.33"),p.positions().stream().map(Position::value).reduce(BigDecimal.ZERO,BigDecimal::add));
        for(int i=0;i<3;i++)assertEquals(4950.33*mix.positions().get(i).euros()/mix.total(),p.positions().get(i).euros(),.01);
        assertThrows(IllegalArgumentException.class,()->Portfolios.resize(mix,new BigDecimal("0.001")));
        assertThrows(IllegalArgumentException.class,()->Portfolios.resize(mix,BigDecimal.ZERO));
    }
}
