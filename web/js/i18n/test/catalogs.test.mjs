// Every string key must exist in English and Swedish, with the same
// {placeholders}.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';

const dir = new URL('../', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'index.js');

const vars = (v) => JSON.stringify(v).match(/\{\w+\}/g)?.sort() ?? [];

for (const f of files) {
  test(`catalog ${f} is complete`, async () => {
    const cat = (await import(new URL(f, dir))).default;
    assert.ok(cat.en && cat.sv, 'has en and sv');
    for (const [a, b] of [['en', 'sv'], ['sv', 'en']]) {
      for (const k of Object.keys(cat[a])) assert.ok(k in cat[b], `${f}: "${k}" missing in ${b}`);
    }
    for (const k of Object.keys(cat.en)) {
      assert.deepEqual(vars(cat.sv[k]), vars(cat.en[k]), `${f}: placeholders of "${k}" differ`);
    }
  });
}
