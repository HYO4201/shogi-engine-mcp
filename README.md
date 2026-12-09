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

| もの | 入手先・確認方法 |
|---|---|
| Node.js 18以上 | https://nodejs.org/ （`node -v` で確認） |
| Git | https://git-scm.com/ （`git --version` で確認） |
| Claude Code | https://claude.com/claude-code （`claude --version` で確認） |
| やねうら王の実行ファイル | https://github.com/yaneurao/YaneuraOu/releases |
| NNUE評価関数（nn.bin） | 水匠5など、やねうら王のNNUE（halfkp_256x2-32-32）に対応したもの。それぞれの配布元から入手 |

Windowsでリリース版を使う場合は、`.7z` を展開するための7-Zip（https://www.7-zip.org/ ）も用意してください。

## セットアップ

以下の手順を上から順に進めます。例では、作業フォルダを `C:\shogi`（Windows）、`~/shogi`（Mac・Linux）としています。

### 1. このリポジトリを取得する

```
cd C:\shogi                 # Mac・Linux は cd ~/shogi
git clone https://github.com/HYO4201/shogi-engine-mcp.git
cd shogi-engine-mcp
npm install
npm test
```

`npm test` は付属のダミーエンジンで動作を確認します（この時点ではやねうら王は不要です）。次の2行が出れば大丈夫です。

```
ok  ルール・表記・SFEN・KIF
ok  エンジン連携（ダミーエンジン）
```

### 2. やねうら王と評価関数を用意する

#### Windows

1. リリースページから、Windows用の実行ファイル一式（`yaneuraou-V〇〇〇-git-win64-all.7z` など）をダウンロードし、`C:\shogi\YaneuraOu` に展開します。
2. 展開したフォルダの中の `NNUE_halfkp_256x2_32_32` フォルダを使います。CPUの種類ごとに実行ファイルが入っているので、自分のPCに合うものを選びます。

   | ファイル名の末尾 | 使うPC |
   |---|---|
   | `_AVX2.exe` | 多くのIntel・AMDのPC（迷ったらこれ） |
   | `_ZEN2.exe` | AMD Ryzen（Zen2以降） |
   | `_AVX512.exe` など | 対応するCPUだけ。起動しなければ AVX2 版に戻す |
   | `_SSE42.exe` | 古いPCで AVX2 版が起動しないとき |

3. 同じフォルダに `eval` フォルダを作り、評価関数の `nn.bin` を入れます。

   ```
   C:\shogi\YaneuraOu\NNUE_halfkp_256x2_32_32\
   ├─ YaneuraOu_NNUE_halfkp_256x2_32_32-V〇〇〇Git_AVX2.exe
   └─ eval\
      └─ nn.bin
   ```

#### Mac・Linux

ソースからビルドします。詳しくは公式リポジトリの説明を確認してください。

```
cd ~/shogi
git clone https://github.com/yaneurao/YaneuraOu
cd YaneuraOu/source
make -j normal TARGET_CPU=AVX2        # Intel/AMD
make -j normal TARGET_CPU=APPLEM1     # Apple Silicon の Mac
mkdir -p eval                         # ここに nn.bin を入れる
```

できあがる実行ファイルは `YaneuraOu-by-gcc` です。評価関数の `nn.bin` は、実行ファイルと同じ場所の `eval` フォルダに置きます。

> 評価関数を別の場所に置く場合は、環境変数 `YANEURAOU_EVAL_DIR` でそのフォルダを指定します。

### 3. エンジンの場所を設定して動作確認

環境変数 `YANEURAOU_PATH` に、**実行ファイルの絶対パス**を設定します。

Windows（PowerShell）：
```
setx YANEURAOU_PATH "C:\shogi\YaneuraOu\NNUE_halfkp_256x2_32_32\YaneuraOu_NNUE_halfkp_256x2_32_32-V〇〇〇Git_AVX2.exe"
```

`setx` で設定した値は、新しく開いたターミナルから有効になります。ターミナルを開き直してから確認します。

```
cd C:\shogi\shogi-engine-mcp
node src/cli.js info
```

macOS・Linux：
```
export YANEURAOU_PATH="$HOME/shogi/YaneuraOu/source/YaneuraOu-by-gcc"
cd ~/shogi/shogi-engine-mcp
node src/cli.js info
```

`export` の行を `~/.zshrc` や `~/.bashrc` に書いておくと、次回から設定し直さずに済みます。

`YaneuraOu NNUE ...（yaneurao）に接続しました` のように表示されれば成功です。うまくいかないときは、下の「困ったとき」を見てください。

### 4. Claude Codeから使う

**方法A：このフォルダで使う（おすすめ）**

```
cd C:\shogi\shogi-engine-mcp      # Mac・Linux は cd ~/shogi/shogi-engine-mcp
claude
```

- 付属の `.mcp.json` が自動で読み込まれ、MCPサーバー `yaneuraou` が使えるようになります。
- 初回は、このプロジェクトのMCPサーバーを使うかどうかを聞かれるので、承認します。
- Claude Codeの中で `/mcp` と入力し、`yaneuraou` が接続済み（connected）になっていれば準備完了です。
- 将棋解析の手順をまとめたスキル（`.claude/skills/shogi-analysis`）も一緒に読み込まれます。
- `YANEURAOU_PATH` を設定する前に起動した Claude Code からは、エンジンが見つかりません。設定してから起動し直してください。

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
