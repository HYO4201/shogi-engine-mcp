# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

An MCP server (plus a CLI) that drives the YaneuraOu shogi engine over USI so Claude can analyze positions and games. Plain CommonJS on Node >= 18. There's no build step and no linter. The only runtime dependencies are `@modelcontextprotocol/sdk` and `zod`. Everything the user sees (tool descriptions, errors, results) is in Japanese. Keep new strings in Japanese too.

## Commands

```
npm install
npm test                      # node test/run-tests.js: self-test against the mock engine; prints two "ok" lines
npm start                     # node src/server.js: MCP server on stdio (needs YANEURAOU_PATH)
node src/cli.js info          # check the connection to the real engine
node src/cli.js position --sfen "sfen ..." --time 10000 --multipv 3
node src/cli.js continue --kifu-file 棋譜.txt --ply 44 --plies 20 --time 3000 --kif analysis/続き.kif
node src/cli.js game --kifu-file 対局.kif --time 2000 --threshold 300 --kif analysis/解析済み.kif
                              # add --json to any CLI command for raw JSON output
```

There's no test framework. `test/run-tests.js` is one script with two assertion blocks: the rules/notation/SFEN/KIF round-trip, then the engine bridge. You can't select a single test. Comment out a block or run a quick `node -e` against `src/shogi.js` instead. The script sets `YANEURAOU_PATH` to `test/mock-engine.js` itself, so it doesn't need a real engine. It waits about 1.2 s before exiting so the engine can shut down.

Set `SHOGI_MCP_LOG=1` to print the raw USI traffic to stderr.

## Architecture

Layers, from the outside in:

- **`src/server.js` / `src/cli.js`**: thin front ends. They map tool args or CLI flags (snake_case in the MCP schema, camelCase in the options) onto `analysis.js` and print the result. The server returns every result as pretty-printed JSON text. `guard()` turns thrown errors into `isError` replies prefixed `エラー: `. In the server, stdout belongs to the MCP protocol, so logs go only to stderr.
- **`src/analysis.js`**: the three operations, `analyzePosition`, `analyzeGame` and `continueLine`, which the server and the CLI share.
  - Every operation takes a position spec `{sfen?, moves?, kifu?, ply?}`, which `resolve()` turns into `{start, moves}`.
  - `ply` is an absolute move number. It is offset by the move number in the starting SFEN (`start.ply`), so it doesn't count from the start of the given moves.
  - `positionCmd()` sends `startpos` only for the true initial position. Anything else goes as an explicit SFEN plus `moves`.
- **`src/usi.js` (`UsiEngine`)**: a single engine process, started lazily on first use.
  - `analyze()` calls go through `this.queue`, one at a time, because the engine can't run two searches at once.
  - It sets an option only if the engine advertises it (`option name ...`). The exception is options the user passes explicitly. These are always sent.
  - The defaults are tuned for analysis: `BookFile=no_book`, NetworkDelay 0 and `ConsiderationMode`.
  - Time-limited searches use `go btime 0 wtime 0 byoyomi <ms>`.
  - `info` lines with `lowerbound` or `upperbound` scores are ignored.
  - An engine path ending in `.js`, `.cjs` or `.mjs` is spawned with `node`. This is how the mock engine runs.
- **`src/config.js`**: builds the engine from the `YANEURAOU_*` environment variables. `YANEURAOU_OPTIONS` is extra USI options as JSON.
- **`src/shogi.js`**: a self-contained rules engine with no dependencies. It covers legal move generation (including 打ち歩詰め), Japanese notation (同, 右/左/直/上/引/寄, 成/不成), SFEN, a lenient parser for Japanese kifu and KIF, and the KIF writer.
  - The board is `pos.b`, an array of 81 squares indexed by `(rank-1)*9 + (file-1)`. A piece is `{t, o, p}`: type letter, owner (0 = 先手) and promoted.
  - `pos.h[owner]` holds the pieces in hand, and `pos.turn` is 0 or 1.
  - A move is `{from, to, drop?, promote?}`, where `from` and `to` are `[file, rank]`.
  - `notation()` needs the previous move's `to` (`prevTo`) to write 同.

## Conventions that span files

- **Scores are always from 先手's (Black's) view** in output. USI scores are from the side to move, and `senteScore()` converts them. Mate counts as ±30000 when computing losses. `words()` maps scores to 互角 / やや有利 / 有利 / 優勢 / 勝勢 at 200, 500, 1000 and 2000 cp.
- `analyzeGame` labels each move 最善, 悪手 or 疑問手. A move is 悪手 when its loss ≥ `threshold` and 疑問手 when its loss ≥ `threshold/2`. The loss is the 先手-view eval drop, with the sign flipped for the player who moved.
- `test/mock-engine.js` uses `src/shogi.js` for its own move generation. So the tests check the bridge and the formatting, not the rules against an independent implementation.
- `.claude/skills/shogi-analysis/SKILL.md` tells Claude how to choose tools and parameters and how to write commentary. Keep it in sync when you change tool names, parameters or output fields (`judgement`, `pv`, `usi_all`, `kif_path`).
- `.mcp.json` registers the server as `yaneuraou` with a one-hour tool timeout, because long game analyses are slow. Generated KIF files go in `analysis/`, and `analysis/*.kif` is gitignored.
- YaneuraOu is GPLv3 and only ever runs as a separate process. Don't vendor or copy its code into this repo.
