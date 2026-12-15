import {Ranking, winChance} from "./algorithm.js";

const get = id => document.getElementById(id);
const drivers = ["Avery", "Mina", "Casey", "Devon"];
const sample = [[1,2,3,4], [2,1,4,3], [1,3,2,4]];
const date = i => new Date(Date.UTC(2026, 0, 4 + 7*i)).toISOString().slice(0,10);
const places = drivers.map((name,i) => {
  const row = document.createElement("div");
  row.className = "row";
  const select = document.createElement("select");
  select.setAttribute("aria-label", name + " place");
  drivers.forEach((_,j) => select.add(new Option(String(j+1))));
  row.append(name, select);
  get("order").append(row);
  for (const id of ["a","b"]) get(id).add(new Option(name));
  return select;
});

let results, ranking, asOf;

function predict() {
  const a = get("a").value, b = get("b").value;
  for (const option of get("a").options) option.disabled = option.value === b;
  for (const option of get("b").options) option.disabled = option.value === a;
  const next = date(results.length);
  const x = ranking.prior(a, next), y = ranking.prior(b, next);
  const percent = Math.round(100 * winChance(x.rating, x.rd, y.rating, y.rd));
  get("pa").textContent = percent + "%";
  get("pb").textContent = (100-percent) + "%";
  get("left").style.width = percent + "%";
  get("forecast").textContent = a + " has a " + percent + "% chance of finishing ahead of " + b + ".";
}

function render() {
  const events = results.map((places,i) => ({
    date:date(i), finish:drivers.map((name,j) => [name,places[j]])
  }));
  asOf = events.at(-1).date;
  ranking = new Ranking().replay(events, asOf);
  get("round").textContent = "Race " + (events.length + 1);
  get("count").textContent = events.length + (events.length === 1 ? " race" : " races");
  get("undo").disabled = events.length === 1;
  get("history").replaceChildren(...events.map(event => {
    const li = document.createElement("li");
    li.textContent = event.finish.sort((a,b) => a[1]-b[1]).map(([name,n]) => n+" "+name).join(" · ");
    return li;
  }));
  get("board").replaceChildren();
  for (const {pilot,rating,uncertainty,events} of ranking.leaderboard(asOf)) {
    const row = get("board").insertRow();
    for (const value of [pilot,rating.toFixed(1),uncertainty.toFixed(1),events]) row.insertCell().textContent = value;
  }
  predict();
}

function reset() {
  results = sample.slice();
  places.forEach((select,i) => select.selectedIndex = [1,2,0,3][i]);
  get("a").selectedIndex = 0;
  get("b").selectedIndex = 1;
  render();
}

get("reset").onclick = reset;
get("undo").onclick = () => { results.pop(); render(); };
get("add").onclick = () => { results.push(places.map(s => Number(s.value))); render(); };
get("a").onchange = get("b").onchange = predict;
reset();
