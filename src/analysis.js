// Analysis routines shared by the MCP server and the CLI
const fs = require('fs');
const S = require('./shogi.js');

// ---- position spec: {sfen?, moves?, kifu?, ply?} ----
function resolve(spec = {}) {
  const start = spec.sfen ? S.parseSFEN(spec.sfen) : { pos: S.initPos(), ply: 0 };
  let moves = [];
  if (spec.kifu) moves = S.parseKifuText(spec.kifu, start);
  else if (spec.moves) {
    let pos = start.pos;
    const list = Array.isArray(spec.moves) ? spec.moves : String(spec.moves).trim().split(/\s+/).filter(Boolean);
    for (const u of list) {
      const m = S.findLegal(pos, S.parseUSI(u));
      if (!m) throw new Error(`${start.ply + moves.length + 1}手目 ${u} は合法手ではありません`);
      moves.push(m); pos = S.apply(pos, m);
    }
  }
  if (spec.ply != null) {
    const keep = spec.ply - start.ply;
    if (keep < 0 || keep > moves.length) throw new Error(`ply=${spec.ply} は手順の範囲外です（${start.ply}〜${start.ply + moves.length}）`);
    moves = moves.slice(0, keep);
  }
  return { start, moves };
}
function positions(start, moves) { const P = [start.pos]; for (const m of moves) P.push(S.apply(P[P.length - 1], m)); return P; }
function positionCmd(start, moves) {
  const base = S.isStartpos(start.pos) && start.ply === 0 ? 'startpos' : S.toSFEN(start.pos, start.ply);
  return base + (moves.length ? ' moves ' + moves.map(S.toUSI).join(' ') : '');
}
function jaMoves(pos, moves, prevTo) {
  const out = [];
  for (const m of moves) { out.push(S.notation(pos, m, prevTo)); prevTo = m.to; pos = S.apply(pos, m); }
  return out;
}
function pvToMoves(pos, pv, max) {
  const out = [];
  for (const u of pv.slice(0, max)) {
    if (!/^([1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/.test(u)) break;
    const m = S.findLegal(pos, S.parseUSI(u)); if (!m) break;
    out.push(m); pos = S.apply(pos, m);
  }
  return out;
}

// ---- scores (always converted to 先手視点) ----
function senteScore(score, turn) {
  if (!score) return null;
  const s = turn === 0 ? 1 : -1;
  if (score.mate != null) return { mate: score.mate * s };
  return { cp: score.cp * s };
}
const toCp = (sc) => (sc == null ? 0 : sc.mate != null ? (sc.mate > 0 ? 30000 : -30000) : sc.cp);
function words(sc) {
  if (!sc) return '不明';
  if (sc.mate != null) return `${sc.mate > 0 ? '先手' : '後手'}の${Math.abs(sc.mate) > 0 ? Math.abs(sc.mate) + '手' : ''}詰み`;
  const a = Math.abs(sc.cp), side = sc.cp > 0 ? '先手' : '後手';
  if (a < 200) return '互角';
  if (a < 500) return side + 'やや有利';
  if (a < 1000) return side + '有利';
  if (a < 2000) return side + '優勢';
  return side + '勝勢';
}
const fmt = (sc) => (!sc ? '?' : sc.mate != null ? `詰み${sc.mate > 0 ? '+' : '-'}${Math.abs(sc.mate)}` : (sc.cp > 0 ? '+' : '') + sc.cp);

// ---- 1. one position, several candidates ----
async function analyzePosition(engine, spec, { timeMs = 5000, multipv = 3, pvLength = 12, depth, nodes } = {}) {
  const { start, moves } = resolve(spec);
  const P = positions(start, moves), pos = P[P.length - 1], ply = start.ply + moves.length;
  const prevTo = moves.length ? moves[moves.length - 1].to : null;
  const legalCount = S.legal(pos).length;
  if (!legalCount) return { ply, sfen: S.toSFEN(pos, ply), result: '指せる手がありません（詰み）' };
  const r = await engine.analyze(positionCmd(start, moves), { timeMs, multipv: Math.min(multipv, legalCount), depth, nodes });
  const candidates = r.lines.map((l) => {
    const pv = pvToMoves(pos, l.pv, pvLength), sc = senteScore(l.score, pos.turn);
    return { rank: l.multipv, move: pv.length ? S.notation(pos, pv[0], prevTo) : l.pv[0], usi: l.pv[0], eval: fmt(sc), judgement: words(sc), depth: l.depth, pv: jaMoves(pos, pv, prevTo).join(' '), pv_usi: pv.map(S.toUSI).join(' ') };
  });
  return {
    ply, side_to_move: pos.turn ? '後手' : '先手', sfen: S.toSFEN(pos, ply),
    last_move: moves.length ? jaMoves(P[P.length - 2], [moves[moves.length - 1]], moves.length > 1 ? moves[moves.length - 2].to : null)[0] : null,
    bestmove: r.bestmove, candidates,
    note: '評価値はすべて先手から見た値（+は先手よし、-は後手よし）'
  };
}

// ---- 2. whole game / line: find 悪手・疑問手 ----
async function analyzeGame(engine, spec, { fromPly, toPly, timeMs = 2000, thresholdCp = 300, kifPath, pvLength = 8 } = {}) {
  const { start, moves } = resolve({ ...spec, ply: undefined });
  const P = positions(start, moves);
  const first = Math.max(start.ply + 1, fromPly || start.ply + 1), last = Math.min(start.ply + moves.length, toPly || start.ply + moves.length);
  if (first > last) throw new Error('解析する手がありません');
  const evals = {};  // position index -> {best, sc}
  for (let i = first - 1 - start.ply; i <= last - start.ply; i++) {
    const pos = P[i];
    if (!S.legal(pos).length) { evals[i] = { sc: { mate: pos.turn === 1 ? 1 : -1 }, best: null, pv: [] }; continue; }
    const r = await engine.analyze(positionCmd(start, moves.slice(0, i)), { timeMs, multipv: 1 });
    const l = r.lines[0] || { pv: [r.bestmove] };
    evals[i] = { sc: senteScore(l.score, pos.turn), best: r.bestmove, pv: pvToMoves(pos, l.pv, pvLength) };
  }
  const rows = [], kifEntries = [];
  for (let n = first; n <= last; n++) {
    const i = n - 1 - start.ply, pos = P[i], mv = moves[i], prevTo = i > 0 ? moves[i - 1].to : null;
    const before = evals[i], after = evals[i + 1];
    const sign = pos.turn === 0 ? 1 : -1;
    const loss = Math.max(0, sign * (toCp(before.sc) - toCp(after.sc)));
    const played = S.notation(pos, mv, prevTo);
    const bestMv = before.pv[0];
    const isBest = bestMv && S.toUSI(bestMv) === S.toUSI(mv);
    const label = isBest ? '最善' : loss >= thresholdCp ? '悪手' : loss >= thresholdCp / 2 ? '疑問手' : '';
    const row = { ply: n, move: played, eval_after: fmt(after.sc), judgement: words(after.sc), loss_cp: Math.round(loss), label };
    if (!isBest && bestMv) { row.engine_best = S.notation(pos, bestMv, prevTo); row.engine_best_eval = fmt(before.sc); row.engine_pv = jaMoves(pos, before.pv, prevTo).join(' '); }
    rows.push(row);
  }
  for (let i = 0; i < moves.length; i++) {
    const n = start.ply + i + 1, row = rows.find((r) => r.ply === n);
    let comment = '';
    if (row) {
      comment = `評価値 ${row.eval_after}（${row.judgement}）`;
      if (row.label && row.label !== '最善') comment += `\n${row.label}（${row.loss_cp}点損）。推奨 ${row.engine_best} 評価値 ${row.engine_best_eval}\n読み筋 ${row.engine_pv}`;
      else if (row.label === '最善') comment += ' 最善手';
    }
    kifEntries.push({ move: moves[i], comment });
  }
  if (kifPath) fs.writeFileSync(kifPath, S.writeKIF(start, kifEntries, { headComment: `やねうら王で解析（1局面${timeMs}ms、悪手の基準${thresholdCp}点）` }), 'utf8');
  const bad = rows.filter((r) => r.label === '悪手' || r.label === '疑問手');
  return { analyzed: `${first}〜${last}手目`, time_per_position_ms: timeMs, threshold_cp: thresholdCp, mistakes: bad, moves: rows, kif_written: kifPath || null, note: '評価値は先手視点。loss_cpは指した側が失った点数' };
}

// ---- 3. let the engine continue the line ----
async function continueLine(engine, spec, { plies = 20, timeMs = 3000, kifPath, includeGiven = true } = {}) {
  const { start, moves } = resolve(spec);
  let P = positions(start, moves), pos = P[P.length - 1], prevTo = moves.length ? moves[moves.length - 1].to : null;
  const played = [], all = moves.slice();
  let reason = `${plies}手に達しました`;
  for (let k = 0; k < plies; k++) {
    if (!S.legal(pos).length) { reason = `${pos.turn ? '後手' : '先手'}が詰みました`; break; }
    const r = await engine.analyze(positionCmd(start, all), { timeMs, multipv: 1 });
    if (r.bestmove === 'resign') { reason = `${pos.turn ? '後手' : '先手'}が投了しました（エンジン判断）`; break; }
    if (r.bestmove === 'win') { reason = `${pos.turn ? '後手' : '先手'}が入玉宣言勝ち`; break; }
    const m = S.findLegal(pos, S.parseUSI(r.bestmove));
    if (!m) { reason = `エンジンの指し手 ${r.bestmove} を解釈できませんでした`; break; }
    const sc = senteScore((r.lines[0] || {}).score, pos.turn);
    played.push({ ply: start.ply + all.length + 1, move: S.notation(pos, m, prevTo), usi: r.bestmove, eval: fmt(sc), judgement: words(sc) });
    all.push(m); prevTo = m.to; pos = S.apply(pos, m);
  }
  if (kifPath) {
    const entries = all.map((m, i) => { const p = played.find((x) => x.ply === start.ply + i + 1); return { move: m, comment: p ? `評価値 ${p.eval}（${p.judgement}）` : '' }; });
    fs.writeFileSync(kifPath, S.writeKIF(start, includeGiven ? entries : entries.slice(moves.length), { headComment: `${start.ply + moves.length}手目以降をやねうら王が1手${timeMs}msで指し継いだ手順` }), 'utf8');
  }
  return {
    from_ply: start.ply + moves.length, stopped: reason, continuation: played.map((p) => p.move).join(' '),
    moves: played, final_sfen: S.toSFEN(pos, start.ply + all.length),
    usi_all: all.map(S.toUSI).join(' '), kif_written: kifPath || null,
    note: '評価値は先手視点。usi_allは初手（または開始局面）からの全手順'
  };
}

module.exports = { analyzePosition, analyzeGame, continueLine, resolve };
