import { API_URL, MCP_URL } from '../clients.ts';
import type { ClientWords, ConnectFacts, PricingFacts, WaysFacts } from './facts.ts';
import type { TranslatedWords } from './types.ts';

// The words of /pricing, /connect, /how-to-connect and /demos in Spanish (Latin America), the
// same shape as en.ts. Numbers, prices and addresses come in as facts.

const pricing = (f: PricingFacts) => {
  const cleanPrice = `créditos, según la duración del video (un Short de ${f.shortSeconds} segundos cuesta ${f.shortCredits} créditos)`;
  const fromPack = `${f.smallest.price} por ${f.smallest.credits} créditos`;
  const marked =
    'Cada video, GIF o imagen que exportas es gratis con la marca de agua de cuttingfloor: lo ves en el reproductor junto a tu chat y en su propia página, donde puedes compartirlo para recibir comentarios. Para descargarlo, quítale la marca de agua.';
  const neverMarked =
    'El audio (WAV, MP3, voces en off), los subtítulos y transcripciones, los archivos de proyecto (SRT, VTT, FCPXML, OTIO, EDL) y lo que tú subes nunca llevan marca de agua.';
  const kept = `En el servicio alojado, los archivos y las exportaciones se guardan ${f.keptDays} días, y las líneas de tiempo, ${f.timelineHours} horas desde su último uso.`;
  return {
    cleanPrice,
    fromPack,
    plans: {
      free: { name: 'Gratis', note: 'Todas las herramientas, sin tarjeta.' },
      credits: {
        name: 'Paga lo que usas',
        note: 'Compra créditos cuando los necesites. No vencen.',
      },
      enterprise: {
        name: 'Empresas',
        note: 'Agentes que editan todo el día para todo tu equipo. Créditos, usuarios y servidores dedicados a tu medida.',
      },
    },
    freePrice: f.zero,
    freePer: 'sin tarjeta',
    contactPrice: 'Habla con nosotros',
    packPrice: `Desde ${f.smallest.price}`,
    packPer: `por ${f.smallest.credits} créditos`,
    selfHosted: {
      name: 'En tu propio servidor',
      price: 'Gratis',
      note: `Código abierto bajo ${f.licence}. La misma imagen de Docker que usa el servicio alojado, en tu propia máquina: sin marca de agua, sin límites, sin créditos. Usa tus propias claves cuando una función las necesite.`,
      cta: 'Alójalo tú mismo',
    },
    startFree: 'Empieza gratis',
    emailUs: 'Escríbenos',
    marks: { included: 'Incluido', not: 'No incluido', key: 'Tu propia clave' },
    rows: {
      price: {
        label: 'Precio',
        selfHosted: 'Gratis',
        free: `${f.zero}, sin tarjeta`,
        packs: `Paquetes desde ${fromPack} hasta ${f.largest.price} por ${f.largest.credits}. Sin suscripción`,
      },
      agreed: 'Acordado con nosotros',
      making: {
        label: 'Crear (editar, analizar, exportar, gráficos, voz en off)',
        selfHosted: 'Gratis, sin límites',
        hosted: 'Gratis, todo lo que quieras',
      },
      downloads: {
        label: 'Exportaciones',
        selfHosted: 'Sin marca de agua, listas para descargar',
        hosted:
          'Se ven y se comparten gratis con la marca de agua de cuttingfloor; para descargarlas, quítales la marca',
      },
      removing: {
        label: 'Quitar la marca de agua',
        selfHosted: 'Cualquier archivo, sin créditos',
        hosted: `${cleanPrice}, una vez por exportación`,
      },
      credits: {
        label: 'Créditos',
        selfHosted: 'No hacen falta',
        free: `${f.free} al registrarte`,
        bought: 'Los que compres; no vencen',
      },
      largest: {
        label: 'Tamaño máximo de exportación',
        selfHosted: 'Cualquier tamaño, incluso 4K',
        any: 'Cualquier tamaño',
        fourK: '4K (2160p)',
        capped: (side: number) => `${side}p; 4K no incluido`,
      },
      storage: {
        label: 'Almacenamiento máximo',
        selfHosted: 'Tu propio disco',
        none: 'Sin límite',
        tb: (n: number) => `${n} TB`,
        gb: (n: number) => `${n} GB`,
      },
      judgments: {
        label: `Análisis visual (${f.judgmentTools})`,
        hosted: 'Incluido, sin clave',
      },
      who: {
        label: 'Quién maneja el servidor',
        selfHosted: 'Tú, con Docker',
        hosted: 'Nosotros',
        enterprise: 'Nosotros, con servidores dedicados a tu medida',
      },
    },
    keys: [
      {
        feature: 'Lip-sync (redibuja la boca de quien habla con palabras nuevas)',
        hosted:
          'Tu propia clave de sync. labs, guardada en la página de tu cuenta o enviada como encabezado. sync. labs te cobra por segundo.',
        selfHosted: 'Tu propia clave de sync. labs como SYNC_API_KEY.',
      },
      {
        feature:
          'Análisis visual: preguntas sobre fotogramas, revisar un video completo, encontrar momentos describiéndolos con palabras',
        hosted: 'Incluido. Sin clave.',
        selfHosted: 'Una clave de TypeSafe como TYPESAFE_API_KEY (typesafe.ai).',
      },
    ],
    everyPlan: [
      'Cortes a partir de la transcripción: quita pausas, muletillas y repeticiones',
      'Subtítulos, con resaltado palabra por palabra',
      'Voz en off con palabras sincronizadas',
      'Audio nivelado al volumen que elijas, limpieza de ruido y música de fondo bajo la voz',
      'Quitar el fondo y usar pantalla verde',
      'Títulos, texto animado y gráficos en movimiento',
      'Shorts verticales que siguen las caras',
      'Estabilización de tomas movidas y separación de voz y música',
      'Vistas previas y revisión de fotogramas, para que tu agente vea su propio trabajo',
      'Exporta a MP4, o pásalo a Premiere, Final Cut o Resolve',
    ],
    everyPlanLead: `Todas las cuentas, incluso la gratuita, tiene las ${f.toolCount} herramientas, y crear es gratis. Solo pagas por quitar la marca de agua.`,
    makingFree:
      'Crear es gratis: importa, edita, subtitula, analiza, exporta y crea gráficos en movimiento y voces en off todo lo que quieras. Los reintentos no cuestan nada.',
    marked,
    neverMarked,
    credit: {
      removing: `Quitar la marca de agua cuesta ${cleanPrice} y te da el archivo listo para descargar. El mínimo es ${f.stepCredits} créditos (lo que cuesta una imagen fija), y 4K cuesta lo mismo que HD. Pagas una vez por exportación; cada descarga posterior sale limpia.`,
      signUp: `Recibes ${f.free} créditos gratis al registrarte, sin tarjeta. Después, compra créditos en paquetes cuando los necesites, desde ${fromPack}. No vencen y no hay suscripción.`,
      outOf: `Sin créditos, todo sigue funcionando: puedes crear, ver vistas previas, y ver y compartir tus exportaciones con la marca de agua. Para quitar marcas de agua, necesitas volver a tener créditos. Te mandamos un correo cuando te queden menos de ${f.low}, y puedes activar la recarga automática para que se compre un paquete por ti.`,
      selfHosted:
        'En tu propio servidor no hay créditos ni marca de agua: sin límites, en tu propia máquina.',
    },
    keepFiles: `Descarga lo que quieras conservar: los enlaces de descarga duran ${f.keptDays} días, y los archivos se guardan ${f.keptDays} días desde la última vez que los usas.`,
    kept,
    faqs: [
      {
        q: '¿Puedo alojarlo yo mismo gratis?',
        a: `Sí. cuttingfloor es de código abierto bajo ${f.licence} y corre en una sola imagen de Docker, la misma que usa el servicio alojado. Clona el repositorio y ejecuta docker compose up -d; tu agente se conecta a ${f.localAddress}. En tu propia máquina no hay créditos, marca de agua ni límites. El lip-sync necesita tu propia clave de sync. labs y el análisis visual una clave de TypeSafe; todo lo demás corre en la imagen sin clave.`,
      },
      {
        q: '¿Necesito mis propias claves de IA?',
        a: 'En el servicio alojado, solo para el lip-sync (create.lipsync), que usa tu propia clave de sync. labs: guárdala en la página de tu cuenta, donde solo se ven sus últimos cuatro caracteres, y sync. labs te cobra por segundo. Las transcripciones, la voz en off, el recorte de fondo, los gráficos y el análisis visual están incluidos. En tu propio servidor, el lip-sync necesita SYNC_API_KEY y el análisis visual (judge.ask, media.analyze look, media.seek) necesita TYPESAFE_API_KEY.',
      },
      {
        q: '¿Qué pasa cuando se acaban los créditos?',
        a: `Nada se detiene. Puedes seguir creando, viendo vistas previas y exportando, y también viendo tus exportaciones y compartiéndolas para recibir comentarios, con la marca de agua de cuttingfloor. Para quitar marcas de agua y descargar el archivo limpio, necesitas volver a tener créditos; compra más en la página de tu cuenta. Nunca te cobramos nada aparte de los paquetes que compras. Te mandamos un correo cuando te queden menos de ${f.low} créditos, o activa la recarga automática para que el paquete que elijas se compre solo.`,
      },
      {
        q: '¿Cuánto cuestan los créditos?',
        a: `${f.packs.map((p) => `${p.price} por ${p.credits} créditos (${p.perCredit} cada uno)`).join(', ')}. Los paquetes más grandes salen más baratos por crédito. Los créditos comprados no vencen.`,
      },
      {
        q: '¿Qué es un crédito?',
        a: `Los créditos quitan la marca de agua de una exportación. El precio depende de la duración del video y se muestra en cada video antes de pagar: un Short de ${f.shortSeconds} segundos cuesta ${f.shortCredits} créditos, una imagen fija ${f.stepCredits}, y 4K cuesta lo mismo que HD. Pagas una vez por exportación; cada descarga posterior sale limpia. Crear el video no cuesta nada.`,
      },
      {
        q: '¿Cómo se ve la marca de agua de cuttingfloor?',
        a: `${marked} La marca de agua es un “Cutting Floor AI” discreto, fijo en la esquina superior, para que el video se vea, se revise y se comparta sin problema; además, cada video termina con unos segundos de nuestra pantalla final, con un código que abre su página. ${neverMarked}`,
      },
      {
        q: '¿Hay una suscripción que cancelar?',
        a: 'No. Compras créditos en paquetes cuando quieres, y nada se renueva. La recarga automática está apagada a menos que la actives, y puedes apagarla cuando quieras en la página de tu cuenta. Los créditos sin usar de un paquete comprado en los últimos 14 días se reembolsan si los pides. Los pagos se hacen con Stripe.',
      },
      {
        q: '¿Es gratis probarlo?',
        a: `Sí. Crear es gratis en todas las cuentas, sin tarjeta: todas las herramientas, exportaciones hasta ${f.freeShortSide}p y ${f.freeStorageGb} GB de almacenamiento, y cada exportación se puede ver y compartir para recibir comentarios con la marca de agua de cuttingfloor. Al registrarte recibes ${f.free} créditos gratis para quitar marcas de agua. O mira primero la demo en vivo, sin registrarte.`,
      },
    ],
    page: {
      title: 'Precios: crea gratis, paga solo por quitar la marca de agua, sin suscripción',
      description: `cuttingfloor, el servidor MCP de edición de video: crear es gratis, con todas las herramientas y sin tarjeta, y cada exportación se puede ver y compartir gratis para recibir comentarios con la marca de agua de cuttingfloor. Quitar la marca de agua para descargar el archivo cuesta ${cleanPrice}; los paquetes de créditos, desde ${fromPack}, no vencen y no hay suscripción. Planes para empresas a convenir; gratis en tu propio servidor, sin marca de agua (código abierto, ${f.licence}).`,
      crumb: 'Precios',
      label: 'Precios',
      h1: 'Crea gratis. Paga solo por quitar la marca de agua.',
      lede: `La edición, las exportaciones, los gráficos y las voces en off no cuestan nada, reintentos incluidos. Cada exportación se puede ver gratis con la marca de agua de cuttingfloor y compartir para recibir comentarios; quitar la marca para descargar el archivo cuesta ${cleanPrice}.`,
      ledeEm: `${f.free} créditos al registrarte, y luego paquetes desde ${fromPack}. No vencen y no hay suscripción. O alójalo tú mismo, gratis, sin marca de agua.`,
      selfCta: 'Alójalo tú mismo, gratis',
      share: {
        label: '01 / Compartir',
        h2: 'Compártelo antes de pagar.',
        lede: 'Manda gratis la copia con marca de agua a quienes necesitas que opinen, junto con los documentos que la respaldan. La ven en la página del video, y Kazi, una IA que ya vio tu video y leyó tus archivos, responde sus preguntas aunque tú no estés.',
        caption: 'Así funciona Share for discussion · 1:03',
      },
      packs: {
        label: '02 / Créditos',
        h2: 'Paga solo lo que usas.',
        lede: 'Los créditos quitan la marca de agua, según la duración de cada video. Compra paquetes en la página de tu cuenta. Los paquetes más grandes salen más baratos por crédito. Activa la recarga automática y nunca te quedarás sin créditos.',
        cols: ['Paquete', 'Créditos', 'Por crédito'],
        credits: (n: string) => `${n} créditos`,
      },
      plans: {
        label: '03 / Formas de usarlo',
        h2: 'Elige una.',
        cols: ['Opción', 'Precio', 'Para', 'Empezar'],
      },
      every: {
        label: '04 / Para todos',
        h2: 'Lo que obtienes.',
        foot: 'Todo, herramienta por herramienta:',
        features: 'Funciones',
      },
      compare: {
        label: '05 / Límites',
        h2: 'Lo que cambia.',
        lede: 'La marca de agua, los créditos, el tamaño y el almacenamiento. Con tu primer paquete se elimina el límite de almacenamiento del plan gratis. Precios en dólares estadounidenses.',
        caption:
          'Lo que incluye cada opción. En tu propio servidor es gratis; precios del servicio alojado en dólares estadounidenses.',
        feature: 'Función',
        stripe: 'Pagos con Stripe; nada se renueva.',
        terms: 'Términos',
        refunds: 'Reembolsos',
      },
      credits: { label: '06 / Créditos', h2: 'Qué es un crédito.' },
      keys: {
        label: '07 / Claves',
        h2: 'Funciones que requieren tu propia clave.',
        lede: 'Solo esto. Todo lo demás funciona sin clave, tanto en el servicio alojado como en tu propio servidor.',
        cols: ['Función', 'Herramientas', 'Alojado', 'En tu servidor'],
      },
      self: {
        label: '08 / En tu servidor',
        h2: 'En tu propio servidor · Gratis',
        body: `cuttingfloor es de código abierto bajo ${f.licence}. Corre en una sola imagen de Docker (${f.image}), la misma que usa el servicio alojado. Lo corres en tu propia máquina, sin marca de agua, sin límites y sin créditos, y usas tus propias claves para el lip-sync y el análisis visual (la tabla de arriba).`,
        connects: 'Luego tu agente se conecta a',
        setup: 'Toda la configuración:',
        setupLink: 'aloja cuttingfloor tú mismo',
        source: 'Código fuente:',
      },
      faq: {
        label: '09 / Preguntas',
        h2: 'Preguntas frecuentes.',
        more: '¿Algo más?',
        asPage: 'Esta página en',
        or: 'o',
      },
    },
  };
};

