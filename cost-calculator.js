/**
 * Conta da página Calculadora, sem depender da tela.
 * Desgaste e falhas são taxas sobre filamentos + energia; o lucro é sobre o custo da peça.
 */

/** Valores iniciais dos campos que costumam ser iguais de uma peça para outra */
export const DEFAULT_RATES = { watts: 150, tariff: 0.9, wearPct: 5, failurePct: 10, profitPct: 100 };

/** Número digitado, ou null quando o campo está vazio ou não vale */
function amount(value) {
  if (value === '' || value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Retorna { ok: true, grams, filament, energy, wear, failure, cost, salePrice }
 * ou { ok: false, problem } dizendo o que falta preencher.
 * Só contam os filamentos com quantidade; taxas em branco valem 0.
 */
export function calculateCost({ filaments = [], hours, minutes, watts, tariff, wearPct, failurePct, profitPct }) {
  let grams = 0;
  let filament = 0;
  for (const item of filaments) {
    const qty = amount(item.grams);
    if (!qty) continue;
    const price = amount(item.spoolPrice);
    const spoolGrams = amount(item.spoolGrams);
    if (price == null || !spoolGrams) return { ok: false, problem: 'spool-price' };
    grams += qty;
    filament += qty * price / spoolGrams;
  }
  if (grams <= 0) return { ok: false, problem: 'filament' };

  const printHours = (amount(hours) || 0) + (amount(minutes) || 0) / 60;
  if (printHours <= 0) return { ok: false, problem: 'time' };

  const power = amount(watts);
  const rate = amount(tariff);
  if (power == null || rate == null) return { ok: false, problem: 'energy' };

  const energy = printHours * (power / 1000) * rate;
  const base = filament + energy;
  const wear = base * (amount(wearPct) || 0) / 100;
  const failure = base * (amount(failurePct) || 0) / 100;
  const cost = base + wear + failure;
  const salePrice = cost * (1 + (amount(profitPct) || 0) / 100);
  return { ok: true, grams, filament, energy, wear, failure, cost, salePrice };
}
