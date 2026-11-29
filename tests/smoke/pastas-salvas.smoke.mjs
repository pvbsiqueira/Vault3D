// Teste de fumaça: Pastas conectadas e favoritos continuam lá depois de fechar e abrir o app.
// Recarregar a janela faz o papel de reabrir: o estado em memória some e a Biblioteca é restaurada.
// Os testes abaixo são passos de uma mesma sessão do app e rodam em ordem.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchVault3D, SAMPLE_FOLDER, SAMPLE_MODELS } from './vault3d-app.mjs';

// Pastas fora de Downloads, Área de Trabalho etc.: o app só as acha pelo caminho salvo
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'vault3d-pastas-'));
const copyOfSample = name => {
  const dir = path.join(base, name);
  fs.cpSync(SAMPLE_FOLDER, dir, { recursive: true });
  return dir;
};
const TOTAL = SAMPLE_MODELS.length;
const FAVORITE = 'cubo_calibracao_20mm.stl';

const vault = await launchVault3D();
const { window, consoleErrors } = vault;
after(async () => {
  await vault.close();
  fs.rmSync(base, { recursive: true, force: true });
});

const sidebarFolder = name => window.locator('#sidebarFoldersList .sidebar-folder-item:not(.is-subfolder)').filter({
  has: window.locator('.sidebar-folder-name', { hasText: name })
});
const missingFolders = window.locator('#sidebarFoldersList .sidebar-folder-item.is-missing');

async function waitForCount(selector, expected) {
  await window.waitForFunction(
    ([sel, value]) => document.querySelector(sel)?.textContent.trim() === value,
    [selector, String(expected)]
  );
}

async function reopen() {
  await window.reload();
  await window.waitForLoadState('load');
  await vault.waitForLibrary();
}

async function dropOnWindow(...paths) {
  const cdp = await window.context().newCDPSession(window);
  const data = { items: [], files: paths, dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) {
    await cdp.send('Input.dispatchDragEvent', { type, x: 600, y: 400, data });
  }
  await cdp.detach();
}

test('Pasta arrastada para a janela entra na Biblioteca com o caminho dela', async () => {
  await window.waitForLoadState('load');
  await vault.waitForLibrary();
  await dropOnWindow(copyOfSample('arrastada'));
  await waitForCount('#sidebarAllCountBadge', TOTAL);

  await window.locator('#modelsGrid .model-card')
    .filter({ has: window.locator(`.card-title[data-fullname="${FAVORITE}"]`) })
    .locator('.btn-favorite').click();
  await waitForCount('#favoritesCountBadge', 1);
});

test('Depois de reabrir, a pasta arrastada e o favorito continuam lá', async () => {
  await reopen();
  await waitForCount('#sidebarAllCountBadge', TOTAL);
  await waitForCount('#sidebarFavoritesCountBadge', 1);
  assert.equal(await sidebarFolder('arrastada').count(), 1);
  assert.equal(await missingFolders.count(), 0);
});

test('Pasta que saiu do lugar aparece como não encontrada, sem sumir', async () => {
  fs.renameSync(path.join(base, 'arrastada'), path.join(base, 'renomeada'));
  await reopen();
  await missingFolders.first().waitFor({ state: 'visible' });
  assert.equal(await missingFolders.count(), 1);
  assert.match(await missingFolders.first().textContent(), /arrastada[\s\S]*Não encontrada/);
});

test('Localizar a pasta renomeada traz os Modelos e o favorito de volta', async () => {
  await vault.app.evaluate(({ dialog }, chosen) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [chosen] });
  }, path.join(base, 'renomeada'));
  await window.locator('.btn-locate-folder').click();
  await waitForCount('#sidebarAllCountBadge', TOTAL);
  await waitForCount('#favoritesCountBadge', 1);
  assert.equal(await missingFolders.count(), 0);

  await reopen();
  await waitForCount('#sidebarFavoritesCountBadge', 1);
  assert.equal(await sidebarFolder('renomeada').count(), 1);
});

test('Pasta indisponível volta sozinha quando o caminho volta', async () => {
  const folder = path.join(base, 'renomeada');
  fs.renameSync(folder, folder + '-fora');
  await reopen();
  await missingFolders.first().waitFor({ state: 'visible' });

  fs.renameSync(folder + '-fora', folder);
  await window.keyboard.press('F5');
  await waitForCount('#sidebarAllCountBadge', TOTAL);
  await missingFolders.first().waitFor({ state: 'detached' });
});

test('Pasta não encontrada pode ser removida e não volta mais', async () => {
  fs.rmSync(path.join(base, 'renomeada'), { recursive: true, force: true });
  await reopen();
  await missingFolders.first().locator('.btn-remove-sidebar-folder').click();
  await missingFolders.first().waitFor({ state: 'detached' });
  await reopen();
  await window.locator('#sidebarFoldersEmpty').waitFor({ state: 'visible' });
});

test('Arrastar um arquivo solto não conecta nada e avisa', async () => {
  await dropOnWindow(path.join(SAMPLE_FOLDER, FAVORITE));
  await window.getByText('Arraste a pasta inteira').waitFor({ state: 'visible' });
  assert.equal((await window.locator('#sidebarAllCountBadge').textContent()).trim(), '0');
});

test('Nenhum erro no console', () => {
  assert.deepEqual(consoleErrors, []);
});
