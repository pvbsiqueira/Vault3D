# Vault3D

Aplicativo para quem tem impressora 3D organizar e visualizar seus arquivos de impressão (STL, 3MF e SVG) direto do computador, sem abrir o fatiador.

## Language

### Biblioteca

**Biblioteca**:
O conjunto de todos os Modelos encontrados nas Pastas conectadas do usuário.
_Avoid_: Galeria, acervo

**Pasta conectada**:
Uma pasta do computador do usuário que o app lê para montar a Biblioteca. Os arquivos nunca saem do computador.
_Avoid_: Diretório, pasta monitorada

**Pasta não encontrada**:
Uma Pasta conectada que o app não acha no disco (renomeada, movida, HD externo ou nuvem indisponível). Continua na barra lateral para o usuário localizar ou remover, e os favoritos dela ficam guardados.
_Avoid_: Pasta perdida, pasta desconectada

**Modelo**:
Um arquivo STL, 3MF ou SVG que aparece como um card na biblioteca do usuário. Um SVG é um desenho 2D: o app mostra o desenho e suas medidas, e a altura da peça é decidida no fatiador.
_Avoid_: Arquivo, item, peça, desenho (para o SVG)

**Mesa**:
Uma placa de impressão dentro de um 3MF, com suas próprias miniatura, tempo, gramas de filamento e cores. Um STL ou SVG não tem mesas.
_Avoid_: Placa, plate

### Filamentos

**Carretel**:
Um rolo físico de filamento que o usuário cadastrou, com marca, material, cor e peso restante.
_Avoid_: Filamento (para o item cadastrado), rolo, spool

**Estoque**:
O conjunto de Carretéis cadastrados pelo usuário neste computador.
_Avoid_: Inventário

**Filamento**:
O material e a cor que uma Mesa pede para ser impressa. O app compara os Filamentos de uma Mesa com o Estoque para dizer se o usuário já tem o que precisa.
_Avoid_: Carretel

### Custos

**Calculadora**:
A página em que o usuário preenche filamentos, tempo de impressão e taxas para saber o Custo da peça e o Preço de venda. Os carretéis vêm do Estoque, mas o peso e o tempo são digitados: ela não lê os Modelos.

**Custo da peça**:
A soma de filamentos, energia, desgaste e falhas. Desgaste e falhas são porcentagens sobre filamentos + energia.
_Avoid_: Preço de custo

**Preço de venda**:
O Custo da peça acrescido da porcentagem de lucro que o usuário escolheu.

### Fora da Biblioteca

**Em Alta**:
O ranking dos modelos mais baixados no MakerWorld e no MakerOnline, mostrado dentro do app.
_Avoid_: Trending, populares

**Projeto**:
A página que conta quem faz o Vault3D, leva ao Instagram e recebe apoio por PIX. Não tem relação com os antigos Projetos que agrupavam Modelos (ADR 0001).
_Avoid_: Sobre, doações

**Indicações**:
Produtos recomendados (filamentos, bicos, acessórios), abertos no navegador a partir do app.
_Avoid_: Produtos recomendados, afiliados
