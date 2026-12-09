#!/usr/bin/env node
// Command line: node src/cli.js <info|position|game|continue> [options]
const fs = require('fs');
const { makeEngine } = require('./config.js');
const A = require('./analysis.js');

const HELP = `使い方: node src/cli.js <コマンド> [オプション]

コマンド:
  info        エンジンの接続確認
  position    局面の候補手と評価値      (--time 5000 --multipv 3 --ply N)
  game        棋譜の悪手・疑問手を検出  (--time 2000 --from N --to N --threshold 300 --kif out.kif)
  continue    続きをエンジンが指し継ぐ  (--plies 20 --time 3000 --ply N --kif out.kif)

局面の指定（どれか1つ。--sfen と --moves/--kifu-file は併用可）:
  --sfen "sfen ..."         開始局面
  --moves "7g7f 3c3d ..."   USI形式の手順
  --kifu-file 棋譜.txt      日本語棋譜またはKIFファイル（UTF-8）

その他: --json で結果をJSONのまま出力
環境変数: YANEURAOU_PATH（必須） YANEURAOU_THREADS YANEURAOU_HASH YANEURAOU_EVAL_DIR YANEURAOU_OPTIONS`;

function args(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { const k = a.slice(2); const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; o[k] = v; }
    else o._.push(a);
  }
  return o;
}
const num = (v) => (v === undefined ? undefined : +v);

function printPosition(r) {
  console.log(`${r.ply}手目の局面（${r.side_to_move}番）${r.last_move ? ' 直前の手 ' + r.last_move : ''}`);
  for (const c of r.candidates || []) console.log(`  ${c.rank}. ${c.move}  評価値 ${c.eval}（${c.judgement}） 深さ${c.depth}\n     読み筋: ${c.pv}`);
  if (r.result) console.log('  ' + r.result);
}
function printGame(r) {
  console.log(`解析範囲 ${r.analyzed}（1局面 ${r.time_per_position_ms}ms）`);
  for (const m of r.moves) console.log(`  ${String(m.ply).padStart(3)} ${m.move.padEnd(8, '　')} ${String(m.eval_after).padStart(7)} ${m.judgement}${m.label ? ' 【' + m.label + '】' : ''}${m.engine_best && m.label && m.label !== '最善' ? ` 推奨 ${m.engine_best}` : ''}`);
  if (r.mistakes.length) { console.log('\n悪手・疑問手:'); for (const m of r.mistakes) console.log(`  ${m.ply}手目 ${m.move} ${m.label} −${m.loss_cp}点 → 推奨 ${m.engine_best}（${m.engine_best_eval}） ${m.engine_pv}`); }
  if (r.kif_written) console.log('\nKIFを保存: ' + r.kif_written);
}
function printContinue(r) {
  console.log(`${r.from_ply}手目からの続き（${r.stopped}）`);
  for (const m of r.moves) console.log(`  ${String(m.ply).padStart(3)} ${m.move.padEnd(8, '　')} ${String(m.eval).padStart(7)} ${m.judgement}`);
  if (r.kif_written) console.log('\nKIFを保存: ' + r.kif_written);
}

(async () => {
  const o = args(process.argv.slice(2)), cmd = o._[0];
  if (!cmd || o.help) { console.log(HELP); return; }
  const engine = makeEngine(o.verbose ? (l) => process.stderr.write(l + '\n') : undefined);
  const spec = { sfen: o.sfen, moves: o.moves, kifu: o['kifu-file'] ? fs.readFileSync(o['kifu-file'], 'utf8') : undefined };
  let r;
  try {
    if (cmd === 'info') { await engine.start(); r = { name: engine.id.name, author: engine.id.author, options: Object.keys(engine.available) }; if (!o.json) { console.log(`${r.name}（${r.author}）に接続しました`); } }
    else if (cmd === 'position') { r = await A.analyzePosition(engine, { ...spec, ply: num(o.ply) }, { timeMs: num(o.time), multipv: num(o.multipv), depth: num(o.depth) }); if (!o.json) printPosition(r); }
    else if (cmd === 'game') { r = await A.analyzeGame(engine, spec, { fromPly: num(o.from), toPly: num(o.to), timeMs: num(o.time), thresholdCp: num(o.threshold), kifPath: o.kif }); if (!o.json) printGame(r); }
    else if (cmd === 'continue') { r = await A.continueLine(engine, { ...spec, ply: num(o.ply) }, { plies: num(o.plies), timeMs: num(o.time), kifPath: o.kif }); if (!o.json) printContinue(r); }
    else { console.log(HELP); process.exitCode = 1; }
    if (o.json && r) console.log(JSON.stringify(r, null, 2));
  } catch (e) { console.error('エラー: ' + e.message); process.exitCode = 1; }
  finally { engine.quit(); setTimeout(() => process.exit(), 1200); }
})();
