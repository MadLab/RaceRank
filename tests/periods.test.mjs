import test from "node:test";
import assert from "node:assert/strict";
import {Ranking, safeUpdate, pairGames, byClass, winChance, week} from "@madlab/racerank";

const date = "2026-01-06";
const finish = [["a",1],["b",2]];
const later = "2026-03-11";
const resume = rank => Ranking.restore(JSON.parse(JSON.stringify(rank.snapshot())));
const order = (a,b) => [[a,1],[b,2]];
const field = (a,b,opts) => ({stage:"finish",order:order(a,b),...opts});

function season(options = {}) {
  const rank = new Ranking({}, [], options);
  rank.addEvent({date:"2022-01-01", finish});
  rank.addEvent({date:"2025-12-09", finish:order("a","c")});
  return rank;
}

test("simultaneous divisions share a prior and one attendance, keeping comparisons within each field", () => {
  const rank = season(), alternate = resume(rank);
  const fields = [field("a","c"), field("x","y")];
  const entered = rank.priors(["a","c","x","y"],date);
  const mean = (rank.players.get("a").rating + rank.players.get("c").rating) / 2;
  assert.ok(Math.abs(mean - 1500) > 10);
  assert.equal(entered.get("x").rating, mean);
  assert.deepEqual(entered.get("x"), rank.prior("x",date));
  assert.deepEqual(entered.get("a"), rank.on("a",date,true));
  assert.deepEqual(rank,alternate);
  rank.addEvent({date,fields});
  alternate.addEvent({date,fields:fields.toReversed()});
  assert.deepEqual(rank.snapshot(), alternate.snapshot());
  assert.equal(rank.racesHeld,3);
  for (const [winner,loser] of [["a","c"],["x","y"]]) {
    const p = entered.get(winner), q = entered.get(loser);
    assert.deepEqual(rank.players.get(winner), safeUpdate(p,[[q.mu,q.phi,1,1]],rank.cfg));
    assert.deepEqual(rank.players.get(loser), safeUpdate(q,[[p.mu,p.phi,0,1]],rank.cfg));
    assert.equal(rank.state(winner,date).missed,0);
    assert.equal(rank.state(loser,date).missed,0);
  }
  assert.equal(rank.state("b",date).missed,2);
  assert.equal(rank.state("x",date).events,1);
  entered.get("x").mu = 99;
  assert.notDeepEqual(entered.get("x"),entered.get("y"));
  assert.notEqual(rank.players.get("x").mu,99);
});

test("permuting overlapping fields and result rows leaves the exact checkpoint and future mean unchanged", () => {
  const rank = season({stageRatings:true}), other = resume(rank);
  const fields = Array.from({length:13}, (_,i) => ({
    stage:i%2 ? "speed" : "finish",
    order:[["a",i%3+1],["b",1],["x",2],["z",3],["y",2]],
    weight:1/(i+1)
  }));
  rank.addEvent({date,fields});
  other.addEvent({date,fields:fields.toReversed().map(f=>({...f,order:f.order.toReversed()}))});
  assert.deepEqual(rank.snapshot(),other.snapshot());
  assert.deepEqual(rank.prior("new",later),other.prior("new",later));
  assert.equal(rank.events.get("a"),3);
  assert.equal(rank.events.get("x"),1);
});

test("field factors combine with practice, stage, field size and event settings", () => {
  const rank = new Ranking({practice:{weight:0.25},rating:{speed_weight:0.5}});
  const p = rank.prior("a",date);
  rank.addEvent({date, practice:true, fields:[
    field("a","b",{weight:2}),
    {stage:"speed", order:[["x",1],["a",2],["b",3]],weight:3,practice:false}
  ]});
  const w = 1.5 * (1 / Math.sqrt(2));
  assert.deepEqual(rank.players.get("a"), safeUpdate(p,[
    [p.mu,p.phi,1,0.5],[p.mu,p.phi,1,w],[p.mu,p.phi,0,w]
  ],rank.cfg));
});

test("ordered legs update sequentially and can share attendance across a saved checkpoint", () => {
  const rank = new Ranking({},[],{stageRatings:true});
  assert.throws(()=>rank.addEvent({date,finish,continueAttendance:true}),/same date/);
  rank.addEvent({date,finish});
  const restored = resume(rank), distinct = rank.fork();
  const next = {date, speed:order("c","a"), continueAttendance:true};
  rank.addEvent(next);
  restored.addEvent(next);
  distinct.addEvent({...next, continueAttendance:false});
  assert.deepEqual(rank,restored);
  assert.deepEqual(rank,resume(rank));
  assert.deepEqual(rank.players, distinct.players);
  assert.equal(distinct.racesHeld,2);
  assert.equal(distinct.events.get("a"),2);
  assert.equal(rank.racesHeld,1);
  assert.deepEqual(rank.leaderboard(date).map(r=>[r.events,r.missed]),[[1,0],[1,0],[1,0]]);
  assert.equal(rank.stageRatings.get("a").finish,null);
  assert.equal(rank.stageRatings.get("b").speed,null);
  const reversed = new Ranking();
  reversed.addEvent({date,speed:next.speed});
  reversed.addEvent({date,finish,continueAttendance:true});
  assert.notEqual(rank.players.get("a").rating,reversed.players.get("a").rating);
  assert.throws(()=>rank.addEvent({...next,date:later}),/same date/);
  assert.deepEqual(rank,restored);
});

