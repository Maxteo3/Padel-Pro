import type { Scene } from './data';

/** What the scenes need to know about the career. */
export interface Ctx {
  first: string;
  partner: string;
  partnerKey: 'rafa' | 'teo';
  season: number;
  chem: number;
  fame: number;
  fatigue: number;
  morale: number;
  rank: number;
  money: number;
  heat: number;
  flags: Record<string, string | number | boolean>;
  sponsor: string | null;
}

// ---- fixed story beats ------------------------------------------------------------------

export function prologue(c: Ctx): Scene[] {
  return [
    {
      id: 'pro-1',
      speaker: 'narrator',
      title: 'Prólogo',
      lines: [
        'Club de Pádel Las Acacias. Lunes, 7:40 de la mañana.',
        'Llevas toda la vida jugando aquí: torneos de los sábados, pachangas de verano, cristales que conoces de memoria.',
        'Hoy alguien ha venido a verte jugar.',
      ],
    },
    {
      id: 'pro-2',
      speaker: 'coach',
      lines: [
        `Así que tú eres ${c.first}. Te he visto en los torneos del club.`,
        'Tienes mano, eso no se enseña. Pero el pádel profesional es otra película: se gana en pareja y se pierde en pareja.',
        'Me llamo Marta Ibáñez. Jugué diez años en el circuito y ahora entreno a quien me hace perder el tiempo lo justo.',
      ],
    },
    {
      id: 'pro-3',
      speaker: 'partner',
      with: 'coach',
      lines: [
        '¡Por fin alguien que no se asusta de mis remates! Soy Rafa.',
        'Marta dice que tú pones la cabeza y yo pongo el brazo. ¿De qué lado te gusta jugar?',
      ],
      choices: [
        { label: 'Drive: yo construyo, tú rematas', fx: { chem: 6, flags: { lado: 'drive' } }, reply: 'Perfecto. Tú me la dejas botando y yo la saco por tres.' },
        { label: 'Revés: los remates decisivos son míos', fx: { chem: 2, morale: 4, flags: { lado: 'reves' } }, reply: 'Vaya, vaya… Me gusta la gente con hambre. Ya discutiremos quién remata.' },
      ],
    },
    {
      id: 'pro-4',
      speaker: 'coach',
      lines: [
        'Tengo un plan de tres temporadas: el circuito local, el nacional y, si sois buenos de verdad, el Élite Masters.',
        'Antes de empezar, quiero saber una cosa. ¿Qué buscas tú en esto?',
      ],
      choices: [
        { label: 'Ser número uno', fx: { morale: 6, flags: { sueno: 'top' } }, reply: 'Ambición. Bien. Que no se te coma.' },
        { label: 'Que mi familia esté orgullosa', fx: { morale: 6, flags: { sueno: 'familia' } }, reply: 'La mejor gasolina que hay. Llámalos después de cada partido.' },
        { label: 'Disfrutar y aprender', fx: { chem: 5, fatigue: -10, flags: { sueno: 'disfrutar' } }, reply: 'Los que disfrutan duran más. Ya veremos si también ganan.' },
      ],
    },
    {
      id: 'pro-5',
      speaker: 'coach',
      lines: [
        'Reglas de la casa: entre torneos tienes días libres. Entrena, descansa, atiende a la prensa… pero no puedes hacerlo todo.',
        'El cansancio se nota en la pista, y una pareja que no se entiende pierde puntos que no debería.',
        'El sábado juegas el torneo de bienvenida del club. Que te vean.',
      ],
    },
  ];
}