const connect = (f: ConnectFacts) => ({
  title: 'Conecta cuttingfloor a Kazi, Claude, ChatGPT, Codex, Cursor y más',
  description:
    'cuttingfloor le da al agente de IA que ya usas herramientas reales de edición de video. Quédate en Kazi, Claude, ChatGPT, Codex, Cursor o cualquier app con MCP, agrega una dirección de servidor e inicia sesión. Pasos para cada app.',
  lead: 'cuttingfloor no es otro editor con IA integrada. Le da al agente que ya usas las herramientas para editar video. Quédate donde estás, agrega una dirección de servidor e inicia sesión.',
  leadEm:
    'Una sola dirección funciona en todas las apps de abajo, y tu app abre la página para iniciar sesión.',
  crumb: 'Conectar',
  label: 'Conecta tu agente',
  h1: 'Quédate con tu agente. Súmale la edición.',
  jump: 'Tres formas de entrar: apps, REST, MCP',
  checked: 'Pasos revisados',
  checkedAfter: 'con las páginas de ayuda de cada app',
  apps: { label: '00 / Tu app', h2: '¿Cuál usas?', aria: 'Elige tu app' },
  how: {
    label: 'Cómo funciona',
    h2: 'Tu agente edita. Tú miras.',
    steps: [
      {
        title: 'Pídeselo a tu agente.',
        text: 'En la app que ya usas, di lo que quieres: “Corta las pausas, ponle subtítulos grandes, hazlo vertical.”',
      },
      {
        title: 'Tu agente usa las herramientas.',
        text: 'Tu agente importa el material, lee la transcripción y hace cada corte, subtítulo y mezcla, e incluso pone la música, con las herramientas de edición de cuttingfloor.',
      },
      {
        title: 'Cada edición vuelve con una vista previa.',
        text: 'Cada edición devuelve una nueva versión de la línea de tiempo y una imagen de ella, para que tu agente vea lo que hizo y arregle lo que no quedó bien. Las versiones anteriores se conservan. Cuando está listo, exporta un MP4 y te da el enlace.',
      },
      { title: 'Te quedas con lo que quieras.', text: f.keepFiles },
    ],
  },
  faq: { label: 'Preguntas', h2: 'Preguntas frecuentes.' },
  faqs: [
    {
      q: '¿Tengo que iniciar sesión para usar cuttingfloor?',
      a: 'Sí. Tu app de IA puede ver la lista de herramientas de cuttingfloor antes de que inicies sesión, algo que el estándar MCP permite (es la misma lista para todos y no hace nada por sí sola), por eso es posible que Claude diga que el servidor no pidió inicio de sesión. Aun así, cada herramienta necesita que inicies sesión en cuttingfloor, con OAuth: no se edita, crea ni exporta nada hasta que inicies sesión.',
    },
    {
      q: '¿Cómo uso Claude para editar video?',
      a: `Agrega cuttingfloor como conector personalizado: en claude.ai abre Plugins, haz clic en Add, elige Add custom connector y pega ${f.mcpUrl}. Elige OAuth, activa Sign in when needed (en Other options, …) y haz clic en Add. Luego pide la edición en un chat o en una tarea de Cowork. En Claude Code, ejecuta claude mcp add --transport http cuttingfloor ${f.mcpUrl} y luego /mcp para iniciar sesión.`,
    },
    {
      q: '¿ChatGPT puede editar video?',
      a: `Sí, con cuttingfloor agregado como plugin, en ChatGPT Plus, Pro o un plan para empresas (no en el plan gratis; no hace falta el modo desarrollador). Abre chatgpt.com/plugins, haz clic en Add, elige Add custom MCP server y pega ${f.mcpUrl} (Authentication ya está en OAuth), y luego inicia sesión en la página de cuttingfloor. Después escribe @cuttingfloor en un chat o en una tarea de ChatGPT Work.`,
    },
    {
      q: '¿Hay un servidor MCP de edición de video para Codex?',
      a: `Sí: cuttingfloor. Ejecuta codex mcp add cuttingfloor --url ${f.mcpUrl} y luego codex mcp login cuttingfloor para iniciar sesión. La CLI de Codex, la extensión del IDE y la app de escritorio de ChatGPT comparten la misma configuración, así que agregarlo una vez sirve para las tres.`,
    },
    {
      q: '¿Tengo que instalar algo?',
      a: 'No. La edición y el render corren en nuestros servidores, y tu agente se conecta a una sola dirección. Si prefieres correrlo en tu propia computadora, es gratis y de código abierto: mira Alójalo tú mismo.',
    },
    {
      q: '¿Un script puede usarlo sin iniciar sesión en el navegador?',
      a: 'Sí. Crea una clave en la página de tu cuenta (empieza con cf_) y haz que el script la mande como Authorization: Bearer cf_… a la misma dirección.',
    },
    {
      q: '¿Hay una API REST y una especificación OpenAPI?',
      a: `Sí. Cada herramienta también se puede llamar por HTTP simple: POST ${f.apiUrl}/v1/<tool> con sus argumentos en JSON y una clave de la página de tu cuenta como Authorization: Bearer cf_…. La especificación OpenAPI en ${f.apiUrl}/openapi.json describe cada herramienta, así que los generadores de código y los clientes de API pueden leerla.`,
    },
  ],
  end: {
    start: 'Empieza gratis',
    self: 'Alójalo tú mismo',
    demos: 'Míralo editar',
    skills: 'Skills',
  },
  client: {
    srName: ': cómo conectar cuttingfloor',
    helpPage: (name: string) => `la página de ayuda de ${name}`,
  },
  allow: {
    note: (name: string) =>
      `${name} inicia sesión a través de localhost en tu computadora, así que la página de inicio de sesión muestra un aviso amarillo antes de mandarte de vuelta a ${name}. Haz clic en Allow access para terminar de conectar.`,
    why: '¿Por qué?',
    more: 'Puedes leer más en la',
    spec: 'especificación de MCP',
    seen: 'Lo que vas a ver.',
    seenFor: (name: string) => `Así se ve con Codex; en tu caso aparecerá el nombre de ${name}.`,
    shotAlt:
      'La página de inicio de sesión para Codex: a qué puede acceder, un recuadro amarillo que dice que la redirección apunta a una aplicación no verificada que corre en tu máquina, y el botón Allow access.',
  },
  videoInChat: 'Adjunta tu video en el chat. ChatGPT se lo pasa a cuttingfloor.',
  videoInLink: 'Tu IA te da un enlace para mandar el video desde tu celular o tu computadora.',
});

