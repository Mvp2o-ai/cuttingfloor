import type { Facts, HomeText } from './text.ts';

const credit = (n: string) => `${n} ${n === '1' ? 'crédito' : 'créditos'}`;
const cleanPrice = (f: Facts) =>
  `créditos según la duración del video (un Short de ${f.shortSeconds} segundos cuesta ${credit(f.shortCredits)})`;
const fromPack = (f: Facts) => `${f.packPrice} por ${f.packCredits} créditos`;

export const es: HomeText = {
  meta: {
    title:
      'cuttingfloor (Cutting Floor): servidor MCP de edición de video para Kazi, ChatGPT, Claude y Codex',
    description: (f) =>
      `El servidor MCP de edición de video para Kazi, ChatGPT, Claude, Codex y Cursor. El kit de edición de video y motion graphics más completo para tu agente: pega una dirección MCP y tu agente de IA recibe ${f.tools} herramientas de edición. Corta por la transcripción, pone subtítulos, mezcla, hace música y gráficos, y exporta video de verdad, revisando su trabajo sobre la marcha. Mira un ejemplo en vivo gratis, sin registrarte. Código abierto: úsalo en tu propio equipo gratis, o en nuestra versión en la nube.`,
    share: 'cuttingfloor: el servidor MCP de edición de video. Míralo en vivo gratis',
  },
  hero: {
    tagline: 'el MCP de edición de video para creadores',
    solved: ['Edición de video,', 'resuelta.'],
    openKazi: 'Abrir Kazi',
    lede: 'Una sola conexión MCP.',
    ledeMore:
      'Tu asistente de IA corta, pone subtítulos y mezcla, y te entrega un archivo que un editor de carne y hueso puede terminar.',
    worksIn: 'Un servidor MCP para',
    start: 'Empieza gratis',
    watch: 'Míralo editar',
    openSource: 'Código abierto',
    selfHost: 'alójalo tú mismo, gratis',
  },
  floor: {
    aria: 'Un agente editando por MCP',
    label: '01 / La mesa de edición',
    caption: 'Edición de video con IA: tu agente, un servidor MCP, cada edición, una llamada',
  },
  demos: {
    aria: 'Antes y después',
    label: '02 / Antes y después',
    head: 'Clips reales, editados con solo pedirlo.',
    lede: 'Cada creador los hizo con su propio Kazi, ChatGPT o Claude, con cuttingfloor conectado. Toca uno para ver qué pidió y cada paso.',
    all: 'Todos los ejemplos',
  },
  toolkit: {
    aria: 'Las herramientas',
    label: '03 / Las herramientas',
    head: 'El kit de edición de video y motion graphics más completo para tu agente.',
    lede: (f) =>
      `CapCut, Premiere y After Effects pueden hacer casi cualquier edición, si un editor profesional los maneja. Ahora tienes uno: Kazi, ChatGPT o Claude. Los otros MCP de edición de video en la nube son apps de edición con su propia IA adentro. cuttingfloor es solo herramientas, ${f.tools} en total, tan específicas que se combinan de infinitas formas, así que el agente que ya usas puede hacer prácticamente cualquier edición que harías en un editor de escritorio.`,
    line: 'Tú pones la inteligencia. Nosotros, las herramientas.',
    caption: 'Lo que usarías en un editor de escritorio y las herramientas que usa tu agente',
    reach: 'Lo que usarías',
    tools: 'Herramientas',
    rows: [
      'Recortes ripple, roll, slip y slide',
      'Rampas de velocidad, video en reversa y cuadros congelados',
      'Posición, escala, rotación y opacidad con keyframes',
      'Máscaras y modos de fusión',
      'Capas de ajuste y secuencias anidadas',
      'Color, LUTs, pantalla verde, desenfoque y glitch',
      'Quitar el fondo, estabilizar y subir la resolución',
      'Motion graphics, títulos y subtítulos sincronizados palabra por palabra',
      'Una mezcla completa: ajustes de volumen, EQ, compresor, stems, limitador',
      'Música hecha por capas: instrumentos, baterías, notas y efectos',
      'Seguir caras y objetos, encontrar beats y escenas',
      'Exportar a Premiere, Final Cut o Resolve',
    ],
    reel: 'Hecho aquí: un video explicativo de 24 minutos, cada diapositiva dibujada con create.motion, cada corte hecho por un agente. Aquí van trece segundos.',
    everyTool: 'Todas las herramientas',
    compare: 'Cómo se comparan los otros MCP de video',
  },
  session: {
    aria: 'Una sesión',
    label: '04 / Una sesión',
    head: 'Edición de video con IA, una llamada a la vez.',
    headMore: 'Aquí tienes una.',
    note: 'Cada edición es una llamada a una herramienta. Cada llamada devuelve una línea de tiempo y una vista previa, así que el agente ve lo que hizo antes de entregarlo.',
    lines: [
      'Convierte mi entrevista de 40 minutos en un teaser vertical de 60 segundos. Con subtítulos y con buen volumen para el celular.',
      'Va. Primero importo el video y leo la transcripción.',
      'Ya tengo la transcripción. Lo esencial está en tres partes, así que me quedo con esas.',
      'Reviso mi propio trabajo antes de entregártelo.',
      'Listo. 58 segundos, con subtítulos, −14 LUFS, y ya pasó mis revisiones. Aquí está el archivo.',
    ],
    captions: [
      ['Nadie', 'aguanta', 'cuarenta', 'minutos.'],
      ['Basta', 'con', 'una', 'frase.'],
      ['Así', 'que', 'al', 'grano.'],
    ],
  },
  problems: {
    aria: 'Problemas que resuelve',
    label: '05 / Resuelto',
    head: 'Lo que se come tu semana.',
    lede: 'Lo que los creadores más odian editar, donde los editores con IA todavía fallan y cómo lo resuelve tu agente aquí.',
    caption: 'Cinco de las tareas de edición más lentas',
    problem: 'El problema',
    answer: 'Lo que hace tu agente con cuttingfloor',
    tools: 'Herramientas',
    pains: [
      {
        pain: 'Cortar los “eh”, los silencios y los falsos arranques',
        answer:
          'Corta según el tiempo exacto de cada palabra y donde de verdad empieza y termina la voz, nunca a media palabra, y suaviza cada corte para que nada brinque.',
      },
      {
        pain: 'Sincronizar los subtítulos y darles estilo a mano',
        answer:
          'Subtítulos sacados directo de los tiempos de cada palabra en la transcripción, cada palabra resaltada al decirse, y el estilo se cambia en todos de una vez.',
      },
      {
        pain: 'Encontrar B-roll que vaya con lo que se dice',
        answer:
          'Encuentra tomas a partir de una descripción simple, las pone sobre las palabras que las piden, o crea la captura o el gráfico que haga falta.',
      },
      {
        pain: 'Elegir la mejor toma',
        answer:
          'Lee la transcripción de cada toma, compara los intentos de cada línea y se queda con el más limpio.',
      },
      {
        pain: 'Pasar video horizontal a vertical',
        answer:
          'Sigue las caras durante la toma y las mantiene en cuadro en 9:16, con fondo desenfocado cuando no hay cara.',
      },
    ],
    everything: 'Todo lo que puede hacer',
    wrong: 'Donde fallan otros editores con IA',
  },
  ask: {
    aria: 'Cosas que puedes pedir',
    label: '06 / Pídele',
    head: 'Dilo como se lo dirías a un editor.',
    lede: 'Sin trucos de prompt, sin línea de tiempo. Rescata una toma, recórtala o crea lo que no tienes.',
  },
  pricing: {
    label: '07 / Precios',
    head: 'Crea gratis. Paga solo por quitar la marca de agua.',
    lede: (f) =>
      `La edición, las exportaciones, los gráficos y las voces en off no cuestan nada, y volver a intentarlo es gratis. Cada exportación se puede ver gratis con una marca de agua de cuttingfloor y compartir para recibir comentarios; quitar la marca para descargar el archivo cuesta ${cleanPrice(f)}. Los créditos vienen en paquetes desde ${fromPack(f)}: nunca vencen y no hay suscripción. Si lo alojas tú mismo, todo es gratis y sin marca de agua.`,
    prices: 'Ver los precios',
    runIt: 'Alójalo tú mismo',
  },
  questions: {
    label: '08 / Preguntas',
    head: 'Preguntas frecuentes.',
    faqs: (f) => [
      {
        q: '¿Qué es un servidor MCP de edición de video?',
        a: `MCP (Model Context Protocol) es la forma en que apps de IA como Kazi, ChatGPT y Claude se conectan con herramientas externas. cuttingfloor es un servidor MCP: agrega su dirección (${f.mcp}) a tu app de IA como conector, inicia sesión, y la IA puede cortar, poner subtítulos, mezclar y exportar tu video con ${f.tools} herramientas de edición. Kazi ya lo trae integrado, así que ahí no hay nada que agregar.`,
      },
      {
        q: '¿Puedo probar la edición de video con IA sin registrarme?',
        a: 'Sí. El ejemplo en vivo de la página de ejemplos abre Kazi en tu navegador, gratis, sin registrarte y sin instalar nada. Kazi le da a Big Buck Bunny un final más feliz en cuttingfloor y te reproduce el video terminado, mostrando cada paso conforme lo hace. Toma unos minutos.',
      },
      {
        q: '¿Claude puede editar videos?',
        a: 'Sí, con cuttingfloor conectado. Claude (web, escritorio y Claude Code) llama a sus herramientas para importar tu material, transcribirlo, cortar por palabras, poner subtítulos, mezclar el sonido y exportar un MP4. En Claude, abre “Customize → Connectors”, haz clic en “+ Add” y luego en “Add custom connector”; en Claude Code, ejecuta claude mcp add.',
      },
      {
        q: '¿ChatGPT puede editar videos?',
        a: 'Sí. En ChatGPT, abre “Plugins”, haz clic en “+”, elige “Add custom MCP server”, pega la dirección de cuttingfloor, pon “Authentication” en “OAuth” (para que ChatGPT abra la página de inicio de sesión) e inicia sesión. Luego pide el corte que quieres, en un chat o en una tarea de ChatGPT Work.',
      },
      {
        q: '¿Hay una app de edición de video para ChatGPT?',
        a: `Sí: cuttingfloor se conecta a ChatGPT como app MCP. Abre “Plugins”, haz clic en “+”, elige “Add custom MCP server”, pega ${f.mcp}, pon “Authentication” en “OAuth” e inicia sesión. Luego pídele a ChatGPT que corte, ponga subtítulos o mezcle tu video, y te entrega un MP4 de verdad.`,
      },
      {
        q: '¿Cómo agrego un servidor MCP de edición de video a Cursor?',
        a: `Agrega cuttingfloor a ~/.cursor/mcp.json con la dirección ${f.mcp}. Cursor abre la página de inicio de sesión la primera vez que se usa una herramienta. La misma dirección funciona en Claude, VS Code y cualquier cliente que acepte servidores MCP remotos. Kazi ya trae cuttingfloor integrado y no necesita dirección.`,
      },
      {
        q: '¿Qué es la edición de video agéntica?',
        a: 'Un agente de IA edita el material por su cuenta: revisa lo que hay, decide los cortes, los hace con herramientas de edición reales y revisa el resultado antes de entregarlo. cuttingfloor le da al agente esas herramientas; tú dices lo que quieres.',
      },
      {
        q: '¿Hay una API de edición de video para agentes de IA?',
        a: `cuttingfloor es una: ${f.tools} herramientas por MCP, de clip.add y caption.add a audio.set_master y export.video. Cada edición devuelve una nueva línea de tiempo y una vista previa, así que el agente ve lo que hizo y puede dar marcha atrás. La lista completa está en la página de funciones.`,
      },
      {
        q: '¿La IA puede editar video como CapCut o Premiere?',
        a: `Sí, con cuttingfloor conectado. Tu agente recibe las herramientas que tiene un editor de escritorio: recortes ripple, roll, slip y slide, rampas de velocidad, keyframes, máscaras, modos de fusión, capas de ajuste, secuencias anidadas, color y LUTs, pantalla verde, subtítulos, motion graphics, una mezcla completa y música hecha por capas a la medida de los cortes: ${f.tools} herramientas en total. Kazi, ChatGPT o Claude decide la edición y la hace, una llamada a la vez, y puede pasar la línea de tiempo a Premiere, Final Cut o Resolve.`,
      },
      {
        q: '¿Hay un MCP para motion graphics?',
        a: 'Sí. create.motion de cuttingfloor convierte en video cualquier HTML animado que escriba tu agente, con precisión de cuadro y con transparencia, así que títulos, cintillos, gráficas y diapositivas explicativas van sobre el material en la misma línea de tiempo. Los títulos, subtítulos, keyframes y modos de fusión también son herramientas.',
      },
      {
        q: '¿En qué se diferencia cuttingfloor de otros MCP de video?',
        a: 'Los otros MCP de edición de video en la nube son apps de edición con su propia IA adentro (invideo, Vidova, CutClip, Tella, OpusClip, Descript): su MCP es una puerta a su app. cuttingfloor no tiene asistente de chat propio ni app que abrir: tu IA habla contigo y decide la edición, y cuttingfloor le da las herramientas de edición, además de Jev, su propio modelo de visión, para revisar cuadros. Y es de código abierto, así que puedes alojar el mismo servidor tú mismo. La página de comparación tiene los detalles.',
      },
      {
        q: '¿cuttingfloor es un editor con una IA adentro?',
        a: 'No. No tiene asistente de chat propio: tu propia IA (Kazi, ChatGPT, Claude, Codex, Cursor) habla contigo y hace cada corte con las herramientas de edición de cuttingfloor. cuttingfloor sí usa su propio modelo de visión, Jev, para revisar cuadros cuando tu IA lo pide. La edición queda como una línea de tiempo que puedes cambiar, no como un render terminado.',
      },
      {
        q: '¿Codex puede editar videos?',
        a: `Sí. Ejecuta codex mcp add cuttingfloor --url ${f.mcp} y luego codex mcp login cuttingfloor. La misma configuración funciona en Codex CLI, su extensión para IDE y la app de escritorio.`,
      },
      {
        q: '¿Funciona en Claude Cowork y ChatGPT Work?',
        a: 'Sí. Agrega cuttingfloor como conector personalizado en Claude (Cowork usa los mismos conectores) o como plugin MCP personalizado en ChatGPT, y luego pide la edición en una tarea de Cowork o Work.',
      },
      {
        q: '¿Con qué agentes funciona?',
        a: 'Con cualquier cliente MCP que acepte servidores remotos: Kazi, Claude (web, escritorio, Cowork y Code), ChatGPT y ChatGPT Work, Codex, Cursor, VS Code con Copilot, Zed, Goose y cualquier cosa hecha con los SDK de MCP.',
      },
      {
        q: '¿A dónde va mi material?',
        a: 'A nuestros servidores, mientras trabajas en él. Los archivos y los renders se borran siete días después de la última vez que los usas, las líneas de tiempo tras un día sin uso, y los enlaces de descarga duran siete días, así que descarga lo que quieras conservar. Nadie más puede verlos.',
      },
      {
        q: '¿Qué pasa cuando se me acaban los créditos?',
        a: 'Nada se detiene: la edición, las vistas previas y las exportaciones siguen funcionando, y puedes seguir viendo cada exportación y compartiéndola para recibir comentarios, con la marca de agua de cuttingfloor. Para quitar la marca de agua y descargar el archivo, compra más créditos en la página de tu cuenta. Los paquetes nunca vencen, nada se renueva y nunca se te cobra nada más. Te mandamos un correo cuando te queden pocos, y la recarga automática puede comprar un paquete por ti.',
      },
      {
        q: '¿Puedo alojarlo yo mismo gratis?',
        a: `Sí. cuttingfloor es de código abierto (${f.licence}) y corre en una sola imagen de Docker en tu propia máquina: clona el repositorio y ejecuta docker compose up -d. La versión en la nube es la misma imagen, que corremos por ti, sin nada que instalar.`,
      },
      {
        q: '¿Necesito mis propias claves de IA?',
        a: 'Solo para la sincronización de labios (lip-sync), que usa tu propia clave de sync. labs. Las transcripciones, la voz en off, quitar el fondo, separar stems, estabilizar y los gráficos corren dentro de cuttingfloor sin clave. Si lo alojas tú mismo, las herramientas de análisis visual (judge.ask, look y media.seek) también necesitan una clave de TypeSafe; en la versión en la nube, vienen incluidas.',
      },
    ],
  },
};