export function nemesisIntro(c: Ctx): Scene[] {
  return [
    {
      id: 'nem-1',
      speaker: 'narrator',
      title: 'Un invitado inesperado',
      lines: ['Al salir de la pista, dos jugadores vestidos de negro te esperan junto a la red.', 'Uno de ellos hace girar una pala carísima entre los dedos.'],
    },
    {
      id: 'nem-2',
      speaker: 'nemesis',
      with: 'nemesis2',
      mood: 'tense',
      lines: [
        'Bonito partido… para un torneo de barrio. Soy Kai Brenner.',
        'Este año me apunto a vuestros torneos locales para sumar puntos. Prometo no hacerte mucho daño.',
      ],
      choices: [
        { label: '“Nos vemos en la pista.”', fx: { heat: 15, morale: 5, fame: 2 }, reply: 'Eso espero. Me aburro con facilidad.' },
        { label: '“Bienvenido, Kai. Suerte.”', fx: { heat: -5, fame: 3 }, reply: 'Educado. Eso no gana partidos, pero queda bien en las fotos.' },
        { label: 'Darte la vuelta sin contestar', fx: { heat: 8, chem: 4 }, reply: '¿No hablas? Ya hablará tu pala… si puede.' },
      ],
    },
    {
      id: 'nem-3',
      speaker: 'nemesis2',
      lines: ['No le hagas mucho caso. Soy Mateo Sandoval.', `Tu bandeja tiene buena pinta, ${c.first}. Pero yo leo los globos antes de que los pienses.`],
    },
    {
      id: 'nem-4',
      speaker: 'partner',
      lines: ['Qué tipo más creído. Te juro que el día que les ganemos me tatúo el marcador.'],
    },
  ];
}

export function stopIntro(stopName: string, tierName: string, blurb: string, condition: string): Scene {
  return {
    id: 'stop-' + stopName,
    speaker: 'coach',
    title: stopName,
    lines: [blurb, `${tierName}. ${condition}`],
  };
}

export function challengerIntro(): Scene {
  return {
    id: 'challenger',
    speaker: 'coach',
    title: 'Aquí empieza lo serio',
    lines: [
      'Se acabaron los torneos de barrio. En el Regional hay gente que entrena seis horas al día.',
      'Si perdéis, que sea con la cabeza alta. Si ganáis, que no se os suba.',
    ],
  };
}

export function seasonOneEnd(c: Ctx): Scene[] {
  const keen = c.chem >= 60;
  return [
    {
      id: 's1-end-1',
      speaker: 'coach',
      title: 'Fin de la Temporada 1',
      lines: [
        `Un año de locos, ${c.first}. Has pasado de jugar los sábados a salir en la web del circuito.`,
        'Pero el salto al nacional es duro, y tengo que ser sincera contigo sobre la pareja.',
        'Teo Almirón, un zurdo uruguayo, busca compañero. No remata ni una, pero no falla ni una.',
      ],
    },
    {
      id: 's1-end-2',
      speaker: 'partner',
      mood: keen ? 'happy' : 'tense',
      lines: keen
        ? ['Ya me lo ha contado Marta. Sé que no siempre he estado fino…', 'Pero contigo he aprendido a jugar en pareja. Quiero seguir. Quiero ganar a Brenner contigo.']
        : ['Ya sé lo de Teo. Mira, si quieres cambiar, lo entiendo.', 'No ha sido fácil. Ni para ti ni para mí.'],
      choices: [
        { label: 'Seguimos juntos, Rafa', action: 'keepPartner', fx: { chem: 12, morale: 4 }, reply: keen ? '¡Eso es! Este año vamos a por todas.' : 'Gracias… No te voy a fallar.' },
        { label: 'Me voy con Teo', action: 'switchPartner', fx: { morale: -2 }, reply: 'Vale. Suerte, de verdad. Y gánale a ese Brenner por mí.' },
      ],
    },
  ];
}

export function seasonTwoStart(c: Ctx): Scene[] {
  return [
    {
      id: 's2-1',
      speaker: 'agent',
      title: 'Temporada 2 · El salto a la élite',
      lines: [
        `${c.first}, ¿verdad? Pepe Lagos. Llevo a tres jugadores del Top 20.`,
        'Con un buen representante, las marcas llaman solas. Yo me llevo el 10 % de los premios y tú te olvidas de los contratos.',
      ],
      choices: [
        { label: 'Firmar con Pepe', action: 'signAgent', fx: { fame: 10 }, reply: 'Hecho. Te va a sonar el teléfono, ya verás.' },
        { label: 'Prefiero ir por libre', fx: { morale: 4 }, reply: 'Como quieras. Mi tarjeta, por si cambias de idea.' },
      ],
    },
    {
      id: 's2-2',
      speaker: 'coach',
      lines: [
        'Nivel nacional. Aquí cada pareja tiene un plan contra ti, y Brenner ya está en el Top 50.',
        'Objetivo: ganarle al menos una vez y meterte en el Top 40. Sin excusas.',
      ],
    },
  ];
}

