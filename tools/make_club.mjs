// Makes up a club's three seasons, one row per pilot per race, as CSV (the columns of examples/club_results.csv).
//   node tools/make_club.mjs                  print the CSV
//   node tools/make_club.mjs my_club.csv      write it to a file
//   node tools/make_club.mjs --seed 7 x.csv   a different made-up club
// Every name and result is invented. The 2026 season stops after 14 of its 16 race days, so the forecast has
// something to forecast. With the default seed (2026) it gives exactly the rows in examples/club_results.csv.
// The README's tables, the test cases and the playground use that file, so don't write over it.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** A Mersenne Twister, seeded and drawn from the same way as by the tool that first made examples/club_results.csv. */
export class Twister {
  constructor(seed) {
    this.mt = new Uint32Array(624); this.i = 625; this.gaussNext = null;
    let n = BigInt(Math.abs(Math.trunc(seed))); const key = [];
    do { key.push(Number(n & 0xffffffffn)); n >>= 32n; } while (n > 0n);
    this.seedArray(key);
  }
  seedInt(s) {
    const mt = this.mt; mt[0] = s >>> 0;
    for (let i = 1; i < 624; i++) mt[i] = (Math.imul(1812433253, mt[i - 1] ^ (mt[i - 1] >>> 30)) + i) >>> 0;
    this.i = 624;
  }
  seedArray(key) {
    const mt = this.mt; this.seedInt(19650218);
    let i = 1, j = 0;
    for (let k = Math.max(624, key.length); k; k--) {
      mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + key[j] + j) >>> 0;
      i++; j++;
      if (i >= 624) { mt[0] = mt[623]; i = 1; }
      if (j >= key.length) j = 0;
    }
    for (let k = 623; k; k--) {
      mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i) >>> 0;
      i++;
      if (i >= 624) { mt[0] = mt[623]; i = 1; }
    }
    mt[0] = 0x80000000;
  }
  int32() {
    const mt = this.mt;
    if (this.i >= 624) {
      for (let k = 0; k < 624; k++) {
        const y = (mt[k] & 0x80000000) | (mt[(k + 1) % 624] & 0x7fffffff);
        mt[k] = mt[(k + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      this.i = 0;
    }
    let y = mt[this.i++];
    y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= y >>> 18;
    return y >>> 0;
  }
  /** A number from 0 up to 1 (not 1), with 53 random bits. */
  random() { const a = this.int32() >>> 5, b = this.int32() >>> 6; return (a * 67108864 + b) / 9007199254740992; }
  /** A normal draw (Box-Muller, keeping the second number for the next call). */
  gauss(mu, sigma) {
    let z = this.gaussNext; this.gaussNext = null;
    if (z === null) {
      const x2pi = this.random() * 2 * Math.PI, g2rad = Math.sqrt(-2 * Math.log(1 - this.random()));
      z = Math.cos(x2pi) * g2rad; this.gaussNext = Math.sin(x2pi) * g2rad;
    }
    return mu + z * sigma;
  }
}

// pilot: [skill in 2024, change by 2026, chance of turning up]
const OPEN = {"Ava Lindqvist": [62, 0, .85], "Bruno Okafor": [48, 2, .8], "Chloe Marsh": [69, 2, .9], "Dario Venn": [35, 0, .75],
  "Elena Brightwater": [55, 4, .8], "Felix Ward": [30, 1, .7], "Greta Holm": [71, -4, .85], "Hugo Brenner": [50, 16, .9]};
const MASTERS = {"Ava Lindqvist": [58, 0, .6], "Greta Holm": [60, 0, .55], "Jonah Reyes": [61, 3, .85], "Kai Moreno": [52, 0, .8],
  "Lena Fischer": [64, -4, .85], "Milo Grant": [40, 6, .75], "Nora Pike": [45, 0, .7]};
const NEWCOMER = {cls: "Open", name: "Iris Calder", skill: 68, chance: .9};          // first race in 2026
const VISITOR = {cls: "Open", name: "Nico Varga", skill: 80, days: new Set([3, 7])};  // visits two race days in 2026

/** n race days, three weeks apart, from the first Saturday on or after 20 January. */
function raceDays(year, n) {
  const d = new Date(Date.UTC(year, 0, 20));
  while (d.getUTCDay() !== 6) d.setUTCDate(d.getUTCDate() + 1);
  return Array.from({length: n}, (_, i) => new Date(d.getTime() + i * 21 * 864e5).toISOString().slice(0, 10));
}

/** The first element with the smallest key, as the first tool did. */
const minBy = (xs, key) => { let best, bk = Infinity; for (const x of xs) { const k = key(x); if (k < bk) { bk = k; best = x; } } return best; };
/** Sorted by a key worked out once per element, in order, stable, as the first tool did. */
const sortBy = (xs, key) => xs.map(x => [x, key(x)]).sort((a, b) => a[1] - b[1]).map(x => x[0]);

/** The rows: [date, class, pilot, finish, qualifying, fastest lap, visitor]. */
export function makeClub(seed = 2026) {
  const rng = new Twister(seed), rows = [];
  for (const [year, held] of [[2024, 16], [2025, 16], [2026, 14]]) {
    raceDays(year, 16).slice(0, held).forEach((day, i) => {
      for (const [cls, field] of [["Open", OPEN], ["Masters", MASTERS]]) {
        const skill = {};
        for (const [p, [s, c, chance]] of Object.entries(field)) if (rng.random() < chance) skill[p] = s + c * (year - 2024) / 2;
        if (year === 2026 && cls === NEWCOMER.cls && rng.random() < NEWCOMER.chance) skill[NEWCOMER.name] = NEWCOMER.skill + Math.min(i, 8);  // a newcomer learning fast
        if (year === 2026 && cls === VISITOR.cls && VISITOR.days.has(i)) skill[VISITOR.name] = VISITOR.skill;
        const ps = Object.keys(skill);
        if (ps.length < 3) continue;
        const quali = sortBy(ps, p => -(skill[p] + rng.gauss(0, 4)));
        const finish = sortBy(ps, p => -(skill[p] + rng.gauss(0, 10)));
        const fastest = minBy(ps, p => -(skill[p] + rng.gauss(0, 5)));
        for (const p of finish) rows.push([day, cls, p, finish.indexOf(p) + 1, quali.indexOf(p) + 1, p === fastest ? "x" : "", p === VISITOR.name ? "x" : ""]);
      }
    });
  }
  return rows;
}

const cell = x => /[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x);
export const toCsv = rows => [["date", "class", "pilot", "finish", "qualifying", "fastest lap", "visitor"], ...rows].map(r => r.map(cell).join(",")).join("\n") + "\n";

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), at = args.indexOf("--seed");
  let seed = 2026;
  if (at >= 0) {
    seed = Number(args[at + 1]);
    if (!Number.isInteger(seed)) { console.error("make_club: --seed needs a whole number, such as --seed 7"); process.exit(2); }
    args.splice(at, 2);
  }
  const csv = toCsv(makeClub(seed));
  if (!args.length) process.stdout.write(csv);
  else { writeFileSync(args[0], csv); console.error(`${csv.trim().split("\n").length - 1} rows written to ${args[0]}`); }
}
