import { API_URL, MCP_URL } from '../clients.ts';
import type { ConnectFacts, PricingFacts, WaysFacts } from './facts.ts';
import type { TranslatedWords } from './types.ts';

// The words of /pricing, /connect, /how-to-connect and /demos in French (France and francophone
// Africa), the same shape as en.ts. Apps' own button and menu names stay in English, as the
// screenshots show them.

const pricing = (f: PricingFacts) => {
  const cleanPrice = `des crédits, selon la durée de la vidéo (un Short de ${f.shortSeconds} secondes coûte ${f.shortCredits} crédit)`;
  const fromPack = `${f.smallest.price} les ${f.smallest.credits} crédits`;
  const marked =
    'Chaque export, vidéo, GIF ou image, est gratuit avec un filigrane cuttingfloor : vous le regardez dans le lecteur à côté de votre conversation et sur sa propre page, où vous pouvez le partager en mode discussion. Il se télécharge une fois le filigrane retiré.';
  const neverMarked =
    'L’audio (WAV, MP3, voix off), les sous-titres et transcriptions, les fichiers de projet (SRT, VTT, FCPXML, OTIO, EDL) et les fichiers que vous avez envoyés vous-même ne portent jamais de filigrane.';
  const kept = `Sur la version hébergée, les médias et les exports sont conservés ${f.keptDays} jours et les timelines ${f.timelineHours} heures, après leur dernière utilisation.`;
  return {
    cleanPrice,
    fromPack,
    plans: {
      free: { name: 'Gratuit', note: 'Tous les outils, sans carte bancaire.' },
      credits: {
        name: 'Paiement à l’usage',
        note: 'Achetez des crédits quand vous en avez besoin. Ils n’expirent jamais.',
      },
      enterprise: {
        name: 'Entreprise',
        note: 'Pour les équipes dont les assistants montent des vidéos toute la journée. Crédits, postes et serveurs dédiés sur mesure.',
      },
    },
    freePrice: f.zero,
    freePer: 'sans carte bancaire',
    contactPrice: 'Parlons-en',
    packPrice: `À partir de ${f.smallest.price}`,
    packPer: `les ${f.smallest.credits} crédits`,
    selfHosted: {
      name: 'Auto-hébergé',
      price: 'Gratuit',
      note: `Open source sous licence ${f.licence}. La même image Docker que celle de la version hébergée, sur votre propre machine : sans filigrane, sans limite, sans crédits. Utilisez vos propres clés pour les fonctions qui en demandent une.`,
      cta: 'Auto-hébergement',
    },
    startFree: 'Commencer gratuitement',
    emailUs: 'Écrivez-nous',
    marks: { included: 'Inclus', not: 'Non inclus', key: 'Votre propre clé' },
    rows: {
      price: {
        label: 'Prix',
        selfHosted: 'Gratuit',
        free: `${f.zero}, sans carte bancaire`,
        packs: `Packs de ${f.smallest.credits} crédits à ${f.smallest.price} jusqu’à ${f.largest.credits} crédits à ${f.largest.price}. Sans abonnement.`,
      },
      agreed: 'Sur devis',
      making: {
        label: 'Création (montage, analyse, export, graphismes, voix off)',
        selfHosted: 'Gratuit, sans limite',
        hosted: 'Gratuit, autant que vous voulez',
      },
      downloads: {
        label: 'Exports',
        selfHosted: 'Sans filigrane, à télécharger',
        hosted:
          'Regardés et partagés gratuitement avec un filigrane cuttingfloor ; téléchargeables une fois le filigrane retiré',
      },
      removing: {
        label: 'Retirer le filigrane',
        selfHosted: 'Chaque fichier, sans crédits',
        hosted: `${cleanPrice}, une fois par export`,
      },
      credits: {
        label: 'Crédits',
        selfHosted: 'Pas nécessaires',
        free: `${f.free} à l’inscription`,
        bought: 'Autant que vous en achetez ; ils n’expirent jamais',
      },
      largest: {
        label: 'Résolution d’export maximale',
        selfHosted: 'Toutes résolutions, 4K comprise',
        any: 'Toutes résolutions',
        fourK: '4K (2160p)',
        capped: (side: number) => `${side}p ; 4K non incluse`,
      },
      storage: {
        label: 'Espace de stockage',
        selfHosted: 'Votre propre disque',
        none: 'Sans limite',
        tb: (n: number) => `${n} To`,
        gb: (n: number) => `${n} Go`,
      },
      judgments: {
        label: `Analyse visuelle (${f.judgmentTools})`,
        hosted: 'Incluse, sans clé',
      },
      who: {
        label: 'Qui fait tourner le serveur',
        selfHosted: 'Vous, avec Docker',
        hosted: 'Nous',
        enterprise: 'Nous, avec des serveurs dédiés sur mesure',
      },
    },
    keys: [
      {
        feature:
          'Synchronisation labiale (adapter les mouvements des lèvres d’une personne à un nouveau texte)',
        hosted:
          'Votre propre clé sync. labs, enregistrée sur la page de votre compte ou envoyée dans un en-tête. sync. labs vous facture à la seconde.',
        selfHosted: 'Votre propre clé sync. labs dans SYNC_API_KEY.',
      },
      {
        feature:
          'Analyse visuelle : questions sur des images, analyse d’une vidéo entière, recherche de moments décrits en langage courant',
        hosted: 'Incluse, sans clé.',
        selfHosted: 'Une clé TypeSafe dans TYPESAFE_API_KEY (typesafe.ai).',
      },
    ],
    everyPlan: [
      'Montage à partir du texte : pauses, « euh » et prises ratées supprimés grâce à la transcription',
      'Sous-titres, avec surlignage mot par mot',
      'Voix off, avec le minutage de chaque mot',
      'Mixage au volume voulu, réduction du bruit, musique sous la voix',
      'Détourage et incrustation sur fond vert',
      'Titres, texte animé et motion design',
      'Shorts verticaux qui suivent les visages',
      'Images tremblantes stabilisées, voix séparée de la musique',
      'Aperçus et vérification des images, pour que votre assistant voie son propre travail',
      'Export en MP4, ou passage vers Premiere, Final Cut ou Resolve',
    ],
    everyPlanLead: `Chaque compte, même gratuit, a accès aux ${f.toolCount} outils, et la création est gratuite. Vous ne payez que pour retirer le filigrane.`,
    makingFree:
      'La création est gratuite : importez, montez, sous-titrez, analysez, exportez, et créez des animations et des voix off autant que vous voulez. Recommencer ne coûte rien.',
    marked,
    neverMarked,
    credit: {
      removing: `Retirer le filigrane coûte ${cleanPrice} et vous donne le fichier à télécharger. Le minimum est de ${f.stepCredits} crédit, une image fixe coûte ${f.stepCredits}, et la 4K coûte autant que la HD. Vous payez une fois par export ; chaque téléchargement suivant est sans filigrane.`,
      signUp: `Un nouveau compte reçoit ${f.free} crédits gratuits à l’inscription, sans carte bancaire. Ensuite, achetez des crédits par packs quand vous en avez besoin, à partir de ${fromPack}. Ils n’expirent jamais, et il n’y a pas d’abonnement.`,
      outOf: `Sans crédits, tout continue de fonctionner : la création, les aperçus, ainsi que la lecture et le partage de vos exports avec le filigrane. Pour retirer les filigranes, il vous faudra de nouveaux crédits. Nous vous écrivons quand il vous en reste moins de ${f.low}, et vous pouvez activer la recharge automatique : un pack est alors racheté dès que nécessaire.`,
      selfHosted:
        'L’auto-hébergement n’a ni crédits ni filigrane : aucune limite, sur votre propre machine.',
    },
    keepFiles: `Téléchargez ce que vous voulez garder : les liens de téléchargement restent valides ${f.keptDays} jours, et les fichiers sont conservés ${f.keptDays} jours après leur dernière utilisation.`,
    kept,
    faqs: [
      {
        q: 'Puis-je l’auto-héberger gratuitement ?',
        a: `Oui. cuttingfloor est open source sous licence ${f.licence} et tourne dans une seule image Docker, la même que celle de la version hébergée. Clonez le dépôt et lancez docker compose up -d ; votre assistant se connecte à ${f.localAddress}. Sur votre propre machine, il n’y a ni crédits ni filigrane, et aucune limite. La synchronisation labiale demande votre propre clé sync. labs et l’analyse visuelle une clé TypeSafe ; tout le reste tourne dans l’image sans clé.`,
      },
      {
        q: 'Ai-je besoin de mes propres clés d’IA ?',
        a: 'Sur la version hébergée, seulement pour la synchronisation labiale (create.lipsync), qui utilise votre propre clé sync. labs : enregistrez-la sur la page de votre compte, où seuls ses quatre derniers caractères sont affichés, et sync. labs vous facture à la seconde. Les transcriptions, la voix off, les détourages, les graphismes et l’analyse visuelle sont inclus. En auto-hébergement, la synchronisation labiale demande SYNC_API_KEY et l’analyse visuelle (judge.ask, media.analyze look, media.seek) demande TYPESAFE_API_KEY.',
      },
      {
        q: 'Que se passe-t-il quand je n’ai plus de crédits ?',
        a: `Rien ne s’arrête. La création, les aperçus et les exports continuent de fonctionner, et vous pouvez toujours regarder vos exports et les partager en mode discussion avec le filigrane cuttingfloor. Pour retirer les filigranes et télécharger vos fichiers, il vous faudra de nouveaux crédits ; achetez-en sur la page de votre compte. Vous ne payez jamais rien d’autre que les packs que vous achetez. Nous vous écrivons quand il vous reste moins de ${f.low} crédits, et si vous activez la recharge automatique, un pack de votre choix est racheté dès que nécessaire.`,
      },
      {
        q: 'Combien coûtent les crédits ?',
        a: `${f.packs.map((p) => `${p.price} les ${p.credits} crédits (${p.perCredit} l’unité)`).join(', ')}. Plus le pack est gros, moins le crédit coûte cher. Les crédits achetés n’expirent jamais.`,
      },
      {
        q: 'Qu’est-ce qu’un crédit ?',
        a: `Les crédits servent à retirer le filigrane d’un export. Le prix dépend de la durée de la vidéo et s’affiche sur chaque vidéo avant le paiement : un Short de ${f.shortSeconds} secondes coûte ${f.shortCredits} crédit, une image fixe ${f.stepCredits}, et la 4K coûte autant que la HD. Vous payez une fois par export ; chaque téléchargement suivant est sans filigrane. Créer la vidéo ne coûte rien.`,
      },
      {
        q: 'À quoi ressemble le filigrane cuttingfloor ?',
        a: `${marked} Le filigrane, c’est un discret « Cutting Floor AI » fixé dans le coin supérieur, pour que la vidéo reste facile à regarder, à vérifier et à partager ; une vidéo se termine aussi par quelques secondes de notre écran de fin, avec un code qui ouvre sa page. ${neverMarked}`,
      },
      {
        q: 'Y a-t-il un abonnement à résilier ?',
        a: 'Non. Vous achetez des crédits par packs quand vous le voulez, et rien ne se renouvelle. La recharge automatique est désactivée par défaut ; vous pouvez l’activer ou la désactiver à tout moment sur la page de votre compte. Les crédits non utilisés d’un pack acheté dans les 14 derniers jours sont remboursés sur demande. Les paiements passent par Stripe.',
      },
      {
        q: 'Puis-je essayer gratuitement ?',
        a: `Oui. La création est gratuite sur chaque compte, sans carte bancaire : tous les outils, des exports jusqu’en ${f.freeShortSide}p et ${f.freeStorageGb} Go de stockage, et chaque export, avec un filigrane cuttingfloor, à regarder et à partager en mode discussion. Un nouveau compte reçoit ${f.free} crédits à l’inscription, pour retirer les filigranes. Ou regardez d’abord la démo en direct, sans inscription.`,
      },
    ],
    page: {
      title:
        'Tarifs : créez gratuitement, payez seulement pour retirer le filigrane, sans abonnement',
      description: `cuttingfloor, le serveur MCP de montage vidéo : création gratuite avec tous les outils, sans carte bancaire, et chaque export se regarde et se partage gratuitement en mode discussion, avec un filigrane cuttingfloor. Retirer le filigrane pour télécharger le fichier coûte ${cleanPrice} ; packs de crédits dès ${f.smallest.price} les ${f.smallest.credits}, sans expiration ni abonnement. Entreprise sur devis ; auto-hébergement gratuit, sans filigrane (open source, ${f.licence}).`,
      crumb: 'Tarifs',
      label: 'Tarifs',
      h1: 'Créez gratuitement. Payez seulement pour retirer le filigrane.',
      lede: `Le montage, les exports, les graphismes et les voix off ne coûtent rien, même quand vous recommencez. Chaque export se regarde gratuitement avec un filigrane cuttingfloor, et vous pouvez le partager en mode discussion ; retirer le filigrane pour télécharger le fichier coûte ${cleanPrice}.`,
      ledeEm: `${f.free} crédits à l’inscription, puis des packs à partir de ${fromPack}. Ils n’expirent jamais et il n’y a pas d’abonnement. Ou hébergez-le vous-même, gratuitement, sans filigrane.`,
      selfCta: 'Auto-hébergement gratuit',
      share: {
        label: '01 / Partager',
        h2: 'Partagez votre vidéo avant de payer.',
        lede: 'Envoyez gratuitement la copie avec filigrane, et les documents qui l’accompagnent, aux personnes dont l’avis compte. Elles la regardent sur sa page, et Kazi, une IA qui a regardé votre vidéo et lu vos fichiers, répond à leurs questions, même en votre absence.',
        caption: 'Comment marche le partage en mode discussion · 1:03',
      },
      packs: {
        label: '02 / Crédits',
        h2: 'Achetez ce qu’il vous faut',
        lede: 'Les crédits servent à retirer le filigrane ; le prix dépend de la durée de chaque vidéo. En packs, achetés sur la page de votre compte. Plus le pack est gros, moins le crédit coûte cher. Activez la recharge automatique pour ne jamais en manquer.',
        cols: ['Pack', 'Crédits', 'Prix du crédit'],
        credits: (n: string) => `${n} crédits`,
      },
      plans: {
        label: '03 / Formules',
        h2: 'Choisissez votre formule',
        cols: ['Formule', 'Prix', 'Pour qui', 'Démarrer'],
      },
      every: {
        label: '04 / Pour tous',
        h2: 'Ce qui est inclus',
        foot: 'Tout, outil par outil :',
        features: 'Fonctions',
      },
      compare: {
        label: '05 / Limites',
        h2: 'Ce qui diffère selon la formule',
        lede: 'Le filigrane, les crédits, la résolution et le stockage. Votre premier pack lève la limite de stockage de l’offre gratuite. Prix en dollars US.',
        caption:
          'Ce que comprend chaque formule. L’auto-hébergement est gratuit ; prix de la version hébergée en dollars US.',
        feature: 'Fonction',
        stripe: 'Paiements par Stripe ; rien ne se renouvelle.',
        terms: 'Conditions',
        refunds: 'Remboursements',
      },
      credits: { label: '06 / Crédits', h2: 'Qu’est-ce qu’un crédit ?' },
      keys: {
        label: '07 / Clés',
        h2: 'Ce qui demande votre propre clé',
        lede: 'Uniquement ces fonctions. Tout le reste tourne sur le serveur sans clé, sur la version hébergée comme en auto-hébergement.',
        cols: ['Fonction', 'Outils', 'Version hébergée', 'Auto-hébergé'],
      },
      self: {
        label: '08 / Auto-hébergé',
        h2: 'Auto-hébergé · Gratuit',
        body: `cuttingfloor est open source sous licence ${f.licence}. Il tourne dans une seule image Docker (${f.image}), la même que celle de la version hébergée. Vous le lancez sur votre propre machine, sans filigrane, sans limite et sans crédits, et vous apportez vos propres clés pour la synchronisation labiale et l’analyse visuelle (voir le tableau ci-dessus).`,
        connects: 'Votre assistant se connecte ensuite à',
        setup: 'Toute l’installation :',
        setupLink: 'auto-héberger cuttingfloor',
        source: 'Code source :',
      },
      faq: {
        label: '09 / Questions',
        h2: 'Questions fréquentes',
        more: 'Autre chose ?',
        asPage: 'Cette page en',
        or: 'ou',
      },
    },
  };
};
const connect = (f: ConnectFacts) => ({
  title: 'Connecter cuttingfloor à Kazi, Claude, ChatGPT, Codex, Cursor et plus',
  description:
    'cuttingfloor donne à l’assistant IA que vous utilisez déjà de vrais outils de montage vidéo. Restez dans Kazi, Claude, ChatGPT, Codex, Cursor ou toute app MCP, ajoutez une adresse de serveur et connectez-vous. Les étapes pour chaque app.',
  lead: 'cuttingfloor n’est pas un énième logiciel de montage avec de l’IA dedans. Il donne à l’assistant que vous utilisez déjà les outils pour monter vos vidéos. Restez où vous êtes, ajoutez une adresse de serveur et connectez-vous.',
  leadEm:
    'Une seule adresse fonctionne dans toutes les apps ci-dessous, et votre app affiche la page de connexion.',
  crumb: 'Connecter',
  label: 'Connectez votre assistant',
  h1: 'Gardez votre assistant. Ajoutez le montage.',
  jump: 'Trois façons de l’utiliser : apps, REST, MCP',
  checked: 'Étapes vérifiées',
  checkedAfter: 'd’après les pages d’aide de chaque app',
  apps: { label: '00 / Votre app', h2: 'Laquelle utilisez-vous ?', aria: 'Choisissez votre app' },
  how: {
    label: 'Comment ça marche',
    h2: 'Votre assistant monte, vous regardez',
    steps: [
      {
        title: 'Vous demandez à votre assistant.',
        text: 'Dans l’app que vous utilisez déjà, dites ce que vous voulez : « Coupe les pauses, ajoute de gros sous-titres, passe la vidéo en vertical. »',
      },
      {
        title: 'Il appelle les outils.',
        text: 'Votre assistant importe les rushes, lit la transcription et fait chaque coupe, sous-titre et mixage, même la musique, avec les outils de montage de cuttingfloor.',
      },
      {
        title: 'Chaque modification revient avec un aperçu.',
        text: 'Chaque modification renvoie une nouvelle version de la timeline et une image de celle-ci : votre assistant voit ce qu’il a fait et corrige ce qui cloche. Les versions précédentes restent. Quand c’est bon, il exporte un MP4 et vous donne le lien.',
      },
      { title: 'Vous gardez ce que vous voulez.', text: f.keepFiles },
    ],
  },
  faq: { label: 'Questions', h2: 'Questions fréquentes' },
  faqs: [
    {
      q: 'Faut-il se connecter pour utiliser cuttingfloor ?',
      a: 'Oui. Votre app d’IA peut voir la liste des outils de cuttingfloor avant que vous vous connectiez, ce que le standard MCP autorise (c’est la même liste pour tout le monde et elle ne fait rien toute seule) : Claude peut donc dire que le serveur n’a pas demandé de connexion. Chaque outil demande quand même votre connexion cuttingfloor, avec OAuth : rien n’est monté, créé ni exporté tant que vous n’êtes pas connecté.',
    },
    {
      q: 'Comment monter une vidéo avec Claude ?',
      a: `Ajoutez cuttingfloor comme connecteur personnalisé : sur claude.ai, ouvrez Plugins, cliquez sur Add, choisissez Add custom connector et collez ${f.mcpUrl}. Choisissez OAuth, activez Sign in when needed (sous Other options, …) et cliquez sur Add. Puis demandez le montage dans une conversation ou une tâche Cowork. Dans Claude Code, lancez claude mcp add --transport http cuttingfloor ${f.mcpUrl}, puis /mcp pour vous connecter.`,
    },
    {
      q: 'ChatGPT peut-il monter une vidéo ?',
      a: `Oui, avec cuttingfloor ajouté comme plugin, sur ChatGPT Plus, Pro ou une offre professionnelle (Business, Enterprise, Edu), mais pas l’offre gratuite ; pas besoin du mode développeur. Ouvrez chatgpt.com/plugins, cliquez sur Add, choisissez Add custom MCP server et collez ${f.mcpUrl} (Authentication est déjà sur OAuth), puis connectez-vous sur la page cuttingfloor. Tapez ensuite @cuttingfloor dans une conversation ou une tâche ChatGPT Work.`,
    },
    {
      q: 'Existe-t-il un serveur MCP de montage vidéo pour Codex ?',
      a: `cuttingfloor en est un. Lancez codex mcp add cuttingfloor --url ${f.mcpUrl}, puis codex mcp login cuttingfloor pour vous connecter. La CLI Codex, l’extension pour IDE et l’application de bureau ChatGPT partagent les mêmes réglages : l’ajouter une fois suffit pour les trois.`,
    },
    {
      q: 'Dois-je installer quelque chose ?',
      a: 'Non. Le montage et le rendu tournent sur nos serveurs, et votre assistant se connecte à une seule adresse. Si vous préférez le faire tourner sur votre propre ordinateur, c’est gratuit et open source : voir Auto-hébergement.',
    },
    {
      q: 'Un script peut-il l’utiliser sans connexion dans un navigateur ?',
      a: 'Oui. Créez une clé sur la page de votre compte (elle commence par cf_) : votre script l’envoie dans l’en-tête Authorization: Bearer cf_…, à la même adresse.',
    },
    {
      q: 'Y a-t-il une API REST et une spec OpenAPI ?',
      a: `Oui. Chaque outil est aussi accessible en HTTP classique : POST ${f.apiUrl}/v1/<tool> avec ses arguments en JSON et une clé de la page de votre compte en Authorization: Bearer cf_…. La spec OpenAPI sur ${f.apiUrl}/openapi.json décrit chaque outil, pour que les générateurs de code et les clients d’API puissent la lire.`,
    },
  ],
  end: {
    start: 'Commencer gratuitement',
    self: 'Auto-hébergement',
    demos: 'Voir le montage',
    skills: 'Skills',
  },
  client: {
    srName: ' : comment connecter cuttingfloor',
    helpPage: (name: string) => `La page d’aide de ${name}`,
  },
  allow: {
    note: (name: string) =>
      `${name} se connecte via localhost sur votre ordinateur : la page de connexion affiche donc un avertissement jaune avant de vous renvoyer vers ${name}. Cliquez sur Allow access pour finir la connexion.`,
    why: 'Pourquoi ?',
    more: 'Pour en savoir plus, voir la',
    spec: 'spec MCP',
    seen: 'Ce que vous verrez.',
    seenFor: (name: string) =>
      `Ce que vous verrez, montré pour Codex : le nom de ${name} apparaît à sa place.`,
    shotAlt:
      'La page de connexion pour Codex : ce à quoi il peut accéder, un encadré jaune indiquant que la redirection mène à une application non vérifiée qui tourne sur votre machine, et le bouton Allow access.',
  },
  videoInChat: 'Joignez votre vidéo à la conversation. ChatGPT la transmet à cuttingfloor.',
  videoInLink:
    'Votre assistant vous donne un lien pour envoyer la vidéo depuis votre téléphone ou votre ordinateur.',
});
const ways = (f: WaysFacts) => ({
  title: 'Comment connecter cuttingfloor : apps d’IA, API REST et exécution de code',
  description:
    'Montez vos vidéos dans l’app d’IA que vous utilisez déjà (Kazi, ChatGPT, Claude Cowork, Codex ou la vôtre), ou développez avec l’API : des appels REST depuis le backend de votre app, ou du code qu’un LLM exécute dans un bac à sable.',
  ways: {
    kazi: {
      name: 'Kazi',
      tag: 'Le plus rapide',
      text: 'Notre propre assistant IA, sur votre téléphone ou votre ordinateur. Il s’ouvre sur un clip d’exemple et le monte avec cuttingfloor. Rien à configurer.',
      links: ['Essayez-le en direct, gratuitement', 'Comment ça marche'],
    },
    chatgpt: {
      name: 'ChatGPT',
      text: 'Ajoutez cuttingfloor à ChatGPT une fois, puis demandez le montage dans une conversation : « coupe les pauses de cette vidéo ».',
      links: ['Le configurer'],
    },
    'claude-cowork': {
      name: 'Claude Cowork',
      text: 'Donnez à Claude vos rushes et ce que vous voulez obtenir. Il s’en charge en tâche de fond pendant que vous vous occupez d’autre chose.',
      links: ['Le configurer'],
    },
    codex: {
      name: 'Codex',
      text: 'Dans l’app Codex, en ligne de commande ou dans votre éditeur de code : une ligne ajoute cuttingfloor, et vous vous connectez une fois.',
      links: ['Le configurer'],
    },
    'your-app': {
      name: 'Votre propre app d’IA',
      text: 'Claude, Cursor, VS Code, Goose ou toute app qui accepte un serveur MCP. Collez une adresse et l’app affiche la page de connexion.',
      links: ['Choisissez votre app'],
      snippet: 'L’adresse',
    },
    rest: {
      name: 'API REST dans votre app',
      tag: 'Pour le backend de votre app',
      text: `Appelez cuttingfloor depuis votre propre produit comme n’importe quel service web : votre backend envoie POST ${f.apiUrl}/v1/<tool> avec les arguments en JSON et reçoit le résultat en JSON, avec de vrais codes de statut HTTP quand un appel est refusé. Les opérations longues (imports, rendus, exports) répondent tout de suite avec un job_id ; job.get attend la fin de l’opération. La spec OpenAPI alimente les générateurs de code et les clients d’API.`,
      links: ['Créer une clé d’API', 'Spec OpenAPI'],
      snippet: 'Un premier appel',
    },
    'code-execution': {
      name: 'Exécution de code',
      tag: 'Le plus efficace pour les LLM',
      text: `Un LLM écrit du code qui appelle la même API depuis un bac à sable, et enchaîne de nombreuses modifications en une seule exécution au lieu de consacrer un tour à chaque appel d’outil. Il ne lit que les outils dont il a besoin au lieu de charger le schéma de chaque outil, et garde les gros résultats dans des variables plutôt que dans son contexte. Le bac à sable doit seulement pouvoir joindre ${f.apiUrl} avec votre clé.`,
      links: ['Créer une clé d’API', 'Spec OpenAPI'],
      snippet: 'Dans le bac à sable (Python)',
    },
  } as Record<
    string,
    { name: string; tag?: string; text: string; links: string[]; snippet?: string }
  >,
  guides: [
    'Ajouter le montage vidéo à votre app',
    'Créer votre propre logiciel de montage',
    'Créer un logiciel de montage en vibe coding',
  ],
  faqs: [
    {
      q: 'Y a-t-il une API REST et une spec OpenAPI ?',
      a: `Oui. Chaque outil de montage est un appel REST, correspondant un à un aux outils MCP : POST ${f.apiUrl}/v1/<tool> avec ses arguments en JSON et une clé de la page de votre compte en Authorization: Bearer cf_…. Il exécute le même code que la version MCP, avec les mêmes vérifications, crédits et résultats. La spec OpenAPI 3.1 sur ${f.apiUrl}/openapi.json décrit chaque outil, et les nouveaux outils y apparaissent le jour de leur sortie.`,
    },
    {
      q: 'Puis-je développer ma propre app avec cuttingfloor ?',
      a: 'Oui. Votre backend appelle l’API REST avec une clé de la page de votre compte, donc vos utilisateurs n’ont jamais besoin d’un compte cuttingfloor. Chaque appel agit au nom de votre compte et utilise ses crédits. Le montage est gratuit ; un export terminé est livré en deux copies : une copie de relecture avec filigrane, et une copie sans filigrane qui consomme des crédits une seule fois, à sa première ouverture ou via export.release.',
    },
    {
      q: 'Un LLM peut-il l’appeler depuis l’exécution de code ?',
      a: `Oui. Du code qui tourne dans n’importe quel bac à sable capable de joindre ${f.apiUrl} appelle POST /v1/<tool> avec votre clé. Le modèle enchaîne de nombreuses modifications en une exécution, ne lit dans la spec OpenAPI que les outils dont il a besoin, et garde les gros résultats dans des variables plutôt que dans son contexte : cela coûte bien moins de tokens et de tours que d’appeler les outils un par un.`,
    },
    {
      q: 'Comment fonctionnent les opérations longues et les erreurs ?',
      a: 'Les imports, analyses, rendus et exports répondent tout de suite avec un job_id. POST /v1/job.get avec {"job_id": "…", "wait_seconds": 30} attend jusqu’à 30 secondes que le travail se termine, et un travail terminé donne son résultat et des liens de téléchargement signés. Un appel refusé répond avec un statut d’erreur HTTP et {code, message, hint} ; le champ hint indique quoi faire à la place. Chaque modification renvoie un nouveau timeline_id, et les anciens restent valides.',
    },
    {
      q: 'Combien de temps les fichiers sont-ils conservés ?',
      a: `${f.kept} Les liens de téléchargement restent valides ${f.keptDays} jours : stockez de votre côté les fichiers terminés que vous voulez garder.`,
    },
    {
      q: 'Puis-je le faire tourner sur mes propres serveurs ?',
      a: 'Oui. cuttingfloor est open source et livré en une seule image Docker, le même serveur que la version hébergée, API REST et spec OpenAPI comprises. Voir Auto-hébergement (/self-host).',
    },
  ],
  page: {
    crumb: 'Comment se connecter',
    label: 'Comment se connecter',
    h1: 'Trois façons de l’utiliser. Un seul outil de montage.',
    lede: 'Faites vos vidéos dans l’app d’IA que vous utilisez déjà, ou développez avec l’API : depuis le backend de votre app, ou depuis du code qu’un LLM exécute.',
    ledeEm: 'Choisissez celle qui vous va ; le montage est le même dans tous les cas.',
    jumpCreators: 'Je fais des vidéos',
    jumpBuilders: 'Je développe',
    creators: {
      label: 'Créateurs, étudiants, marketeurs',
      h2: 'Je fais des vidéos',
      lede: 'Utilisez l’app d’IA que vous avez déjà. Vous vous connectez une fois : pas de clés, pas de code.',
    },
    builders: {
      label: 'Ingénieurs et développeurs',
      tag: 'Recommandé pour les ingénieurs et développeurs',
      h2: 'Je développe',
      lede: 'Une seule API REST, deux façons de l’appeler : depuis le backend de votre app comme n’importe quel service web, ou depuis du code qu’un LLM exécute dans un bac à sable. Dans les deux cas, elle utilise une clé d’API de la page de votre compte, agit au nom de votre compte et utilise ses crédits.',
      guides: 'Guides :',
    },
    questions: { label: 'Questions des développeurs', h2: 'Questions' },
    end: {
      start: 'Commencer gratuitement',
      keys: 'Vos clés d’API',
      setup: 'La configuration pour chaque app',
      self: 'Auto-hébergement',
    },
    graphic: {
      sources: [
        { title: 'Apps d’IA', sub: 'Kazi · ChatGPT · Claude · Codex' },
        { title: 'Votre app', sub: 'REST · POST /v1/<tool>' },
        { title: 'Exécution de code', sub: 'le code d’un LLM, une exécution' },
      ],
      video: 'votre vidéo',
      caption:
        'Trois façons de l’utiliser, un seul outil de montage : une app d’IA, les appels REST de votre app ou le code qu’exécute un LLM envoient chacun le montage à cuttingfloor, qui construit la timeline et renvoie la vidéo terminée.',
    },
  },
});

