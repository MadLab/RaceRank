import test from "node:test";
import assert from "node:assert/strict";
import {Ranking} from "@madlab/racerank";

const resume = ranking => Ranking.restore(JSON.parse(JSON.stringify(ranking.snapshot())));
const cutoff = "2026-10-31";
const events = [
  {date:"2024-01-01", speed:[["v",1],["b",2],["a",2]], finish:[["a",1],["v",2],["b",3]]},
  {date:"2024-01-01", finish:[["b",1],["a",2]]},
  {date:"2024-10-23", practice:true, speed:[["v",1],["a",2],["c",3]]},
  {date:"2025-06-25", finish:[["__proto__",1],["v",1],["d",3],["a",4]]},
  {date:"2025-06-26", finish:[["c",1]]},
  {date:"2026-07-24", finish:[["e",1],["b",2],["__proto__",3]]},
];

test("each JSON checkpoint resumes exactly, including visitors, stage results and missed events",()=>{
  const make = () => new Ranking({
    rating:{age_half_life_years:2,speed_weight:0.4,max_volatility:null,tau:0.35,starting_rating:1450},
    practice:{weight:0.7},
    predict:{pull:1.2},
  },["v","future"],{stageRatings:true});
  const expected=make().replay(events,cutoff);
  for (let i=0;i<=events.length;i++) {
    const original=make().replay(events.slice(0,i),cutoff);
    const next=resume(original);
    assert.deepEqual(next,original);
    next.replay(events.slice(i),cutoff);
    assert.deepEqual(next,expected);
    assert.deepEqual(next.leaderboard(cutoff),expected.leaderboard(cutoff));
    assert.deepEqual(next.leaderboard(cutoff,true),expected.leaderboard(cutoff,true));
    // The solo field on June 26 has no comparison and opens no attendance.
    assert.equal(original.racesHeld, [0,1,2,3,4,4,5][i]);
  }
});

test("rating state is independent of both the supplying and restored snapshots",()=>{
  const original=new Ranking().replay(events,cutoff);
  const saved=original.snapshot();
  const next=Ranking.restore(saved);
  saved.players[0][1]=999;
  saved.rules.rating.tau=42;
  saved.visitors.push("a");
  assert.deepEqual(next,original);
  assert.throws(()=>next.addEvent(events[0]),/chronological/);
  next.players.get("a").mu=999;
  assert.notEqual(original.players.get("a").mu,999);
});

test("custom callbacks and manually changed coefficients never disappear silently",()=>{
  assert.throws(()=>new Ranking({},[],{fieldWeight:()=>1}).snapshot(),/callbacks/);
  const ranking=new Ranking();
  ranking.cfg.speed_weight=0;
  assert.throws(()=>ranking.snapshot(),/modified settings/);
});

test("malformed checkpoints fail before they can be used for new results",()=>{
  const original=new Ranking({},["v"],{stageRatings:true}).replay(events,cutoff);
  for (const edit of [
    s=>s.version++,
    s=>delete s.rules.practice.weight,
    s=>s.rules.rating.max_rd=-1,
    s=>s.rules.rating.extra=0,
    s=>s.visitors.push("v"),
    s=>s.racesHeld=0,
    s=>s.latestDate="2026-07-23",
    s=>s.latestDate="2026-07-25",
    s=>s.version=1,
    s=>s.racesHeld++,
    s=>s.players.push(s.players[0]),
    s=>s.players[0][1]=Infinity,
    s=>s.players[0][2]=0,
    s=>s.players[0][3]=null,
    s=>s.players[0][4]="2026-02-30",
    s=>s.players[0][5]=s.racesHeld+1,
    s=>s.players[0][6]=1.5,
    s=>s.stages[0][1]=NaN,
    s=>s.stages.pop(),
    s=>s.stages.push(s.stages[0]),
  ]) {
    const saved=original.snapshot();
    edit(saved);
    assert.throws(()=>Ranking.restore(saved),/checkpoint/,String(edit));
  }
});
