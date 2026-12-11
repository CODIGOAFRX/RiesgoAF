package dev.pedrogomez.riesgoaf;

import dev.pedrogomez.riesgoaf.RiskEngine.*;
import org.teavm.jso.*;
import java.util.*;
import java.math.BigDecimal;

/** One instance per browser worker. Only data conversion belongs in this adapter. */
public final class Browser {
    private static Simulation simulation;
    private static int serial;

    @JSFunctor interface Handler extends JSObject {
        JSObject call(String path, JSObject input);
    }
    @JSBody(params="handler",script="self.calculate=handler;")
    private static native void install(Handler handler);

    public static void main(String[] args) {
        install(Browser::handle);
    }

    private static JSObject handle(String path, JSObject input) {
        try {
            if(path.equals("import")) return positions(Portfolios.parse(text(input,"csv")));
            if(path.equals("next")) {
                if(simulation==null || number(input,"id")!=serial || number(input,"offset")!=simulation.completed())
                    throw new IllegalArgumentException("La simulación ya no está activa.");
                return advance(null,number(input,"finish")==1);
            }
            if(path.equals("cancel")) {
                if(number(input,"id")==serial) simulation=null;
                return obj();
            }
            Portfolio p=read(get(input,"portfolio"));
            if(path.equals("stress")){
                JSObject s=get(input,"shock");
                Stress stress=new RiskEngine().stress(p,new Shock(number(s,"equity"),number(s,"rates"),number(s,"usd"),number(s,"gold")));
                JSObject out=obj(),rows=array();
                put(out,"pnl",stress.pnl());put(out,"after",stress.after());
                for(Repricing r:stress.rows()){
                    JSObject row=obj();
                    str(row,"code",r.code());put(row,"localPnl",r.localPnl());put(row,"currencyPnl",r.currencyPnl());
                    put(row,"pnl",r.pnl());put(row,"after",r.after());push(rows,row);
                }
                field(out,"rows",rows);
                return out;
            }
            if(!path.equals("runs"))throw new IllegalArgumentException("Operación desconocida.");
            String capital=text(input,"capital");
            if(capital!=null)p=Portfolios.resize(p,new BigDecimal(capital));
            simulation=new Simulation(p,(long)number(input,"seed"));
            serial++;
            return advance(p,false);
        } catch(IllegalArgumentException ex){
            JSObject out=obj();str(out,"error",ex.getMessage());return out;
        }
    }

    private static JSObject advance(Portfolio p,boolean finish) {
        JSObject out=obj(),intermediate=array();
        put(out,"id",serial);put(out,"target",RiskEngine.RUNS);
        if(p!=null) {
            JSObject portfolio=obj();put(portfolio,"days",p.days());put(portfolio,"confidence",p.confidence());
            field(portfolio,"positions",positions(p.positions()));field(out,"portfolio",portfolio);
        }
        Analysis a=simulation.advance(false);
        while(finish && simulation.completed()<RiskEngine.RUNS){
            push(intermediate,analysis(a));
            a=simulation.advance(false);
        }
        field(out,"analysis",analysis(a));field(out,"intermediate",intermediate);
        if(simulation.completed()==RiskEngine.RUNS) simulation=null;
        return out;
    }

    private static Portfolio read(JSObject raw){
        JSObject items=get(raw,"positions");
        List<Position> list=new ArrayList<>();
        for(int i=0;i<number(items,"length");i++){
            JSObject r=get(items,Integer.toString(i));
            list.add(new Position(text(r,"code"),text(r,"name"),Kind.valueOf(text(r,"kind")),
                Fx.valueOf(text(r,"currency")),new BigDecimal(text(r,"value")),number(r,"exposure"),number(r,"residual")));
        }
        Portfolio p=new Portfolio(list,(int)number(raw,"days"),number(raw,"confidence"));
        p.validate();
        return p;
    }

    private static JSObject positions(List<Position> list){
        JSObject items=array();
        for(Position p:list){
            JSObject item=obj();
            str(item,"code",p.code());str(item,"name",p.name());str(item,"kind",p.kind().name());
            str(item,"currency",p.currency().name());put(item,"value",p.euros());
            put(item,"exposure",p.exposure());put(item,"residual",p.residual());push(items,item);
        }
        return items;
    }

    private static JSObject analysis(Analysis a){
        JSObject out=obj(),bins=array(),rows=array(),matrix=array();
        put(out,"value",a.value());put(out,"var",a.var());put(out,"es",a.es());put(out,"annualVol",a.annualVol());
        put(out,"simulations",a.simulations());put(out,"tailCount",a.tailCount());put(out,"seed",a.seed());
        for(Bin b:a.histogram()){
            JSObject bin=obj();put(bin,"lower",b.lower());put(bin,"upper",b.upper());
            put(bin,"count",b.count());put(bin,"tail",b.tail());push(bins,bin);
        }
        for(Contribution c:a.rows()){
            JSObject item=obj();str(item,"code",c.code());put(item,"weight",c.weight());
            put(item,"volatility",c.volatility());put(item,"tailLoss",c.tailLoss());push(rows,item);
        }
        for(Double[] line:a.correlation()){
            JSObject row=array();
            for(Double v:line) if(v==null)push(row,null);else pushNumber(row,v);
            push(matrix,row);
        }
        field(out,"rows",rows);field(out,"histogram",bins);field(out,"correlation",matrix);
        return out;
    }

    @JSBody(script="return {};") private static native JSObject obj();
    @JSBody(script="return [];") private static native JSObject array();
    @JSBody(params={"a","b"},script="a.push(b);") private static native void push(JSObject a,JSObject b);
    @JSBody(params={"a","b"},script="a.push(b);") private static native void pushNumber(JSObject a,double b);
    @JSBody(params={"a","k"},script="return a[k];") private static native JSObject get(JSObject a,String k);
    @JSBody(params={"a","k"},script="return +a[k];") private static native double number(JSObject a,String k);
    @JSBody(params={"a","k"},script="return a[k]==null?null:String(a[k]);") private static native String text(JSObject a,String k);
    @JSBody(params={"a","k","v"},script="a[k]=v;") private static native void put(JSObject a,String k,double v);
    @JSBody(params={"a","k","v"},script="a[k]=v;") private static native void str(JSObject a,String k,String v);
    @JSBody(params={"a","k","v"},script="a[k]=v;") private static native void field(JSObject a,String k,JSObject v);
}