const ways = (f: WaysFacts) => ({
  title: 'Cómo conectar cuttingfloor: apps de IA, API REST y ejecución de código',
  description:
    'Edita video en la app de IA que ya usas (Kazi, ChatGPT, Claude Cowork, Codex o la tuya), o construye sobre la API: llamadas REST desde el backend de tu app, o código que un LLM corre en un sandbox.',
  ways: {
    kazi: {
      name: 'Kazi',
      tag: 'La forma más rápida de empezar',
      text: 'Nuestro propio agente de IA, en tu celular o tu computadora. Empiezas con un clip de muestra y Kazi lo edita con cuttingfloor. Nada que configurar.',
      links: ['Pruébalo en vivo, gratis', 'Cómo funciona'],
    },
    chatgpt: {
      name: 'ChatGPT',
      text: 'Agrega cuttingfloor a ChatGPT una vez y luego pide la edición en un chat: “quítale las pausas a esto”.',
      links: ['Configúralo'],
    },
    'claude-cowork': {
      name: 'Claude Cowork',
      text: 'Dale a Claude tu material y lo que quieres hacer. Hace la edición como una tarea mientras tú sigues con otras cosas.',
      links: ['Configúralo'],
    },
    codex: {
      name: 'Codex',
      text: 'En la app de Codex, en la línea de comandos o en tu editor de código: con una línea agregas cuttingfloor y solo inicias sesión una vez.',
      links: ['Configúralo'],
    },
    'your-app': {
      name: 'Tu propia app de IA',
      text: 'Claude, Cursor, VS Code, Goose o cualquier app que acepte un servidor MCP. Pega una dirección y la app abre la página para iniciar sesión.',
      links: ['Elige tu app'],
      snippet: 'La dirección',
    },
    rest: {
      name: 'API REST en tu app',
      tag: 'Para el backend de tu app',
      text: `Llama a cuttingfloor desde tu propio producto como a cualquier otro servicio web: tu backend manda POST ${f.apiUrl}/v1/<tool> con los argumentos en JSON y recibe el resultado en JSON, con códigos de estado HTTP reales cuando una llamada se rechaza. Las tareas largas (importaciones, renders, exportaciones) responden de inmediato con un job_id; con job.get esperas el resultado. La especificación OpenAPI alimenta generadores de código y clientes de API.`,
      links: ['Crea una clave de API', 'Especificación OpenAPI'],
      snippet: 'Una primera llamada',
    },
    'code-execution': {
      name: 'Ejecución de código',
      tag: 'Lo más eficiente para LLMs',
      text: `Un LLM escribe código que llama a la misma API desde un sandbox, y encadena muchas ediciones en una sola ejecución en vez de gastar un turno en cada llamada a una herramienta. Lee solo las herramientas que necesita en lugar de cargar el esquema de todas, y guarda los resultados grandes en variables en vez de en su contexto. El sandbox solo necesita llegar a ${f.apiUrl} con tu clave.`,
      links: ['Crea una clave de API', 'Especificación OpenAPI'],
      snippet: 'En el sandbox (Python)',
    },
  } as Record<
    string,
    { name: string; tag?: string; text: string; links: string[]; snippet?: string }
  >,
  guides: [
    'Agrega edición de video a tu app',
    'Construye tu propio editor de video',
    'Haz un editor de video con vibe coding',
  ],
  faqs: [
    {
      q: '¿Hay una API REST y una especificación OpenAPI?',
      a: `Sí. Cada herramienta de edición es una llamada REST, equivalente uno a uno a su herramienta MCP: POST ${f.apiUrl}/v1/<tool> con sus argumentos en JSON y una clave de la página de tu cuenta como Authorization: Bearer cf_…. Corre el mismo código de herramientas que MCP, con las mismas validaciones, créditos y resultados. La especificación OpenAPI 3.1 en ${f.apiUrl}/openapi.json describe cada herramienta, y las nuevas aparecen ahí el día que salen.`,
    },
    {
      q: '¿Puedo construir mi propia app sobre cuttingfloor?',
      a: 'Sí. Tu backend llama a la API REST con una clave de la página de tu cuenta, así que tus usuarios nunca necesitan una cuenta de cuttingfloor. Cada llamada actúa como tu cuenta y usa sus créditos. Editar es gratis; una exportación terminada llega como una copia de revisión con marca de agua y una copia limpia que gasta créditos una sola vez, cuando se abre por primera vez o se libera con export.release.',
    },
    {
      q: '¿Un LLM puede llamarla desde ejecución de código?',
      a: `Sí. El código que corre en cualquier sandbox que llegue a ${f.apiUrl} llama a POST /v1/<tool> con tu clave. El modelo encadena muchas ediciones en una sola ejecución, lee de la especificación OpenAPI solo las herramientas que necesita y guarda los resultados grandes en variables en vez de en su contexto, lo que cuesta muchos menos tokens y turnos que llamar a las herramientas una por una.`,
    },
    {
      q: '¿Cómo funcionan los trabajos largos y los errores?',
      a: 'Las importaciones, los análisis, los renders y las exportaciones responden de inmediato con un job_id. POST /v1/job.get con {"job_id": "…", "wait_seconds": 30} espera hasta 30 segundos a que termine, y un trabajo terminado da su resultado y enlaces de descarga firmados. Una llamada rechazada responde con un código de error HTTP y {code, message, hint}; el hint dice qué hacer en su lugar. Cada edición devuelve un nuevo timeline_id, y los anteriores siguen siendo válidos.',
    },
    {
      q: '¿Cuánto tiempo se guardan los archivos?',
      a: `${f.kept} Los enlaces de descarga duran ${f.keptDays} días, así que guarda de tu lado los archivos terminados que quieras conservar.`,
    },
    {
      q: '¿Puedo correrlo en mis propios servidores?',
      a: 'Sí. cuttingfloor es de código abierto y viene como una sola imagen de Docker, el mismo servidor que el servicio alojado, con la API REST y la especificación OpenAPI incluidas. Mira Alójalo tú mismo (/self-host).',
    },
  ],
  page: {
    crumb: 'Cómo conectar',
    label: 'Cómo conectar',
    h1: 'Tres formas de entrar. Un editor.',
    lede: 'Haz videos en la app de IA que ya usas, o construye sobre la API: desde el backend de tu app, o desde código que corre un LLM.',
    ledeEm: 'Elige la que más te sirva; todas editan igual.',
    jumpCreators: 'Hago videos',
    jumpBuilders: 'Construyo con código',
    creators: {
      label: 'Creadores, estudiantes, marketing',
      h2: 'Hago videos.',
      lede: 'Usa la app de IA que ya tienes. Inicias sesión una vez: sin claves, sin código.',
    },
    builders: {
      label: 'Ingenieros y desarrolladores',
      tag: 'Recomendado para ingenieros y desarrolladores',
      h2: 'Construyo con código.',
      lede: 'Una API REST, dos formas de llamarla: desde el backend de tu app como cualquier servicio web, o desde código que un LLM corre en un sandbox. En ambos casos usas una clave de API de la página de tu cuenta, que actúa como tu cuenta y usa sus créditos.',
      guides: 'Guías:',
    },
    questions: { label: 'Lo que preguntan los ingenieros', h2: 'Preguntas.' },
    end: {
      start: 'Empieza gratis',
      keys: 'Tus claves de API',
      setup: 'Configuración para cada app',
      self: 'Alójalo tú mismo',
    },
    graphic: {
      sources: [
        { title: 'Apps de IA', sub: 'Kazi · ChatGPT · Claude · Codex' },
        { title: 'Tu app', sub: 'REST · POST /v1/<tool>' },
        { title: 'Ejecución de código', sub: 'el código de un LLM, una ejecución' },
      ],
      video: 'tu video',
      caption:
        'Tres formas de entrar, un editor: una app de IA, las llamadas REST de tu app o el código que corre un LLM mandan cada uno la edición a cuttingfloor, que arma la línea de tiempo y te devuelve el video terminado.',
    },
  },
});

