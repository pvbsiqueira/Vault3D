/**
 * Novidades de cada versão, mostradas na janela "Novidades" depois de uma atualização.
 * A primeira entrada é sempre a versão deste instalador. De 3 a 5 itens curtos por versão.
 * icon: spool | palette | tag | gift | shield | offline | star | rename | layers | filter | settings | vector
 * action (opcional): 'filaments', 'settings' ou 'project' mostra um botão que leva até a tela
 */
export const CHANGELOG = [
  {
    version: '1.9.0',
    date: '2026-12-24',
    title: 'Conheça quem faz o Vault3D',
    items: [
      { icon: 'star', title: 'Nova página Projeto', text: 'No fim da barra lateral, acima do Grupo do WhatsApp: de onde veio o Vault3D e quem cuida dele.', action: 'project' },
      { icon: 'tag', title: 'Fale comigo no Instagram', text: 'Dúvida, ideia ou problema? O botão da página abre o @eustudio.3d.' },
      { icon: 'gift', title: 'Apoie com um cafezinho', text: 'Quem puder ajudar encontra um QR Code e um PIX copia e cola, com o valor que quiser. O app continua o mesmo para todo mundo.' }
    ]
  },
  {
    version: '1.8.0',
    date: '2026-12-23',
    title: 'Seus modelos com as cores originais',
    items: [
      { icon: 'palette', title: '3D nas cores originais', text: 'O 3MF agora aparece em 3D com as cores dos filamentos e a pintura feita no fatiador. STL e 3MF sem cores continuam no azul do app.' },
      { icon: 'spool', title: 'Lista de filamentos completa', text: 'Ao abrir um 3MF pintado, a lista Filamentos mostra todas as cores usadas, e não só a cor principal da peça.' },
      { icon: 'layers', title: 'Cores de cada mesa', text: 'As bolinhas de cor da mesa e o selo Multicor também passam a contar as cores pintadas.' }
    ]
  },
  {
    version: '1.7.1',
    date: '2026-11-29',
    title: 'Suas pastas não somem mais',
    items: [
      { icon: 'shield', title: 'Pasta arrastada fica salva', text: 'A pasta arrastada para a janela agora volta ao abrir o app, igual à escolhida no botão Adicionar pasta.' },
      { icon: 'star', title: 'Pasta não encontrada', text: 'Se uma pasta mudou de lugar, foi renomeada ou está num HD externo desligado, ela fica na barra lateral com Localizar e Remover. Ao localizar, os favoritos voltam.' },
      { icon: 'filter', title: 'Topo fixo', text: 'Título, filtros, Ordenar e o resumo da coleção ficam no topo enquanto você rola a Biblioteca.' }
    ]
  },
  {
    version: '1.7.0',
    date: '2026-11-29',
    title: 'Calculadora de custo e preço',
    items: [
      { icon: 'tag', title: 'Calculadora', text: 'Nova página na barra lateral, abaixo de Filamentos. Informe filamentos, energia, desgaste, falhas e lucro e veja o custo da peça e o preço de venda na hora.' },
      { icon: 'spool', title: 'Direto do Estoque', text: 'Escolha o carretel do seu Estoque (com a cor ao lado do nome) ou digite o filamento à mão.' },
      { icon: 'filter', title: 'Carretel novo mais limpo', text: 'Ao cadastrar um carretel, o campo Marca não vem mais preenchido com a do último, e as sugestões mostram todas as marcas.' }
    ]
  },
  {
    version: '1.6.0',
    date: '2026-11-04',
    title: 'Arquivos SVG na Biblioteca',
    items: [
      { icon: 'vector', title: 'SVG na Biblioteca', text: 'Os arquivos .SVG das suas pastas ganham card, filtro próprio, visualização com zoom e medidas em mm. O botão do fatiador só mostra os fatiadores que abrem SVG.' },
      { icon: 'layers', title: 'Projetos removidos', text: 'A função de juntar vários arquivos em um Projeto saiu do app, porque quase ninguém usava.' },
      { icon: 'shield', title: 'Seus arquivos continuam lá', text: 'Nenhum arquivo foi movido nem apagado. Os que estavam em um Projeto voltam a aparecer soltos na Biblioteca.' },
      { icon: 'filter', title: 'Filtro STL e 3MF corrigido', text: 'Ao filtrar por um formato que não está nas suas pastas, os botões Todos, STL e 3MF sumiam. Agora continuam lá para você trocar de filtro.' }
    ]
  },
  {
    version: '1.5.0',
    date: '2026-10-23',
    title: 'Estoque de filamentos',
    items: [
      { icon: 'spool', title: 'Página Filamentos', text: 'Cadastre seus carretéis com marca, material, cor e quanto resta em cada um.', action: 'filaments' },
      { icon: 'palette', title: 'Tem essa cor?', text: 'Ao abrir um 3MF, cada filamento mostra se você tem o material e a cor: Tem, Sem a cor ou Sem PETG, por exemplo.' },
      { icon: 'tag', title: 'Mais de 100 marcas', text: 'Nacionais e importadas. Se a sua não estiver na lista, é só digitar que ela fica salva.' },
      { icon: 'gift', title: 'Novidades', text: 'Este quadro aparece depois de cada atualização. Para ver de novo, clique no presente ao lado de Cards.' }
    ]
  },
  {
    version: '1.4.1',
    date: '2026-10-23',
    title: 'Mais seguro e mais rápido',
    items: [
      { icon: 'shield', title: 'Mais seguro', text: 'O app só abre arquivos STL e 3MF das pastas que você conectou.' },
      { icon: 'offline', title: 'Funciona sem internet', text: 'Visualizador e miniaturas não dependem mais de internet (só o login precisa).' },
      { icon: 'star', title: 'Favoritos fiéis', text: 'Continuam marcados mesmo depois de renomear ou mover o arquivo.' },
      { icon: 'rename', title: 'Renomear sem conflito', text: 'Agora dá para usar o mesmo nome de um arquivo que está em outra pasta.' }
    ]
  },
  {
    version: '1.4.0',
    date: '2026-10-19',
    title: 'Escolha o fatiador',
    items: [
      { icon: 'layers', title: 'Abrir com outro fatiador', text: 'A setinha ao lado de Abrir no Fatiador mostra os fatiadores instalados no seu PC.' },
      { icon: 'star', title: 'Cada arquivo lembra', text: 'O card mostra o último fatiador usado naquele arquivo.' },
      { icon: 'settings', title: 'Página Configurações', text: 'Escolha o fatiador padrão ou adicione outro.', action: 'settings' }
    ]
  }
];
