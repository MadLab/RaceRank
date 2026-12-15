import test from "node:test";
import assert from "node:assert/strict";
import {Ranking,safeUpdate} from "@madlab/racerank";

const date="2026-01-01", finish=[["a",1],["b",2]];

test("an explicit period seed applies to newcomers for forecasts and training only",()=>{
  const rank=new Ranking();
  rank.addEvent({date,finish});
  const previous=rank.prior("a",date);
  const forecast=rank.priors(["a","c"],date,1425);
  assert.deepEqual(forecast.get("a"),previous);
  assert.equal(forecast.get("c").rating,1425);
  assert.deepEqual(forecast.get("c"),rank.prior("c",date,1425));
  rank.addEvent({date,finish:[["a",1],["c",2]],newcomerRating:1425});
  assert.deepEqual(rank.players.get("c"),
    safeUpdate(forecast.get("c"),[[previous.mu,previous.phi,0,1]],rank.cfg));
  assert.notEqual(rank.prior("x",date).rating,1425);
  assert.deepEqual(Ranking.restore(rank.snapshot()),rank);
});

test("field-local and period weighting compose with existing hooks in both stages",()=>{
  const rank=new Ranking({},[],{comparisonWeight:()=>0.5,fieldWeight:()=>0.75});
  const prior=rank.prior("a",date);
  rank.addEvent({date,fieldWeight:()=>0.25,comparisonWeight:()=>2,speedComparisonWeight:()=>0.5,
    fields:[
      {stage:"finish",order:finish,comparisonWeight:(a,b,score)=>a==="a" && b==="b" && score===1 ? 4 : 0},
      {stage:"speed",order:finish,comparisonWeight:()=>2}
    ]});
  assert.deepEqual(rank.players.get("a"),safeUpdate(prior,[[prior.mu,prior.phi,1,1],[prior.mu,prior.phi,1,0.25]],rank.cfg));
  assert.deepEqual(rank.players.get("b"),safeUpdate(prior,[[prior.mu,prior.phi,0,0.25]],rank.cfg));
});

test("event callbacks disappear after the event and invalid hooks never mutate state",()=>{
  const rank=new Ranking();
  const field={stage:"finish",order:finish};
  for (const extra of [
    {newcomerRating:null},{newcomerRating:Infinity},{fieldWeight:"size"},{comparisonWeight:()=>-1},
    {fields:[{...field,comparisonWeight:0}]},{fields:[{...field,comparisonWeight:()=>NaN}]},
  ]) assert.throws(()=>rank.addEvent({date,finish,...extra}));
  rank.addEvent({date,fields:[{...field,comparisonWeight:()=>0}]});
  assert.deepEqual(rank,new Ranking());
  rank.addEvent({date,finish,fieldWeight:()=>0.5,comparisonWeight:()=>2});
  const expected=new Ranking();
  expected.addEvent({date,finish});
  rank.addEvent({date,finish});
  expected.addEvent({date,finish});
  assert.deepEqual(rank,expected);
  assert.deepEqual(Ranking.restore(rank.snapshot()),rank);
});
