// Hines Zamboni Ride: the 15 levels and the perfect-route solver (shared with public/zamboni/index.html).
//
//   node scripts/zamboni-levels.mjs          → prove every level has a perfect route (exit 1 if not)
//   node scripts/zamboni-levels.mjs --write  → also write LEVELS + ROUTES into public/zamboni/index.html
//
// A perfect route drives every ice tile exactly once: in through the start gate, out through the exit gate
// (the same 2-tile gate, or a second gate on the big arenas). That's a Hamiltonian path on the grid.
//
// Map key: '.' ice  '#' outside the boards (rounded corners)  N goal net  K dropped stick  C cone  G lost glove
// Gates sit on the outer edge: side S/N/E/W of the listed tiles. Rows go top to bottom.
import { readFileSync, writeFileSync } from 'fs';

export const LEVELS = [
  // ── Rink 1: the pond ──
  { n: 1, rink: 'pond', name: 'First Lap', map: ['....', '....', '....', '....'], gate: { side: 'S', tiles: [[3, 1], [3, 2]] } },
  { n: 2, rink: 'pond', name: 'Long Lanes', map: ['....', '....', '....', '....', '....'], gate: { side: 'S', tiles: [[4, 0], [4, 1]] } },
  { n: 3, rink: 'pond', name: 'Side Door', map: ['.....', '.....', '.....', '.....', '.....', '.....'], gate: { side: 'W', tiles: [[2, 0], [3, 0]] } },
  { n: 4, rink: 'pond', name: 'Square Pond', map: ['......', '......', '......', '......', '......', '......'], gate: { side: 'S', tiles: [[5, 3], [5, 4]] } },
  { n: 5, rink: 'pond', name: 'Big Pond', map: ['......', '......', '......', '......', '......', '......', '......'], gate: { side: 'E', tiles: [[0, 5], [1, 5]] } },
  // ── Rink 2: youth rink (rounded corners + things on the ice) ──
  { n: 6, rink: 'youth', name: 'Corner Cut', map: ['#....#', '......', '......', '......', '......', '......', '......', '#....#'], gate: { side: 'S', tiles: [[7, 1], [7, 2]] } },
  { n: 7, rink: 'youth', name: 'Net Check', map: ['#....#', '..NN..', '......', '......', '......', '......', '..NN..', '#....#'], gate: { side: 'S', tiles: [[7, 3], [7, 4]] } },
  { n: 8, rink: 'youth', name: 'Stick Trick', map: ['#......#', '........', '...NN...', '........', '..K.....', '..K.....', '........', '#......#'], gate: { side: 'S', tiles: [[7, 1], [7, 2]] } },
  { n: 9, rink: 'youth', name: 'Cone Zone', map: ['#......#', '........', '...NN...', '........', '..C..C..', '........', '........', '...NN...', '........', '#......#'], gate: { side: 'W', tiles: [[4, 0], [5, 0]] } },
  { n: 10, rink: 'youth', name: 'Lost Glove', map: ['#......#', '........', '...NN...', '...G....', '..C..C..', '........', '...C....', '...NN...', '........', '#......#'], gate: { side: 'S', tiles: [[9, 1], [9, 2]] } },
  // ── Rink 3: big arena (two gates; the last two run on a water tank) ──
  { n: 11, rink: 'arena', name: 'Big Ice', map: ['#......#', '........', '...NN...', '........', '........', '........', '........', '........', '........', '...NN...', '........', '#......#'], gate: { side: 'S', tiles: [[11, 2]] }, exit: { side: 'N', tiles: [[0, 4]] } },
  { n: 12, rink: 'arena', name: 'Two Doors', map: ['#.......#', '.........', '...NNN...', '.........', '.........', '.........', '.........', '.........', '.........', '...NNN...', '.........', '#.......#'], gate: { side: 'W', tiles: [[6, 0]] }, exit: { side: 'E', tiles: [[5, 8]] } },
  { n: 13, rink: 'arena', name: 'Gear Bag', map: ['#.......#', '.........', '...NNN...', '.........', '.KK......', '.........', '.......C.', '.C.......', '.........', '...NNN...', '.........', '#.......#'], gate: { side: 'S', tiles: [[11, 2]] }, exit: { side: 'S', tiles: [[11, 5]] } },
  { n: 14, rink: 'arena', name: 'Water Watch', water: 8, map: ['#.......#', '.........', '...NNN...', '.........', '.........', '..C...C..', '.........', '.........', '..C...C..', '.........', '.........', '...NNN...', '.........', '#.......#'], gate: { side: 'S', tiles: [[13, 3]] }, exit: { side: 'N', tiles: [[0, 5]] } },
  { n: 15, rink: 'arena', name: 'Last Drop', water: 5, map: ['#.......#', '.........', '...NNN...', '.........', '.K.......', '......G..', '.........', '...C.....', '.........', '.....C...', '.........', '...NNN...', '.........', '#.......#'], gate: { side: 'W', tiles: [[6, 0]] }, exit: { side: 'E', tiles: [[7, 8]] } },
];

