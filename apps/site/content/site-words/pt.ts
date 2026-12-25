import { API_URL, MCP_URL } from '../clients.ts';
import type { ConnectFacts, PricingFacts, WaysFacts } from './facts.ts';
import type { TranslatedWords } from './types.ts';

// The words of /pricing, /connect, /how-to-connect and /demos in Brazilian Portuguese: the same
// shape as en.ts (read its comments for what each part is). Numbers, prices and addresses come
// in as facts, already written the Brazilian way; product, tool and app button names stay as
// they are.

const pricing = (f: PricingFacts) => {
  const cleanPrice = `créditos, conforme a duração do vídeo (um Short de ${f.shortSeconds} segundos custa ${f.shortCredits} crédito)`;
  const fromPack = `${f.smallest.price} por ${f.smallest.credits} créditos`;
  const marked =
    'Todo vídeo, GIF ou imagem que você exporta sai de graça com a marca d’água do cuttingfloor: você assiste no player ao lado da conversa e na página do vídeo, onde pode compartilhar para discussão. O download fica liberado quando a marca d’água é removida.';
  const neverMarked =
    'Áudio (WAV, MP3, narrações), legendas e transcrições, arquivos de projeto (SRT, VTT, FCPXML, OTIO, EDL) e os seus próprios uploads nunca levam marca d’água.';
  const kept = `Na versão hospedada, mídias e exportações ficam guardadas por ${f.keptDays} dias, e as timelines por ${f.timelineHours} horas, depois do último uso.`;
  return {
    cleanPrice,
    fromPack,
    plans: {
      free: { name: 'Grátis', note: 'Todas as ferramentas, sem cartão.' },
      credits: {
        name: 'Pague pelo que usar',
        note: 'Compre créditos quando precisar. Eles nunca expiram.',
      },
      enterprise: {
        name: 'Empresarial',
        note: 'Para equipes com assistentes editando o dia todo. Créditos, acessos e servidores dedicados sob medida.',
      },
    },
    freePrice: f.zero,
    freePer: 'sem cartão',
    contactPrice: 'Fale com a gente',
    packPrice: `A partir de ${f.smallest.price}`,
    packPer: `por ${f.smallest.credits} créditos`,
    selfHosted: {
      name: 'Na sua máquina',
      price: 'Grátis',
      note: `Código aberto sob ${f.licence}. A mesma imagem Docker que roda o serviço hospedado, na sua própria máquina: sem marca d’água, sem limites, sem créditos. Use suas próprias chaves quando algum recurso pedir.`,
      cta: 'Rode você mesmo',
    },
    startFree: 'Comece grátis',
    emailUs: 'Mande um e-mail',
    marks: { included: 'Incluído', not: 'Não incluído', key: 'Sua própria chave' },
    rows: {
      price: {
        label: 'Preço',
        selfHosted: 'Grátis',
        free: `${f.zero}, sem cartão`,
        packs: `Pacotes de ${f.smallest.price} (${f.smallest.credits} créditos) até ${f.largest.price} (${f.largest.credits} créditos). Sem assinatura`,
      },
      agreed: 'Sob consulta',
      making: {
        label: 'Criar (editar, analisar, exportar, gráficos, narração)',
        selfHosted: 'Grátis, sem limites',
        hosted: 'Grátis, quanto você quiser',
      },
      downloads: {
        label: 'Exportações',
        selfHosted: 'Sem marca d’água, pronto para baixar',
        hosted:
          'Assistir e compartilhar de graça, com a marca d’água do cuttingfloor; baixar depois de removê-la',
      },
      removing: {
        label: 'Remover a marca d’água',
        selfHosted: 'Todo arquivo, sem créditos',
        hosted: `${cleanPrice}, uma vez por exportação`,
      },
      credits: {
        label: 'Créditos',
        selfHosted: 'Não precisa',
        free: `${f.free} ao se cadastrar`,
        bought: 'Quantos você comprar; nunca expiram',
      },
      largest: {
        label: 'Maior exportação',
        selfHosted: 'Qualquer tamanho, inclusive 4K',
        any: 'Qualquer tamanho',
        fourK: '4K (2160p)',
        capped: (side: number) => `${side}p; 4K não incluído`,
      },
      storage: {
        label: 'Armazenamento (total em uso)',
        selfHosted: 'O seu próprio disco',
        none: 'Sem limite',
        tb: (n: number) => `${n} TB`,
        gb: (n: number) => `${n} GB`,
      },
      judgments: {
        label: `Avaliação visual (${f.judgmentTools})`,
        hosted: 'Incluído, sem chave',
      },
      who: {
        label: 'Quem roda o servidor',
        selfHosted: 'Você, com Docker',
        hosted: 'A gente',
        enterprise: 'A gente, com servidores dedicados sob medida',
      },
    },
    keys: [
      {
        feature: 'Sincronia labial (redesenha a boca de quem fala para dizer novas palavras)',
        hosted:
          'Sua própria chave da sync. labs, salva na página da sua conta ou enviada como cabeçalho. A sync. labs cobra de você por segundo.',
        selfHosted: 'Sua própria chave da sync. labs como SYNC_API_KEY.',
      },
      {
        feature:
          'Avaliação visual: perguntas sobre frames, olhar um vídeo inteiro, achar momentos descritos em palavras',
        hosted: 'Incluído. Sem chave.',
        selfHosted: 'Uma chave da TypeSafe como TYPESAFE_API_KEY (typesafe.ai).',
      },
    ],
    everyPlan: [
      'Tire pausas, “é…”, “hã” e repetições direto da transcrição',
      'Legendas, com destaque palavra por palavra',
      'Narração com marcação de tempo palavra por palavra',
      'Áudio mixado no volume certo, ruído removido, música por baixo da voz',
      'Remoção de fundo e tela verde',
      'Títulos, textos animados e motion graphics',
      'Shorts verticais que acompanham os rostos',
      'Vídeo tremido estabilizado, voz separada da música',
      'Prévias e checagem de frames, para o seu assistente ver o próprio trabalho',
      'Exporte em MP4, ou leve para o Premiere, Final Cut ou Resolve',
    ],
    everyPlanLead: `Toda conta, inclusive a grátis, tem todas as ${f.toolCount} ferramentas, e criar é grátis. Você só paga para remover a marca d’água.`,
    makingFree:
      'Criar é grátis: importar, editar, legendar, analisar, exportar e fazer motion graphics e narrações quanto quiser. Refazer não custa nada.',
    marked,
    neverMarked,
    credit: {
      removing: `Remover a marca d’água custa ${cleanPrice} e libera o arquivo para download. O mínimo é ${f.stepCredits} crédito (o preço de uma imagem estática), e 4K custa o mesmo que HD. Você paga uma vez por exportação; os downloads seguintes saem sem marca d’água.`,
      signUp: `Uma conta nova ganha ${f.free} créditos grátis ao se cadastrar, sem cartão. Depois, compre créditos em pacotes quando precisar, a partir de ${fromPack}. Eles nunca expiram, e não há assinatura.`,
      outOf: `Sem créditos, tudo continua funcionando: criar, ver prévias, assistir às suas exportações e compartilhá-las com a marca d’água. Remover marcas d’água fica para quando você tiver créditos de novo. A gente te manda um e-mail quando restarem menos de ${f.low}. Se quiser, ative a recarga automática: a gente compra um pacote sempre que seus créditos estiverem acabando.`,
      selfHosted: 'Rodando na sua própria máquina, não há créditos nem marca d’água: sem limites.',
    },
    keepFiles: `Baixe o que quiser guardar: os links de download duram ${f.keptDays} dias, e os arquivos ficam guardados por ${f.keptDays} dias depois do último uso.`,
    kept,
    faqs: [
      {
        q: 'Posso hospedar eu mesmo de graça?',
        a: `Pode. O cuttingfloor é código aberto sob ${f.licence} e roda numa imagem Docker, a mesma que roda o serviço hospedado. Clone o repositório e rode docker compose up -d; seu assistente se conecta em ${f.localAddress}. Na sua própria máquina não há créditos, marca d’água nem limites. A sincronia labial precisa da sua própria chave da sync. labs e a avaliação visual precisa de uma chave da TypeSafe; todo o resto roda na imagem sem chave.`,
      },
      {
        q: 'Preciso das minhas próprias chaves de IA?',
        a: 'Na versão hospedada, só para a sincronia labial (create.lipsync), que usa a sua própria chave da sync. labs: salve na página da sua conta, onde só aparecem os quatro últimos caracteres, e a sync. labs cobra de você por segundo. Transcrições, narração, remoção de fundo, gráficos e avaliação visual estão incluídos. Na sua própria máquina, a sincronia labial precisa de SYNC_API_KEY e a avaliação visual (judge.ask, media.analyze look, media.seek) precisa de TYPESAFE_API_KEY.',
      },
      {
        q: 'O que acontece quando os créditos acabam?',
        a: `Nada para. Criar, prévias e exportações continuam funcionando, e você continua assistindo às suas exportações e compartilhando para discussão, com a marca d’água do cuttingfloor. Remover marcas d’água e baixar o arquivo limpo fica para quando você tiver créditos de novo; compre mais na página da sua conta. Você nunca é cobrado por nada além dos pacotes que compra. A gente te manda um e-mail quando restarem menos de ${f.low} créditos; ative a recarga automática e a gente compra o pacote que você escolher quando seus créditos estiverem acabando.`,
      },
      {
        q: 'Quanto custam os créditos?',
        a: `${f.packs.map((p) => `${p.price} por ${p.credits} créditos (${p.perCredit} cada)`).join(', ')}. Pacotes maiores saem mais baratos por crédito. Créditos comprados nunca expiram.`,
      },
      {
        q: 'O que é um crédito?',
        a: `Os créditos removem a marca d’água de uma exportação. O preço depende da duração do vídeo e aparece em cada vídeo antes de você pagar: um Short de ${f.shortSeconds} segundos custa ${f.shortCredits} crédito, uma imagem estática ${f.stepCredits}, e 4K custa o mesmo que HD. Você paga uma vez por exportação; os downloads seguintes saem sem marca d’água. Criar o vídeo não custa nada.`,
      },
      {
        q: 'Como é a marca d’água do cuttingfloor?',
        a: `${marked} A marca d’água é um “Cutting Floor AI” discreto, fixo no canto de cima, então dá para assistir, conferir e compartilhar o vídeo sem que ela atrapalhe; o vídeo também termina com alguns segundos da nossa tela final, com um código que abre a página dele. ${neverMarked}`,
      },
      {
        q: 'Tem alguma assinatura para cancelar?',
        a: 'Não. Você compra créditos em pacotes quando quiser, e nada se renova. A recarga automática fica desligada até você ativá-la, e dá para desligar quando quiser na página da sua conta. Créditos não usados de um pacote comprado nos últimos 14 dias são reembolsados se você pedir. Os pagamentos são processados pela Stripe.',
      },
      {
        q: 'Dá para testar de graça?',
        a: `Dá. Criar é grátis em toda conta, sem cartão: todas as ferramentas, exportações de até ${f.freeShortSide}p e ${f.freeStorageGb} GB de armazenamento, e você assiste a toda exportação e compartilha para discussão, com a marca d’água do cuttingfloor. Uma conta nova ganha ${f.free} créditos ao se cadastrar, para remover marcas d’água. Ou veja a demo ao vivo antes, sem cadastro.`,
      },
    ],
    page: {
      title: 'Preços: crie grátis, pague só para remover a marca d’água, sem assinatura',
      description: `cuttingfloor, o servidor MCP de edição de vídeo: criar é grátis, todas as ferramentas, sem cartão, e toda exportação pode ser assistida e compartilhada para discussão de graça, com a marca d’água do cuttingfloor. Remover a marca d’água, para baixar o arquivo, custa ${cleanPrice}; os pacotes de créditos, a partir de ${fromPack}, nunca expiram, sem assinatura. Empresarial sob consulta; grátis para rodar você mesmo, sem marca d’água (código aberto, ${f.licence}).`,
      crumb: 'Preços',
      label: 'Preços',
      h1: 'Crie grátis. Pague só para remover a marca d’água.',
      lede: `Edição, exportações, artes e narrações não custam nada, e você pode refazer quantas vezes quiser. Toda exportação sai de graça com a marca d’água do cuttingfloor, e você pode compartilhar para discussão; remover a marca d’água, para baixar o arquivo, custa ${cleanPrice}.`,
      ledeEm: `${f.free} créditos ao se cadastrar, depois pacotes a partir de ${fromPack}. Eles nunca expiram e não há assinatura. Ou rode você mesmo, grátis, sem marca d’água.`,
      selfCta: 'Rode você mesmo, grátis',
      share: {
        label: '01 / Compartilhar',
        h2: 'Compartilhe antes de pagar.',
        lede: 'Mande a cópia com marca d’água, de graça, para as pessoas que precisam opinar, junto com os documentos por trás dela. Elas assistem na página do vídeo, e o Kazi, uma IA que assistiu ao seu vídeo e leu os seus documentos, responde às perguntas delas, mesmo sem você por perto.',
        caption: 'Como funciona o compartilhamento para discussão · 1:03',
      },
      packs: {
        label: '02 / Créditos',
        h2: 'Compre só o que for usar.',
        lede: 'Os créditos removem a marca d’água, com preço conforme a duração de cada vídeo. Vendidos em pacotes, na página da sua conta. Pacotes maiores saem mais baratos por crédito. Ative a recarga automática e seus créditos nunca acabam.',
        cols: ['Pacote', 'Créditos', 'Por crédito'],
        credits: (n: string) => `${n} créditos`,
      },
      plans: {
        label: '03 / Jeitos de usar',
        h2: 'Escolha um.',
        cols: ['Opção', 'Preço', 'Para quem', 'Começar'],
      },
      every: {
        label: '04 / Para todos',
        h2: 'O que você ganha.',
        foot: 'Tudo, ferramenta por ferramenta:',
        features: 'Recursos',
      },
      compare: {
        label: '05 / Limites',
        h2: 'O que muda.',
        lede: 'A marca d’água, os créditos, o tamanho da exportação e o armazenamento. Seu primeiro pacote aumenta o limite de armazenamento do plano grátis. Preços em dólares americanos (US$).',
        caption:
          'O que cada opção inclui. Rodar na sua máquina é grátis; preços da versão hospedada em dólares americanos (US$).',
        feature: 'Recurso',
        stripe: 'Pagamentos pela Stripe; nada se renova.',
        terms: 'Termos',
        refunds: 'Reembolsos',
      },
      credits: { label: '06 / Créditos', h2: 'O que é um crédito.' },
      keys: {
        label: '07 / Chaves',
        h2: 'O que precisa da sua própria chave.',
        lede: 'Só isso. Todo o resto roda no servidor sem chave, na versão hospedada ou na sua máquina.',
        cols: ['Recurso', 'Ferramentas', 'Hospedado', 'Na sua máquina'],
      },
      self: {
        label: '08 / Na sua máquina',
        h2: 'Na sua máquina · Grátis',
        body: `O cuttingfloor é código aberto sob ${f.licence}. Ele roda numa imagem Docker (${f.image}), a mesma que roda o serviço hospedado. Você roda na sua própria máquina, sem marca d’água, sem limites e sem créditos, e usa suas próprias chaves para a sincronia labial e a avaliação visual (veja a tabela acima).`,
        connects: 'Seu assistente então se conecta em',
        setup: 'A configuração completa:',
        setupLink: 'Rode você mesmo',
        source: 'Código-fonte:',
      },
      faq: {
        label: '09 / Perguntas',
        h2: 'Perguntas frequentes.',
        more: 'Outra dúvida?',
        asPage: 'Esta página em',
        or: 'ou',
      },
    },
  };
};