const demos = {
  title: 'Demo en vivo de edición de video con IA, gratis: Kazi, Claude y ChatGPT editan por MCP',
  description:
    'Prueba una edición de video con IA en vivo en tu navegador, gratis y sin registrarte: Kazi le da a Big Buck Bunny un final más feliz con cuttingfloor. Luego mira cómo otros creadores editan clips reales con Kazi, Claude o ChatGPT, antes y después, cada paso.',
  crumb: 'Ejemplos',
  real: {
    label: 'Material real',
    h2: 'O mira ediciones de creadores reales.',
    lede: 'Cada uno es un clip real editado por el propio agente de un creador con cuttingfloor conectado: lo que pidió, cada paso que dio el agente y el video antes y después.',
  },
  before: 'Antes',
  after: 'Después',
  live: {
    videoName: 'Demo en vivo: un agente de IA le da a Big Buck Bunny un final más feliz',
    videoDescription:
      'Kazi, un agente de IA, edita el final de Big Buck Bunny con el servidor MCP de edición de video cuttingfloor: encuentra la escena final, le pone encima una animación con un final más feliz y exporta el video. Pruébalo en vivo, gratis, sin registrarte.',
    label: 'Demo en vivo · Kazi',
    h1: 'Mira a un agente editar un video, en vivo.',
    lede: 'Un clic abre Kazi en tu navegador. Toma el último minuto de Big Buck Bunny, le da un final más feliz con una animación sobre la escena final y te muestra el video terminado. Cada paso aparece mientras sucede.',
    facts: ['Gratis', 'Unos minutos', 'Sin registro, nada que instalar'],
    go: 'Empieza la demo en vivo',
    keepGoing:
      '¿Quieres seguir? Kazi te pide tu correo: regístrate gratis para guardar el chat y editar tu propio material.',
    oneWay:
      'Kazi es solo una forma de entrar. cuttingfloor es un servidor MCP, así que ChatGPT, Claude, Codex o cualquier app con MCP se conecta directamente, con las mismas herramientas:',
    connectYours: 'conecta la tuya',
    whatIsMcp: '¿qué es MCP?',
    steps: [
      'Abre el último minuto de Big Buck Bunny',
      'Encuentra la escena final',
      'Le pone encima una animación con un final más feliz',
      'Exporta el video',
      'Te lo muestra en el chat',
    ],
    caption:
      'El final de una ejecución real. Kazi diseña el final cada vez, así que el tuyo será un poco distinto. Big Buck Bunny © Blender Foundation,',
  },
};

