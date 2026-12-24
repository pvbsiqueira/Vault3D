/**
 * Vault3D · Casca visual do painel
 * Apenas apresentação: mantém o título da página e a trilha de navegação
 * em sincronia com o item ativo da barra lateral, mostra os filtros de formato
 * junto com o Ordenar e adiciona o atalho Ctrl+K
 * para a busca. Não altera estado nem regras da biblioteca (isso fica no app.js).
 */
(function () {
  const title = document.getElementById('shellTitle');
  const crumb = document.getElementById('shellCrumb');
  const nav = document.querySelector('.sidebar-nav');
  const search = document.getElementById('searchInput');

  function syncTitle() {
    // Inclui itens fora da lista principal (ex.: Configurações, no rodapé da barra lateral)
    const active = document.querySelector('.sidebar-nav-item.active .nav-label');
    const label = active ? active.textContent.trim() : 'Todos os modelos';
    if (title && title.textContent !== label) title.textContent = label;
    if (crumb && crumb.textContent !== label) crumb.textContent = label;
  }

  if (nav) {
    new MutationObserver(syncTitle).observe(nav, { subtree: true, attributes: true, attributeFilter: ['class'] });
    ['navSettings', 'navFilaments', 'navCalculator', 'navProject'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) new MutationObserver(syncTitle).observe(btn, { attributes: true, attributeFilter: ['class'] });
    });
    syncTitle();
  }

  // Filtros de formato aparecem junto com o Ordenar (só quando há modelos carregados)
  const sortWrap = document.getElementById('sortControlWrap');
  const formatGroup = document.getElementById('formatFilterGroup');
  function syncFormatFilter() {
    if (sortWrap && formatGroup) formatGroup.hidden = sortWrap.style.display === 'none';
  }
  if (sortWrap && formatGroup) {
    new MutationObserver(syncFormatFilter).observe(sortWrap, { attributes: true, attributeFilter: ['style'] });
    syncFormatFilter();
  }

  // A faixa de resumo fica no bloco fixo do topo, mas só aparece junto com a galeria
  const gallery = document.getElementById('galleryContainer');
  const statsStrip = document.getElementById('sidebarStatsWidget');
  const pageSticky = document.getElementById('pageSticky');
  function syncStatsStrip() {
    if (!gallery || !statsStrip) return;
    const hasGallery = gallery.style.display !== 'none';
    statsStrip.hidden = !hasGallery;
    if (pageSticky) pageSticky.classList.toggle('has-gallery', hasGallery);
  }
  if (gallery && statsStrip) {
    new MutationObserver(syncStatsStrip).observe(gallery, { attributes: true, attributeFilter: ['style'] });
    syncStatsStrip();
  }

  // "Revisar" na faixa de resumo abre a seção Duplicados da barra lateral
  const btnReviewDup = document.getElementById('btnStatsReviewDuplicates');
  const navDup = document.getElementById('navDuplicates');
  if (btnReviewDup && navDup) btnReviewDup.addEventListener('click', () => navDup.click());

  // Link externo da barra lateral ("Grupo do WhatsApp") abre no navegador padrão
  document.querySelectorAll('.sidebar-nav-link[data-href]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.href) {
        window.open(btn.dataset.href, '_blank', 'noopener');
      }
    });
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && search) {
      e.preventDefault();
      search.focus();
      search.select();
    }
  });
})();