// ─── Solver (same code runs in the page for hints; keep it dependency-free) ────────────────────────────
// SOLVER-START
const SOLVER = (() => {
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  function graph(level) {
    const H = level.map.length, W = level.map[0].length;
    const id = (r, c) => r * W + c;
    const ice = new Set();
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (level.map[r][c] === '.') ice.add(id(r, c));
    const nb = new Map();
    for (const t of ice) {
      const r = Math.floor(t / W), c = t % W, list = [];
      for (const [dr, dc] of DIRS) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < H && cc >= 0 && cc < W && ice.has(id(rr, cc))) list.push(id(rr, cc)); }
      nb.set(t, list);
    }
    const start = id(...level.gate.tiles[0]);
    const exits = (level.exit ?? level.gate).tiles.map(([r, c]) => id(r, c));
    return { H, W, id, ice, nb, start, exits };
  }
  /** Perfect route from `path` (tiles driven so far, no repeats) to an exit, or null. Node budget keeps hints instant. */
  function solve(level, path, budget = 400000) {
    const g = graph(level);
    const total = g.ice.size;
    const visited = new Set(path);
    if (visited.size !== path.length) return null; // already double-passed
    // the route starts on g.start, so it can only end there if the rink is one tile
    const targets = g.exits.filter((t) => !visited.has(t) && (t !== g.start || total === 1));
    if (path.length === total) return g.exits.includes(path[path.length - 1]) ? path.slice() : null;
    if (!targets.length) return null;
    let nodes = 0, found = null;
    solve.overBudget = false;
    const W = g.W, color = (t) => (Math.floor(t / W) + (t % W)) & 1;
    // parity: a path alternates colors, so the counts of each color left must fit
    function parityOk(head, target) {
      let a = 0, b = 0;
      for (const t of g.ice) { if (visited.has(t)) continue; if (color(t) === color(head)) a++; else b++; }
      // remaining tiles (not counting head) must alternate starting with the other color, ending at target
      const n = a + b;
      const want = n % 2 === 0 ? [n / 2, n / 2] : [Math.floor(n / 2), Math.ceil(n / 2)]; // [same as head, other]
      if (n === 0) return head === target;
      if (a !== want[0] || b !== want[1]) return false;
      const endColor = n % 2 === 0 ? color(head) : 1 - color(head);
      return color(target) === endColor;
    }
    function connectedOk(head) {
      // every unvisited tile reachable from head through unvisited tiles; no unvisited tile with <2 ways in (except the target)
      let left = 0, first = -1;
      for (const t of g.ice) if (!visited.has(t)) { left++; if (first < 0) first = t; }
      if (!left) return true;
      const seen = new Set([head]); const stack = [head]; let reach = 0;
      while (stack.length) { const u = stack.pop(); for (const v of g.nb.get(u)) if (!visited.has(v) && !seen.has(v)) { seen.add(v); reach++; stack.push(v); } }
      return reach === left;
    }
    // every tile still to drive (except the exit) sits mid-route, so it needs two ways in: unvisited tiles or the head
    function deadEndsOk(head, target) {
      for (const t of g.ice) {
        if (visited.has(t) || t === target) continue;
        let d = 0; for (const v of g.nb.get(t)) if (!visited.has(v) || v === head) d++;
        if (d < 2) return false;
      }
      return true;
    }
    function dfs(head, target, route) {
      if (found || ++nodes > budget) return;
      if (route.length === total) { if (head === target) found = route.slice(); return; }
      if (!connectedOk(head) || !deadEndsOk(head, target)) return;
      const opts = g.nb.get(head).filter((v) => !visited.has(v) && (v !== target || route.length === total - 1));
      // Warnsdorff: fewest onward moves first
      opts.sort((x, y) => g.nb.get(x).filter((v) => !visited.has(v)).length - g.nb.get(y).filter((v) => !visited.has(v)).length);
      for (const v of opts) { visited.add(v); route.push(v); dfs(v, target, route); route.pop(); visited.delete(v); if (found) return; }
    }
    for (const target of targets) {
      if (path.length === 0) {
        if (visited.has(g.start)) continue;
        visited.add(g.start);
        if (parityOk(g.start, target)) dfs(g.start, target, [g.start]);
        visited.delete(g.start);
      } else {
        const head = path[path.length - 1];
        if (parityOk(head, target)) dfs(head, target, path.slice());
      }
      if (found) return found;
    }
    solve.overBudget = nodes > budget; // true = gave up, so "no route" isn't proven
    return found;
  }
  /** Cheap "is a perfect finish still possible?" check (necessary conditions only; used for the stuck nudge). */
  function maybePossible(level, path) {
    const g = graph(level);
    const visited = new Set(path);
    if (visited.size !== path.length) return false;
    if (path.length === g.ice.size) return g.exits.includes(path[path.length - 1]);
    const head = path[path.length - 1];
    const targets = g.exits.filter((t) => !visited.has(t) && t !== g.start);
    if (!targets.length) return false;
    let left = 0; for (const t of g.ice) if (!visited.has(t)) left++;
    const seen = new Set([head]); const stack = [head]; let reach = 0;
    while (stack.length) { const u = stack.pop(); for (const v of g.nb.get(u)) if (!visited.has(v) && !seen.has(v)) { seen.add(v); reach++; stack.push(v); } }
    if (reach !== left) return false;
    return targets.some((target) => {
      for (const t of g.ice) {
        if (visited.has(t) || t === target) continue;
        let d = 0; for (const v of g.nb.get(t)) if (!visited.has(v) || v === head) d++;
        if (d < 2) return false;
      }
      return true;
    });
  }
  return { graph, solve, maybePossible };
})();
// SOLVER-END

