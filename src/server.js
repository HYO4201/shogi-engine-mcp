#!/usr/bin/env node
// MCP server: lets Claude Code call YaneuraOu (USI) for shogi analysis
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { z } = require('zod');
const { makeEngine } = require('./config.js');
const A = require('./analysis.js');

const log = process.env.SHOGI_MCP_LOG ? (l) => process.stderr.write(l + '\n') : () => {};
const engine = makeEngine(log);
const server = new McpServer({ name: 'yaneuraou', version: '1.0.0' });

const positionShape = {
  sfen: z.string().optional().describe('開始局面のSFEN（"sfen ..."形式も可）。省略すると平手初期局面'),
  moves: z.string().optional().describe('開始局面からのUSI形式の指し手（空白区切り）。例 "7g7f 3c3d"'),
  kifu: z.string().optional().describe('日本語の棋譜テキスト（"▲７六歩 △３四歩"、"1 ▲7六歩"、KIF形式など）。movesの代わりに使える'),
};
const reply = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] });
const guard = (fn) => async (args) => { try { return reply(await fn(args)); } catch (e) { return { isError: true, content: [{ type: 'text', text: 'エラー: ' + e.message }] }; } };

server.registerTool('engine_info', {
  title: 'エンジン情報',
  description: 'やねうら王を起動し、エンジン名と使える主なオプションを返す。接続確認に使う。',
  inputSchema: {},
}, guard(async () => {
  await engine.start();
  return { name: engine.id.name, author: engine.id.author, path: engine.enginePath, options: Object.keys(engine.available) };
}));

server.registerTool('analyze_position', {
  title: '局面の解析',
  description: '1つの局面を解析し、候補手（MultiPV）ごとに評価値（先手視点）と読み筋を日本語表記で返す。plyを指定すると、手順のその手数の局面を解析する。',
  inputSchema: {
    ...positionShape,
    ply: z.number().int().optional().describe('解析する局面の手数（その手を指した直後の局面）。省略時は手順の最後'),
    time_ms: z.number().int().min(100).max(600000).optional().describe('思考時間ミリ秒（既定 5000）'),
    multipv: z.number().int().min(1).max(10).optional().describe('候補手の数（既定 3）'),
    pv_length: z.number().int().min(1).max(40).optional().describe('読み筋の最大手数（既定 12）'),
    depth: z.number().int().optional().describe('時間の代わりに探索深さで止める場合'),
  },
}, guard(async (a) => A.analyzePosition(engine, a, { timeMs: a.time_ms, multipv: a.multipv, pvLength: a.pv_length, depth: a.depth })));

server.registerTool('analyze_game', {
  title: '棋譜の解析（悪手検出）',
  description: '手順の各手を解析し、指した手の評価値、悪手・疑問手（評価値の損失）、エンジン推奨手と読み筋を返す。kif_pathを指定すると評価値コメント付きKIFを書き出す。',
  inputSchema: {
    ...positionShape,
    from_ply: z.number().int().optional().describe('解析を始める手数（既定 1）'),
    to_ply: z.number().int().optional().describe('解析を終える手数（既定 最終手）'),
    time_ms: z.number().int().min(100).max(120000).optional().describe('1局面あたりの思考時間ミリ秒（既定 2000）'),
    threshold_cp: z.number().int().optional().describe('悪手とみなす損失（既定 300。半分以上で疑問手）'),
    kif_path: z.string().optional().describe('評価値コメント付きKIFの保存先（絶対パス推奨）'),
  },
}, guard(async (a) => A.analyzeGame(engine, a, { fromPly: a.from_ply, toPly: a.to_ply, timeMs: a.time_ms, thresholdCp: a.threshold_cp, kifPath: a.kif_path })));

server.registerTool('continue_line', {
  title: '続きを指し継ぐ',
  description: '指定局面からエンジンが先後とも最善と考える手を指し継ぎ、続きの手順と各手の評価値を返す。「この先どうなるか」を調べるときに使う。kif_pathでKIFも保存できる。',
  inputSchema: {
    ...positionShape,
    ply: z.number().int().optional().describe('指し継ぎを始める局面の手数。省略時は手順の最後'),
    plies: z.number().int().min(1).max(200).optional().describe('指し継ぐ手数（既定 20）'),
    time_ms: z.number().int().min(100).max(120000).optional().describe('1手あたりの思考時間ミリ秒（既定 3000）'),
    kif_path: z.string().optional().describe('KIFの保存先（絶対パス推奨）'),
  },
}, guard(async (a) => A.continueLine(engine, a, { plies: a.plies, timeMs: a.time_ms, kifPath: a.kif_path })));

process.on('SIGINT', () => { engine.quit(); process.exit(0); });
process.on('SIGTERM', () => { engine.quit(); process.exit(0); });
server.connect(new StdioServerTransport()).then(() => log('yaneuraou MCP server ready'));
