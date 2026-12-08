# Dashboard Grupo HGI — agenda, almoxarifado, romaneio e financeiro

Site estático do Grupo HGI. A agenda de entregas continua no `index.html`. Os módulos novos ficam ao lado: almoxarifado, romaneio, financeiro dos kits, painel executivo e equipe.

A Agenda (`index.html`, v20261204-1645) escala com a largura da tela no desktop (palco 1280 px, como o painel da fábrica), incluindo os textos. Quantidades, aptos, valores, datas, horas e códigos ficam com `white-space: nowrap` e `tabular-nums`, sem quebra de linha no meio do número. No celular o calendário continua empilhado, também sem quebrar números.

Almoxarifado, modo caixa (`almoxarifado.html`, v20261207-0945): botão **Modo caixa** abre a câmera traseira do celular e lê EAN-13, EAN-8, UPC, Code128, Code39 e QR (BarcodeDetector nativo quando o navegador tem; senão ZXing dentro do `html5-qrcode`, copiado em `js/vendor/`, sem CDN). Cada leitura entra num carrinho (mesmo item soma +1; trava de 1,5 s contra leitura dupla), com Entrada (NF e valor unitário) ou Retirada (obra e saldo), e **Finalizar** grava tudo de uma vez em `/almoxarifado/movimentos`. Código desconhecido: cadastrar item novo ou vincular a um item existente; o EAN de fábrica fica em `/almoxarifado/eans/{ean}` -> `{codigo}` (só cria, não sobrescreve; regras em `database.rules.json`). A busca acha pelo código interno de 8 dígitos ou por qualquer EAN vinculado. Botão **Etiquetas** gera Code128 do código interno (A4 3 colunas ou térmica 50×30 / 100×50 mm), por item ou em lote. Código em `js/almox-caixa.js`, `js/almox-caixa-calc.js` e `js/almox-etiquetas.js`; teste: `node test/almox-caixa-calc.test.js`.

Cadeia da produção (`painel-setores.html`, `setor.html`, `tempo-real.html`, v20261208-0915): o que conta como produzido é o **fechamento** (`/producaoLideres`, meta de 50 aptos/dia) mais o **hall direto (acabamento)** — hall que o acabamento lança sem passar pelo fechamento. Imóveis do acabamento e halls até o número fechado naquela obra são etapa e não somam (sem dupla contagem). A qualidade revisa o acabado, inclusive os halls diretos, e não soma. Imóvel acabado ≤ min(fechado, planejado do cadastro); hall no acabamento é sempre liberado; revisado de hall ≤ halls acabados. A lista do celular inclui obras ativas da Agenda/cadastro mesmo sem fechamento, só para hall direto, sem digitação livre. Sem leitura do fechado, o imóvel bloqueia e o hall direto permanece liberado. A página confere `versao.json` ao abrir, a cada 2 min e ao voltar para o app. `database.rules.json`: setor com acabamento ou qualidade ativo pode ler `/producaoLideres/eventos`, `/producaoSetores/eventos` e `/entregas` (só leitura; a Agenda entra na lista). Painel: seção "Andamento por obra" e produção do dia = fechamento + halls direto. Relatório interno "Lançamentos em tempo real" marca o excedente como "hall direto (acabamento)".

Nada aqui é publicado sozinho. Quem publica é o dono do projeto, depois do `firebase login` na própria máquina. Este repositório não tem senha, token nem chave secreta.

## Antes de publicar as regras

As regras novas fecham o banco. Hoje a agenda está aberta (`entregas` e `lembretes` com leitura e escrita livres). Depois do `firebase deploy --only database`, só entra quem tiver conta e papel. Crie o primeiro administrador **antes** de pedir para o time entrar. O console do Firebase grava esse primeiro papel mesmo com as regras novas, porque o console não passa por elas.

## O que cada setor vê

O login é o nome do setor mais a senha. Por baixo, o setor vira a conta `setor@setor.grupohgi.com.br` (minúsculas, sem acento e sem espaço). O papel continua em `/usuarios/{uid}/papel`.

Setor `diretoria`, papel `total`. É a conta usada por Márcio, Zé (José), Vitor, Jaqueline e Heitor. Lê e grava agenda, almoxarifado, romaneio, financeiro, painel e a tela Equipe. Zé é quem normalmente lança valor, quantidade e entrega. O registro mostra **lançado por:** o setor, por exemplo `lançado por: diretoria`.

