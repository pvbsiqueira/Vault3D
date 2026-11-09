/**
 * Página Calculadora: formulário preenchido pelo usuário que devolve o custo da peça e o preço de venda.
 * A conta fica em cost-calculator.js; os carretéis vêm do Estoque.
 */
import { calculateCost, DEFAULT_RATES } from './cost-calculator.js';
import { getSpools, spoolLabel } from './filament-stock.js';
import { isEmptySpool, normalizeHex } from './filament-match.js';

const PREFS_KEY = 'vault3d_calculator_prefs';
const MANUAL = 'manual';
const DEFAULT_SPOOL_GRAMS = 1000;
const NO_VALUE = '—';
const OUTPUTS = ['filament', 'energy', 'wear', 'failure', 'cost', 'salePrice'];
const RATE_FIELDS = Object.keys(DEFAULT_RATES);

const PROBLEMS = {
  filament: 'Informe a quantidade de pelo menos um filamento.',
  'spool-price': 'Informe o preço e o peso do carretel.',
  time: 'Informe o tempo de impressão.',
  energy: 'Informe a potência e a tarifa de energia.'
};

const INFO_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 11v5"></path><path d="M12 8h.01"></path></svg>`;

let root = null;
let rowsEl = null;
let hintEl = null;

function money(v) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function grams(v) {
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g`;
}

function loadRates() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {};
  } catch {
    saved = {};
  }
  const rates = {};
  RATE_FIELDS.forEach((key) => {
    rates[key] = typeof saved[key] === 'string' ? saved[key] : String(DEFAULT_RATES[key]);
  });
  return rates;
}

function saveRates() {
  const rates = {};
  RATE_FIELDS.forEach((key) => { rates[key] = field(key).value; });
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(rates));
  } catch (err) {
    console.warn('[Calculadora] Não foi possível salvar os valores:', err);
  }
}

function field(name) {
  return root.querySelector(`[data-calc-field="${name}"]`);
}

function numberField(name, label, { unit, prefix, step = 1, value = '', span = false } = {}) {
  const input = `<input data-calc-field="${name}" type="number" min="0" step="${step}" value="${value}">`;
  const control = unit ? `<div class="fil-input-unit">${input}<i>${unit}</i></div>`
    : prefix ? `<div class="fil-input-unit is-prefix"><i>${prefix}</i>${input}</div>`
    : input;
  return `<label class="fil-field${span ? ' fil-span-2' : ''}"><span>${label}</span>${control}</label>`;
}

function resultLine(name, label) {
  return `<div class="calc-line"><span data-calc-label="${name}">${label}</span><b data-calc-out="${name}">${NO_VALUE}</b></div>`;
}

function buildPage() {
  const rates = loadRates();
  root.innerHTML = `
    <div class="calc-layout">
      <div class="calc-form">
        <section class="calc-card">
          <h3 class="calc-title">Filamentos</h3>
          <div class="calc-rows" data-calc-rows></div>
          <button type="button" class="fil-btn calc-add" data-calc-add>+ Adicionar filamento</button>
        </section>
        <section class="calc-card">
          <h3 class="calc-title">Energia</h3>
          <div class="calc-grid">
            ${numberField('hours', 'Horas de impressão')}
            ${numberField('minutes', 'Minutos')}
            ${numberField('watts', 'Potência média', { unit: 'W', value: rates.watts })}
            ${numberField('tariff', 'Tarifa por kWh', { prefix: 'R$', step: 0.01, value: rates.tariff })}
          </div>
        </section>
        <section class="calc-card">
          <h3 class="calc-title">Outros</h3>
          <div class="calc-grid">
            ${numberField('wearPct', 'Desgaste da impressora', { unit: '%', value: rates.wearPct })}
            ${numberField('failurePct', 'Falhas', { unit: '%', value: rates.failurePct })}
          </div>
          <div class="calc-info">
            ${INFO_ICON}
            <p>Estas porcentagens são taxas sobre o custo de filamentos e energia. Os valores são adicionados ao custo da peça.</p>
          </div>
        </section>
        <section class="calc-card">
          <h3 class="calc-title">Preço de venda</h3>
          <div class="calc-grid">
            ${numberField('profitPct', 'Lucro sobre o custo', { unit: '%', value: rates.profitPct, span: true })}
          </div>
        </section>
      </div>
      <aside class="calc-card calc-result">
        <h3 class="calc-title">Resultado</h3>
        <div class="calc-lines">
          ${resultLine('filament', 'Filamentos')}
          ${resultLine('energy', 'Energia')}
          ${resultLine('wear', 'Desgaste')}
          ${resultLine('failure', 'Falhas')}
        </div>
        <div class="calc-total">
          <span>Custo da peça</span>
          <b data-calc-out="cost">${NO_VALUE}</b>
        </div>
        <div class="calc-total is-sale">
          <span>Preço de venda</span>
          <b data-calc-out="salePrice">${NO_VALUE}</b>
        </div>
        <p class="calc-hint" data-calc-hint role="status"></p>
      </aside>
    </div>`;
  rowsEl = root.querySelector('[data-calc-rows]');
  hintEl = root.querySelector('[data-calc-hint]');
}

function sortedSpools() {
  return getSpools().sort((a, b) => (isEmptySpool(a) - isEmptySpool(b))
    || spoolLabel(a).localeCompare(spoolLabel(b), 'pt-BR'));
}

function fillSpoolOptions(select) {
  const current = select.value;
  const spools = sortedSpools();
  select.replaceChildren(
    ...spools.map(s => new Option(spoolLabel(s) || 'Carretel sem nome', s.id)),
    new Option('Digitar manualmente', MANUAL)
  );
  if (current && spools.some(s => s.id === current)) select.value = current;
  else if (!current && spools.length) select.value = spools[0].id;
  else select.value = MANUAL;
}

function rowParts(row) {
  return {
    select: row.querySelector('[data-calc-spool]'),
    qty: row.querySelector('[data-calc-qty]'),
    manual: row.querySelector('[data-calc-manual]'),
    price: row.querySelector('[data-calc-price]'),
    weight: row.querySelector('[data-calc-weight]'),
    note: row.querySelector('[data-calc-note]')
  };
}

function rowSpool(row) {
  const id = rowParts(row).select.value;
  return getSpools().find(s => s.id === id) || null;
}

/** Peso e preço só são digitados quando o Estoque não tem o preço desse carretel */
function syncManualFields(row) {
  const spool = rowSpool(row);
  rowParts(row).manual.hidden = !!(spool && spool.price != null);
}

function addRow() {
  const row = document.createElement('div');
  row.className = 'calc-row';
  row.innerHTML = `
    <label class="fil-field">
      <span>Carretel</span>
      <div class="calc-spool-select">
        <i class="fil-swatch calc-swatch" data-calc-swatch aria-hidden="true"></i>
        <select data-calc-spool></select>
      </div>
    </label>
    <label class="fil-field">
      <span>Quantidade</span>
      <div class="fil-input-unit"><input data-calc-qty type="number" min="0" step="0.1"><i>g</i></div>
    </label>
    <button type="button" class="fil-x calc-remove" data-calc-remove title="Remover filamento" aria-label="Remover filamento">&times;</button>
    <div class="calc-manual" data-calc-manual>
      <label class="fil-field">
        <span>Preço do carretel</span>
        <div class="fil-input-unit is-prefix"><i>R$</i><input data-calc-price type="number" min="0" step="0.01" placeholder="0,00"></div>
      </label>
      <label class="fil-field">
        <span>Peso do carretel</span>
        <div class="fil-input-unit"><input data-calc-weight type="number" min="1" step="1" value="${DEFAULT_SPOOL_GRAMS}"><i>g</i></div>
      </label>
    </div>
    <p class="calc-note" data-calc-note></p>`;
  rowsEl.appendChild(row);
  fillSpoolOptions(rowParts(row).select);
  applySpoolWeight(row);
  syncManualFields(row);
  return row;
}

function applySpoolWeight(row) {
  const spool = rowSpool(row);
  const parts = rowParts(row);
  parts.price.value = '';
  parts.weight.value = spool ? spool.totalG : DEFAULT_SPOOL_GRAMS;
}

/** Círculo com a cor do carretel escolhido; some em "Digitar manualmente" */
function updateRowSwatch(row) {
  const spool = rowSpool(row);
  const swatch = row.querySelector('[data-calc-swatch]');
  swatch.hidden = !spool;
  swatch.parentElement.classList.toggle('has-swatch', !!spool);
  if (spool) swatch.style.background = normalizeHex(spool.colorHex) || '#5b6878';
}

function updateRowNote(row) {
  const spool = rowSpool(row);
  const { note, qty } = rowParts(row);
  note.classList.remove('is-warn');
  if (!spool) { note.textContent = ''; return; }
  if (Number(qty.value) > spool.remainingG) {
    note.textContent = `Só restam ${grams(spool.remainingG)} neste carretel.`;
    note.classList.add('is-warn');
    return;
  }
  note.textContent = spool.price == null
    ? 'Este carretel não tem preço cadastrado.'
    : `${money(Number(spool.price))} por ${grams(spool.totalG)}, restam ${grams(spool.remainingG)}.`;
}

function readFilaments() {
  return Array.from(rowsEl.children).map((row) => {
    const spool = rowSpool(row);
    const parts = rowParts(row);
    const fromStock = spool && spool.price != null;
    return {
      grams: parts.qty.value,
      spoolPrice: fromStock ? spool.price : parts.price.value,
      spoolGrams: fromStock ? spool.totalG : parts.weight.value
    };
  });
}

function setOutput(name, text) {
  root.querySelector(`[data-calc-out="${name}"]`).textContent = text;
}

function update() {
  const rows = Array.from(rowsEl.children);
  rows.forEach((row) => {
    updateRowNote(row);
    updateRowSwatch(row);
  });
  rowsEl.classList.toggle('has-single-row', rows.length === 1);

  const result = calculateCost({
    filaments: readFilaments(),
    hours: field('hours').value,
    minutes: field('minutes').value,
    watts: field('watts').value,
    tariff: field('tariff').value,
    wearPct: field('wearPct').value,
    failurePct: field('failurePct').value,
    profitPct: field('profitPct').value
  });

  const filamentLabel = root.querySelector('[data-calc-label="filament"]');
  if (!result.ok) {
    OUTPUTS.forEach(name => setOutput(name, NO_VALUE));
    filamentLabel.textContent = 'Filamentos';
    hintEl.textContent = PROBLEMS[result.problem];
    return;
  }
  OUTPUTS.forEach(name => setOutput(name, money(result[name])));
  filamentLabel.textContent = `Filamentos (${grams(result.grams)})`;
  hintEl.textContent = '';
}

export function initCalculator({ container }) {
  root = container;
  if (!root) return;
  buildPage();
  addRow();

  root.addEventListener('input', (e) => {
    if (RATE_FIELDS.includes(e.target.dataset.calcField)) saveRates();
    update();
  });
  root.addEventListener('change', (e) => {
    if (!e.target.matches('[data-calc-spool]')) return;
    const row = e.target.closest('.calc-row');
    applySpoolWeight(row);
    syncManualFields(row);
    update();
  });
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-calc-add]')) {
      rowParts(addRow()).select.focus();
      update();
      return;
    }
    const remove = e.target.closest('[data-calc-remove]');
    if (remove) {
      remove.closest('.calc-row').remove();
      root.querySelector('[data-calc-add]').focus();
      update();
    }
  });
  update();
}

/** O Estoque pode ter mudado enquanto a página estava fechada; o que foi digitado continua */
export function showCalculator() {
  if (!root) return;
  Array.from(rowsEl.children).forEach((row) => {
    fillSpoolOptions(rowParts(row).select);
    syncManualFields(row);
  });
  update();
}
