// Checks the data and logic behind the project demos: run with `node scripts/test_demos.cjs`.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { module: { exports: {} }, document: { querySelectorAll: () => [] }, window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'demos.js'), 'utf8'), ctx);

// The RF cases: traces are complete, and the model's call matches the lab label except in the case shown as a miss.
const rf = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'rf-cases.json'), 'utf8'));
const { rfRank, fabSearch } = ctx.module.exports;
for (const c of rf.cases) {
    assert.ok(c.scores.length === 7 && c.evmSymbol.length === 14, c.name);
    assert.ok([...c.spectrum, ...c.evmSymbol, ...c.evmTone, ...c.points.flat()].every(Number.isFinite), c.name);
    const { found, causes } = rfRank(c.scores, rf.thresholds);
    const right = found.map((f) => rf.faults[f.i]).sort().join() === [...c.injected].sort().join();
    assert.strictEqual(right, c.name !== 'A miss', c.name);
    assert.ok(causes.length >= 2 && causes.every((x, i) => !i || causes[i - 1].score >= x.score), `${c.name}: causes ranked`);
}

// FabFlix autocomplete: every typed word starts a word in the title, in any order, 10 results at most.
assert.strictEqual(fabSearch('star wa').join(), 'Star Wars');
assert.strictEqual(fabSearch('king THE').join(), 'The Lion King');
assert.strictEqual(fabSearch('tar').length, 0);
assert.strictEqual(fabSearch('  ').length, 0);
assert.strictEqual(fabSearch('the').length, 10);

console.log('Demo checks passed.');
