import type { Facts, HomeText } from './text.ts';

export const pt: HomeText = {
  meta: {
    title:
      'cuttingfloor (Cutting Floor): servidor MCP de edição de vídeo para Kazi, ChatGPT, Claude e Codex',
    description: (f: Facts) =>
      `O servidor MCP de edição de vídeo para Kazi, ChatGPT, Claude, Codex e Cursor. O kit mais completo de vídeo e motion graphics para o seu assistente: cole um endereço MCP e seu assistente de IA ganha ${f.tools} ferramentas de edição. Ele corta pela transcrição, legenda, mixa, faz música e artes e exporta vídeo de verdade, conferindo o trabalho ao longo do processo. Veja uma demonstração ao vivo grátis, sem cadastro. Código aberto: hospede você mesmo de graça, ou use a versão hospedada.`,
    share: 'cuttingfloor: o servidor MCP de edição de vídeo. Veja uma demonstração ao vivo grátis',
  },
  hero: {
    tagline: 'o MCP de edição de vídeo para criadores',
    solved: ['Edição de vídeo,', 'resolvida.'],
    openKazi: 'Abrir o Kazi',
    lede: 'Uma conexão MCP.',
    ledeMore:
      'Seu assistente de IA corta, legenda e mixa — e devolve um arquivo que um editor de verdade consegue finalizar.',
    worksIn: 'Um servidor MCP para',
    start: 'Comece grátis',
    watch: 'Veja na prática',
    openSource: 'Código aberto',
    selfHost: 'rode você mesmo, grátis',
  },
  floor: {
    aria: 'Um assistente editando via MCP',
    label: '01 / A mesa de edição',
    caption: 'Edição de vídeo com IA: seu assistente, um servidor MCP, cada edição uma chamada',
  },
  demos: {
    aria: 'Antes e depois',
    label: '02 / Antes e depois',
    head: 'Vídeos reais, editados só pedindo.',
    lede: 'O Kazi, o ChatGPT ou o Claude do próprio criador, com o cuttingfloor conectado. Toque em um para ver o que foi pedido e cada passo.',
    all: 'Todos os exemplos',
  },
  toolkit: {
    aria: 'O kit de ferramentas',
    label: '03 / O kit',
    head: 'O kit de vídeo e motion graphics mais completo para o seu assistente.',
    lede: (f: Facts) =>
      `CapCut, Premiere e After Effects fazem quase qualquer edição, se um editor profissional estiver no comando. Agora você tem um: o Kazi, o ChatGPT ou o Claude. Os outros MCPs de edição de vídeo hospedados são apps de edição com a própria IA dentro. O cuttingfloor é só o conjunto de ferramentas, ${f.tools} delas, granulares o bastante para se combinarem de infinitas formas, para que o assistente que você já usa faça praticamente qualquer edição que um programa de edição profissional faz.`,
    line: 'Você traz a inteligência. A gente traz as ferramentas.',
    caption: 'O que você usaria num programa de edição e as ferramentas que seu assistente chama',
    reach: 'O que você usaria',
    tools: 'Ferramentas',
    rows: [
      'Edições ripple, roll, slip e slide',
      'Curvas de velocidade, reverso e congelamento de quadro',
      'Posição, escala, rotação e opacidade com keyframes',
      'Máscaras e modos de mesclagem',
      'Camadas de ajuste e sequências aninhadas',
      'Cor, LUTs, chroma key, desfoque e glitch',
      'Remoção de fundo, estabilização e upscale',
      'Motion graphics, títulos e legendas sincronizadas palavra por palavra',
      'Mixagem completa: ajustes de volume, EQ, compressor, stems, limitador',
      'Música feita em camadas: instrumentos, kits de bateria, notas e efeitos',
      'Rastreamento de rostos e objetos, detecção de batidas e cenas',
      'Exportação para Premiere, Final Cut ou Resolve',
    ],
    reel: 'Feito aqui: um vídeo explicativo de 24 minutos, cada slide desenhado com create.motion, cada corte feito por um assistente. Aqui estão treze segundos dele.',
    everyTool: 'Todas as ferramentas',
    compare: 'Como os outros MCPs de vídeo se comparam',
  },
  session: {
    aria: 'Uma sessão',
    label: '04 / Uma sessão',
    head: 'Edição de vídeo com IA, uma chamada de ferramenta por vez.',
    headMore: 'Veja uma.',
    note: 'Cada edição é uma chamada de ferramenta. Cada chamada devolve uma timeline e uma imagem dela, então o assistente vê o que fez antes de entregar.',
    lines: [
      'Corte minha entrevista de 40 minutos num teaser vertical de 60 segundos. Com legenda e alto o bastante para celular.',
      'Pode deixar. Primeiro vou importar o vídeo e ler a transcrição.',
      'Tenho a transcrição. Três trechos sustentam o argumento, então vou usar esses.',
      'Conferindo meu próprio trabalho antes de entregar.',
      'Pronto. 58 segundos, legendado, −14 LUFS, e passou em todas as minhas verificações. Aqui está o arquivo.',
    ],
    captions: [
      ['Ninguém', 'assiste', 'quarenta', 'minutos.'],
      ['Assistem', 'a', 'uma', 'frase.'],
      ['Então', 'vá', 'direto', 'nela.'],
    ],
  },
  problems: {
    aria: 'Problemas que ele resolve',
    label: '05 / Resolvido',
    head: 'As tarefas que comem a sua semana.',
    lede: 'As edições que os criadores mais odeiam, onde os editores com IA ainda falham, e o que seu assistente faz aqui para resolver cada uma.',
    caption: 'Cinco das tarefas de edição mais demoradas',
    problem: 'O problema',
    answer: 'O que seu assistente faz com o cuttingfloor',
    tools: 'Ferramentas',
    pains: [
      {
        pain: 'Cortar “é…”, silêncios e começos errados',
        answer:
          'Corta pelo tempo de cada palavra e pelos pontos exatos onde a fala começa e termina, nunca no meio de uma palavra, e suaviza cada corte para nada pular.',
      },
      {
        pain: 'Legendas sincronizadas e estilizadas à mão',
        answer:
          'Legendas direto dos tempos das palavras na transcrição, cada palavra destacada quando é dita, com o estilo trocado de uma vez só.',
      },
      {
        pain: 'Achar B-roll que combine com o que é dito',
        answer:
          'Encontra cenas a partir de uma descrição simples, coloca cada uma sobre o trecho da fala em que ela faz sentido, ou cria o print ou a arte que faltar.',
      },
      {
        pain: 'Escolher o melhor take',
        answer:
          'Lê a transcrição de cada take, compara as tentativas de cada fala e fica com a mais limpa.',
      },
      {
        pain: 'Passar vídeo horizontal para vertical',
        answer:
          'Segue os rostos ao longo da cena e mantém todos no quadro em 9:16, com fundo desfocado quando não há rosto.',
      },
    ],
    everything: 'Tudo o que ele faz',
    wrong: 'Onde outros editores com IA erram',
  },
  ask: {
    aria: 'O que pedir',
    label: '06 / Peça',
    head: 'Peça do jeito que você pediria a um editor.',
    lede: 'Sem truque de prompt, sem timeline. Recupere um take ruim, enxugue o vídeo ou crie o que falta.',
  },
  pricing: {
    label: '07 / Preços',
    head: 'Crie de graça. Pague só para tirar a marca d’água.',
    lede: (f: Facts) =>
      `Edição, exportações, artes e narrações não custam nada, e refazer é grátis. Toda exportação sai de graça com a marca d’água do cuttingfloor, e você pode compartilhar para discussão; remover a marca d’água, para baixar o arquivo, custa créditos, conforme a duração do vídeo (um Short de ${f.shortSeconds} segundos custa ${f.shortCredits.replace('.', ',')} crédito). Os créditos vêm em pacotes a partir de ${f.packPrice} por ${f.packCredits} créditos: nunca expiram, e não tem assinatura. Se você rodar por conta própria, é tudo grátis e sem marca d’água.`,
    prices: 'Ver os preços',
    runIt: 'Rode você mesmo',
  },
  questions: {
    label: '08 / Perguntas',
    head: 'Perguntas frequentes.',
    faqs: (f: Facts) => [
      {
        q: 'O que é um servidor MCP de edição de vídeo?',
        a: `MCP (Model Context Protocol) é como apps de IA como Kazi, ChatGPT e Claude se conectam a ferramentas externas. O cuttingfloor é um servidor MCP: adicione o endereço dele (${f.mcp}) ao seu app de IA como conector, entre na conta, e a IA consegue cortar, legendar, mixar e exportar seu vídeo com ${f.tools} ferramentas de edição. O Kazi já vem com ele integrado, então lá não há nada para adicionar.`,
      },
      {
        q: 'Dá para testar edição de vídeo com IA sem cadastro?',
        a: 'Dá. A demonstração ao vivo na página de Exemplos abre o Kazi no seu navegador, grátis, sem cadastro e sem instalar nada. O Kazi dá ao Big Buck Bunny um final mais feliz no cuttingfloor e mostra o vídeo pronto, com cada passo aparecendo enquanto roda. Leva poucos minutos.',
      },
      {
        q: 'O Claude edita vídeos?',
        a: 'Edita, com o cuttingfloor conectado. O Claude (web, desktop e Claude Code) chama as ferramentas para importar seu vídeo, transcrever, cortar nas palavras, colocar legenda, mixar o som e exportar um MP4. No Claude, abra “Customize → Connectors”, clique em “+ Add” e depois em “Add custom connector”; no Claude Code, rode claude mcp add.',
      },
      {
        q: 'O ChatGPT edita vídeos?',
        a: 'Edita. No ChatGPT, abra “Plugins”, clique em “+”, escolha “Add custom MCP server”, cole o endereço do cuttingfloor, defina “Authentication” como “OAuth” (para o ChatGPT abrir a página de login) e entre na conta. Depois peça o corte que você quer, numa conversa ou numa tarefa do ChatGPT Work.',
      },
      {
        q: 'Existe um app de edição de vídeo para o ChatGPT?',
        a: `Existe: o cuttingfloor se conecta ao ChatGPT como um app MCP. Abra “Plugins”, clique em “+”, escolha “Add custom MCP server”, cole ${f.mcp}, defina “Authentication” como “OAuth” e entre na conta. Depois peça ao ChatGPT para cortar, legendar ou mixar seu vídeo, e ele devolve um MP4 de verdade.`,
      },
      {
        q: 'Como adiciono um servidor MCP de edição de vídeo ao Cursor?',
        a: `Adicione o cuttingfloor ao ~/.cursor/mcp.json com o endereço ${f.mcp}. O Cursor abre o login na primeira vez que uma ferramenta roda. O mesmo endereço funciona no Claude, no VS Code e em qualquer cliente que aceite servidores MCP remotos. O Kazi já vem com o cuttingfloor integrado e não precisa de endereço.`,
      },
      {
        q: 'O que é edição de vídeo agêntica?',
        a: 'Um assistente de IA edita o vídeo sozinho: ele lê o material, decide os cortes, faz cada um com ferramentas de edição de verdade e confere o resultado antes de entregar. O cuttingfloor dá essas ferramentas ao assistente; você diz o que quer.',
      },
      {
        q: 'Existe uma API de edição de vídeo para assistentes de IA?',
        a: `O cuttingfloor é uma: ${f.tools} ferramentas via MCP, de clip.add e caption.add a audio.set_master e export.video. Cada edição devolve uma nova timeline e uma prévia, então o assistente vê o que fez e pode voltar atrás. A lista completa está na página de recursos.`,
      },
      {
        q: 'A IA consegue editar vídeo como no CapCut ou no Premiere?',
        a: `Consegue, com o cuttingfloor conectado. Seu assistente ganha as ferramentas de um programa de edição profissional: edições ripple, roll, slip e slide, curvas de velocidade, keyframes, máscaras, modos de mesclagem, camadas de ajuste, sequências aninhadas, cor e LUTs, chroma key, legendas, motion graphics, mixagem completa e música feita em camadas para encaixar nos cortes, ${f.tools} ferramentas ao todo. O Kazi, o ChatGPT ou o Claude decide a edição e a executa, uma chamada de ferramenta por vez, e pode passar a timeline para o Premiere, o Final Cut ou o Resolve.`,
      },
      {
        q: 'Existe um MCP para motion graphics?',
        a: 'Existe. O create.motion do cuttingfloor transforma em vídeo qualquer HTML animado que seu assistente escrever, com precisão de quadro e com transparência, para que títulos, tarjas, gráficos e slides explicativos fiquem por cima do vídeo na mesma timeline. Títulos, legendas, keyframes e modos de mesclagem também são ferramentas.',
      },
      {
        q: 'Qual a diferença entre o cuttingfloor e outros MCPs de vídeo?',
        a: 'Os outros MCPs de edição de vídeo hospedados são apps de edição com a própria IA dentro (invideo, Vidova, CutClip, Tella, OpusClip, Descript): o MCP deles é uma porta de entrada para o app. O cuttingfloor não tem assistente de chat próprio nem app para abrir: a sua IA conversa e decide a edição, e o cuttingfloor dá a ela as ferramentas de edição, mais o Jev, o modelo de visão do próprio cuttingfloor, para conferir os quadros. E é código aberto, então você pode rodar o mesmo servidor por conta própria. A página de comparação tem os detalhes.',
      },
      {
        q: 'O cuttingfloor é um editor com uma IA dentro?',
        a: 'Não. Ele não tem assistente de chat próprio: a sua IA (Kazi, ChatGPT, Claude, Codex, Cursor) conversa e faz cada corte com as ferramentas de edição do cuttingfloor. O cuttingfloor usa, sim, seu próprio modelo de visão, o Jev, para conferir quadros quando a sua IA pede. A edição continua sendo uma timeline que você pode mudar, não um vídeo final fechado.',
      },
      {
        q: 'O Codex edita vídeos?',
        a: `Edita. Rode codex mcp add cuttingfloor --url ${f.mcp} e depois codex mcp login cuttingfloor. A mesma configuração funciona no Codex CLI, na extensão para IDE e no app de desktop.`,
      },
      {
        q: 'Funciona no Claude Cowork e no ChatGPT Work?',
        a: 'Funciona. Adicione o cuttingfloor como conector personalizado no Claude (o Cowork usa os mesmos conectores) ou como plugin MCP personalizado no ChatGPT, e peça a edição numa tarefa do Cowork ou do Work.',
      },
      {
        q: 'Quais assistentes funcionam com ele?',
        a: 'Qualquer cliente MCP que aceite servidores remotos: Kazi, Claude (web, desktop, Cowork e Code), ChatGPT e ChatGPT Work, Codex, Cursor, VS Code com Copilot, Zed, Goose e qualquer coisa feita com os SDKs do MCP.',
      },
      {
        q: 'Para onde vai o meu vídeo?',
        a: 'Para os nossos servidores, enquanto você estiver trabalhando nele. Mídias e renderizações são apagadas sete dias depois do seu último uso, timelines depois de um dia sem uso, e os links de download valem por sete dias, então baixe o que quiser guardar. Só você tem acesso.',
      },
      {
        q: 'O que acontece quando meus créditos acabam?',
        a: 'Nada trava: edição, prévias e exportações continuam funcionando, e você continua assistindo a toda exportação no player e compartilhando para discussão, com a marca d’água do cuttingfloor. Só remover a marca d’água, para baixar o arquivo, fica para quando você comprar mais créditos na página da sua conta. Os pacotes nunca expiram, nada se renova e você nunca é cobrado por mais nada. A gente avisa por e-mail quando os créditos estão acabando, e a recarga automática pode comprar um pacote para você.',
      },
      {
        q: 'Posso rodar eu mesmo de graça?',
        a: `Pode. O cuttingfloor é código aberto (${f.licence}) e roda numa única imagem Docker na sua própria máquina: clone o repositório e rode docker compose up -d. A versão hospedada é a mesma imagem, rodando para você, sem nada para instalar.`,
      },
      {
        q: 'Preciso das minhas próprias chaves de IA?',
        a: 'Só para lip-sync, que usa a sua própria chave da sync. labs. Transcrição, narração, remoção de fundo, stems, estabilização e artes rodam dentro do cuttingfloor sem chave. Se você rodar por conta própria, as ferramentas de avaliação visual (judge.ask, look e media.seek) também precisam de uma chave da TypeSafe; na versão hospedada, já estão incluídas.',
      },
    ],
  },
};