export { SOLVER };

// ─── Dev check ────────────────────────────────────────────────────────────────────────────────────────
if (import.meta.url === `file://${process.argv[1]}`) {
  const ROUTES = {};
  let bad = 0;
  for (const L of LEVELS) {
    const t0 = Date.now();
    const g = SOLVER.graph(L);
    const route = SOLVER.solve(L, [], 5e7);
    const ms = Date.now() - t0;
    // independent check of the route
    let ok = !!route && route.length === g.ice.size && new Set(route).size === route.length && route[0] === g.start && g.exits.includes(route[route.length - 1]);
    if (ok) for (let i = 1; i < route.length; i++) if (!g.nb.get(route[i - 1]).includes(route[i])) ok = false;
    const col = (t) => (Math.floor(t / g.W) + (t % g.W)) & 1;
    let c0 = 0; for (const t of g.ice) if (!col(t)) c0++;
    const why = ok ? '' : `  [colors ${c0}/${g.ice.size - c0}, start ${col(g.start)}, exits ${g.exits.map(col).join('/')}]`;
    console.log(`${String(L.n).padStart(2)} ${L.rink.padEnd(5)} ${L.name.padEnd(12)} ${g.W}×${g.H} ${String(g.ice.size).padStart(3)} tiles  ${ok ? `PERFECT ROUTE ✓ (${route.length} moves, ${ms}ms)` : 'NO PERFECT ROUTE ✗' + why}${L.water ? `  water: ${g.ice.size + L.water} moves` : ''}`);
    if (!ok) bad++;
    else ROUTES[L.n] = route.map((t) => [Math.floor(t / g.W), t % g.W]);
  }
  console.log(bad ? `\n${bad} level(s) need a new layout` : `\nAll ${LEVELS.length} levels have a perfect route.`);
  if (process.argv.includes('--write') && !bad) {
    const file = new URL('../public/zamboni/index.html', import.meta.url);
    let html = readFileSync(file, 'utf8');
    const solverSrc = readFileSync(new URL(import.meta.url), 'utf8').match(/\/\/ SOLVER-START\n([\s\S]*?)\/\/ SOLVER-END/)[1];
    const block = `/* GENERATED by scripts/zamboni-levels.mjs (edit levels there, then run it with --write) */\nconst LEVELS = ${JSON.stringify(LEVELS)};\nconst ROUTES = ${JSON.stringify(ROUTES)};\n${solverSrc}`;
    html = html.replace(/\/\* LEVELS-START \*\/[\s\S]*?\/\* LEVELS-END \*\//, `/* LEVELS-START */\n${block}/* LEVELS-END */`);
    writeFileSync(file, html);
    console.log('Wrote LEVELS, ROUTES and the solver into public/zamboni/index.html');
  }
  process.exit(bad ? 1 : 0);
}
