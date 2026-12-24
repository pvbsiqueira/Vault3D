// Teste de fumaça: a página Projeto, do menu ao PIX (QR Code lido de volta e copia e cola).
// Os testes abaixo são passos de uma mesma sessão do app e rodam em ordem.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import { launchVault3D } from './vault3d-app.mjs';

const vault = await launchVault3D();
const { app, window } = vault;
after(() => vault.close());

const page = window.locator('#projectContainer');
const TEST_PIX = { key: '123e4567-e12b-12d1-a456-426655440000', name: 'Fulano de Tal', city: 'BRASILIA' };

test('O menu Projeto fica logo acima do Grupo do WhatsApp e abre a página', async () => {
  await vault.waitForLibrary();
  assert.equal(await window.locator('#navProject').evaluate(el => el.nextElementSibling.id), 'navWhatsappGroup');
  await window.locator('#navProject').click();
  await page.waitFor({ state: 'visible' });
  assert.match(await window.locator('#navProject').getAttribute('class'), /\bactive\b/);
  assert.equal(await window.locator('#shellTitle').textContent(), 'Projeto');
  assert.equal(await window.locator('#dropZone').isVisible(), false);
});

test('O Instagram abre no navegador padrão', async () => {
  await app.evaluate(({ shell }) => {
    globalThis.__opened = [];
    shell.openExternal = async url => { globalThis.__opened.push(url); };
  });
  await page.locator('[data-project-instagram]').click();
  await window.waitForTimeout(200);
  assert.deepEqual(await app.evaluate(() => globalThis.__opened), ['https://www.instagram.com/eustudio.3d/']);
});

test('Sem chave mostra o aviso; com chave, o QR Code tem o mesmo texto do copia e cola', async () => {
  // Chave de exemplo do manual do Banco Central: o teste não depende da chave real
  await window.evaluate(async pix => {
    const { initProjectPage } = await import('./project-page.js');
    const container = document.getElementById('projectContainer');
    const deps = {
      container,
      openExternal: () => {},
      copyText: text => window.electronAPI.copyToClipboard(text),
      notify: message => { window.__notice = message; }
    };
    initProjectPage({ ...deps, pix: { ...pix, key: '' } });
    window.__pending = !!container.querySelector('[data-project-pending]') && !container.querySelector('#projectPixCode');
    initProjectPage({ ...deps, pix });
  }, TEST_PIX);
  assert.equal(await window.evaluate(() => window.__pending), true);

  const { data, width, height } = await page.locator('.project-qr svg').evaluate(async svg => {
    const img = new Image();
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', 440);
    clone.setAttribute('height', 440);
    img.src = `data:image/svg+xml,${encodeURIComponent(clone.outerHTML)}`;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: 440, height: 440 });
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return { data: [...ctx.getImageData(0, 0, 440, 440).data], width: 440, height: 440 };
  });
  const read = jsQR(new Uint8ClampedArray(data), width, height);
  assert.ok(read, 'o QR Code não pôde ser lido');
  assert.equal(read.data, await page.locator('#projectPixCode').inputValue());
});

test('Copiar avisa que o código foi copiado', async () => {
  // Troca só a escrita: o teste não mexe na área de transferência de quem está usando o computador
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('copy-to-clipboard');
    ipcMain.handle('copy-to-clipboard', (event, text) => { globalThis.__copied = text; return true; });
  });
  await page.locator('[data-project-copy]').click();
  await window.waitForFunction(() => window.__notice);
  assert.match(await window.evaluate(() => window.__notice), /copiado/);
  assert.equal(await app.evaluate(() => globalThis.__copied), await page.locator('#projectPixCode').inputValue());
  if (process.env.SHOT) await window.screenshot({ path: process.env.SHOT });
});

test('Voltar para a Biblioteca esconde a página', async () => {
  await window.locator('#navAllModels').click();
  await page.waitFor({ state: 'hidden' });
  assert.equal(await window.locator('#shellTitle').textContent(), 'Todos os modelos');
});

test('Nenhum erro no console na página Projeto', () => {
  assert.deepEqual(vault.consoleErrors, []);
});
