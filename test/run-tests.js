// Self-test with the dummy engine: node test/run-tests.js
const path = require('path');
const assert = require('assert');
process.env.YANEURAOU_PATH = path.join(__dirname, 'mock-engine.js');
const S = require('../src/shogi.js');
const A = require('../src/analysis.js');
const { makeEngine } = require('../src/config.js');

(async () => {
  // rules + notation
  const kifu = '▲７六歩 △３四歩 ▲２六歩 △５四歩 ▲２五歩 △５五歩 ▲４八銀 △５二飛 ▲６八玉 △３三角 ▲３六歩 △４二銀 ▲３七銀 △５三銀 ▲４六銀 △４四銀 ▲７八銀 △６二玉 ▲７七銀 △７二玉 ▲６六銀 △８二玉 ▲７八玉 △７二銀 ▲５八金右 △５一飛 ▲９六歩 △９四歩 ▲３七桂 △３二金 ▲２九飛 △６四歩 ▲４五桂 △２二角 ▲２四歩 △同歩 ▲同飛 △２三歩 ▲３四飛 △３三桂 ▲５五銀左 △同銀 ▲同銀';
  const ms = S.parseKifuText(kifu);
  assert.strictEqual(ms.length, 43);
  let pos = S.initPos(), prev = null; const names = [];
  for (const m of ms) { names.push(S.notation(pos, m, prev)); prev = m.to; pos = S.apply(pos, m); }
  assert.strictEqual(names.join(' '), kifu);
  assert.strictEqual(S.legal(S.initPos()).length, 30);
  const sf = 'sfen ln1gr3l/1ks2g3/1ppp1pbp1/5s2p/p3p1S2/2PS5/1P1PPP2P/1BK1G4/LN1G2R1L w N2Pn2p 50';
  const p2 = S.parseSFEN(sf); assert.strictEqual(S.toSFEN(p2.pos, p2.ply), sf);
  const kif = S.writeKIF({ pos: S.initPos(), ply: 0 }, ms.map((m) => ({ move: m })));
  assert.strictEqual(S.parseKifuText(kif).length, 43);
  console.log('ok  ルール・表記・SFEN・KIF');

  // engine bridge with the dummy engine
  const engine = makeEngine();
  const r1 = await A.analyzePosition(engine, { sfen: sf }, { timeMs: 100, multipv: 3 });
  assert.strictEqual(r1.candidates.length, 3); assert.strictEqual(r1.side_to_move, '後手');
  const r2 = await A.continueLine(engine, { kifu, ply: 10 }, { plies: 4, timeMs: 100 });
  assert.strictEqual(r2.moves.length, 4); assert.strictEqual(r2.from_ply, 10);
  const r3 = await A.analyzeGame(engine, { kifu }, { fromPly: 40, timeMs: 100 });
  assert.strictEqual(r3.moves.length, 4);
  engine.quit();
  console.log('ok  エンジン連携（ダミーエンジン）');
  setTimeout(() => process.exit(0), 1200);
})().catch((e) => { console.error('NG', e); process.exit(1); });
