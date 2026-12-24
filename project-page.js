/**
 * Página Projeto: conta quem faz o Vault3D, leva ao Instagram e recebe apoio por PIX.
 * O QR Code é desenhado aqui mesmo, sem internet, com o mesmo texto do copia e cola.
 */
import qrcode from './vendor/qrcode.js';
import { buildPixCode } from './pix-code.js';

/**
 * Dados de quem recebe o PIX. A chave aparece para todo mundo que abrir a página.
 * Formatos: e-mail, celular (+5511999999999), CPF/CNPJ (só números) ou chave aleatória.
 */
export const PIX = { key: 'dd33cfb0-c056-405b-9c2a-41060f1ee57c', name: 'Paulo Siqueira', city: 'BRASIL' };

const INSTAGRAM_URL = 'https://www.instagram.com/eustudio.3d/';
const QR_MARGIN = 4;

const INSTAGRAM_ICON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"></rect><circle cx="12" cy="12" r="4"></circle><path d="M17 7h.01"></path></svg>`;
const EXTERNAL_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"></path></svg>`;

function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  let path = '';
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) path += `M${col + QR_MARGIN} ${row + QR_MARGIN}h1v1h-1z`;
    }
  }
  const size = count + QR_MARGIN * 2;
  return `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR Code do PIX"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="#000" d="${path}"/></svg>`;
}

export function initProjectPage({ container, openExternal, copyText, notify, pix = PIX }) {
  if (!container) return;
  const code = buildPixCode(pix);

  container.innerHTML = `
    <div class="project-layout">
      <section class="project-card">
        <h2 class="project-title">Feito por uma pessoa só</h2>
        <p>O Vault3D nasceu de uma necessidade minha, depois de comprar minha primeira impressora 3D e ter que lidar com uma enxurrada de arquivos!</p>
        <p>Hoje ele é mantido pela famosa Euquipe, ou seja, eu pra tudo, haha! Pra ser sincero, tenho uma ajuda enorme do meu mano Claude! Mas somos só nós 2 mesmo.</p>
        <p>Espero que o projeto te ajude e facilite o seu dia a dia! Grande abraço!</p>
        <p>Qualquer coisa, chama no Insta:</p>
        <button class="project-instagram" type="button" data-project-instagram title="Abrir o Instagram (abre no navegador)">
          ${INSTAGRAM_ICON}<span>@eustudio.3d</span>${EXTERNAL_ICON}
        </button>
      </section>

      <section class="project-card project-pix">
        <h2 class="project-title">Me ajude a manter o projeto com um cafezinho ☕</h2>
        ${code ? `
          <p>Quem puder, dá uma moral aí :)</p>
          <div class="project-qr">${qrSvg(code)}</div>
          <label class="project-code-label" for="projectPixCode">PIX copia e cola</label>
          <div class="project-code">
            <input id="projectPixCode" type="text" readonly spellcheck="false">
            <button class="btn btn-primary" type="button" data-project-copy>Copiar</button>
          </div>
        ` : `
          <div class="project-qr is-pending" data-project-pending>O QR Code do PIX vai aparecer aqui</div>
        `}
      </section>
    </div>`;

  container.querySelector('[data-project-instagram]').addEventListener('click', () => openExternal(INSTAGRAM_URL));
  if (!code) return;

  const input = container.querySelector('#projectPixCode');
  input.value = code;
  input.addEventListener('focus', () => input.select());
  container.querySelector('[data-project-copy]').addEventListener('click', async () => {
    if (await copyText(code)) {
      notify('Código PIX copiado. Cole no app do seu banco.', 'success');
    } else {
      input.focus();
      notify('Não deu para copiar. Selecione o código e use Ctrl+C.', 'error');
    }
  });
}
