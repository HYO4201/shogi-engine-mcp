# shogi-engine-mcp：やねうら王 × Claude Code

やねうら王（USIエンジン）をClaude Codeから呼び出して、将棋の解析を自動化するためのMCPサーバーです。Claude Codeに「この局面を解析して」「続きを20手指し継いで」「この棋譜の悪手を探して」と頼むと、Claudeがやねうら王を動かし、結果を日本語で解説します。

## できること

| ツール | 内容 |
|---|---|
| `analyze_position` | 1局面の候補手（MultiPV）、評価値、読み筋（日本語表記） |
| `continue_line` | 指定局面からエンジンが先後とも指し継ぎ、続きの手順と各手の評価値を出す |
| `analyze_game` | 棋譜の全手を解析し、悪手・疑問手とエンジン推奨手を出す。評価値コメント付きKIFも保存できる |
| `engine_info` | 接続確認 |

局面は、SFEN、USI形式の手順、日本語棋譜（「▲７六歩 △３四歩」、KIF形式）のどれでも渡せます。claude.aiで作った検討盤の「局面をコピー（SFEN）」「棋譜をコピー」の出力も、そのまま渡せます。

評価値はすべて**先手から見た値**（+は先手よし、−は後手よし）です。

## 必要なもの

- Node.js 18以上
- Claude Code
- やねうら王の実行ファイルと評価関数（NNUE。水匠などの nn.bin）

## セットアップ

### 1. このフォルダの準備

```
cd shogi-engine-mcp
npm install
npm test
```

`npm test` は付属のダミーエンジンで動作を確認します。「ok」が2行出れば大丈夫です。

### 2. やねうら王の準備

- **Windows：** やねうら王の公式GitHubのリリースページ（https://github.com/yaneurao/YaneuraOu/releases）から実行ファイルを入手します。お使いのCPUに合ったもの（多くのPCは AVX2 版）を選んでください。
- **Mac・Linux：** ソースからビルドします。

  ```
  git clone https://github.com/yaneurao/YaneuraOu
  cd YaneuraOu/source
  make -j normal TARGET_CPU=AVX2        # Intel/AMD
  make -j normal TARGET_CPU=APPLEM1     # Apple Silicon の Mac
  ```

  ビルドの詳細は公式リポジトリの説明を確認してください。
- **評価関数：** 評価関数（nn.bin）を、実行ファイルと同じ場所の `eval` フォルダに置きます。別の場所に置く場合は、環境変数 `YANEURAOU_EVAL_DIR` でそのフォルダを指定します。

### 3. エンジンの場所を設定して動作確認

macOS・Linux：
```
export YANEURAOU_PATH="/path/to/YaneuraOu/source/YaneuraOu-by-gcc"
node src/cli.js info
```

Windows（PowerShell）：
```
setx YANEURAOU_PATH "C:\shogi\YaneuraOu\YaneuraOu_NNUE-tournament-clang++-avx2.exe"
# setx のあとはターミナルを開き直す
node src/cli.js info
```

「〜に接続しました」と出れば成功です。

### 4. Claude Codeに登録

**方法A：このフォルダで使う（おすすめ）**

付属の `.mcp.json` が、このフォルダをプロジェクトとして開いたときに自動で読み込まれます。手順3で環境変数 `YANEURAOU_PATH` を設定してから、このフォルダで `claude` を起動してください。初回はサーバーの使用許可を聞かれるので承認します。将棋解析の手順をまとめたスキル（`.claude/skills/shogi-analysis`）も一緒に使われます。

**方法B：どのフォルダからでも使う**

```
claude mcp add --scope user --env YANEURAOU_PATH=/path/to/YaneuraOu --transport stdio yaneuraou -- node /絶対パス/shogi-engine-mcp/src/server.js
```

登録できたかは、Claude Codeの中で `/mcp` と入力すると確認できます。

## 使い方の例（Claude Codeへの頼み方）

- 「この局面を15秒ずつ解析して、候補手を3つ解説して。sfen ln1gr3l/1ks2g3/1ppp1pbp1/5s2p/p3p1S2/2PS5/1P1PPP2P/1BK1G4/LN1G2R1L w N2Pn2p 50」
- 「（検討盤からコピーした棋譜を貼って）44手目の局面から、エンジンに20手指し継がせて。KIFを analysis/ に保存して」
- 「analysis/対局.kif の悪手を探して、形勢が大きく動いた場面を3つ解説して」

### 完全自動で回す（ヘッドレス実行）

```
claude -p "analysis/対局.kif を1手2秒で解析して、悪手のまとめを analysis/report.md に書いて" --allowedTools "mcp__yaneuraou" "Read" "Write"
```

## CLIだけで使う

Claudeを通さずに、スクリプトから直接使うこともできます。

```
node src/cli.js position --sfen "sfen ..." --time 10000 --multipv 3
node src/cli.js continue --kifu-file 棋譜.txt --ply 44 --plies 20 --time 3000 --kif analysis/続き.kif
node src/cli.js game --kifu-file 対局.kif --time 2000 --threshold 300 --kif analysis/解析済み.kif
```

`--json` を付けると、結果をJSONのまま出力します。

## 設定（環境変数）

| 変数 | 内容 | 既定値 |
|---|---|---|
| `YANEURAOU_PATH` | エンジン実行ファイルのパス（必須） | — |
| `YANEURAOU_EVAL_DIR` | 評価関数のフォルダ | エンジンの既定（`eval`） |
| `YANEURAOU_THREADS` | スレッド数 | CPUコア数−1 |
| `YANEURAOU_HASH` | 置換表サイズ（MB） | 1024 |
| `YANEURAOU_OPTIONS` | その他のUSIオプション（JSON） | 例 `{"FV_SCALE":24}` |
| `SHOGI_MCP_LOG` | 1 にするとUSIのやり取りを標準エラーに出す | — |

解析用に、定跡ファイルは使わない設定（`BookFile=no_book`）にし、通信遅延の補正（NetworkDelay）は0にしています。これらは、エンジンがそのオプションを持っている場合だけ設定されます。

## 困ったとき

- **「エンジンのパスが未設定です」：** `YANEURAOU_PATH` が設定されていません。設定してから、ターミナルやClaude Codeを起動し直してください。
- **「readyok」の待ち時間切れ：** 評価関数が見つからないことがほとんどです。`eval` フォルダか `YANEURAOU_EVAL_DIR` を確認してください。
- **棋譜が読めない：** エラーに出た手数の表記を確認してください。読めない場合はUSI形式（`7g7f` など）で渡すのが確実です。
- **長い棋譜の解析が途中で止まる：** `.mcp.json` の `timeout`（ミリ秒）を増やすか、`time_ms` を短くしてください。

## 構成

```
src/server.js     MCPサーバー（Claude Codeから呼ばれる）
src/cli.js        コマンドライン版
src/analysis.js   解析の処理（局面解析・指し継ぎ・悪手検出）
src/usi.js        USIエンジンとの通信
src/shogi.js      将棋のルール、日本語表記、SFEN、KIF
.claude/skills/shogi-analysis/SKILL.md   Claude向けの解析手順
test/             ダミーエンジンと自己テスト
```

やねうら王本体はGPLv3です。このツールはやねうら王を別プロセスとして起動し、USIで通信するだけで、やねうら王のコードは含んでいません。評価関数の利用条件は、それぞれの配布元に従ってください。