const SIGN_IN_REQUIRED =
  'Hay que iniciar sesión. Antes de que inicies sesión, una app puede ver la lista de herramientas de cuttingfloor, como lo permite el estándar MCP, por eso es posible que Claude diga que el servidor no pidió inicio de sesión. Cada herramienta necesita que inicies sesión en cuttingfloor (OAuth): sin eso no se edita, crea ni exporta nada.';

const CHATGPT_PLANS =
  'Quién puede agregarlo: ChatGPT Plus, Pro, Business, Enterprise y Edu, en la web. El plan gratis, no. No hace falta el modo desarrollador. En un espacio de trabajo Business, Enterprise o Edu, primero un administrador tiene que permitir los servidores MCP personalizados para el espacio de trabajo.';

const clients: Record<string, ClientWords> = {
  kazi: {
    where: 'Web, celular, mensajes y reuniones',
    steps: [
      'Abre Kazi en app.apifunnel.ai e inicia sesión.',
      'cuttingfloor ya viene integrado en Kazi: no hay nada que conectar ni dirección que pegar. La dirección del servidor es solo para otras apps, como ChatGPT y Claude.',
      'Pide la edición. Kazi te da un enlace para mandar tu video desde tu celular o tu computadora.',
    ],
    snippets: ['Abrir Kazi'],
    docsLabel: 'Acerca de Kazi',
  },
  claude: {
    where: 'claude.ai en la web y la app de escritorio',
    steps: [
      'En claude.ai, abre Plugins (claude.ai/plugins) y haz clic en Add, arriba a la derecha.',
      'Elige Add custom connector.',
      `Pega ${MCP_URL} como Server URL y haz clic en Continue.`,
      'Claude elige No sign-in (Detected). Abre Sign-in method y elige OAuth en su lugar.',
      'Luego Claude dice que el servidor no pidió inicio de sesión. Es lo esperado: cuttingfloor lo pide cuando se usa una herramienta. En Other options, haz clic en … y activa Sign in when needed. Deja el cliente OAuth de Claude (CIMD) y haz clic en Add.',
      'Ahora cuttingfloor aparece en Your plugins, como Active.',
      'En un chat, pide una edición. La primera vez, Claude te pide iniciar sesión en cuttingfloor.',
      'Si Claude no lo usa, haz clic en + en el chat, luego en Connectors, y revisa que cuttingfloor esté activado.',
    ],
    shots: {
      0: 'La parte de arriba a la derecha de Plugins en claude.ai, con el botón Add resaltado',
      1: 'El menú Add con Add custom connector resaltado',
      2: 'Add custom connector, con la dirección de cuttingfloor en Server URL y Continue resaltado',
      3: 'La lista Sign-in method, en No sign-in (Detected), con OAuth resaltado',
      4: 'Sign-in method en OAuth, y el botón … de Other options resaltado, donde está Sign in when needed',
      5: 'Your plugins en claude.ai, con CuttingfloorAI como Active',
    },
    snippets: ['La dirección que pegas'],
    notes: [
      SIGN_IN_REQUIRED,
      'Funciona en Free, Pro, Max, Ultra, Team y Enterprise. Las cuentas Free permiten un solo conector personalizado.',
      'En Team y Enterprise, primero un propietario lo agrega en Organization settings → Connectors → Add → Custom → Web. Luego cada persona hace clic en Connect en Customize → Connectors.',
      'Las apps de Claude para celular usan los conectores que agregaste en la web, pero no pueden agregarlos.',
    ],
  },
  'claude-cowork': {
    where: 'La app de escritorio de Claude, la web y Chrome',
    steps: [
      'Agrega cuttingfloor como conector en Claude, como arriba. Cowork usa los mismos conectores que tu cuenta de Claude.',
      'Empieza una tarea de Cowork y pide la edición. Usa las herramientas de cuttingfloor mientras trabaja.',
    ],
    snippets: ['La dirección que pegas'],
    notes: [
      'Cowork está en Pro, Max, Ultra, Team y Enterprise.',
      'En Team y Enterprise, Cowork te pide aprobar cada paso que cambia algo, a menos que un administrador active “Allow ‘Always allow’ for connector tools”.',
    ],
  },
  'claude-code': {
    where: 'Terminal',
    steps: [
      'Ejecuta el comando de abajo.',
      'Dentro de Claude Code, escribe /mcp e inicia sesión en la página que se abre.',
    ],
    snippets: ['Ejecútalo en una terminal', 'Para todos en un proyecto (.mcp.json)'],
    notes: [
      'Agrega --scope project para compartirlo a través del .mcp.json del proyecto, o --scope user para todos tus proyectos.',
    ],
  },
  chatgpt: {
    where: 'chatgpt.com (agrégalo en la web)',
    steps: [
      'En chatgpt.com en un navegador, abre Plugins (chatgpt.com/plugins) y haz clic en Add, arriba a la derecha.',
      'Elige Add custom MCP server.',
      `Ponle de nombre cuttingfloor y pega ${MCP_URL} como Server URL. Authentication ya está en OAuth: déjalo así.`,
      'Marca I understand and want to continue y luego haz clic en Create as a plugin.',
      'Haz clic en Continue to cuttingfloor, inicia sesión en la página de cuttingfloor que se abre y haz clic en Allow access.',
      'En un chat, escribe @ y elige cuttingfloor, y luego di lo que quieres.',
    ],
    shots: {
      0: 'La parte de arriba de Plugins en chatgpt.com, con el botón Add resaltado',
      1: 'El menú Add con Add custom MCP server resaltado',
      2: 'Add custom MCP server, con Name cuttingfloor, la Server URL de cuttingfloor y Authentication OAuth resaltados',
      3: 'I understand and want to continue marcado, y Create as a plugin resaltado',
      4: 'La tarjeta de cuttingfloor con Continue to cuttingfloor resaltado',
      5: 'Un chat de ChatGPT con @cutt escrito y cuttingfloor resaltado en la lista',
    },
    snippets: ['La Server URL'],
    notes: [
      SIGN_IN_REQUIRED,
      CHATGPT_PLANS,
      'En Business, solo los administradores y propietarios pueden agregar un servidor MCP personalizado. En Enterprise y Edu pueden hacerlo los administradores y propietarios, y un administrador puede permitírselo a otros miembros. Si Add custom MCP server no aparece en Add, pídele al administrador de tu espacio de trabajo que permita los servidores MCP personalizados.',
      'Agrégalo en chatgpt.com en un navegador: la página de ayuda de OpenAI dice que los servidores MCP personalizados son solo para la web.',
    ],
  },
  'chatgpt-work': {
    where: 'ChatGPT en la web y la app de escritorio',
    steps: [
      'Agrega cuttingfloor como plugin en ChatGPT, como arriba.',
      'Empieza una tarea de Work y escribe @cuttingfloor con la edición que quieres.',
    ],
    snippets: ['En una tarea de Work'],
    notes: ['Los administradores del espacio de trabajo eligen qué plugins puede usar Work.'],
  },
  codex: {
    where: 'CLI, extensión del IDE y la app de escritorio de ChatGPT',
    steps: [
      'Ejecuta el primer comando de abajo para agregar cuttingfloor.',
      'Ejecuta codex mcp login cuttingfloor e inicia sesión en tu navegador.',
      'En la extensión del IDE: menú del ícono de engranaje → MCP servers → add, y luego Restart extension.',
      'En la app de escritorio: Settings → MCP servers → Add server, elige Streamable HTTP, pega la dirección, haz clic en Save and Restart, y luego haz clic en Authenticate.',
    ],
    snippets: ['Ejecútalo en una terminal', '~/.codex/config.toml'],
    notes: [
      'La CLI, la extensión del IDE y la app de escritorio comparten ~/.codex/config.toml, así que agregarlo una vez sirve para las tres.',
    ],
  },
  cursor: {
    where: 'Editor de escritorio',
    steps: [
      'Haz clic en Add to Cursor abajo, o pega la configuración en ~/.cursor/mcp.json (o en .cursor/mcp.json dentro de un proyecto).',
      'Cursor abre la página para iniciar sesión la primera vez que usa una herramienta.',
    ],
    snippets: ['~/.cursor/mcp.json'],
    install: 'Add to Cursor',
    notes: [
      'Los administradores del equipo pueden compartirlo con todos en Dashboard → Plugins & MCPs.',
    ],
  },
  'vs-code': {
    where: 'VS Code con Copilot',
    steps: [
      'Abre la Command Palette y ejecuta MCP: Add Server.',
      'Elige HTTP, pega la dirección, ponle de nombre cuttingfloor y elige Global.',
      'Inicia el servidor y luego inicia sesión cuando VS Code te lo pida.',
    ],
    snippets: ['O ejecútalo en una terminal', '.vscode/mcp.json'],
    notes: [
      'En Copilot Business y Enterprise, primero un administrador tiene que activar los servidores MCP en Copilot (Settings → Copilot → Policies).',
    ],
  },
  antigravity: {
    where: 'Terminal y el editor Antigravity',
    steps: [
      'Agrega cuttingfloor a ~/.gemini/config/mcp_config.json (o a .agents/mcp_config.json dentro de un proyecto).',
      'Ejecuta /mcp para revisar que esté ahí, e inicia sesión cuando te lo pida.',
      'En el editor Antigravity: … → MCP Servers → Manage MCP Servers → View raw config, y agrega las mismas líneas.',
    ],
    snippets: ['~/.gemini/config/mcp_config.json'],
    notes: ['Antigravity CLI reemplazó a Gemini CLI en junio de 2026. Usa serverUrl, no httpUrl.'],
  },
  zed: {
    where: 'Editor de escritorio',
    steps: [
      'Abre Settings → AI → MCP Servers → Add Server → Add Remote Server, y pega la dirección.',
      'O agrega las líneas de abajo a tu settings.json.',
      'Zed abre la página para iniciar sesión.',
    ],
    snippets: ['settings.json'],
  },
  goose: {
    where: 'App de escritorio y CLI',
    steps: [
      'Haz clic en Add to Goose abajo, o en la app de escritorio abre Extensions → Add custom extension.',
      'En la CLI, ejecuta goose configure → Add Extension → Remote Extension (Streamable HTTP), y pega la dirección.',
      'Goose abre la página para iniciar sesión.',
    ],
    snippets: ['~/.config/goose/config.yaml'],
    install: 'Add to Goose',
  },
  any: {
    where: 'Cualquier cosa que acepte un servidor MCP remoto',
    steps: [
      `Agrega un servidor remoto en ${MCP_URL}. Usa Streamable HTTP.`,
      'Tu app abre la página de inicio de sesión de cuttingfloor (OAuth). Inicia sesión y listo: quedas conectado.',
      'Para un script sin navegador, crea una clave en la página de tu cuenta (empieza con cf_) y mándala como encabezado.',
      `El código que no usa MCP llama a las mismas herramientas como HTTP simple con la misma clave: POST ${API_URL}/v1/<tool>, con cada herramienta descrita en ${API_URL}/openapi.json.`,
    ],
    snippets: [
      'La mayoría de las apps (mcpServers)',
      'Un script, con una clave de la página de tu cuenta',
      'HTTP simple, con la misma clave',
    ],
  },
};

export const ES: TranslatedWords = { pricing, connect, ways, demos, clients };