const connect = (f: ConnectFacts) => ({
  title: 'Conecte o cuttingfloor ao Kazi, Claude, ChatGPT, Codex, Cursor e outros',
  description:
    'O cuttingfloor dá ao assistente de IA que você já usa ferramentas de edição de vídeo de verdade. Continue usando o Kazi, o Claude, o ChatGPT, o Codex, o Cursor ou qualquer app com MCP, adicione um endereço de servidor e entre na conta. Passo a passo para cada app.',
  lead: 'O cuttingfloor não é um editor com IA embutida. Ele dá ao assistente que você já usa as ferramentas para editar vídeo. Continue no app que você já usa, adicione um endereço de servidor e entre na conta.',
  leadEm:
    'Um só endereço funciona em todos os apps abaixo, e o seu app abre a tela de login para você.',
  crumb: 'Conectar',
  label: 'Conecte seu assistente',
  h1: 'Continue com o seu assistente. Agora ele edita vídeo.',
  jump: 'Três jeitos de usar: apps, REST, MCP',
  checked: 'Passos conferidos',
  checkedAfter: 'nas páginas de ajuda de cada app',
  apps: { label: '00 / Seu app', h2: 'Qual você usa?', aria: 'Escolha seu app' },
  how: {
    label: 'Como funciona',
    h2: 'Seu assistente edita. Você assiste.',
    steps: [
      {
        title: 'Você pede ao seu assistente.',
        text: 'No app que você já usa, diga o que quer: “Corta as pausas, coloca legendas grandes, deixa na vertical.”',
      },
      {
        title: 'Ele chama as ferramentas.',
        text: 'Seu assistente importa o vídeo, lê a transcrição e faz cada corte, legenda e mixagem, e cuida até da música, com as ferramentas de edição do cuttingfloor.',
      },
      {
        title: 'Cada edição volta com uma prévia.',
        text: 'Cada edição devolve uma nova versão da timeline e uma imagem dela, então seu assistente vê o que fez e corrige o que ficou errado. As versões anteriores continuam lá. Quando fica bom, ele exporta um MP4 e te passa o link.',
      },
      { title: 'Você guarda o que quiser.', text: f.keepFiles },
    ],
  },
  faq: { label: 'Perguntas', h2: 'Perguntas frequentes.' },
  faqs: [
    {
      q: 'Preciso entrar na conta para usar o cuttingfloor?',
      a: 'Precisa. Seu app de IA consegue ver a lista de ferramentas do cuttingfloor antes de você entrar, o que o padrão MCP permite (é a mesma lista para todo mundo e não faz nada sozinha), por isso o Claude pode dizer que o servidor não pediu login. Mesmo assim, toda ferramenta precisa do seu login no cuttingfloor, com OAuth: nada é editado, criado ou exportado até você entrar.',
    },
    {
      q: 'Como uso o Claude para editar vídeo?',
      a: `Adicione o cuttingfloor como conector personalizado: no claude.ai, abra Plugins, clique em Add, escolha Add custom connector e cole ${f.mcpUrl}. Escolha OAuth, ative Sign in when needed (em Other options, …) e clique em Add. Depois peça a edição numa conversa ou numa tarefa do Cowork. No Claude Code, rode claude mcp add --transport http cuttingfloor ${f.mcpUrl} e depois /mcp para entrar.`,
    },
    {
      q: 'O ChatGPT edita vídeo?',
      a: `Edita, com o cuttingfloor adicionado como plugin, no ChatGPT Plus, Pro ou num plano para empresas (não no plano grátis; não precisa do modo desenvolvedor). Abra chatgpt.com/plugins, clique em Add, escolha Add custom MCP server e cole ${f.mcpUrl} (Authentication já vem como OAuth), depois entre na página do cuttingfloor. Aí é só digitar @cuttingfloor numa conversa ou numa tarefa do ChatGPT Work.`,
    },
    {
      q: 'Existe um servidor MCP de edição de vídeo para o Codex?',
      a: `Existe: o cuttingfloor. Rode codex mcp add cuttingfloor --url ${f.mcpUrl} e depois codex mcp login cuttingfloor para entrar. A CLI do Codex, a extensão para IDE e o app do ChatGPT para computador usam as mesmas configurações, então adicionar uma vez vale para os três.`,
    },
    {
      q: 'Preciso instalar alguma coisa?',
      a: 'Não. A edição e a renderização rodam nos nossos servidores, e seu assistente se conecta a um endereço. Se preferir rodar no seu próprio computador, é grátis e de código aberto: veja Rode você mesmo.',
    },
    {
      q: 'Um script pode usar o cuttingfloor sem fazer login no navegador?',
      a: 'Pode. Crie uma chave na página da sua conta (ela começa com cf_) e faça o script enviá-la como Authorization: Bearer cf_… para o mesmo endereço.',
    },
    {
      q: 'Tem API REST e especificação OpenAPI?',
      a: `Tem. Toda ferramenta também pode ser chamada por HTTP simples: POST ${f.apiUrl}/v1/<tool> com os argumentos em JSON e uma chave da página da sua conta como Authorization: Bearer cf_…. A especificação OpenAPI em ${f.apiUrl}/openapi.json descreve todas as ferramentas, então geradores de código e clientes de API conseguem lê-la.`,
    },
  ],
  end: {
    start: 'Comece grátis',
    self: 'Rode você mesmo',
    demos: 'Veja em ação',
    skills: 'Skills',
  },
  client: {
    srName: ': como conectar o cuttingfloor',
    helpPage: (name: string) => `Página de ajuda do próprio ${name}`,
  },
  allow: {
    note: (name: string) =>
      `O ${name} faz o login pelo localhost no seu computador, então a página de login mostra um aviso amarelo antes de te mandar de volta para o ${name}. Clique em Allow access para terminar de conectar.`,
    why: 'Por quê?',
    more: 'Saiba mais na',
    spec: 'especificação do MCP',
    seen: 'O que você vai ver.',
    seenFor: (name: string) =>
      `O que você vai ver (aqui com o Codex; no seu caso, aparece o nome do ${name}).`,
    shotAlt:
      'A página de login do Codex: o que ele pode acessar, uma caixa amarela dizendo que o redirecionamento aponta para um aplicativo não verificado rodando na sua máquina, e o botão Allow access.',
  },
  videoInChat: 'Anexe seu vídeo na conversa. O ChatGPT passa para o cuttingfloor.',
  videoInLink: 'Seu assistente te dá um link para enviar o vídeo do celular ou do computador.',
});

