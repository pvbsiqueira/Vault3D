// Teste de fumaça: a página Calculadora, do menu ao resultado, com e sem carretéis no Estoque.
// Os testes abaixo são passos de uma mesma sessão do app e rodam em ordem.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { launchVault3D } from './vault3d-app.mjs';

const vault = await launchVault3D();
const { window } = vault;
after(() => vault.close());

const page = window.locator('#calculatorContainer');
const rows = page.locator('.calc-row');
const field = name => page.locator(`[data-calc-field="${name}"]`);
const output = async name => (await page.locator(`[data-calc-out="${name}"]`).textContent()).replace(/\s/g, ' ');
const hint = () => page.locator('[data-calc-hint]').textContent();

const STOCK = {
  customBrands: [],
  spools: [
    { id: 'a', brand: 'Marca', material: 'PLA', line: '', colorName: 'Preto', colorHex: '#000000', totalG: 1000, remainingG: 640, price: 120 },
    { id: 'b', brand: 'Marca', material: 'PLA', line: '', colorName: 'Cinza', colorHex: '#888888', totalG: 1000, remainingG: 410, price: 99 },
    { id: 'c', brand: 'Marca', material: 'PETG', line: '', colorName: 'Branco', colorHex: '#ffffff', totalG: 750, remainingG: 750, price: null }
  ]
};

test('O menu Calculadora fica logo abaixo de Filamentos e abre a página', async () => {
  await vault.waitForLibrary();
  const next = await window.locator('#navFilaments').evaluate(el => el.nextElementSibling && el.nextElementSibling.id);
  assert.equal(next, 'navCalculator');
  await window.locator('#navCalculator').click();
  await page.waitFor({ state: 'visible' });
  assert.match(await window.locator('#navCalculator').getAttribute('class'), /\bactive\b/);
  assert.equal(await window.locator('#shellTitle').textContent(), 'Calculadora');
  assert.equal(await window.locator('#galleryContainer').isVisible(), false);
});

test('As seções aparecem na ordem combinada e a caixa de informação fica em Outros', async () => {
  assert.deepEqual(await page.locator('.calc-form .calc-title').allTextContents(), ['Filamentos', 'Energia', 'Outros', 'Preço de venda']);
  const info = await page.locator('.calc-card', { hasText: 'Outros' }).locator('.calc-info').textContent();
  assert.match(info, /Os valores são adicionados ao custo da peça\./);
});

test('Sem carretéis, começa pedindo o que falta e calcula com valores digitados', async () => {
  assert.equal(await hint(), 'Informe a quantidade de pelo menos um filamento.');
  assert.equal(await output('cost'), '—');
  await rows.first().locator('[data-calc-qty]').fill('100');
  assert.equal(await hint(), 'Informe o preço e o peso do carretel.');
  await rows.first().locator('[data-calc-price]').fill('120');
  assert.equal(await hint(), 'Informe o tempo de impressão.');
  await field('hours').fill('2');
  assert.equal(await hint(), '');
  assert.equal(await output('filament'), 'R$ 12,00');
  assert.equal(await output('energy'), 'R$ 0,27');
  assert.equal(await output('wear'), 'R$ 0,61');
  assert.equal(await output('failure'), 'R$ 1,23');
  assert.equal(await output('cost'), 'R$ 14,11');
  assert.equal(await output('salePrice'), 'R$ 28,22');
});

test('As taxas ficam salvas ao reabrir o app', async () => {
  await field('tariff').fill('1.1');
  await field('profitPct').fill('50');
  await window.evaluate(stock => localStorage.setItem('vault3d_filament_stock', JSON.stringify(stock)), STOCK);
  await window.reload();
  await vault.waitForLibrary();
  await window.locator('#navCalculator').click();
  await page.waitFor({ state: 'visible' });
  assert.equal(await field('tariff').inputValue(), '1.1');
  assert.equal(await field('profitPct').inputValue(), '50');
  await field('tariff').fill('0.9');
  await field('profitPct').fill('100');
});

