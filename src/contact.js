'use strict';
// Free-play attack detection. A hand is a MediaPipe-style array of 21 landmarks.
// Time is in seconds, peak is the high-passed audio peak since the last frame.
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
// Positive depth is motion towards the surface. The shared component of all
// five fingers mostly measures camera, wrist or palm movement.
class Tracker{
  constructor(){
    this.history=new Map();this.lastSound=-Infinity;this.lastStrike=-Infinity;
    this.floor=.002;this.previous=0;this.pulse=null;this.centers=[];
  }
  update(hands,t,peak,sensitivity=.5,requireTap=false){
    const cut=.54-.34*sensitivity;
    const audio=peak>Math.max(.0014,this.floor*(1.55+.85*(.5-sensitivity)),this.previous*1.45)&&t-this.lastSound>.068;
    this.floor=Math.max(.00018,.94*this.floor+.06*Math.min(this.floor*1.32,peak));
    this.previous=peak;
    if(audio){this.lastSound=t;this.pulse={t,peak};}
    if(this.pulse&&t-this.pulse.t>.061)this.pulse=null;
    const candidates=[],offs=[],tips=[];
    const available=new Set([0,1]);
    for(const hand of hands){
      const center=hand[9],span=Math.max(.045,Math.abs(hand[5].x-hand[17].x));
      // Preserve the surviving hand's identity if its neighbour leaves the frame.
      let h=[...available][0];
      if(hands.length===1&&this.centers[1]&&Math.abs(center.x-this.centers[1].x)<Math.abs(center.x-(this.centers[0]?.x??-1)))h=1;
      available.delete(h);
      const old=this.centers[h];
      const reset=!old||t-old.t>.19||t<=old.t||Math.abs(center.x-old.x)>span*1.25;
      this.centers[h]={t,x:center.x};
      const raw=[4,8,12,16,20].map(f=>{
        const pt=hand[f],id=h+':'+f,prev=this.history.get(id);
        const z=(pt.z-center.z)/span,y=(pt.y-center.y)/span;
        const dt=t-(prev?.t??t),ok=!reset&&dt>.008&&dt<.19;
        const delta=ok?(z-prev.z)*.65+(prev.y-y)*.35:0;
        return {pt,id,prev,z,y,dt,ok,delta};
      });
      const base=raw.map(x=>x.delta).sort((a,b)=>a-b)[2];
      for(const {pt,id,prev,z,y,dt,ok,delta} of raw){
        if(!ok&&prev?.held)offs.push(id);
        const residual=delta-base;
        const travel=Math.abs(residual)<.004?0:delta-.75*base;
        const vel=ok?clamp(travel/dt,-5,5):0;
        const v=ok?.62*vel+.38*prev.v:0;
        const decel=ok?prev.v-v:0;
        const state={t,v,vel,travel,y,z,last:ok?prev.last:-10,held:ok&&prev.held,
          since:ok?prev.since:t,depth:ok?prev.depth+travel:0,top:ok?prev.top:0};
        this.history.set(id,state);
        const tip={id,x:pt.x,y:pt.y,state,speed:Math.max(0,ok?prev.v:0,v),phase:'rest'};
        tips.push(tip);
        if(!ok)continue;
        // A lifted neighbour often springs back to its resting height.
        // Suppress that silent return until another distinct approach.
        if(prev.rebound&&t-prev.rebound.t<.27)state.rebound=prev.rebound;
        if(vel< -cut*1.35&&prev.vel>=-cut*.4&&!prev.held&&!state.rebound)
          state.rebound={t,at:prev.depth};
        if(state.held){
          state.top=Math.max(state.depth,state.top);
          if(state.top-state.depth>.022&&(v< -cut*.75||state.top-state.depth>.055)){
            offs.push(id);state.held=false;
          }
          tip.phase=state.held?'held':'lift';continue;
        }
        if(t-state.last<.095||t-state.since<.12)continue;
        const approach=vel>cut*.47&&travel>.005;
        const stop=prev.vel>cut*.68&&prev.travel>.008&&vel>=-cut*1.3&&decel>cut*.2;
        const lift=vel< -cut*1.3;
        tip.phase=lift?'lift':approach?'down':'rest';
        if(!approach&&!stop&&!(prev.vel>cut*1.35&&prev.travel>.016))continue;
        // With a mic the evidence must agree. Each transient can be spent
        // only once, even when it arrives one frame before the finger stops.
        const score=tip.speed+.32*decel;
        const returning=state.rebound&&Math.max(state.depth,prev.depth)<=state.rebound.at+.012;
        const visual=!requireTap&&!returning&&prev.v>cut*1.08&&decel>cut*.86&&v<cut*.85;
        if((this.pulse&&!lift&&(approach||stop)&&score>cut*.23)||visual)
          candidates.push({...tip,score:score*(returning?.46:1)});
      }
    }
    const separation=.099+.06*(.5-sensitivity);
    const hits=t-this.lastStrike<separation?[]:candidates.sort((a,b)=>b.score-a.score)
      .filter((p,i)=>!i||(i<3&&this.pulse&&p.score>cut*1.6&&p.score>candidates[0].score*.88));
    for(const tip of hits){
      tip.state.last=t;tip.state.held=true;tip.state.top=tip.state.depth;
      tip.confirmed=!!this.pulse;
      tip.amp=clamp(.19+Math.sqrt(this.pulse?.peak??peak)*1.5+tip.speed*.14,.16,1);
    }
    if(hits.length){this.lastStrike=t;this.pulse=null;}
    for(const [id,p] of this.history)if(t-p.t>.15){if(p.held)offs.push(id);this.history.delete(id);}
    return {hits,offs,tips,audio};
  }
}
globalThis.ContactTracker=Tracker;