Setor `almoxarifado`, papel `almoxarifado` no login e `almoxarife` no banco:

- lê e grava o almoxarifado
- vê a fila do romaneio (o que está pronto e o que ainda precisa de romaneio) e gera o número
- **não** lê empreendimentos, produção, valores nem a agenda

Isso está nas regras em `database.rules.json`. Esconder o menu não é a trava: o banco recusa a leitura.

Só quem já tem papel `total` altera papéis pela tela Equipe. Ninguém se promove sozinho.

## 1. Instalar o Firebase CLI

Na máquina do dono:

```bash
npm install -g firebase-tools
firebase login
```

O login abre o navegador. Não rode isso em ambiente compartilhado e não cole o token em lugar nenhum do repositório.

O projeto já está em `.firebaserc`: `hgi-agenda-entregas-ab559`.

## 2. Colar a configuração pública do app web

Abra o [console Firebase](https://console.firebase.google.com/) do projeto **hgi-agenda-entregas-ab559**.

1. Configurações do projeto (engrenagem) → **Seus aplicativos**.
2. Se não houver aplicativo Web, clique em adicionar aplicativo Web. O nome pode ser `Grupo HGI`.
3. Copie `apiKey` e `appId`.
4. Cole os dois em `js/firebase-config.js`.

`databaseURL`, `authDomain` e `projectId` já estão preenchidos. A `apiKey` do Firebase identifica o projeto no navegador; não é senha de administrador. Mesmo assim, use só a chave deste projeto, a que o console mostra no SDK da Web.

## 3. Ligar o login por e-mail e senha

No console: **Authentication** → **Sign-in method** → **E-mail/senha** → Ativar. O setor entra por essa conta. Não há login do Google.

`localhost` já entra como domínio autorizado. Quando o site estiver no ar, o domínio `hgi-agenda-entregas-ab559.web.app` (ou o domínio próprio) também precisa estar em **Authentication → Settings → Authorized domains**. O domínio padrão do Hosting entra sozinho.

## 4. Criar um setor

Cada setor é uma conta só. A senha fica no console e com quem usa o setor. Não anote senha neste repositório.

1. Em **Authentication → Users → Add user**, crie o usuário com o e-mail do setor:
   - diretoria: `diretoria@setor.grupohgi.com.br` — papel `total`. Márcio, Zé, Vitor, Jaqueline e Heitor entram por aqui.
   - almoxarifado: `almoxarifado@setor.grupohgi.com.br` — papel `almoxarife`.
2. O nome do setor na tela vira esse e-mail: minúsculas, sem acento e sem espaço. `Diretoria` e `diretoria` são a mesma conta.
3. Abra o usuário e copie o **User UID**.
4. No **Realtime Database**, crie `usuarios/{uid}`:

```json
{
  "uid": "COLE_O_UID_AQUI",
  "nome": "diretoria",
  "email": "diretoria@setor.grupohgi.com.br",
  "papel": "total"
}
```

Para o almoxarifado, use `"nome": "almoxarifado"`, o e-mail correspondente e `"papel": "almoxarife"`.

Para um setor novo, repita: crie o usuário no Authentication com `<setor>@setor.grupohgi.com.br`, copie o UID e grave o papel. A diretoria também pode fazer o passo do papel na tela Equipe, depois que a conta já existir.

## 5. Primeiro administrador

Enquanto `/usuarios` estiver vazio, o setor entra e a tela diz que ainda não foi liberado. O console grava o primeiro papel mesmo com as regras novas.

1. Crie a conta `diretoria@setor.grupohgi.com.br`.
2. Copie o UID.
3. Grave `usuarios/{uid}` com `"papel": "total"`, como no bloco acima.

Aí a diretoria entra com o setor `diretoria` e a senha definida no console.

## 6. Publicar o site e, em seguida, as regras

Publique os dois juntos, com o site primeiro. Se as regras fecharem o banco enquanto o Hosting ainda serve a agenda antiga, essa versão não envia login e a agenda para de abrir até o site novo entrar ou as regras serem desfeitas.

Na pasta do projeto, já com `firebase login` feito:

```bash
firebase deploy --only hosting,database --project hgi-agenda-entregas-ab559
```

Se precisar separar:

```bash
firebase deploy --only hosting --project hgi-agenda-entregas-ab559
firebase deploy --only database --project hgi-agenda-entregas-ab559
```

Se o Hosting falhar depois das regras, publique o Hosting de novo. Se isso não for possível na hora, no console do Realtime Database use a aba Regras e restaure a versão anterior (o histórico fica nessa aba) para a agenda antiga voltar a responder. Isso reabre o banco até o site novo estar no ar. Não apaga os dados.

Com as regras novas:

- sem login, o banco não responde
- almoxarife não lê `empreendimentos` nem `producao`
- o número do romaneio só anda para a frente, e a obra só recebe um

## 7. Endereço do site

O comando de Hosting mostra o link no final. O padrão é `https://hgi-agenda-entregas-ab559.web.app`.

Para olhar no computador antes de publicar:

```bash
python3 -m http.server 8765
```

Abra `http://localhost:8765`. O login só funciona se a `apiKey` já estiver no arquivo e o domínio estiver autorizado.

## 8. Liberar outro setor na tela Equipe

Entre com o setor `diretoria`. Abra **Equipe**. A conta do setor já precisa existir no Authentication.

1. Cole o UID.
2. Escreva o setor (por exemplo `almoxarifado`).
3. Escreva o e-mail `almoxarifado@setor.grupohgi.com.br`.
4. Escolha **Acesso total** (`total`) ou **Almoxarife** (`almoxarife`).
5. Salve.

Quem entra sem papel vê o pedido para falar com o Márcio. O setor não grava o próprio papel.

## Como os módulos funcionam

**Almoxarifado.** Colunas iguais à planilha: Código, Item, Categoria, Unidade, Estoque mínimo, Entrada, Saída, Saldo, Status, Observação. As nove linhas iniciais (mangueira, fio, disjuntor, ilhós, parafuso e as outras) são exemplo de nome. Código e quantidades começam em branco. Saldo = Entrada − Saída, calculado na tela, não gravado. Status **Repor** quando o saldo é menor que o estoque mínimo; **OK** quando já há saldo e o mínimo passa, ou quando o mínimo ainda está em branco. Sem entrada e sem saída, saldo e status ficam em branco.

**Romaneio.** O número tem o ano em dois dígitos e mais quatro dígitos: `260001`, `260002`, até `269999`. Em 2026 o primeiro é 260001. A reserva usa transação do Realtime Database em `contadores/romaneio`, então dois cliques ao mesmo tempo não pegam o mesmo número. Ao cadastrar a obra no Financeiro, a fila do almoxarife ganha o nome e a quantidade, sem preço. Três grupos: ainda não está pronto, pronto e falta romaneio, romaneio já gerado. O cartão mostra **lançado por**.

**Heitor** (`heitor.html`, botão **Heitor** no menu, acesso total). Além do acompanhamento de faturado e recebido por semana, a aba **Fretes** lança o valor de cada frete contratado (data, obra/destino, transportadora/motorista, placa, romaneio/NF, valor e observação). Obras vêm da Agenda e dos romaneios (só leitura) e de lançamentos anteriores, com “+ lançar novo”. Extrato tipo bancário, filtros, totais por obra e por transportadora, edição e exclusão com confirmação e registro em `/fretes/auditoria`. Banco: `/fretes/lancamentos`. Camila e Matheus (almoxarife) não vêem esta tela nem este nó. No quadro **Acumulado de [mês]** do acompanhamento aparece o total de fretes do mês (R$, quantidade e % sobre o faturado do mês). Testes: `node test/heitor-fretes-calc.test.js`.

**Financeiro.** Uma linha por obra: valor do kit elétrico, valor do kit QDC, quantidade contratada, quantidade entregue, saldo (contratada − entregue), quantidade e valor projetados da semana, quantidade e valor reais da semana. Valor = quantidade × (kit elétrico + kit QDC). Deixe o preço em branco quando aquele kit não existe. Sem lançamento, a célula fica "—". Nada da foto de 23/11/2026 foi copiado para o banco.

**Painel.** Cartões de projetado e real, nos dois níveis (R$ e quantidade), gráfico por obra e a semana corrente com a faixa laranja. A produção da semana também aparece dia a dia, em R$ e em quantidade.

**Acumulado do mês.** O botão abre o modal com o mês até hoje: produzido, romaneios lançados e projeção acumulada até cada dia, de novo em R$ e em quantidade, mais o recorte por obra.

**Checklist de Produção** (`checklist.html`, aba "Checklist" ao lado de Heitor, acesso total). Só lê a agenda (`/entregas`); nada é gravado no banco. Os registros ficam no `localStorage` do aparelho e zeram a cada novo dia.
- *Obras do seletor:* obras da agenda da semana atual (segunda a domingo), exceto concluídas, entregues por inteiro e com status pronto/entregue/enviado. Andamento e "não pode falhar" entram com próxima data de hoje até o domingo, atrasadas (grupo "Hoje e atrasadas") ou sem data; aguardando só entra com data de hoje até o domingo. Obra fora da lista: "Outra obra (digitar)". A agenda tem o botão "▶ Produção" no topo e em cada card (`checklist.html?obra=ID`), que abre o checklist já na obra, mesmo fora desse critério.
- *Planejado e progresso:* aptos planejados = campo de quantidade da obra na agenda; se não existir (ou para obra digitada), o operador digita na tela e fica salvo no aparelho. Concluído conta 1; parcial conta a fração (ex.: 50% = 0,5). A barra mostra "X concluídos + Y parciais de N".
- *Status Concluído / Parcial:* em cada apto lançado, um botão grande alterna o status. Parcial pede o percentual (atalhos 25/50/75% ou campo livre; padrão 50%). Dá para voltar a Concluído. A chave do `localStorage` do dia não muda; registro antigo sem status vale como Concluído; um eventual campo `regiao` antigo é só ignorado e não é apagado.
- *Média do dia:* 100% = soma do planejado das obras marcadas no dia (padrão: obras da agenda com entrega hoje e obras com registro hoje; dá para marcar/desmarcar). Cada obra conta no máximo o próprio planejado, em equivalentes. A tela e o fechamento separam concluídos, parciais e o equivalente.
- *Tempo do apto:* para cada obra + equipe, o registro (Concluído ou Parcial) mede o intervalo desde o "Iniciar produção" mais recente ou desde o registro anterior. O parcial entra no somatório com o intervalo normal. Sem início marcado, o apto conta no total, mas fica sem tempo e fora da média. Média = tempo total ÷ equivalentes com tempo. Depois de uma pausa, marcar "Iniciar produção" de novo.
- *Painel rápido (topo):* botões grandes com as obras da agenda da semana (mesmo critério do seletor; no avulso, as obras deste aparelho), botões das equipes e o botão **Mais um**, que registra +1 apto concluído na obra e equipe selecionadas com data e hora exatas (`DD/MM/AAAA HH:MM:SS`). O seletor de obra e os botões de equipe mais abaixo continuam no lugar, com a opção de digitar uma obra. Abaixo do velocímetro da obra selecionada aparece a lista das marcações daquela obra (mais recente no topo), com data e hora, equipe, tempo e status.
- *Fechar o dia:* mostra o resumo por obra (e por equipe), com concluídos, parciais e equivalente, e baixa o CSV (separador `;`, coluna “Data e hora”).
- *Velocímetros* (`producao-painel.html`, aba ao lado de Checklist): um copo por obra da semana, no mesmo estilo visual dos copos do Heitor (formato, enchimento, onda e tipografia). A escala de cada copo é os aptos planejados da obra (100% no topo; linha 85% = limiar verde) — não é a meta de R$ 200 mil do dashboard do Heitor. Além das obras ainda em aberto no checklist, inclui as concluídas nesta semana (ficam 100% verde). Situação do topo (concluídas · em produção · planejadas) segue os grupos da agenda, não o progresso deste aparelho. Obras, datas e planejado vêm da agenda (somente leitura). Os equivalentes das obras em aberto vêm do `localStorage` do checklist neste aparelho (mesma chave do dia); a tela deixa isso explícito. Toque no copo abre `checklist.html?obra=ID`. Verde: obra concluída na agenda, 100% ou ≥ 85%. Laranja: no meio. Vermelho: atrasada e ainda não concluída. Na TV e no desktop (largura ≥ 1024) todos os copos cabem numa única tela, sem rolagem: a grade escolhe sozinha colunas, linhas e o tamanho dos copos e recalcula ao redimensionar, ao girar, ao entrar em tela cheia ou quando muda o número de obras. No celular em retrato, se o copo ficar ilegível abaixo de um mínimo, a página pode rolar só na vertical. No topo: **Tela cheia** (API do navegador; se não houver suporte, o painel ocupa a janela), **Modo 3G** (animação contínua do líquido e do brilho, salva neste aparelho; respeita `prefers-reduced-motion`) e **Modo TV** (esconde menu, cabeçalho e avisos; deixa copos, total compacto da semana e hora; recarrega a agenda a cada 60 s; sai com Esc ou o botão que aparece ao mover o mouse; `?tv=1` abre direto e guarda a escolha).
- *Versão avulsa:* `node test/gerar-checklist-standalone.js caminho/checklist-producao.html` gera um HTML único, com a mesma lógica, sem ler a agenda. Testes: `node test/checklist-calc.test.js`.

## Exemplo visual

`almoxarifado.html?exemplo=1`, `romaneio.html?exemplo=1`, `financeiro.html?exemplo=1` e `painel.html?exemplo=1` mostram o formato com a faixa **Exemplo visual**. Esses números não vão para o Firebase. O almoxarifado de exemplo continua com quantidade em branco. `painel.html?exemplo=1&modal=1` abre o acumulado do mês.

## Teste local das contas

```bash
node test/calculos.test.js
```

Esse teste cobre saldo, status Repor, o número do romaneio (sem repetir e dentro da mesma regra do contador) e os totais do exemplo visual.

## Se algo falhar

- **apiKey** vazia ou recusada: volte ao passo 2.
- Entrou, mas "ainda não tem papel": falta o nó `usuarios/{uid}` do passo 5.
- **permission_denied** no financeiro com usuário almoxarife: é o esperado.
- Romaneio não numera: publique as regras e confira se o papel é `total` ou `almoxarife`.
- A agenda antiga parou para quem não tem conta: também é o esperado, depois das regras.

## Página do líder (lider.html) · v20261202-1500

- Cada líder de produção (Fabielly, Jhonas, Abiner, Abimael) tem login próprio (`usuario@setor.grupohgi.com.br`, papel `lider`). O líder que entrar em qualquer outra página é mandado para `lider.html`; a página dele não usa a barra de módulos.
- Tela: obra atual (fica até "Finalizar obra" ou "Trocar") e dois botões grandes: "Mais um hall" (principal) e "Mais um apartamento". Todos os líderes lançam as duas unidades. "Desfazer último" aparece por 30 s.
- Cadastro do líder: `/lideres/{uid}` = { nome, equipe, equipeChecklist, setor, unidade, ativo, obra }. `equipe` é o nome de exibição (Fabielly, Jhonas, Abiner, Abimael); `equipeChecklist` é o botão do checklist no tablet (Fabi, Jonas, Abner, Abimael). Mapa em `js/lider-calc.js`. Para outro setor: criar o login, papel `lider` em `/usuarios/{uid}` e o registro em `/lideres/{uid}` com setor.
- Toques: `/producaoLideres/eventos/{AAAA-MM-DD}/{pushId}` = { uid, equipe, setor, obraId, obra, ts, qtd: 1, unidade }. O líder só cria os próprios eventos e só apaga o próprio nos primeiros 10 min (regra do banco).
- Lista de obras do líder: `/producaoLideres/obras`, publicada pelo acesso total (Agenda, Checklist, Velocímetros) com o mesmo critério do checklist (`js/lider-obras-sync.js`). Nada é gravado em `/entregas`.
- Velocímetros: somam ao vivo os apartamentos dos líderes da semana + equivalentes do checklist do aparelho. Halls aparecem à parte.
- Correção (só diretoria): botão **Correção** nos Velocímetros ou `correcao.html`. Lista os lançamentos do dia (data escolhida), apaga um toque errado ou lança +1. O registro vai para `/producaoLideres/correcoes`. Líderes não entram nesta tela.

- Relatório por líder (só diretoria, só leitura): `relatorio-lideres.html` (botão **Relatório** nos Velocímetros e na Correção). Ao vivo de `/producaoLideres/eventos`: cartões por líder (hoje, 1º/último lançamento, intervalo médio e unidades/hora, semana e média diária), gráficos de linha (acumulado por hora e total por dia da semana), tabela filtrável com correções marcadas, resumo por obra, CSV e impressão/PDF. Regra de produtividade: intervalo médio = (último − primeiro) ÷ (n − 1); unidades/hora = 60 ÷ intervalo médio; exige 2+ lançamentos e 10+ min. Regras do banco inalteradas (a leitura de todos os eventos já era só do papel `total`).

## Setores da fábrica (04/12/2026, v20261204-1350)
- `setor.html` (celular): corte de fio, corte de mangueira, integração, acabamento e qualidade. Papel `setor` em `/usuarios/{uid}`; perfil em `/setores/{uid}` (`nome`, `setores`, `ativo`, `atual`). Eventos em `/producaoSetores/eventos/{AAAA-MM-DD}`.
  - Turno: botões **Iniciar turno** e **Encerrar turno** (só o que faz sentido no momento). Encerrar pede confirmação e mostra o resumo do dia. Lançar sem ter iniciado o turno continua liberado. Turnos em `/producaoSetores/turnos/{AAAA-MM-DD}`. O fechamento ganhou os mesmos botões em `lider.html`, sem mudar o resto.
  - O acompanhamento (painel-setores) é um palco 1920×1080 que escala inteiro — textos, barras, gráficos e o dock — com o tamanho da janela, a tela cheia, o Modo TV e o zoom do navegador.
  - No cartão de cada setor o resumo do dia também aparece separado por pessoa ou líder (produção, tempo médio, horas de turno, primeiro e último lançamento; na qualidade, rondas e erros quando houver).
  - Tema escuro futurista no acompanhamento (normal, tela cheia e Modo TV): fundo preto/grafite, cartões em vidro escuro, destaques e barras no laranja HGI #E87731, números grandes com algarismos tabulares, gráficos com linhas luminosas. A paleta permanece preto, branco e laranja.
  - Fonte Roboto (pesos 300/400/500/700) em todo o acompanhamento, inclusive números e eixos dos gráficos; arquivos woff2 em `fonts/` para uso offline/TV, com fallback para Google Fonts e system-ui.
  - Cada setor tem caixa própria, com faixa de cabeçalho (número da etapa + nome) e uma variação de tom laranja/branco/cinza, para um setor não se confundir com o outro.
  - No fechamento, na integração e no acabamento o cartão agrupa a produção do dia por obra (nome e total só como cadastrados ou lançados) e mostra o que cada pessoa fez naquela obra, com finais, tempo médio e o status do turno na coluna da equipe.
  - Na coluna de equipes a barra de produção fica na linha dela (não cobre o status do turno); o status vai num selo compacto ao lado do nome e da produção. Intervalos de menos de 1 minuto (ou de mais de 2 horas) não entram no tempo médio; o lançamento continua contando na produção.
  - Qualidade: botão Ronda (setores em botões grandes, pessoa ou equipe opcional, chips de erro, Sem erros ou Salvar ronda). Aparece no cartão de cada setor e na faixa da qualidade.
  - Acabamento: o Leandro informa o final ou os finais (fica com a obra até trocar); +1 laje/+1 hall grava os finais no evento. O painel mostra no status e no resumo do dia.
  - No Modo TV e na tela cheia o painel tenta manter a tela acesa (Wake Lock, com reserva de vídeo mudo). A política do Windows/TI pode prevalecer.
  - No Modo TV (`painel-setores.html?tv=1`) cada setor aparece sozinho, em carrossel na ordem do fluxo, com letras e números maiores; a troca é a cada 15 s (ou `?tv=1&seg=N`). Há indicador da etapa (bolinhas e “X de 6”) e uma barra de tempo. A atualização ao vivo não reinicia o carrossel. Fora do Modo TV o painel segue com todos os setores na mesma tela.
  - João Paulo ficou só no corte de fio (entra direto, sem escolher setor). O corte de mangueira ficou com Paulo Henrique e João Roberto. Lançamentos antigos de mangueira, se houver, permanecem no histórico.
  - Corte: cliente + finais + nº de páginas → "Fim de página" / "Fim da planilha" (página X de N).
  - Integração/acabamento: +1 laje / +1 hall. Qualidade: avaliar laje/hall com peso, retrabalho e erros por tipo.
- `painel-setores.html` (diretoria): uma linha por setor com barra de 12 segmentos, % da meta, tempo médio; tela cheia e modo TV (`?tv=1`).
- Metas e tipos de erro: `/producaoSetores/config` (só diretoria). Fechamento continua em `lider.html` (`/producaoLideres`).
- Cálculos: `js/setor-calc.js`, testes `node test/setor-calc.test.js`.

## Almoxarifado novo (04/12/2026, v20261204-0830)
- Pedido do Márcio: estoque zerado e começando do zero, lançamentos e retiradas pela Camila (usuário `camila`, papel `almoxarife`).
- Botões **Incluir item** (entrada) e **Excluir item** (retirada/saída). Retirada só de item com saldo e nunca acima do saldo; a obra é obrigatória na retirada.
- Item = produto + marca + unidade. Cada item novo recebe um código automático de 8 dígitos (único), reaproveitado nas próximas entradas e saídas.
- O campo Fornecedor foi removido do cadastro, do extrato, dos filtros e do CSV (pedido do Márcio, 04/12: é o mesmo que Marca).
- Toda coluna de texto (código, produto, marca, categoria, unidade, obra, observação) tem menu suspenso com busca do que já foi lançado e "+ lançar novo". Categorias base: Elétrico, Hidráulico, Gás, QDC.
- Extrato no modelo bancário: agrupado por dia (horário de Brasília), entrada em verde, saída em vermelho, saldo do item após cada movimento e quem lançou. Aba Saldo por item. Filtros por produto, marca, obra, categoria, responsável, tipo e período, busca livre e Exportar CSV.
- Banco: `/almoxarifado/itens/{codigo}` e `/almoxarifado/movimentos/{id}`. Movimento só é acrescentado (almoxarife não edita nem apaga); data/hora é a do servidor; quem lançou = usuário logado. Correção de lançamento errado: lançar o movimento contrário (ou a diretoria apaga).

- Cada lançamento (entrada e saída) pode referenciar a **nota fiscal** (número com menu suspenso e "+ lançar novo", série e data de emissão opcionais) e o **valor unitário em R$**. O total é quantidade × unitário. Na entrada o unitário é obrigatório; na saída o campo vem preenchido com o **custo médio ponderado** do item (editável). Sem unitário na saída, o extrato usa o custo médio.
- O extrato ganha colunas NF, unitário, total e saldo em R$ após o movimento. O saldo por item mostra custo médio e valor em estoque. Os cartões do topo somam entradas, saídas e saldo em R$ do recorte (filtro). Há filtro por NF; o CSV inclui os campos novos.
- Exemplo visual sem gravar nada: `almoxarifado.html?exemplo=1` (vazio) e `?exemplo=1&demo=1` (com movimentos de exemplo).
- Cálculos: `js/almox-calc.js`, testes `node test/almox-calc.test.js`.

## Acesso do almoxarifado (04/12/2026, v20261204-0847)
- Camila e Matheus entram com o usuário (`camila`, `matheus`) e só veem as abas **Almoxarifado** e **Romaneio**. As outras abas e botões não aparecem.
- Se abrirem a URL de outra página (Agenda, Painel, Fábrica, produção do líder/setor etc.), o sistema manda para o Almoxarifado.
- Senhas só nos arquivos em `/workspace/hgi-credenciais/` (não ficam no repositório).

TV v4 (08/12, v20261208-0915): no Modo TV, os slides Acabamento e Qualidade mostram a tabela "Andamento por obra" numa faixa própria de largura total, abaixo da faixa com o resumo do setor e os cards das pessoas; o gráfico do dia é ocultado quando não há lançamento no dia. Halls acabados: número grande e, abaixo, "x etapa + y direto". Saldo de imóveis limitado pelo planejado: marca "* limite N planejados" (total: "* inclui limite do planejado"). A fonte da tabela reduz sozinha se não couber. `sessao.js` confere `versao.json` também a cada 2 min.