const demos = {
  title:
    'Démo de montage vidéo par IA en direct, gratuite : Kazi, Claude et ChatGPT montent via MCP',
  description:
    'Essayez un montage vidéo par IA en direct dans votre navigateur, gratuitement et sans inscription : Kazi offre à Big Buck Bunny une fin plus heureuse avec cuttingfloor. Puis regardez Kazi, Claude ou ChatGPT monter les vrais clips de vrais créateurs, avant/après et étape par étape.',
  crumb: 'Exemples',
  real: {
    label: 'Vrais rushes',
    h2: 'Ou regardez les montages de vrais créateurs',
    lede: 'Chacun est un vrai clip monté par l’assistant d’un créateur, avec cuttingfloor connecté : ce que le créateur a demandé, chaque étape de l’assistant, et la vidéo avant et après.',
  },
  before: 'Avant',
  after: 'Après',
  live: {
    videoName: 'Démo en direct : un assistant IA offre à Big Buck Bunny une fin plus heureuse',
    videoDescription:
      'Kazi, un assistant IA, monte la fin de Big Buck Bunny via le serveur MCP de montage vidéo cuttingfloor : il trouve la dernière scène, crée une animation de fin plus heureuse par-dessus et exporte la vidéo. Essayez-le en direct, gratuitement, sans inscription.',
    label: 'Démo en direct · Kazi',
    h1: 'Regardez un assistant monter une vidéo, en direct.',
    lede: 'Un clic ouvre Kazi dans votre navigateur. Il prend la dernière minute de Big Buck Bunny, lui offre une fin plus heureuse avec une animation sur la dernière scène, et vous montre la vidéo terminée. Chaque étape s’affiche en temps réel.',
    facts: ['Gratuit', 'Quelques minutes', 'Sans inscription, rien à installer'],
    go: 'Lancer la démo en direct',
    keepGoing:
      'Envie de continuer ? Kazi vous demande ensuite votre e-mail : inscrivez-vous gratuitement pour garder la conversation et monter vos propres vidéos.',
    oneWay:
      'Kazi n’est qu’une porte d’entrée. cuttingfloor est un serveur MCP : ChatGPT, Claude, Codex ou toute app MCP s’y connecte directement, avec les mêmes outils :',
    connectYours: 'connectez le vôtre',
    whatIsMcp: 'qu’est-ce que MCP ?',
    steps: [
      'Ouvre la dernière minute de Big Buck Bunny',
      'Trouve la dernière scène',
      'Construit une animation de fin plus heureuse par-dessus',
      'Exporte la vidéo',
      'Vous la montre dans la conversation',
    ],
    caption:
      'La fin d’une vraie session. Kazi recrée la fin à chaque fois : la vôtre sera donc un peu différente. Big Buck Bunny © Blender Foundation,',
  },
};
const SIGN_IN_REQUIRED =
  'La connexion est obligatoire. Avant que vous vous connectiez, une app peut voir la liste des outils de cuttingfloor, comme le standard MCP l’autorise : Claude peut donc dire que le serveur n’a pas demandé de connexion. Chaque outil demande votre connexion cuttingfloor (OAuth) : rien n’est monté, créé ni exporté sans elle.';

