# O app só existe instalado

A versão do Vault3D que rodava dentro do navegador foi removida: o app é só o instalado no Windows (Electron). Manter os dois caminhos dobrava o código de pastas e arquivos e escondia falhas, como a pasta arrastada para a janela que sumia ao reabrir o app, porque só o caminho do navegador sabia lê-la.

A parte web que continua é o site: a página de download, as Indicações, o painel `/dash` e a página que recebe o link de login e abre o app. O `.vercelignore` deixa os arquivos do app fora do site, e `/app` redireciona para a página de download.