export function partnerBond(c: Ctx): Scene {
  return {
    id: 'bond',
    speaker: 'partner',
    mood: 'happy',
    title: 'Química',
    lines: [
      `He estado pensando, ${c.first}. Cuando jugamos así, nos sale todo sin hablar.`,
      'Quiero proponerte algo: entrenamos juntos los lunes, pase lo que pase. Un pacto.',
    ],
    choices: [
      { label: 'Trato hecho', fx: { chem: 10, morale: 4, flags: { pacto: true } }, reply: 'Pacto. Nadie nos para.' },
      { label: 'Mejor centrémonos en los torneos', fx: { chem: -4 }, reply: 'Vale… como veas.' },
    ],
  };
}

export function partnerCrisis(c: Ctx): Scene {
  return {
    id: 'crisis-' + c.season,
    speaker: 'partner',
    mood: 'tense',
    title: 'Crisis en la pareja',
    lines: [
      'Tenemos que hablar. No estamos bien.',
      'Siento que me culpas de cada punto que perdemos. Así no se puede jugar.',
    ],
    choices: [
      { label: '“Tienes razón. Lo siento.”', fx: { chem: 16, morale: -3 }, reply: 'Gracias. Necesitaba oírlo.' },
      { label: '“Juega mejor y no habrá problema.”', fx: { chem: -15, morale: 3 }, reply: 'Muy bien. Ya veremos quién juega mejor.' },
      { label: '“Esta semana entrenamos juntos.”', fx: { chem: 9, fatigue: 10 }, reply: 'Eso sí. A sudar juntos se arregla casi todo.' },
    ],
  };
}

export function revengeIntro(): Scene {
  return {
    id: 'revancha',
    speaker: 'nemesis',
    with: 'nemesis2',
    mood: 'tense',
    title: 'La revancha',
    lines: [
      'Una exhibición a solas, sin cuadro y sin excusas. Me encanta.',
      'Si gano, dejarás de salir en mis vídeos de “mejores puntos”. Me estás quitando seguidores.',
    ],
    choices: [
      { label: '“Hoy los vídeos son míos.”', fx: { heat: 10, morale: 6 }, reply: 'Valiente. O inconsciente.' },
      { label: 'Concentrarte en tu pareja', fx: { chem: 6 }, reply: '…' },
    ],
  };
}

export function seasonTwoEnd(c: Ctx): Scene[] {
  return [
    {
      id: 's2-end',
      speaker: 'nemesis',
      title: 'Fin de la Temporada 2',
      mood: 'tense',
      lines: [
        c.heat > 40 ? 'Este año has tenido suerte. Mucha suerte.' : 'Tengo que admitirlo: no esperaba verte tan arriba.',
        'El que viene se juega el Élite Masters. Ocho parejas. Te estaré esperando en la final… si llegas.',
      ],
    },
    {
      id: 's2-end-2',
      speaker: 'press',
      lines: [`Clara Fuentes, Pádel Diario. ${c.first}, ¿qué te dice Brenner?`],
      choices: [
        { label: '“Que nos veremos en el Masters.”', fx: { fame: 8, heat: 10 }, reply: 'Titular servido. Gracias.' },
        { label: '“Que le respeto, pero no le temo.”', fx: { fame: 5, morale: 4 }, reply: 'Elegante. A la gente le gusta eso.' },
      ],
    },
  ];
}

export function seasonThreeStart(c: Ctx): Scene[] {
  return [
    {
      id: 's3-1',
      speaker: 'coach',
      title: 'Temporada 3 · Masters y consagración',
      mood: 'calm',
      lines: [
        `Siéntate, ${c.first}. Quería que lo supieras por mí.`,
        'Este será mi último año como entrenadora. Treinta años de pistas son muchos.',
        'Me gustaría despedirme viéndote en el Élite Masters. Necesitas estar en el Top 16… o tener tanta fama que no puedan dejarte fuera.',
      ],
      choices: [
        { label: '“Lo haremos por ti, Marta.”', fx: { morale: 10, flags: { porMarta: true } }, reply: 'No lo hagas por mí. Hazlo porque puedes.' },
        { label: '“No digas eso. Te necesito.”', fx: { morale: 4, chem: 4 }, reply: 'Me tendrás. Desde la grada, que se grita mejor.' },
      ],
    },
  ];
}