const clients: TranslatedWords['clients'] = {
  kazi: {
    where: 'Web, téléphone, SMS et réunions',
    steps: [
      'Ouvrez Kazi sur app.apifunnel.ai et connectez-vous.',
      'cuttingfloor est déjà intégré à Kazi : il n’y a rien à connecter et aucune adresse à coller. L’adresse du serveur ne sert qu’aux autres apps, comme ChatGPT et Claude.',
      'Demandez le montage. Kazi vous donne un lien pour envoyer votre vidéo depuis votre téléphone ou votre ordinateur.',
    ],
    snippets: ['Ouvrir Kazi'],
    docsLabel: 'À propos de Kazi',
  },
  claude: {
    where: 'claude.ai sur le web et l’application de bureau',
    steps: [
      'Sur claude.ai, ouvrez Plugins (claude.ai/plugins) et cliquez sur Add, en haut à droite.',
      'Choisissez Add custom connector.',
      `Collez ${MCP_URL} dans Server URL et cliquez sur Continue.`,
      'Par défaut, Claude sélectionne No sign-in (Detected). Ouvrez Sign-in method et choisissez plutôt OAuth.',
      'Claude dit alors que le serveur n’a pas demandé de connexion. C’est normal : cuttingfloor la demande quand un outil est utilisé. Sous Other options, cliquez sur … et activez Sign in when needed. Gardez le client OAuth de Claude (CIMD) et cliquez sur Add.',
      'cuttingfloor apparaît maintenant dans Your plugins, avec l’état Active.',
      'Dans une conversation, demandez un montage. La première fois, Claude vous demande de vous connecter à cuttingfloor.',
      'Si Claude ne l’utilise pas, cliquez sur + dans la conversation, puis Connectors, et vérifiez que cuttingfloor est activé.',
    ],
    shots: {
      0: 'Le haut à droite de Plugins sur claude.ai, avec le bouton Add en surbrillance',
      1: 'Le menu Add avec Add custom connector en surbrillance',
      2: 'Add custom connector, avec l’adresse de cuttingfloor dans Server URL et Continue en surbrillance',
      3: 'La liste Sign-in method, réglée sur No sign-in (Detected), avec OAuth en surbrillance',
      4: 'Sign-in method réglé sur OAuth, et le bouton … sous Other options en surbrillance, là où se trouve Sign in when needed',
      5: 'Your plugins sur claude.ai, avec CuttingfloorAI affiché comme Active',
    },
    snippets: ['L’adresse à coller'],
    notes: [
      SIGN_IN_REQUIRED,
      'Fonctionne sur Free, Pro, Max, Ultra, Team et Enterprise. Les comptes Free ont droit à un connecteur personnalisé.',
      'Sur Team et Enterprise, un propriétaire l’ajoute d’abord dans Organization settings → Connectors → Add → Custom → Web. Ensuite, chaque personne clique sur Connect dans Customize → Connectors.',
      'Les apps mobiles Claude utilisent les connecteurs ajoutés sur le web, mais ne peuvent pas en ajouter.',
    ],
  },
  'claude-cowork': {
    where: 'L’application de bureau Claude, le web et Chrome',
    steps: [
      'Ajoutez cuttingfloor comme connecteur dans Claude, comme ci-dessus. Cowork utilise les mêmes connecteurs que votre compte Claude.',
      'Lancez une tâche Cowork et demandez le montage. Il appelle les outils de cuttingfloor au fil du travail.',
    ],
    snippets: ['L’adresse à coller'],
    notes: [
      'Cowork est disponible sur Pro, Max, Ultra, Team et Enterprise.',
      'Sur Team et Enterprise, Cowork vous demande d’approuver chaque étape qui modifie quelque chose, sauf si un admin active « Allow ‘Always allow’ for connector tools ».',
    ],
  },
  'claude-code': {
    where: 'Terminal',
    steps: [
      'Lancez la commande ci-dessous.',
      'Dans Claude Code, tapez /mcp et connectez-vous sur la page qui s’ouvre.',
    ],
    snippets: ['À lancer dans un terminal', 'Pour toute l’équipe d’un projet (.mcp.json)'],
    notes: [
      'Ajoutez --scope project pour le partager via le .mcp.json du projet, ou --scope user pour tous vos projets.',
    ],
  },
  chatgpt: {
    where: 'chatgpt.com (ajoutez-le sur le web)',
    steps: [
      'Sur chatgpt.com dans un navigateur, ouvrez Plugins (chatgpt.com/plugins) et cliquez sur Add, en haut à droite.',
      'Choisissez Add custom MCP server.',
      `Nommez-le cuttingfloor et collez ${MCP_URL} dans Server URL. Authentication est déjà sur OAuth : n’y touchez pas.`,
      'Cochez I understand and want to continue, puis cliquez sur Create as a plugin.',
      'Cliquez sur Continue to cuttingfloor, connectez-vous sur la page cuttingfloor qui s’ouvre, puis cliquez sur Allow access.',
      'Dans une conversation, tapez @ et choisissez cuttingfloor, puis dites ce que vous voulez.',
    ],
    shots: {
      0: 'Le haut de Plugins sur chatgpt.com, avec le bouton Add en surbrillance',
      1: 'Le menu Add avec Add custom MCP server en surbrillance',
      2: 'Add custom MCP server, avec Name cuttingfloor, la Server URL de cuttingfloor et Authentication OAuth en surbrillance',
      3: 'I understand and want to continue coché, et Create as a plugin en surbrillance',
      4: 'La carte cuttingfloor avec Continue to cuttingfloor en surbrillance',
      5: 'Une conversation ChatGPT avec @cutt tapé et cuttingfloor en surbrillance dans la liste',
    },
    snippets: ['La Server URL'],
    notes: [
      SIGN_IN_REQUIRED,
      'Qui peut l’ajouter : ChatGPT Plus, Pro, Business, Enterprise et Edu, sur le web. Pas l’offre gratuite. Pas besoin du mode développeur. Sur un espace Business, Enterprise ou Edu, un admin autorise d’abord les serveurs MCP personnalisés pour l’espace.',
      'Sur Business, seuls les admins et les propriétaires peuvent ajouter un serveur MCP personnalisé. Sur Enterprise et Edu, les admins et les propriétaires le peuvent, et un admin peut autoriser les autres membres à le faire. Si Add custom MCP server n’apparaît pas sous Add, demandez à l’admin de votre espace d’autoriser les serveurs MCP personnalisés.',
      'Ajoutez-le sur chatgpt.com dans un navigateur : la page d’aide d’OpenAI indique que les serveurs MCP personnalisés ne fonctionnent que sur le web.',
    ],
  },
  'chatgpt-work': {
    where: 'ChatGPT sur le web et l’application de bureau',
    steps: [
      'Ajoutez cuttingfloor comme plugin dans ChatGPT, comme ci-dessus.',
      'Lancez une tâche Work et tapez @cuttingfloor suivi du montage que vous voulez.',
    ],
    snippets: ['Dans une tâche Work'],
    notes: ['Les admins de l’espace choisissent les plugins que Work peut utiliser.'],
  },
  codex: {
    where: 'La CLI, l’extension pour IDE et l’application de bureau ChatGPT',
    steps: [
      'Lancez la première commande ci-dessous pour ajouter cuttingfloor.',
      'Lancez codex mcp login cuttingfloor et connectez-vous dans votre navigateur.',
      'Dans l’extension pour IDE : icône en forme d’engrenage → MCP servers → add, puis Restart extension.',
      'Dans l’application de bureau : Settings → MCP servers → Add server, choisissez Streamable HTTP, collez l’adresse, Save and Restart, puis cliquez sur Authenticate.',
    ],
    snippets: ['À lancer dans un terminal', '~/.codex/config.toml'],
    notes: [
      'La CLI, l’extension pour IDE et l’application de bureau partagent ~/.codex/config.toml : l’ajouter une fois suffit pour les trois.',
    ],
  },
  cursor: {
    where: 'Éditeur de bureau',
    steps: [
      'Cliquez sur Add to Cursor ci-dessous, ou collez la configuration dans ~/.cursor/mcp.json (ou .cursor/mcp.json dans un projet).',
      'Cursor affiche la page de connexion la première fois qu’il utilise un outil.',
    ],
    snippets: ['~/.cursor/mcp.json'],
    install: 'Add to Cursor',
    notes: [
      'Les admins d’équipe peuvent le partager avec tout le monde dans Dashboard → Plugins & MCPs.',
    ],
  },
  'vs-code': {
    where: 'VS Code avec Copilot',
    steps: [
      'Ouvrez la Command Palette et lancez MCP: Add Server.',
      'Choisissez HTTP, collez l’adresse, nommez-le cuttingfloor et choisissez Global.',
      'Démarrez-le et connectez-vous quand VS Code vous le demande.',
    ],
    snippets: ['Ou à lancer dans un terminal', '.vscode/mcp.json'],
    notes: [
      'Sur Copilot Business et Enterprise, un admin doit d’abord activer les serveurs MCP dans Copilot (Settings → Copilot → Policies).',
    ],
  },
  antigravity: {
    where: 'Le terminal et l’éditeur Antigravity',
    steps: [
      'Ajoutez cuttingfloor à ~/.gemini/config/mcp_config.json (ou .agents/mcp_config.json dans un projet).',
      'Lancez /mcp pour vérifier qu’il est là, et connectez-vous quand on vous le demande.',
      'Dans l’éditeur Antigravity : … → MCP Servers → Manage MCP Servers → View raw config, et ajoutez les mêmes lignes.',
    ],
    snippets: ['~/.gemini/config/mcp_config.json'],
    notes: [
      'Antigravity CLI a remplacé Gemini CLI en juin 2026. Elle utilise serverUrl, pas httpUrl.',
    ],
  },
  zed: {
    where: 'Éditeur de bureau',
    steps: [
      'Ouvrez Settings → AI → MCP Servers → Add Server → Add Remote Server, et collez l’adresse.',
      'Ou ajoutez les lignes ci-dessous à votre settings.json.',
      'Zed affiche la page de connexion.',
    ],
    snippets: ['settings.json'],
  },
  goose: {
    where: 'Application de bureau et CLI',
    steps: [
      'Cliquez sur Add to Goose ci-dessous, ou dans l’application de bureau ouvrez Extensions → Add custom extension.',
      'Dans la CLI, lancez goose configure → Add Extension → Remote Extension (Streamable HTTP), et collez l’adresse.',
      'Goose affiche la page de connexion.',
    ],
    snippets: ['~/.config/goose/config.yaml'],
    install: 'Add to Goose',
  },
  any: {
    where: 'Tout ce qui accepte un serveur MCP distant',
    steps: [
      `Ajoutez un serveur distant à l’adresse ${MCP_URL}. Il utilise le transport Streamable HTTP.`,
      'Votre app ouvre la page de connexion cuttingfloor (OAuth). Connectez-vous : c’est tout.',
      'Pour un script sans navigateur, créez une clé sur la page de votre compte (elle commence par cf_) et envoyez-la plutôt dans un en-tête.',
      `Le code qui n’utilise pas MCP appelle les mêmes outils en HTTP classique avec la même clé : POST ${API_URL}/v1/<tool>, chaque outil étant décrit sur ${API_URL}/openapi.json.`,
    ],
    snippets: [
      'La plupart des apps (mcpServers)',
      'Un script, avec une clé de la page de votre compte',
      'HTTP classique, avec la même clé',
    ],
  },
};

export const FR: TranslatedWords = { pricing, connect, ways, demos, clients };
