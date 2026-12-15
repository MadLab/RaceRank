import test from "node:test";
import assert from "node:assert/strict";
import {Ranking,Player,safeUpdate,byClass,idle} from "@madlab/racerank";

const date="2026-01-05", finish=[["a",1],["b",2]], speed=[["b",1],["a",2]];
const event={date,finish,speed};
const snapshot = ranking => [...ranking.players].map(([id,p])=>[id,p.rating,p.rd,p.sigma]);

test("separate stages use the same initial state and never create a second update",()=>{
  const both=new Ranking({},[],{stageRatings:true});
  both.addEvent(event);
  const plain=new Ranking();
  plain.addEvent(event);
  assert.deepEqual(snapshot(both),snapshot(plain));
  for (const stage of ["finish","speed"]) {
    const single=new Ranking();
    single.addEvent({date,[stage]:event[stage]});
    for (const [id,p] of single.players) assert.equal(both.stageRatings.get(id)[stage],p.rating);
  }
  both.addEvent({date,finish});
  assert.equal(both.stageRatings.get("a").speed,null);
  assert.equal(both.events.get("a"),2);
});

test("callbacks combine field, speed and pre-event opponent factors",()=>{
  const seen=[];
  const ranking=new Ranking({},[],{fieldWeight:n=>n===2?0.5:1, comparisonWeight:ctx=>{
    seen.push(ctx);
    return ctx.pilot==="a"?0.75:1;
  }});
  ranking.addEvent({date,finish});
  const a=ranking.players.get("a").copy(), b=ranking.players.get("b").copy();
  seen.length=0;
  ranking.addEvent({date,speed,speedComparisonWeight:()=>2});
  assert.equal(seen.length,2);
  assert.equal(seen.find(x=>x.pilot==="b").opponentRating,a.rating);
  assert.equal(seen[0].stage,"speed");
  const expected=safeUpdate(a,[[b.mu,b.phi,0,0.75]],ranking.cfg);
  assert.equal(ranking.players.get("a").rating,expected.rating);
});

test("combined field exclusions retain original field size and legs update together",()=>{
  const ranking=new Ranking();
  ranking.addEvent({date,fields:[
    {stage:"finish",order:[...finish,["c",3]],includePair:(x,y)=>x==="c"||y==="c"},
    {stage:"finish",order:speed}
  ]});
  const a=new Player(1500,200);
  const expected=safeUpdate(a,[[a.mu,a.phi,1,1/Math.sqrt(2)],[a.mu,a.phi,0,1]],ranking.cfg);
  assert.equal(ranking.players.get("a").rating,expected.rating);
  assert.equal(ranking.events.get("a"),1);
  assert.equal(ranking.racesHeld,1);
});

test("calendar weeks keep advancing across class pauses and frozen rows stay fixed",()=>{
  const events=[{date,finish},{date:"2026-03-02",finish:[["b",1],["c",2]]},
    {date:"2026-03-04",finish:[["b",1],["c",2]]}];
  const asOf="2026-11-02";
  const classes=byClass(events.map((e,i)=>({...e,class:i?"two":"one"})),asOf);
  const ranking=classes.one;
  const frozen=ranking.leaderboard(date);
  const early=ranking.on("a",date);
  assert.equal(ranking.on("a","2026-01-11").rd,early.rd);
  assert.equal(ranking.on("a","2026-01-12",true).rd,early.rd);
  assert.ok(ranking.on("a","2026-01-12").rd>early.rd);
  assert.ok(ranking.on("a",asOf).rd>early.rd);
  assert.equal(ranking.on("a",asOf).rating,early.rating);
  assert.deepEqual(ranking.leaderboard(date),frozen);
  assert.throws(()=>classes.two.addEvent(event),/chronological/);
  assert.throws(()=>new Ranking({},[],{clock:"active"}),/calendar weeks/);
});

test("returning after four calendar weeks grows uncertainty for three idle periods before updating",()=>{
  const ranking=new Ranking();
  ranking.addEvent({date,finish});
  const start=ranking.players.get("a").copy();
  const opponent=ranking.players.get("b").copy();
  for (let i=0;i<3;i++) {
    idle(start,ranking.cfg.max_rd);
    idle(opponent,ranking.cfg.max_rd);
  }
  const expected=safeUpdate(start,[[opponent.mu,opponent.phi,1,1]],ranking.cfg);
  ranking.addEvent({date:"2026-02-02",finish});
  assert.deepEqual(ranking.players.get("a"),expected);
});

test("bad weights and field definitions fail before changing state",()=>{
  let bad=false;
  const ranking=new Ranking({},[],{comparisonWeight:()=>bad?NaN:1});
  ranking.addEvent(event);
  const before=snapshot(ranking);
  bad=true;
  assert.throws(()=>ranking.addEvent({...event,date:"2026-04-06"}),/weight/);
  assert.throws(()=>ranking.addEvent({...event,speedComparisonWeight:()=>-1}),/weight/);
  assert.throws(()=>ranking.addEvent({date,fields:[{stage:"grid",order:finish}]}),/stage/);
  assert.deepEqual(snapshot(ranking),before);
  assert.equal(ranking.racesHeld,1);
  bad=false;
  ranking.addEvent({...event,date:"2026-02-02"});
  assert.equal(ranking.racesHeld,2);
});

test("visitor comparison fields are one-way and use the complete field for visitors",()=>{
  const calls=[];
  const r=new Ranking({},["v"],{comparisonWeight:({pilot,opponent})=>{calls.push(pilot+opponent);return 1;}});
  r.addEvent({date,fields:[{stage:"finish",order:[...finish,["v",3]]}]});
  assert.deepEqual(calls.sort(),["ab","ba","va","vb"]);
});

test("a fork resumes at full precision and isolates later changes",()=>{
  const rank=new Ranking({},[],{stageRatings:true});
  rank.addEvent(event);
  const branch=rank.fork();
  const original=rank.leaderboard(date);
  const second={date:"2026-02-02",finish};
  branch.addEvent(second);
  rank.addEvent(second);
  assert.deepEqual(branch.leaderboard(second.date),rank.leaderboard(second.date));
  branch.players.get("a").mu=0;
  branch.stageRatings.get("a").finish=0;
  branch.events.clear();
  assert.ok(rank.stageRatings.get("a").finish>0);
  assert.equal(rank.events.get("a"),2);
  assert.ok(original.every(row=>row.events===1));
  assert.notEqual(rank.players.get("a").mu,0);
});