export function mastersQualified(c: Ctx): Scene[] {
  return [
    {
      id: 'masters-in',
      speaker: 'coach',
      title: '¡Clasificados para el Masters!',
      mood: 'happy',
      lines: ['Ocho parejas. Las luces más grandes del año. Y vosotros estáis dentro.', 'Brenner es primer cabeza de serie. Si todo va según el guion, os veréis en la final.'],
    },
    {
      id: 'masters-in-2',
      speaker: 'partner',
      lines: [`${c.first}… pase lo que pase, ha sido un viaje increíble.`, 'Ahora vamos a ganarlo.'],
    },
  ];
}

export function mastersMissed(c: Ctx): Scene[] {
  return [
    {
      id: 'masters-out',
      speaker: 'coach',
      title: 'Fuera del Masters',
      mood: 'tense',
      lines: [
        c.rank > 16 ? `Estás el ${c.rank} del ranking. No alcanza, y la organización no ha dado invitaciones.` : 'No ha alcanzado.',
        'Jugarás el Open de Consolación de la misma semana. Gánalo: la temporada que viene el Masters vuelve.',
      ],
    },
  ];
}

export function ending(c: Ctx, champion: boolean): Scene[] {
  const dream = c.flags.sueno;
  if (champion)
    return [
      {
        id: 'end-1',
        speaker: 'narrator',
        title: 'CONSAGRACIÓN',
        mood: 'happy',
        lines: [
          `${c.first} y ${c.partner}, campeones del Élite Masters.`,
          'Tres temporadas desde aquel lunes en Las Acacias. El estadio entero de pie.',
        ],
      },
      {
        id: 'end-2',
        speaker: 'coach',
        mood: 'happy',
        lines: [
          c.flags.porMarta ? 'Me lo prometiste. Y lo has cumplido.' : 'Te dije que no lo hicieras por mí. Lo has hecho por ti, y eso es lo mejor.',
          'Ya no me necesitas. Pero si alguna vez dudas, mira desde la red hacia la grada: estaré ahí gritando.',
        ],
      },
      {
        id: 'end-3',
        speaker: dream === 'familia' ? 'family' : dream === 'top' ? 'press' : 'partner',
        mood: 'happy',
        lines:
          dream === 'familia'
            ? ['Lo hemos visto todos en el salón de casa. Tu abuela ha llorado. Tu padre dice que no, pero también.', 'Estamos tan orgullosos de ti…']
            : dream === 'top'
              ? ['Clara Fuentes, Pádel Diario. Enhorabuena. ¿Y ahora qué?', 'Ahora el número uno. Y después, seguir siéndolo.']
              : ['¿Te acuerdas de cuando nos reíamos de mis remates a la grada?', 'Pues hoy el último ha valido un Masters. Gracias por disfrutarlo conmigo.'],
      },
      {
        id: 'end-4',
        speaker: 'narrator',
        title: 'Fin de la historia',
        lines: ['La trayectoria continúa en Modo leyenda: nuevas temporadas, el Masters cada año y Brenner con ganas de revancha.'],
      },
    ];
  return [
    {
      id: 'end-b',
      speaker: 'coach',
      title: 'Leyenda en construcción',
      mood: 'calm',
      lines: [
        'No ha sido este año. A veces la historia necesita una temporada más.',
        'Me retiro igual de orgullosa. Has llegado más lejos que nadie de Las Acacias.',
      ],
    },
    {
      id: 'end-b2',
      speaker: 'narrator',
      lines: ['La trayectoria continúa en Modo leyenda: cada temporada termina con el Élite Masters. La revancha te espera.'],
    },
  ];
}

// ---- random events between tournaments --------------------------------------------------

export interface StoryEvent {
  id: string;
  when: (c: Ctx) => boolean;
  scene: (c: Ctx) => Scene;
}