const ways = (f: WaysFacts) => ({
  title: 'Como conectar o cuttingfloor: apps de IA, API REST e execução de código',
  description:
    'Edite vídeo no app de IA que você já usa (Kazi, ChatGPT, Claude Cowork, Codex ou o seu próprio), ou desenvolva com a API: chamadas REST do backend do seu app, ou código que um LLM roda num sandbox.',
  ways: {
    kazi: {
      name: 'Kazi',
      tag: 'O começo mais rápido',
      text: 'O nosso próprio assistente de IA, no celular ou no computador. Ele abre com um clipe de exemplo e edita no cuttingfloor. Nada para configurar.',
      links: ['Teste ao vivo, grátis', 'Como funciona'],
    },
    chatgpt: {
      name: 'ChatGPT',
      text: 'Adicione o cuttingfloor ao ChatGPT uma vez e depois peça a edição numa conversa: “tira as pausas deste vídeo”.',
      links: ['Configurar'],
    },
    'claude-cowork': {
      name: 'Claude Cowork',
      text: 'Mande seu vídeo para o Claude e diga o que quer. Ele faz a edição como uma tarefa enquanto você cuida de outras coisas.',
      links: ['Configurar'],
    },
    codex: {
      name: 'Codex',
      text: 'No app do Codex, na linha de comando ou no seu editor de código: uma linha adiciona o cuttingfloor, e você entra na conta uma vez.',
      links: ['Configurar'],
    },
    'your-app': {
      name: 'Seu próprio app de IA',
      text: 'Claude, Cursor, VS Code, Goose ou qualquer app que aceite um servidor MCP. Cole um endereço e o app abre a tela de login para você.',
      links: ['Escolha seu app'],
      snippet: 'O endereço',
    },
    rest: {
      name: 'API REST no seu app',
      tag: 'Para o backend do seu app',
      text: `Chame o cuttingfloor do seu próprio produto como qualquer outro serviço web: seu backend envia POST ${f.apiUrl}/v1/<tool> com os argumentos em JSON e recebe o resultado em JSON, com códigos de status HTTP de verdade quando uma chamada é recusada. Processos longos (importações, renderizações, exportações) respondem na hora com um job_id; use job.get para esperar o resultado. A especificação OpenAPI alimenta geradores de código e clientes de API.`,
      links: ['Criar uma chave de API', 'Especificação OpenAPI'],
      snippet: 'Uma primeira chamada',
    },
    'code-execution': {
      name: 'Execução de código',
      tag: 'O mais eficiente para LLMs',
      text: `Um LLM escreve código que chama a mesma API de dentro de um sandbox, e encadeia muitas edições numa só execução em vez de gastar uma rodada em cada chamada de ferramenta. Ele lê só as ferramentas de que precisa, em vez de carregar o schema de todas, e guarda resultados grandes em variáveis em vez de jogá-los no contexto. O sandbox só precisa alcançar ${f.apiUrl} com a sua chave.`,
      links: ['Criar uma chave de API', 'Especificação OpenAPI'],
      snippet: 'No sandbox (Python)',
    },
  } as Record<
    string,
    { name: string; tag?: string; text: string; links: string[]; snippet?: string }
  >,
  guides: [
    'Adicione edição de vídeo ao seu app',
    'Crie o seu próprio editor de vídeo',
    'Faça um editor de vídeo com vibe coding',
  ],
  faqs: [
    {
      q: 'Tem API REST e especificação OpenAPI?',
      a: `Tem. Cada ferramenta de edição é uma chamada REST, com correspondência um para um com as ferramentas MCP: POST ${f.apiUrl}/v1/<tool> com os argumentos em JSON e uma chave da página da sua conta como Authorization: Bearer cf_…. A API roda o mesmo código de ferramenta que o MCP, com as mesmas checagens, créditos e resultados. A especificação OpenAPI 3.1 em ${f.apiUrl}/openapi.json descreve todas as ferramentas, e as novas aparecem lá no dia em que são lançadas.`,
    },
    {
      q: 'Posso criar meu próprio app usando o cuttingfloor?',
      a: 'Pode. Seu backend chama a API REST com uma chave da página da sua conta, então seus usuários nunca precisam de uma conta no cuttingfloor. Toda chamada age como a sua conta e usa os créditos dela. Editar é grátis; uma exportação pronta vem em duas cópias: uma de revisão, com marca d’água, e uma limpa, que só gasta créditos na primeira vez que é aberta ou quando é liberada com export.release.',
    },
    {
      q: 'Um LLM pode chamar pela execução de código?',
      a: `Pode. Código rodando em qualquer sandbox que alcance ${f.apiUrl} chama POST /v1/<tool> com a sua chave. O modelo encadeia muitas edições numa só execução, lê só as ferramentas de que precisa na especificação OpenAPI e guarda resultados grandes em variáveis em vez de jogá-los no contexto, o que gasta bem menos tokens e rodadas do que chamar as ferramentas uma de cada vez.`,
    },
    {
      q: 'Como funcionam os processos longos e os erros?',
      a: 'Importações, análises, renderizações e exportações respondem na hora com um job_id. POST /v1/job.get com {"job_id": "…", "wait_seconds": 30} espera o processo terminar por até 30 segundos, e um processo concluído devolve o resultado e links de download assinados. Uma chamada recusada responde com um status de erro HTTP e {code, message, hint}; o hint diz o que fazer em vez disso. Toda edição devolve um novo timeline_id, e os anteriores continuam valendo.',
    },
    {
      q: 'Por quanto tempo os arquivos ficam guardados?',
      a: `${f.kept} Os links de download duram ${f.keptDays} dias, então guarde do seu lado os arquivos prontos que quiser manter.`,
    },
    {
      q: 'Posso rodar nos meus próprios servidores?',
      a: 'Pode. O cuttingfloor é código aberto e vem numa imagem Docker, o mesmo servidor da versão hospedada, com API REST e especificação OpenAPI incluídas. Veja Rode você mesmo (/self-host).',
    },
  ],
  page: {
    crumb: 'Como conectar',
    label: 'Como conectar',
    h1: 'Três jeitos de usar. Um editor.',
    lede: 'Faça vídeos no app de IA que você já usa, ou desenvolva com a API: do backend do seu app, ou de código que um LLM roda.',
    ledeEm: 'Escolha o que combina com você; todos editam do mesmo jeito.',
    jumpCreators: 'Eu faço vídeos',
    jumpBuilders: 'Eu programo',
    creators: {
      label: 'Criadores, estudantes, profissionais de marketing',
      h2: 'Eu faço vídeos.',
      lede: 'Use o app de IA que você já tem. Você entra na conta uma vez: sem chaves, sem código.',
    },
    builders: {
      label: 'Engenheiros e desenvolvedores',
      tag: 'Recomendado para engenheiros e desenvolvedores',
      h2: 'Eu programo.',
      lede: 'Uma API REST, dois jeitos de chamar: do backend do seu app, como qualquer serviço web, ou de código que um LLM roda num sandbox. Nos dois casos ela usa uma chave de API da página da sua conta, age como a sua conta e usa os créditos dela.',
      guides: 'Guias:',
    },
    questions: { label: 'Dúvidas de desenvolvedores', h2: 'Perguntas.' },
    end: {
      start: 'Comece grátis',
      keys: 'Suas chaves de API',
      setup: 'Configuração para cada app',
      self: 'Rode você mesmo',
    },
    graphic: {
      sources: [
        { title: 'Apps de IA', sub: 'Kazi · ChatGPT · Claude · Codex' },
        { title: 'Seu app', sub: 'REST · POST /v1/<tool>' },
        { title: 'Execução de código', sub: 'o código de um LLM, uma execução' },
      ],
      video: 'seu vídeo',
      caption:
        'Três jeitos de usar, um editor: um app de IA, as chamadas REST do seu app ou o código que um LLM roda mandam a edição para o cuttingfloor, que monta a timeline e devolve o vídeo pronto.',
    },
  },
});

