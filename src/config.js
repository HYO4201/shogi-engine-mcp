// Engine settings from environment variables
const os = require('os');
const { UsiEngine } = require('./usi.js');

function makeEngine(log) {
  const options = {};
  const threads = process.env.YANEURAOU_THREADS || Math.max(1, os.cpus().length - 1);
  options.Threads = threads;
  options.USI_Hash = process.env.YANEURAOU_HASH || 1024;
  if (process.env.YANEURAOU_EVAL_DIR) options.EvalDir = process.env.YANEURAOU_EVAL_DIR;
  if (process.env.YANEURAOU_OPTIONS) Object.assign(options, JSON.parse(process.env.YANEURAOU_OPTIONS));
  return new UsiEngine({ enginePath: process.env.YANEURAOU_PATH, options, log: log || (() => {}) });
}
module.exports = { makeEngine };