export const EVENTS: StoryEvent[] = [
  {
    id: 'molestia',
    when: (c) => c.fatigue > 68,
    scene: () => ({
      id: 'molestia',
      speaker: 'coach',
      mood: 'tense',
      title: 'Un pinchazo en el gemelo',
      lines: ['Notas un pinchazo al frenar en el último entrenamiento. Marta te mira la pierna con cara seria.', 'Si fuerzas ahora, puedes estar semanas fuera.'],
      choices: [
        { label: 'Parar y ver al fisio (−600 €)', fx: { fatigue: -35, money: -600, injury: -2 }, reply: 'Sabia decisión. Las piernas se cuidan antes de que duelan.' },
        { label: 'Jugar con molestias', fx: { injury: 1, morale: 2 }, reply: 'Tú sabrás. Te restará velocidad este torneo.' },
      ],
    }),
  },
  {
    id: 'viral',
    when: (c) => c.fame > 8,
    scene: (c) => ({
      id: 'viral',
      speaker: 'press',
      mood: 'happy',
      title: '¡Viral!',
      lines: [`Un vídeo tuyo sacando la pelota por tres ya tiene ${(c.fame * 9000).toLocaleString('es')} reproducciones.`, '¿Me das unas palabras para la web?'],
      choices: [
        { label: 'Atender a Clara', fx: { fame: 6, followers: 4000, fatigue: 3 }, reply: 'Genial, sale mañana en portada.' },
        { label: 'Mejor no, a entrenar', fx: { morale: 3 }, reply: 'Disciplina. También es noticia.' },
      ],
    }),
  },
  {
    id: 'provocacion',
    when: (c) => c.season >= 1 && c.heat > 0,
    scene: () => ({
      id: 'provocacion',
      speaker: 'nemesis',
      mood: 'tense',
      title: 'Brenner en redes',
      lines: ['Kai Brenner ha subido una historia imitando tu saque con una pala de juguete.', '“Entrenando para mi próximo rival 😂”. Tiene miles de “me gusta”.'],
      choices: [
        { label: 'Contestar con humor', fx: { fame: 6, followers: 3000, heat: 8 }, reply: 'Touché. Nos vemos pronto.' },
        { label: 'Ignorarlo', fx: { morale: 3, heat: -3 } },
        { label: 'Responder enfadado', fx: { fame: 2, heat: 18, morale: -4, satisfaction: -10 }, reply: 'Uy, qué sensible. Me encanta.' },
      ],
    }),
  },
  {
    id: 'exhibicion',
    when: () => true,
    scene: (c) => ({
      id: 'exhibicion',
      speaker: 'agent',
      title: 'Oferta de exhibición',
      lines: [`Un club privado paga ${(400 * c.season).toLocaleString('es')} € por un partido de exhibición este fin de semana.`, 'Dinero fácil… y piernas cansadas.'],
      choices: [
        { label: 'Aceptar', fx: { money: 400 * c.season, fatigue: 14, followers: 800 } },
        { label: 'Rechazar y descansar', fx: { fatigue: -8 } },
      ],
    }),
  },
  {
    id: 'rumor',
    when: (c) => c.chem < 60,
    scene: (c) => ({
      id: 'rumor',
      speaker: 'press',
      mood: 'tense',
      title: 'Rumores',
      lines: [`Se dice en el circuito que ${c.partner} y tú no os habláis fuera de la pista.`, '¿Algo que decir?'],
      choices: [
        { label: 'Desmentirlo y llamar a tu pareja', fx: { chem: 8, fame: 2 }, reply: 'Pues parece que estáis mejor de lo que dicen.' },
        { label: '“Sin comentarios.”', fx: { chem: -6, fame: 3 } },
      ],
    }),
  },
  {
    id: 'clinica',
    when: () => true,
    scene: () => ({
      id: 'clinica',
      speaker: 'coach',
      title: 'Clínic para peques',
      lines: ['La escuela del club te pide una mañana con los niños. Te admiran muchísimo.'],
      choices: [
        { label: 'Ir encantado', fx: { morale: 8, fame: 4, fatigue: 5, followers: 1500 }, reply: 'Les has alegrado el año. Y a ti también, se te nota.' },
        { label: 'No puedo, toca entrenar', fx: { control: 1, fatigue: 6 } },
      ],
    }),
  },
  {
    id: 'familia',
    when: (c) => c.morale < 55,
    scene: (c) => ({
      id: 'familia',
      speaker: 'family',
      mood: 'calm',
      title: 'Un mensaje de casa',
      lines: [`${c.first}, cariño, vimos el partido por internet. Da igual el resultado.`, 'Come bien, duerme y acuérdate de disfrutar. Te queremos.'],
      choices: [{ label: 'Llamar a casa', fx: { morale: 12 } }],
    }),
  },
  {
    id: 'pala-rota',
    when: () => true,
    scene: () => ({
      id: 'pala-rota',
      speaker: 'coach',
      title: 'Pala rota',
      lines: ['Un golpe contra la reja y tu pala tiene una grieta. Aguanta, pero ya no sale igual.'],
      choices: [
        { label: 'Repararla (−300 €)', fx: { money: -300 } },
        { label: 'Jugar con ella', fx: { power: -1 } },
      ],
    }),
  },
  {
    id: 'campus-invitado',
    when: (c) => c.season >= 2,
    scene: () => ({
      id: 'campus-invitado',
      speaker: 'coach',
      title: 'Sparring de lujo',
      lines: ['Una pareja del Top 10 busca sparrings para entrenar dos días.', 'Te van a pasar por encima… y vas a aprender un montón.'],
      choices: [
        { label: 'Apuntarte', fx: { control: 1, power: 1, fatigue: 15, morale: -2 } },
        { label: 'No, gracias', fx: {} },
      ],
    }),
  },
];

