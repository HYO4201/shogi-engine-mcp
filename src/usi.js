// USI engine wrapper (YaneuraOu or any USI engine)
const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');

class UsiEngine {
  constructor({ enginePath, options = {}, initTimeoutMs = 120000, log = () => {} }) {
    if (!enginePath) throw new Error('エンジンのパスが未設定です（環境変数 YANEURAOU_PATH）');
    this.enginePath = enginePath;
    this.userOptions = options;
    this.initTimeoutMs = initTimeoutMs;
    this.log = log;
    this.proc = null;
    this.listeners = new Set();
    this.id = {};
    this.available = {};   // option name -> raw "option ..." line
    this.queue = Promise.resolve();
  }

  _send(cmd) { this.log('> ' + cmd); this.proc.stdin.write(cmd + '\n'); }

  _waitFor(pred, timeoutMs, what) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.listeners.delete(fn); reject(new Error(`エンジンの応答待ちがタイムアウトしました（${what}）`)); }, timeoutMs);
      const fn = (line) => { if (pred(line)) { clearTimeout(t); this.listeners.delete(fn); resolve(line); } };
      this.listeners.add(fn);
    });
  }

  async start() {
    if (this.proc) return;
    const isScript = /\.(c?js|mjs)$/i.test(this.enginePath); // test engines written in JS
    this.proc = spawn(isScript ? process.execPath : this.enginePath, isScript ? [this.enginePath] : [], { cwd: path.dirname(this.enginePath), stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc.on('exit', (code) => { this.log(`engine exited (${code})`); this.proc = null; this.ready = false; });
    this.proc.on('error', (e) => { this.log('engine error: ' + e.message); });
    this.proc.stderr.on('data', (d) => this.log('stderr: ' + d));
    readline.createInterface({ input: this.proc.stdout }).on('line', (raw) => {
      const line = raw.replace(/\r$/, '');
      this.log('< ' + line);
      if (line.startsWith('id ')) { const [, k, ...v] = line.split(' '); this.id[k] = v.join(' '); }
      if (line.startsWith('option name ')) { const m = line.match(/^option name (\S+)/); if (m) this.available[m[1]] = line; }
      for (const fn of [...this.listeners]) fn(line);
    });
    const usiok = this._waitFor((l) => l === 'usiok', 20000, 'usiok');
    this._send('usi');
    await usiok;
    // analysis-friendly defaults; only set options the engine actually has
    const defaults = { USI_Hash: 1024, Threads: 4, BookFile: 'no_book', NetworkDelay: 0, NetworkDelay2: 0, MinimumThinkingTime: 0, ConsiderationMode: 'true', USI_Ponder: 'false' };
    const opts = { ...defaults, ...this.userOptions };
    for (const [k, v] of Object.entries(opts)) {
      if (this.available[k] || this.userOptions[k] !== undefined) this._send(`setoption name ${k} value ${v}`);
    }
    const ready = this._waitFor((l) => l === 'readyok', this.initTimeoutMs, 'readyok（評価関数の読み込み）');
    this._send('isready');
    await ready;
    this._send('usinewgame');
    this.ready = true;
  }

  // positionCmd: "startpos moves ..." or "sfen ... moves ..."
  // limit: {timeMs, depth, nodes}; multipv
  analyze(positionCmd, { timeMs = 3000, depth, nodes, multipv = 1 } = {}) {
    const run = async () => {
      await this.start();
      if (this.available.MultiPV) this._send(`setoption name MultiPV value ${multipv}`);
      const infos = new Map();
      const onInfo = (line) => {
        if (!line.startsWith('info ') || !line.includes(' pv ')) return;
        const tok = line.split(' ');
        const get = (k) => { const i = tok.indexOf(k); return i >= 0 ? tok[i + 1] : undefined; };
        const mpv = +(get('multipv') || 1);
        let score = null; const si = tok.indexOf('score');
        if (si >= 0) {
          const kind = tok[si + 1], val = tok[si + 2];
          if (tok[si + 3] === 'lowerbound' || tok[si + 3] === 'upperbound') return; // keep only exact scores
          if (kind === 'cp') score = { cp: +val };
          else if (kind === 'mate') score = { mate: val === '+' ? 1 : val === '-' ? -1 : +val };
        }
        const pv = tok.slice(tok.indexOf('pv') + 1);
        infos.set(mpv, { multipv: mpv, depth: +(get('depth') || 0), nodes: +(get('nodes') || 0), score, pv });
      };
      this.listeners.add(onInfo);
      const go = timeMs && !depth && !nodes ? `go btime 0 wtime 0 byoyomi ${timeMs}` : `go${depth ? ' depth ' + depth : ''}${nodes ? ' nodes ' + nodes : ''}`;
      const done = this._waitFor((l) => l.startsWith('bestmove'), (timeMs || 600000) + 60000, 'bestmove');
      this._send('position ' + positionCmd);
      this._send(go);
      let best;
      try { best = await done; } catch (e) { this._send('stop'); throw e; } finally { this.listeners.delete(onInfo); }
      const bm = best.split(' ')[1];
      const lines = [...infos.values()].sort((a, b) => a.multipv - b.multipv);
      return { bestmove: bm, lines };
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }

  quit() { if (this.proc) { try { this._send('quit'); } catch {} setTimeout(() => this.proc && this.proc.kill(), 1000); } }
}

module.exports = { UsiEngine };
