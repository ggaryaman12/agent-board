'use strict';
// Kiro CLI: looks at the operating-system process list. While any kiro-cli process burns CPU it is "working".
// Kiro CLI does not expose its usage limits locally, so none are reported.
const { run } = require('./util');

const DEFAULT_CPU_THRESHOLD = 4;   // percent, summed over all kiro-cli processes

// Sum the CPU of processes whose command line mentions kiro-cli. Input: output of `ps -axo pcpu=,args=`.
function kiroCpu(psOutput, pattern = /kiro-cli/i) {
  let total = 0, count = 0;
  for (const line of psOutput.split('\n')) {
    const m = /^\s*([\d.]+)\s+(.*)$/.exec(line);
    if (m && pattern.test(m[2])) { total += parseFloat(m[1]); count++; }
  }
  return { cpu: total, count };
}

module.exports = {
  id: 'kiro-cli',
  description: 'Detects a busy kiro-cli process',
  kiroCpu,
  // options: { cpuThreshold, processPattern }
  async poll(agent, ctx) {
    const o = agent.options || {};
    let pattern; try { pattern = o.processPattern ? new RegExp(o.processPattern, 'i') : undefined; } catch (e) { pattern = undefined; }
    const out = await (ctx.exec || run)('ps', ['-axo', 'pcpu=,args=']);
    const { cpu, count } = kiroCpu(out, pattern);
    const busy = count > 0 && cpu >= (Number(o.cpuThreshold) || DEFAULT_CPU_THRESHOLD);
    return { state: busy ? 'working' : 'idle', task: busy ? 'working in the terminal' : '' };
  },
};
