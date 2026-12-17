'use strict';
// Demo adapter: makes up believable activity so you can try the board without any real agent.
// options: { seed, scale }  scale > 1 speeds things up. Fully deterministic for a given time and seed.
// The logic lives in public/demo-core.js so the browser-only demo (GitHub Pages) runs exactly the same code.
const { demoState } = require('../public/demo-core.js');

module.exports = {
  id: 'demo',
  description: 'Simulated agent for trying the board',
  demoState,
  async poll(agent, ctx) { return demoState(agent.id, ctx.now, agent.options); },
};