test("zero effective weight, solo fields, and fully excluded fields are exact no-ops", () => {
  const rank = new Ranking({practice:{weight:0}},[],{stageRatings:true});
  rank.addEvent({date,finish});
  const initial = rank.snapshot();
  for (const event of [
    {}, {finish:[]}, {finish:[["x",1]]}, {finish:order("x","x")},
    {practice:true,finish:order("x","a")},
    {speed:order("x","a"),speedComparisonWeight:()=>0},
    {fields:[field("x","a",{weight:0})]},
    {fields:[field("x","a",{includePair:()=>false})]},
  ]) {
    rank.addEvent({date:later,...event});
    assert.deepEqual(rank.snapshot(),initial);
  }
  for (const [settings,opts] of [
    [{rating:{speed_weight:0}},{}],
    [{},{fieldWeight:()=>0}],
    [{},{comparisonWeight:()=>0}],
  ]) {
    const empty = new Ranking(settings,[],opts);
    const before = empty.fork();
    empty.addEvent({date,speed:finish});
    assert.deepEqual(empty,before);
  }
  assert.deepEqual(Object.keys(pairGames(finish,0)),[]);
});

test("a filtered comparison cannot create a player, record a stage, or change the other stage", () => {
  const rank = new Ranking({},[],{stageRatings:true,comparisonWeight:({stage})=>stage==="speed"?0:1});
  const plain = new Ranking({},[],{stageRatings:true});
  rank.addEvent({date,finish,speed:order("x","a")});
  plain.addEvent({date,finish});
  assert.deepEqual(rank.players,plain.players);
  assert.deepEqual(rank.stageRatings,plain.stageRatings);
  assert.equal(rank.stageRatings.get("a").speed,null);
  assert.equal(rank.events.has("x"),false);
});

test("a visitor faces a returning local at calendar-adjusted uncertainty even in a one-way game", () => {
  const rank = new Ranking({},["v"]);
  rank.addEvent({date:"2020-01-01",finish});
  const [v,a] = [rank.prior("v",date), rank.prior("a",date)];
  assert.ok(a.rd > rank.players.get("a").rd);
  const before = rank.players.get("a").copy();
  rank.addEvent({date,finish:order("v","a")});
  assert.deepEqual(rank.players.get("v"),safeUpdate(v,[[a.mu,a.phi,1,1]],rank.cfg));
  assert.deepEqual(rank.players.get("a"),before);
  assert.equal(rank.events.get("a"),1);
});

test("invalid input fails without mutating the pool, including after JSON restoration", () => {
  const original = season();
  original.addEvent({date,finish});
  const rank = resume(original);
  for (const event of [
    {date:"2026-01-05"}, {date:"2026-02-30"}, {date:"2026-1-7"}, {date:null},
    {practice:"false"}, {continueAttendance:"yes"}, {fields:{}}, {fields:[field("x","y",{weight:NaN})]},
    {finish:null}, {finish:[[1,1],["1",2]]}, {finish:[[" ",1]]}, {speed:["ab"]},
    ...[null,0,-1,"3",Infinity,NaN].map(place=>({finish:[["a",1],["b",place]]})),
  ]) {
    assert.throws(()=>rank.addEvent({date:later,finish,...event}));
    assert.deepEqual(rank,original);
  }
  assert.throws(()=>rank.replay([{date:"2026-02-30",finish}],later),/date/);
  assert.throws(()=>byClass([{date:"2026-02-30",finish}],later),/date/);
  assert.throws(()=>rank.prior("a","2026-01-05"),/chronological/);
  assert.throws(()=>rank.priors([1],date),/ID/);
  assert.throws(()=>new Ranking({},[1]),/ID/);
  assert.throws(()=>rank.addEvent({date,finish},"2026-02-29"),/date/);
  assert.equal(week("0001-01-01"),0);
  assert.equal(week("2024-02-29"),week("2024-03-01"));
});

test("rules validate raw numbers before copying and reject non-finite forecasts", () => {
  for (const invalid of [
    {rating:{starting_ratting:1000}}, {rating:{age_half_life_years:NaN}}, {rating:{max_volatility:Infinity}},
    {rating:{tau:-1}}, {practice:{weight:null}}, {predict:{pull:0}}, {rating:{starting_rd:0}},
    {rating:{newcomer_at_class_average:1}}, {rating:{starting_volatility:0}},
  ]) assert.throws(()=>new Ranking(invalid));
  assert.throws(()=>winChance(1500,100,1500,100,{predict:{pull:0,pull_per_100_uncertainty:0}}));
  assert.throws(()=>winChance(NaN,100,1500,100));
  assert.equal(winChance(1500,100,1500,100,{predict:{pull:1,pull_per_100_uncertainty:0}}),0.5);
});

test("a future result cannot leak into a dated update or checkpoint", () => {
  const rank = season();
  const before = rank.snapshot();
  assert.throws(() => rank.addEvent({date:later,finish},date), /cutoff/);
  assert.deepEqual(rank.snapshot(),before);
  rank.replay([{date:later,finish}],date);
  assert.deepEqual(rank.snapshot(),before);
});
