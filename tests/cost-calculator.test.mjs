import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateCost } from '../cost-calculator.js';

const base = {
  filaments: [{ grams: 100, spoolPrice: 120, spoolGrams: 1000 }],
  hours: 2,
  minutes: 0,
  watts: 150,
  tariff: 0.9,
  wearPct: 5,
  failurePct: 10,
  profitPct: 100
};

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('Soma filamento, energia e as taxas, e aplica o lucro sobre o custo', () => {
  const r = calculateCost(base);
  assert.equal(r.ok, true);
  near(r.filament, 12);
  near(r.energy, 0.27);
  near(r.wear, 0.6135);
  near(r.failure, 1.227);
  near(r.cost, 14.1105);
  near(r.salePrice, 28.221);
});

test('Desgaste e falhas incidem só sobre filamentos e energia, um não incide sobre o outro', () => {
  const r = calculateCost({ ...base, wearPct: 50, failurePct: 50 });
  near(r.wear, r.failure);
  near(r.cost, (r.filament + r.energy) * 2);
});

test('Vários filamentos somam cada um pelo preço do seu carretel', () => {
  const r = calculateCost({
    ...base,
    filaments: [
      { grams: 280, spoolPrice: 120, spoolGrams: 1000 },
      { grams: 58.3, spoolPrice: 99, spoolGrams: 1000 },
      { grams: 10, spoolPrice: 200, spoolGrams: 500 }
    ]
  });
  near(r.grams, 348.3);
  near(r.filament, 33.6 + 5.7717 + 4);
});

test('Minutos entram como fração da hora', () => {
  const r = calculateCost({ ...base, hours: 16, minutes: 30 });
  near(r.energy, 16.5 * 0.15 * 0.9);
});

test('Campos como vêm da tela: texto e linhas sem quantidade', () => {
  const r = calculateCost({
    ...base,
    hours: '2',
    minutes: '',
    watts: '150',
    filaments: [{ grams: '100', spoolPrice: '120', spoolGrams: '1000' }, { grams: '', spoolPrice: '', spoolGrams: '1000' }]
  });
  assert.equal(r.ok, true);
  near(r.filament, 12);
});

test('Taxas em branco valem zero', () => {
  const r = calculateCost({ ...base, wearPct: '', failurePct: '', profitPct: '' });
  near(r.cost, 12.27);
  near(r.salePrice, 12.27);
});

test('Carretel de graça conta, preço em branco não', () => {
  assert.equal(calculateCost({ ...base, filaments: [{ grams: 100, spoolPrice: 0, spoolGrams: 1000 }] }).ok, true);
  assert.deepEqual(calculateCost({ ...base, filaments: [{ grams: 100, spoolPrice: '', spoolGrams: 1000 }] }), { ok: false, problem: 'spool-price' });
  assert.deepEqual(calculateCost({ ...base, filaments: [{ grams: 100, spoolPrice: 120, spoolGrams: 0 }] }), { ok: false, problem: 'spool-price' });
});

test('Avisa o que falta preencher', () => {
  assert.deepEqual(calculateCost({ ...base, filaments: [] }), { ok: false, problem: 'filament' });
  assert.deepEqual(calculateCost({ ...base, hours: '', minutes: '' }), { ok: false, problem: 'time' });
  assert.deepEqual(calculateCost({ ...base, watts: '' }), { ok: false, problem: 'energy' });
  assert.deepEqual(calculateCost({ ...base, tariff: '' }), { ok: false, problem: 'energy' });
});

test('Valor negativo não entra na conta', () => {
  assert.deepEqual(calculateCost({ ...base, hours: -3 }), { ok: false, problem: 'time' });
  assert.deepEqual(calculateCost({ ...base, filaments: [{ grams: -10, spoolPrice: 120, spoolGrams: 1000 }] }), { ok: false, problem: 'filament' });
});