/** Press question after a match. Results: `big` win by 3+, `close` win by 1, `comeback`, `lost-close`, `lost-big`. */
export function pressScene(kind: 'big' | 'close' | 'comeback' | 'lost-close' | 'lost-big', c: Ctx, nemesis: boolean): Scene {
  const base = { id: 'prensa-' + kind, speaker: 'press' as const, title: 'Zona mixta' };
  switch (kind) {
    case 'big':
      return {
        ...base,
        mood: 'happy',
        lines: [nemesis ? '¡Arrasáis a Brenner! ¿Cómo se explica?' : 'Partido muy cómodo. ¿Os sentís favoritos?'],
        choices: [
          { label: '“Partido a partido.”', fx: { morale: 3, satisfaction: 6 } },
          { label: '“Vamos a por el título.”', fx: { fame: 5, morale: 4, heat: nemesis ? 10 : 3 } },
          { label: `“Mérito de ${c.partner}.”`, fx: { chem: 7, fame: 2 } },
        ],
      };
    case 'close':
    case 'comeback':
      return {
        ...base,
        mood: 'happy',
        lines: [kind === 'comeback' ? 'Ibais abajo en el marcador. ¿Qué cambió?' : 'Partido muy ajustado. ¿Sufriste?'],
        choices: [
          { label: '“Nunca bajamos los brazos.”', fx: { fame: 4, morale: 5 } },
          { label: '“Mi pareja me sostuvo.”', fx: { chem: 7 } },
          { label: '“El rival se vino abajo.”', fx: { fame: 2, heat: nemesis ? 8 : 0, satisfaction: -4 } },
        ],
      };
    case 'lost-close':
      return {
        ...base,
        mood: 'tense',
        lines: [nemesis ? 'Brenner otra vez… y por muy poco. ¿Qué ha faltado?' : 'Se os ha escapado por poco. ¿Qué ha faltado?'],
        choices: [
          { label: '“Aprendemos y volvemos.”', fx: { morale: 4 } },
          { label: `“${c.partner} no estuvo fino.”`, fx: { chem: -12, morale: 2, fame: -2, satisfaction: -12 } },
          { label: '“Mérito del rival.”', fx: { fame: 4, heat: -5 } },
        ],
      };
    default:
      return {
        ...base,
        mood: 'tense',
        lines: ['Duro golpe. ¿Cómo estás?'],
        choices: [
          { label: '“Asumo la responsabilidad.”', fx: { chem: 6, morale: -3, fame: 2 } },
          { label: '“Necesitamos entrenar más.”', fx: { morale: 2, flags: { foco: true } } },
          { label: 'No contestar e irte', fx: { fame: -4, morale: -2, satisfaction: -6 } },
        ],
      };
  }
}
