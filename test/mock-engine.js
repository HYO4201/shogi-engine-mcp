#!/usr/bin/env node
// Fake USI engine for testing the bridge (material-only, 1-ply greedy). NOT a real engine.
const path = require('path');
const S = require(path.join(__dirname, '..', 'src', 'shogi.js'));
const V = { P: 100, L: 300, N: 350, S: 500, G: 600, B: 800, R: 1000, K: 0 };
const mat = (pos) => { let s = 0; for (const p of pos.b) if (p) s += (p.o === 0 ? 1 : -1) * (V[p.t] + (p.p ? 200 : 0)); for (const o of [0, 1]) for (const [t, n] of Object.entries(pos.h[o])) s += (o === 0 ? 1 : -1) * V[t] * n; return s; };
const evalSide = (pos) => (pos.turn === 0 ? 1 : -1) * mat(pos);
let pos = S.initPos(), mpv = 1;
const out = (l) => process.stdout.write(l + '\n');
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const t = line.trim().split(/\s+/);
  if (t[0] === 'usi') { out('id name MockEngine'); out('id author test'); ['MultiPV type spin default 1 min 1 max 800', 'Threads type spin default 4', 'USI_Hash type spin default 1024', 'BookFile type combo default no_book var no_book', 'NetworkDelay type spin default 120', 'NetworkDelay2 type spin default 1120'].forEach((o) => out('option name ' + o)); out('usiok'); }
  else if (t[0] === 'isready') setTimeout(() => out('readyok'), 50);
  else if (t[0] === 'setoption' && t[2] === 'MultiPV') mpv = +t[4];
  else if (t[0] === 'position') {
    const mi = t.indexOf('moves'); const head = (mi < 0 ? t.slice(1) : t.slice(1, mi)).join(' ');
    pos = S.parseSFEN(head).pos;
    if (mi >= 0) for (const u of t.slice(mi + 1)) pos = S.apply(pos, S.findLegal(pos, S.parseUSI(u)));
  } else if (t[0] === 'go') {
    const ms = S.legal(pos);
    if (!ms.length) { out('bestmove resign'); return; }
    const scored = ms.map((m) => ({ m, s: -evalSide(S.apply(pos, m)) })).sort((a, b) => b.s - a.s);
    scored.slice(0, mpv).forEach((c, i) => {
      let p = S.apply(pos, c.m); const pv = [S.toUSI(c.m)];
      for (let k = 0; k < 3; k++) { const ls = S.legal(p); if (!ls.length) break; const b = ls.map((m) => ({ m, s: -evalSide(S.apply(p, m)) })).sort((a, b) => b.s - a.s)[0]; pv.push(S.toUSI(b.m)); p = S.apply(p, b.m); }
      out(`info depth 1 seldepth 1 score cp 99999 lowerbound multipv ${i + 1} pv ${pv[0]}`);
      out(`info depth 5 seldepth 7 time 10 nodes 1000 nps 100000 score cp ${c.s} multipv ${i + 1} pv ${pv.join(' ')}`);
    });
    setTimeout(() => out('bestmove ' + S.toUSI(scored[0].m)), 30);
  } else if (t[0] === 'quit') process.exit(0);
});