const demos = {
  title: 'Demo ao vivo e grátis de edição de vídeo com IA: Kazi, Claude e ChatGPT editam via MCP',
  description:
    'Teste uma edição de vídeo com IA ao vivo no navegador, grátis e sem cadastro: o Kazi dá ao Big Buck Bunny um final mais feliz no cuttingfloor. Depois veja criadores editando clipes reais com o Kazi, o Claude ou o ChatGPT, antes e depois, passo a passo.',
  crumb: 'Exemplos',
  real: {
    label: 'Vídeos reais',
    h2: 'Ou veja edições de criadores reais.',
    lede: 'Cada um é um clipe real editado pelo próprio assistente de um criador com o cuttingfloor conectado: o que o criador pediu, cada passo que o assistente deu e o vídeo antes e depois.',
  },
  before: 'Antes',
  after: 'Depois',
  live: {
    videoName: 'Demo ao vivo: um assistente de IA dá ao Big Buck Bunny um final mais feliz',
    videoDescription:
      'O Kazi, um assistente de IA, edita o final do Big Buck Bunny pelo servidor MCP de edição de vídeo do cuttingfloor: encontra a cena final, cria uma animação de final feliz por cima e exporta o vídeo. Teste ao vivo, grátis, sem cadastro.',
    label: 'Demo ao vivo · Kazi',
    h1: 'Veja um assistente editar um vídeo, ao vivo.',
    lede: 'Um clique abre o Kazi no seu navegador. Ele pega o último minuto do Big Buck Bunny, dá um final mais feliz ao filme com uma animação sobre a cena final e mostra o vídeo pronto. Cada passo aparece enquanto acontece.',
    facts: ['Grátis', 'Poucos minutos', 'Sem cadastro, nada para instalar'],
    go: 'Começar a demo ao vivo',
    keepGoing:
      'Quer continuar? Depois o Kazi pede o seu e-mail: cadastre-se grátis para guardar a conversa e editar os seus próprios vídeos.',
    oneWay:
      'O Kazi é só um jeito de começar. O cuttingfloor é um servidor MCP, então ChatGPT, Claude, Codex ou qualquer app com MCP se conecta direto a ele, com as mesmas ferramentas:',
    connectYours: 'conecte o seu',
    whatIsMcp: 'o que é MCP?',
    steps: [
      'Abre o último minuto do Big Buck Bunny',
      'Encontra a cena final',
      'Cria uma animação de final feliz por cima',
      'Exporta o vídeo',
      'Mostra o vídeo para você na conversa',
    ],
    caption:
      'O fim de uma execução real. O Kazi cria um final novo a cada vez, então o seu vai sair um pouco diferente. Big Buck Bunny © Blender Foundation,',
  },
};

