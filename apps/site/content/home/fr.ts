import type { Facts, HomeText } from './text.ts';

/** "0,75 crédit", "2 crédits": French writes the decimal comma and keeps the singular under 2. */
const credit = (n: string) => `${n.replace('.', ',')} ${Number(n) >= 2 ? 'crédits' : 'crédit'}`;

export const fr: HomeText = {
  meta: {
    title:
      'cuttingfloor (Cutting Floor) : serveur MCP de montage vidéo pour Kazi, ChatGPT, Claude et Codex',
    description: (f: Facts) =>
      `Le serveur MCP de montage vidéo pour Kazi, ChatGPT, Claude, Codex et Cursor. La boîte à outils vidéo et motion design la plus complète pour votre assistant : collez une adresse MCP et votre assistant IA reçoit ${f.tools} outils de montage. Il coupe d’après la transcription, sous-titre, mixe, crée musique et graphismes, et exporte de vraies vidéos, en vérifiant son travail au fur et à mesure. Regardez une démo gratuite en direct, sans inscription. Open source : hébergez-le vous-même gratuitement, ou utilisez la version hébergée.`,
    share: 'cuttingfloor : le serveur MCP de montage vidéo. Regardez une démo gratuite en direct',
  },
  hero: {
    tagline: 'le MCP de montage vidéo pour les créateurs',
    solved: ['Le montage vidéo,', 'réglé.'],
    openKazi: 'Ouvrir Kazi',
    lede: 'Une seule connexion MCP.',
    ledeMore:
      'Votre assistant IA coupe, sous-titre et mixe, puis vous rend un fichier qu’un monteur humain peut finir.',
    worksIn: 'Un serveur MCP pour',
    start: 'Commencer gratuitement',
    watch: 'Voir le montage',
    openSource: 'Open source',
    selfHost: 'auto-hébergement gratuit',
  },
  floor: {
    aria: 'Un assistant qui monte via MCP',
    label: '01 / La table de montage',
    caption: 'Montage vidéo par IA : votre assistant, un serveur MCP, un appel par modification',
  },
  demos: {
    aria: 'Avant et après',
    label: '02 / Avant et après',
    head: 'De vrais clips, montés sur simple demande.',
    lede: 'Des créateurs ont connecté cuttingfloor à leur Kazi, leur ChatGPT ou leur Claude. Touchez un exemple pour voir la demande et chaque étape.',
    all: 'Tous les exemples',
  },
  toolkit: {
    aria: 'La boîte à outils',
    label: '03 / La boîte à outils',
    head: 'La boîte à outils vidéo et motion design la plus complète pour votre assistant.',
    lede: (f: Facts) =>
      `CapCut, Premiere et After Effects savent faire presque tous les montages, à condition qu’un monteur professionnel soit aux commandes. Maintenant, vous en avez un : Kazi, ChatGPT ou Claude. Les autres MCP de montage vidéo hébergés sont des logiciels de montage avec leur propre IA intégrée. cuttingfloor, ce ne sont que les outils : ${f.tools} au total, assez élémentaires pour se combiner à l’infini. L’assistant que vous utilisez déjà peut ainsi faire pratiquement tous les montages d’un logiciel de bureau.`,
    line: 'Vous apportez l’intelligence. Nous apportons les outils.',
    caption: 'Ce qu’on fait dans un logiciel de montage, et les outils qu’appelle votre assistant',
    reach: 'Dans un logiciel de montage',
    tools: 'Outils',
    rows: [
      'Trims ripple, roll, slip et slide',
      'Rampes de vitesse, lecture inversée et arrêts sur image',
      'Position, échelle, rotation et opacité en images clés',
      'Masques et modes de fusion',
      'Calques d’effets et séquences imbriquées',
      'Étalonnage, LUT, fond vert, flou et glitch',
      'Suppression de l’arrière-plan, stabilisation et upscaling',
      'Motion design, titres et sous-titres calés mot à mot',
      'Un mixage complet : volume en images clés, EQ, compresseur, stems, limiteur',
      'Musique composée en couches : instruments, batterie, notes et effets',
      'Suivi des visages et des objets, repérage des beats et des scènes',
      'Export vers Premiere, Final Cut ou Resolve',
    ],
    reel: 'Fait ici : une vidéo explicative de 24 minutes, chaque diapo dessinée avec create.motion, chaque coupe placée par un assistant. En voici treize secondes.',
    everyTool: 'Tous les outils',
    compare: 'Comparaison avec les autres MCP vidéo',
  },
  session: {
    aria: 'Une session',
    label: '04 / Une session',
    head: 'Le montage vidéo par IA, un appel d’outil à la fois.',
    headMore: 'En voici un exemple.',
    note: 'Chaque modification est un appel d’outil. Chaque appel renvoie une timeline et une image du résultat, pour que l’assistant voie ce qu’il a fait avant de livrer.',
    lines: [
      'Fais de mon interview de 40 minutes un teaser vertical de 60 secondes. Avec sous-titres, et assez fort pour un téléphone.',
      'C’est parti. J’importe d’abord la vidéo et je lis la transcription.',
      'J’ai la transcription. Trois passages disent l’essentiel, je garde ceux-là.',
      'Je vérifie mon travail avant de livrer.',
      'Terminé. 58 secondes, sous-titré, −14 LUFS, et tout est validé par mes propres vérifications. Voici le fichier.',
    ],
    captions: [
      ['Personne', 'ne', 'regarde', 'quarante', 'minutes.'],
      ['On', 'regarde', 'une', 'phrase.'],
      ['Alors', 'va', 'droit', 'au', 'but.'],
    ],
  },
  problems: {
    aria: 'Les problèmes réglés',
    label: '05 / Réglé',
    head: 'Les tâches qui vous mangent la semaine.',
    lede: 'Les étapes de montage que les créateurs détestent le plus, celles où les outils de montage IA se plantent encore, et ce que votre assistant en fait ici.',
    caption: 'Cinq des tâches de montage les plus longues',
    problem: 'Le problème',
    answer: 'Ce que fait votre assistant avec cuttingfloor',
    tools: 'Outils',
    pains: [
      {
        pain: 'Couper les « euh », les blancs et les faux départs',
        answer:
          'Coupe en suivant le minutage de chaque mot et les moments exacts où la parole commence et s’arrête, jamais au milieu d’un mot, puis adoucit chaque coupe pour que rien ne saute.',
      },
      {
        pain: 'Des sous-titres calés et mis en forme à la main',
        answer:
          'Des sous-titres tirés directement du minutage des mots de la transcription, chaque mot mis en valeur au moment où il est dit, et un style qu’on change pour tous les sous-titres d’un coup.',
      },
      {
        pain: 'Trouver du B-roll qui colle à ce qui est dit',
        answer:
          'Trouve des plans à partir d’une simple description, les pose sur les mots qui les appellent, ou crée la capture d’écran ou le visuel qu’il faut.',
      },
      {
        pain: 'Choisir la meilleure prise',
        answer:
          'Lit la transcription de chaque prise, compare les versions de chaque réplique et garde la plus propre.',
      },
      {
        pain: 'Passer une vidéo horizontale en vertical',
        answer:
          'Suit les visages dans le plan et les garde dans le cadre en 9:16, avec un fond flouté quand il n’y a pas de visage.',
      },
    ],
    everything: 'Tout ce qu’il sait faire',
    wrong: 'Là où les autres outils de montage IA se trompent',
  },
  ask: {
    aria: 'Que demander',
    label: '06 / Demandez',
    head: 'Dites-le comme vous le diriez à un monteur.',
    lede: 'Pas besoin de savoir prompter, ni de toucher à une timeline. Rattrapez une prise, raccourcissez, ou créez ce qui vous manque.',
  },
  pricing: {
    label: '07 / Tarifs',
    head: 'Créez gratuitement. Payez seulement pour retirer le filigrane.',
    lede: (f: Facts) =>
      `Le montage, les exports, les graphismes et les voix off ne coûtent rien, et recommencer est gratuit. Chaque export se regarde gratuitement avec un filigrane cuttingfloor, et vous pouvez le partager en mode discussion ; retirer le filigrane pour télécharger le fichier coûte des crédits, selon la durée de la vidéo (un Short de ${f.shortSeconds} secondes coûte ${credit(f.shortCredits)}). Les crédits s’achètent par packs, à partir de ${f.packPrice} les ${f.packCredits} crédits : ils n’expirent jamais, et il n’y a pas d’abonnement. Hébergez cuttingfloor vous-même et tout est gratuit, sans filigrane.`,
    prices: 'Voir les tarifs',
    runIt: 'Auto-hébergement',
  },
  questions: {
    label: '08 / Questions',
    head: 'Questions fréquentes.',
    faqs: (f: Facts) => [
      {
        q: 'Qu’est-ce qu’un serveur MCP de montage vidéo ?',
        a: `Le MCP (Model Context Protocol) est la façon dont les apps d’IA comme Kazi, ChatGPT et Claude se connectent à des outils extérieurs. cuttingfloor est un serveur MCP : ajoutez son adresse (${f.mcp}) à votre app d’IA comme connecteur, connectez-vous, et l’IA peut couper, sous-titrer, mixer et exporter votre vidéo avec ${f.tools} outils de montage. Kazi l’intègre déjà, il n’y a donc rien à y ajouter.`,
      },
      {
        q: 'Peut-on essayer le montage vidéo par IA sans s’inscrire ?',
        a: 'Oui. La démo en direct de la page Exemples ouvre Kazi dans votre navigateur, gratuitement, sans inscription et sans rien installer. Kazi offre à Big Buck Bunny une fin plus heureuse sur cuttingfloor et vous montre la vidéo finie, en affichant chaque étape en direct. Cela prend quelques minutes.',
      },
      {
        q: 'Claude peut-il monter des vidéos ?',
        a: 'Oui, avec cuttingfloor connecté. Claude (web, app de bureau et Claude Code) appelle les outils de cuttingfloor pour importer vos rushes, les transcrire, couper sur les mots, ajouter des sous-titres, mixer le son et exporter un MP4. Dans Claude, ouvrez « Customize → Connectors », cliquez sur « + Add », puis sur « Add custom connector » ; dans Claude Code, lancez claude mcp add.',
      },
      {
        q: 'ChatGPT peut-il monter des vidéos ?',
        a: 'Oui. Dans ChatGPT, ouvrez « Plugins », cliquez sur « + », choisissez « Add custom MCP server », collez l’adresse de cuttingfloor, réglez « Authentication » sur « OAuth » (pour que ChatGPT ouvre la page de connexion) et connectez-vous. Demandez ensuite le montage que vous voulez, dans une conversation ou une tâche ChatGPT Work.',
      },
      {
        q: 'Existe-t-il une app de montage vidéo pour ChatGPT ?',
        a: `Oui : cuttingfloor se connecte à ChatGPT comme app MCP. Ouvrez « Plugins », cliquez sur « + », choisissez « Add custom MCP server », collez ${f.mcp}, réglez « Authentication » sur « OAuth » et connectez-vous. Demandez ensuite à ChatGPT de couper, sous-titrer ou mixer votre vidéo, et il vous rend un vrai MP4.`,
      },
      {
        q: 'Comment ajouter un serveur MCP de montage vidéo à Cursor ?',
        a: `Ajoutez cuttingfloor à ~/.cursor/mcp.json avec l’adresse ${f.mcp}. Cursor ouvre la page de connexion la première fois qu’un outil se lance. La même adresse marche dans Claude, VS Code et tout client qui accepte les serveurs MCP distants. Kazi intègre cuttingfloor et n’a besoin d’aucune adresse.`,
      },
      {
        q: 'Qu’est-ce que le montage vidéo agentique ?',
        a: 'Un agent IA monte lui-même la vidéo : il lit les rushes, décide des coupes, les fait avec de vrais outils de montage et vérifie le résultat avant de le rendre. cuttingfloor donne ces outils à l’agent ; vous dites ce que vous voulez.',
      },
      {
        q: 'Existe-t-il une API de montage vidéo pour les agents IA ?',
        a: `cuttingfloor en est une : ${f.tools} outils via MCP, de clip.add et caption.add à audio.set_master et export.video. Chaque modification renvoie une nouvelle timeline et un aperçu, pour que l’agent voie ce qu’il a fait et puisse revenir en arrière. La liste complète est sur la page Fonctions.`,
      },
      {
        q: 'L’IA peut-elle monter une vidéo comme CapCut ou Premiere ?',
        a: `Oui, avec cuttingfloor connecté. Votre assistant reçoit les outils d’un logiciel de montage : trims ripple, roll, slip et slide, rampes de vitesse, images clés, masques, modes de fusion, calques d’effets, séquences imbriquées, étalonnage et LUT, fond vert, sous-titres, motion design, un mixage complet et de la musique composée en couches pour coller aux coupes, ${f.tools} outils en tout. Kazi, ChatGPT ou Claude décide du montage et le réalise, un appel d’outil à la fois, et peut exporter la timeline vers Premiere, Final Cut ou Resolve.`,
      },
      {
        q: 'Existe-t-il un MCP pour le motion design ?',
        a: 'Oui. L’outil create.motion de cuttingfloor transforme en vidéo n’importe quel HTML animé écrit par votre assistant, à l’image près et sur fond transparent : titres, bandeaux, graphiques et diapos explicatives se posent sur les images dans la même timeline. Titres, sous-titres, images clés et modes de fusion sont aussi des outils.',
      },
      {
        q: 'En quoi cuttingfloor est-il différent des autres MCP vidéo ?',
        a: 'Les autres MCP de montage vidéo hébergés sont des logiciels de montage avec leur propre IA intégrée (invideo, Vidova, CutClip, Tella, OpusClip, Descript) : leur MCP est une porte d’entrée vers leur app. cuttingfloor n’a ni assistant de chat à lui, ni app à ouvrir : votre IA mène la conversation et décide du montage, et cuttingfloor lui donne les outils de montage, plus Jev, son propre modèle de vision, pour vérifier les images. Et comme il est open source, vous pouvez faire tourner le même serveur vous-même. La page Comparer donne les détails.',
      },
      {
        q: 'cuttingfloor est-il un logiciel de montage avec une IA intégrée ?',
        a: 'Non. Il n’a pas d’assistant de chat à lui : votre propre IA (Kazi, ChatGPT, Claude, Codex, Cursor) mène la conversation et fait chaque coupe avec les outils de montage de cuttingfloor. cuttingfloor utilise bien son propre modèle de vision, Jev, pour vérifier les images quand votre IA le demande. Le montage reste une timeline que vous pouvez modifier, pas un rendu figé.',
      },
      {
        q: 'Codex peut-il monter des vidéos ?',
        a: `Oui. Lancez codex mcp add cuttingfloor --url ${f.mcp}, puis codex mcp login cuttingfloor. La même configuration marche dans la CLI Codex, son extension pour IDE et l’app de bureau.`,
      },
      {
        q: 'Est-ce que ça marche dans Claude Cowork et ChatGPT Work ?',
        a: 'Oui. Ajoutez cuttingfloor comme connecteur personnalisé dans Claude (Cowork utilise les mêmes connecteurs) ou comme plugin MCP personnalisé dans ChatGPT, puis demandez le montage dans une tâche Cowork ou Work.',
      },
      {
        q: 'Quels assistants sont compatibles ?',
        a: 'Tout client MCP qui accepte les serveurs distants : Kazi, Claude (web, bureau, Cowork et Code), ChatGPT et ChatGPT Work, Codex, Cursor, VS Code avec Copilot, Zed, Goose, et tout ce qui est construit avec les SDK MCP.',
      },
      {
        q: 'Où vont mes vidéos ?',
        a: 'Sur nos serveurs, le temps que vous travailliez dessus. Les médias et les rendus sont supprimés sept jours après leur dernière utilisation, les timelines après un jour sans utilisation, et les liens de téléchargement restent valables sept jours : téléchargez donc ce que vous voulez garder. Personne d’autre ne peut les voir.',
      },
      {
        q: 'Que se passe-t-il quand je n’ai plus de crédits ?',
        a: 'Rien ne s’arrête : le montage, les aperçus et les exports continuent de marcher, et chaque export se regarde et se partage toujours en mode discussion, avec un filigrane cuttingfloor. Pour retirer le filigrane et télécharger le fichier, il suffit d’acheter des crédits sur la page de votre compte. Les packs n’expirent jamais, rien ne se renouvelle, et rien d’autre ne vous est jamais facturé. Nous vous envoyons un e-mail quand il vous en reste peu, et la recharge automatique peut acheter un pack pour vous.',
      },
      {
        q: 'Puis-je l’héberger moi-même gratuitement ?',
        a: `Oui. cuttingfloor est open source (${f.licence}) et tourne dans une seule image Docker sur votre propre machine : clonez le dépôt et lancez docker compose up -d. La version hébergée est la même image, gérée pour vous, sans rien installer.`,
      },
      {
        q: 'Ai-je besoin de mes propres clés d’IA ?',
        a: 'Seulement pour la synchronisation labiale (lip-sync), qui utilise votre propre clé sync. labs. Transcriptions, voix off, suppression de l’arrière-plan, stems, stabilisation et graphismes tournent dans cuttingfloor sans clé. En auto-hébergement, les outils de jugement visuel (judge.ask, look et media.seek) ont aussi besoin d’une clé TypeSafe ; en version hébergée, ils sont inclus.',
      },
    ],
  },
};