test('Vários carretéis do Estoque somam cada um com o seu preço', async () => {
  await field('hours').fill('16');
  await field('minutes').fill('51');
  await rows.first().locator('[data-calc-spool]').selectOption('a');
  await rows.first().locator('[data-calc-qty]').fill('280');
  assert.equal(await rows.first().locator('[data-calc-manual]').isVisible(), false);
  await page.locator('[data-calc-add]').click();
  await rows.nth(1).locator('[data-calc-spool]').selectOption('b');
  await rows.nth(1).locator('[data-calc-qty]').fill('58.3');
  assert.equal(await output('filament'), 'R$ 39,37');
  assert.match(await page.locator('[data-calc-label="filament"]').textContent(), /338,3/);
  assert.equal(await output('cost'), 'R$ 47,89');
  assert.equal(await output('salePrice'), 'R$ 95,79');
});

test('Avisa quando a quantidade passa do que resta no carretel', async () => {
  await rows.first().locator('[data-calc-qty]').fill('700');
  const note = rows.first().locator('[data-calc-note]');
  assert.match(await note.textContent(), /Só restam 640 g/);
  assert.match(await note.getAttribute('class'), /\bis-warn\b/);
  await rows.first().locator('[data-calc-qty]').fill('280');
  assert.doesNotMatch(await note.getAttribute('class'), /\bis-warn\b/);
});

test('Carretel sem preço pede o preço e já traz o peso cadastrado', async () => {
  await rows.nth(1).locator('[data-calc-spool]').selectOption('c');
  assert.equal(await rows.nth(1).locator('[data-calc-manual]').isVisible(), true);
  assert.equal(await rows.nth(1).locator('[data-calc-weight]').inputValue(), '750');
  assert.equal(await hint(), 'Informe o preço e o peso do carretel.');
  await rows.nth(1).locator('[data-calc-price]').fill('150');
  assert.equal(await hint(), '');
});

test('Remove um filamento e mantém pelo menos uma linha', async () => {
  await rows.nth(1).locator('[data-calc-remove]').click();
  assert.equal(await rows.count(), 1);
  assert.equal(await rows.first().locator('[data-calc-remove]').isVisible(), false);
});

test('O carretel do Estoque mostra um círculo com a sua cor', async () => {
  const select = rows.first().locator('[data-calc-spool]');
  const swatch = rows.first().locator('[data-calc-swatch]');
  const color = () => swatch.evaluate(el => getComputedStyle(el).backgroundColor);
  await select.selectOption('a');
  assert.equal(await swatch.isVisible(), true);
  assert.equal(await color(), 'rgb(0, 0, 0)');
  await select.selectOption('b');
  assert.equal(await color(), 'rgb(136, 136, 136)');
  await select.selectOption('manual');
  assert.equal(await swatch.isVisible(), false);
  await select.selectOption('a');
});

test('Clicar no círculo abre o seletor do carretel, ele não fica na frente', async () => {
  const box = await rows.first().locator('[data-calc-swatch]').boundingBox();
  const tag = await window.evaluate(([x, y]) => document.elementFromPoint(x, y).tagName, [box.x + box.width / 2, box.y + box.height / 2]);
  assert.equal(tag, 'SELECT');
});

test('Carretel novo começa sem marca preenchida, mesmo já havendo outros no Estoque', async () => {
  await window.locator('#navFilaments').click();
  await window.locator('#filamentsContainer [data-fil-add]').first().click();
  const brand = window.locator('.fil-dialog input[name="brand"]');
  await brand.waitFor({ state: 'visible' });
  assert.equal(await brand.inputValue(), '');
  await window.locator('.fil-dialog .btn-cancel-logout').click();
  await window.locator('#navCalculator').click();
  await page.waitFor({ state: 'visible' });
});

test('O que foi digitado continua ao trocar de página', async () => {
  await window.locator('#navAllModels').click();
  await page.waitFor({ state: 'hidden' });
  assert.equal(await window.locator('#shellTitle').textContent(), 'Todos os modelos');
  await window.locator('#navCalculator').click();
  await page.waitFor({ state: 'visible' });
  assert.equal(await rows.first().locator('[data-calc-qty]').inputValue(), '280');
  assert.equal(await field('hours').inputValue(), '16');
});

test('Nenhum erro no console na Calculadora', () => {
  assert.deepEqual(vault.consoleErrors, []);
});