const SIGN_IN_REQUIRED =
  'O login é obrigatório. Antes de você entrar, um app consegue ver a lista de ferramentas do cuttingfloor, como o padrão MCP permite, por isso o Claude pode dizer que o servidor não pediu login. Toda ferramenta precisa do seu login no cuttingfloor (OAuth): nada é editado, criado ou exportado sem ele.';

const CHATGPT_PLANS =
  'Quem pode adicionar: ChatGPT Plus, Pro, Business, Enterprise e Edu, na web. Não no plano grátis. Não precisa do modo desenvolvedor. Num workspace Business, Enterprise ou Edu, um administrador primeiro libera servidores MCP personalizados para o workspace.';

const clients = {
  kazi: {
    where: 'Web, celular, mensagens de texto e reuniões',
    steps: [
      'Abra o Kazi em app.apifunnel.ai e entre na conta.',
      'O cuttingfloor já vem integrado ao Kazi: não há nada para conectar nem endereço para colar. O endereço do servidor é só para outros apps, como ChatGPT e Claude.',
      'Peça a edição. O Kazi te dá um link para enviar seu vídeo do celular ou do computador.',
    ],
    snippets: ['Abrir o Kazi'],
    docsLabel: 'Sobre o Kazi',
  },
  claude: {
    where: 'claude.ai na web e o app para computador',
    steps: [
      'No claude.ai, abra Plugins (claude.ai/plugins) e clique em Add, no canto superior direito.',
      'Escolha Add custom connector.',
      `Cole ${MCP_URL} em Server URL e clique em Continue.`,
      'O Claude já vem com No sign-in (Detected) selecionado. Abra Sign-in method e escolha OAuth.',
      'Aí o Claude diz que o servidor não pediu login. É normal: o cuttingfloor pede quando uma ferramenta é usada. Em Other options, clique em … e ative Sign in when needed. Mantenha o cliente OAuth do Claude (CIMD) e clique em Add.',
      'O cuttingfloor agora aparece em Your plugins, como Active.',
      'Numa conversa, peça uma edição. Na primeira vez, o Claude pede para você entrar no cuttingfloor.',
      'Se o Claude não usar o cuttingfloor, clique em + na conversa, depois em Connectors, e confira se o cuttingfloor está ativado.',
    ],
    shots: {
      0: 'O canto superior direito de Plugins no claude.ai, com o botão Add em destaque',
      1: 'O menu Add com Add custom connector em destaque',
      2: 'Add custom connector, com o endereço do cuttingfloor em Server URL e Continue em destaque',
      3: 'A lista Sign-in method, em No sign-in (Detected), com OAuth em destaque',
      4: 'Sign-in method em OAuth, e o botão … em Other options em destaque, onde fica Sign in when needed',
      5: 'Your plugins no claude.ai, com CuttingfloorAI listado como Active',
    },
    snippets: ['O endereço para colar'],
    notes: [
      SIGN_IN_REQUIRED,
      'Funciona no Free, Pro, Max, Ultra, Team e Enterprise. Contas Free podem adicionar um conector personalizado.',
      'No Team e no Enterprise, um proprietário adiciona primeiro em Organization settings → Connectors → Add → Custom → Web. Depois cada pessoa clica em Connect em Customize → Connectors.',
      'Os apps do Claude para celular usam os conectores que você adicionou na web, mas não conseguem adicionar novos.',
    ],
  },
  'claude-cowork': {
    where: 'O app do Claude para computador, a web e o Chrome',
    steps: [
      'Adicione o cuttingfloor como conector no Claude, como acima. O Cowork usa os mesmos conectores da sua conta do Claude.',
      'Comece uma tarefa no Cowork e peça a edição. Ele chama as ferramentas do cuttingfloor enquanto trabalha.',
    ],
    snippets: ['O endereço para colar'],
    notes: [
      'O Cowork está no Pro, Max, Ultra, Team e Enterprise.',
      'No Team e no Enterprise, o Cowork pede que você aprove cada passo que muda alguma coisa, a menos que um administrador ative “Allow ‘Always allow’ for connector tools”.',
    ],
  },
  'claude-code': {
    where: 'Terminal',
    steps: [
      'Rode o comando abaixo.',
      'Dentro do Claude Code, digite /mcp e entre na conta na página que abrir.',
    ],
    snippets: ['Rode num terminal', 'Para todos num projeto (.mcp.json)'],
    notes: [
      'Adicione --scope project para compartilhar pelo .mcp.json do projeto, ou --scope user para todos os seus projetos.',
    ],
  },
  chatgpt: {
    where: 'chatgpt.com (adicione na web)',
    steps: [
      'No chatgpt.com, num navegador, abra Plugins (chatgpt.com/plugins) e clique em Add, no canto superior direito.',
      'Escolha Add custom MCP server.',
      `Dê o nome cuttingfloor e cole ${MCP_URL} em Server URL. Authentication já vem como OAuth: deixe assim.`,
      'Marque I understand and want to continue e clique em Create as a plugin.',
      'Clique em Continue to cuttingfloor, entre na conta na página do cuttingfloor que abrir e clique em Allow access.',
      'Numa conversa, digite @ e escolha cuttingfloor, depois diga o que quer.',
    ],
    shots: {
      0: 'O topo de Plugins no chatgpt.com, com o botão Add em destaque',
      1: 'O menu Add com Add custom MCP server em destaque',
      2: 'Add custom MCP server, com Name cuttingfloor, o Server URL do cuttingfloor e Authentication OAuth em destaque',
      3: 'I understand and want to continue marcado, e Create as a plugin em destaque',
      4: 'O cartão do cuttingfloor com Continue to cuttingfloor em destaque',
      5: 'Uma conversa no ChatGPT com @cutt digitado e cuttingfloor em destaque na lista',
    },
    snippets: ['O Server URL'],
    notes: [
      SIGN_IN_REQUIRED,
      CHATGPT_PLANS,
      'No Business, só administradores e proprietários podem adicionar um servidor MCP personalizado. No Enterprise e no Edu, administradores e proprietários podem, e um administrador pode liberar para outros membros. Se Add custom MCP server não aparecer em Add, peça ao administrador do seu workspace para liberar servidores MCP personalizados.',
      'Adicione no chatgpt.com, num navegador: a página de ajuda da OpenAI diz que servidores MCP personalizados só podem ser adicionados na web.',
    ],
  },
  'chatgpt-work': {
    where: 'ChatGPT na web e o app para computador',
    steps: [
      'Adicione o cuttingfloor como plugin no ChatGPT, como acima.',
      'Comece uma tarefa no Work e digite @cuttingfloor com a edição que você quer.',
    ],
    snippets: ['Numa tarefa do Work'],
    notes: ['Os administradores do workspace escolhem quais plugins o Work pode usar.'],
  },
  codex: {
    where: 'CLI, extensão para IDE e o app do ChatGPT para computador',
    steps: [
      'Rode o primeiro comando abaixo para adicionar o cuttingfloor.',
      'Rode codex mcp login cuttingfloor e entre na conta no navegador.',
      'Na extensão para IDE: menu da engrenagem → MCP servers → add, depois Restart extension.',
      'No app para computador: Settings → MCP servers → Add server, escolha Streamable HTTP, cole o endereço, Save and Restart e depois clique em Authenticate.',
    ],
    snippets: ['Rode num terminal', '~/.codex/config.toml'],
    notes: [
      'A CLI, a extensão para IDE e o app para computador usam o mesmo ~/.codex/config.toml, então adicionar uma vez vale para os três.',
    ],
  },
  cursor: {
    where: 'Editor para computador',
    steps: [
      'Clique em Add to Cursor abaixo, ou cole a configuração em ~/.cursor/mcp.json (ou .cursor/mcp.json num projeto).',
      'O Cursor abre a tela de login na primeira vez que você usar uma ferramenta.',
    ],
    snippets: ['~/.cursor/mcp.json'],
    install: 'Add to Cursor',
    notes: [
      'Administradores de equipe podem compartilhar com todos em Dashboard → Plugins & MCPs.',
    ],
  },
  'vs-code': {
    where: 'VS Code com o Copilot',
    steps: [
      'Abra a Command Palette e rode MCP: Add Server.',
      'Escolha HTTP, cole o endereço, dê o nome cuttingfloor e escolha Global.',
      'Inicie o servidor e entre na conta quando o VS Code pedir.',
    ],
    snippets: ['Ou rode num terminal', '.vscode/mcp.json'],
    notes: [
      'No Copilot Business e Enterprise, um administrador precisa ativar os servidores MCP no Copilot primeiro (Settings → Copilot → Policies).',
    ],
  },
  antigravity: {
    where: 'Terminal e o editor Antigravity',
    steps: [
      'Adicione o cuttingfloor em ~/.gemini/config/mcp_config.json (ou .agents/mcp_config.json num projeto).',
      'Rode /mcp para conferir se ele está lá, e entre na conta quando ele pedir.',
      'No editor Antigravity: … → MCP Servers → Manage MCP Servers → View raw config, e adicione as mesmas linhas.',
    ],
    snippets: ['~/.gemini/config/mcp_config.json'],
    notes: [
      'A Antigravity CLI substituiu a Gemini CLI em junho de 2026. Ela usa serverUrl, não httpUrl.',
    ],
  },
  zed: {
    where: 'Editor para computador',
    steps: [
      'Abra Settings → AI → MCP Servers → Add Server → Add Remote Server e cole o endereço.',
      'Ou adicione as linhas abaixo no seu settings.json.',
      'O Zed abre a tela de login para você.',
    ],
    snippets: ['settings.json'],
  },
  goose: {
    where: 'App para computador e CLI',
    steps: [
      'Clique em Add to Goose abaixo, ou no app para computador abra Extensions → Add custom extension.',
      'Na CLI, rode goose configure → Add Extension → Remote Extension (Streamable HTTP) e cole o endereço.',
      'O Goose abre a tela de login para você.',
    ],
    snippets: ['~/.config/goose/config.yaml'],
    install: 'Add to Goose',
  },
  any: {
    where: 'Qualquer coisa que aceite um servidor MCP remoto',
    steps: [
      `Adicione um servidor remoto em ${MCP_URL}. Ele usa Streamable HTTP.`,
      'Seu app abre a página de login do cuttingfloor (OAuth). Entre na conta, e pronto: está conectado.',
      'Para um script sem navegador, crie uma chave na página da sua conta (ela começa com cf_) e envie como cabeçalho.',
      `Código que não fala MCP chama as mesmas ferramentas por HTTP simples, com a mesma chave: POST ${API_URL}/v1/<tool>, com todas as ferramentas descritas em ${API_URL}/openapi.json.`,
    ],
    snippets: [
      'A maioria dos apps (mcpServers)',
      'Um script, com uma chave da página da sua conta',
      'HTTP simples, com a mesma chave',
    ],
  },
};

export const PT: TranslatedWords = { pricing, connect, ways, demos, clients };
