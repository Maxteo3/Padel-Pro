import { Fragment, useMemo, useState, type ReactNode } from 'react';
import {
  useStory,
  ARCHETYPES,
  APPROACH_NAME,
  HERO_ID,
  heroProfile,
  effectiveDelta,
  ranking,
  heroRank,
  heroPoints,
  currentStop,
  nextTie,
  pairName,
  type Archetype,
  type Attrs,
  type Hero,
  type StoryData,
} from '../../stores/story';
import { SEASONS, seasonOf, TIERS, CONDITIONS, SPONSORS, GEAR, WEEK_ACTIONS, ACHIEVEMENTS, type Speaker } from '../../story/data';
import { CAST, STORY_ATHLETES, avatar, fullName, type Style } from '../../story/characters';
import { ROSTER } from '../../game/players/roster';
import { portraits } from './portraits';
import { ShotPreview } from './ShotPreview';
import { Icon } from './icons';

const fmt = (n: number) => Math.round(n).toLocaleString('es');

// ---- creator -------------------------------------------------------------------------------

const STYLES: [Style, string][] = [
  ['sweep', 'Peinado'],
  ['crop', 'Corto'],
  ['curls', 'Rizos'],
  ['band', 'Cinta'],
  ['cap', 'Gorra'],
  ['visor', 'Visera'],
  ['bun', 'Moño'],
  ['braid', 'Trenza'],
];
const SKINS = ['#f3cfb1', '#f0c4a0', '#e3ab87', '#d3987d', '#c98a62', '#bb7a60', '#8d5a3f', '#5f3b29'];
const HAIRS = ['#16121a', '#3a2418', '#5a3a22', '#a3714f', '#e4c27a', '#b13a1e', '#8a8a8a', '#ece6da'];
const KIT = ['#0fbf9f', '#e2462f', '#2a7de1', '#d6ff3f', '#ff8a1f', '#c03cff', '#ff4f8b', '#ffd25a', '#121212', '#f1f3ff', '#16192a', '#67e2ff'];
const NATIONS = ['ESP', 'ARG', 'URU', 'MEX', 'CHL', 'PAR', 'BRA', 'ITA', 'FRA', 'PRT', 'SWE', 'DEU', 'USA', 'COL', 'PER'];
const BONUS = 6;
const BONUS_CAP = 4;
const ATTR_NAME: Record<keyof Attrs, string> = { power: 'Potencia', speed: 'Velocidad', control: 'Control', stamina: 'Resistencia' };
const ATTRS = Object.keys(ATTR_NAME) as (keyof Attrs)[];

const DEFAULT_HERO: Hero = {
  first: '',
  last: '',
  nickname: '',
  nationality: 'ESP',
  style: 'sweep',
  beard: false,
  heightM: 1.8,
  hand: 'right',
  skin: '#d3987d',
  hair: '#3a2418',
  shirt: '#0fbf9f',
  trim: '#ffffff',
  shorts: '#16192a',
  number: '7',
  archetype: 'pegador',
  position: 'drive',
};

function Swatches({ colors, value, set, label }: { colors: string[]; value: string; set: (c: string) => void; label: string }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {colors.map((c) => (
        <button key={c} role="radio" aria-checked={c === value} aria-label={c} style={{ background: c }} onClick={() => set(c)} />
      ))}
    </div>
  );
}

function Creator() {
  const create = useStory((s) => s.create);
  const [step, setStep] = useState(0);
  const [hero, setHero] = useState<Hero>(DEFAULT_HERO);
  const [bonus, setBonus] = useState<Attrs>({ power: 0, speed: 0, control: 0, stamina: 0 });
  const edit = (patch: Partial<Hero>) => setHero((h) => ({ ...h, ...patch }));
  const spent = ATTRS.reduce((s, k) => s + bonus[k], 0);
  const attrs = useMemo(() => {
    const base = ARCHETYPES[hero.archetype].attrs;
    return { power: base.power + bonus.power, speed: base.speed + bonus.speed, control: base.control + bonus.control, stamina: base.stamina + bonus.stamina };
  }, [hero.archetype, bonus]);
  const preview = useMemo(
    () =>
      heroProfile({
        hero: { ...hero, first: hero.first || 'Tu', last: hero.last || 'Jugador' },
        attrs,
      }),
    [hero, attrs],
  );
  const steps = ['Identidad', 'Aspecto', 'Estilo de juego', 'Confirmar'];
  const valid = hero.first.trim().length > 0 && hero.last.trim().length > 0;
  const cycle = (d: number) => {
    const i = STYLES.findIndex(([s]) => s === hero.style);
    edit({ style: STYLES[(i + d + STYLES.length) % STYLES.length][0] });
  };
  return (
    <main className="play-grid story-creator">
      <ShotPreview player={preview} role={hero.position === 'drive' ? 'Drive' : 'Revés'} change={cycle} />
      <section className="setup creator-pane">
        <div className="creator-head">
          <span className="kicker">Modo Trayectoria</span>
          <h1>Crea tu jugador</h1>
          <p>Empiezas en el club de tu barrio con Rafa como pareja. Tres temporadas para llegar al Élite Masters.</p>
          <ol className="steps">
            {steps.map((s, i) => (
              <li key={s} aria-current={i === step ? 'step' : undefined} className={i < step ? 'done' : ''}>
                <button onClick={() => (i <= step || valid ? setStep(i) : undefined)}>
                  <b>{i + 1}</b>
                  {s}
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div className="creator-body">
          {step === 0 && (
            <div className="form-grid">
              <label>
                Nombre
                <input value={hero.first} maxLength={14} placeholder="Ej. Lucía" onChange={(e) => edit({ first: e.target.value })} />
              </label>
              <label>
                Apellido
                <input value={hero.last} maxLength={18} placeholder="Ej. Romero" onChange={(e) => edit({ last: e.target.value })} />
              </label>
              <label>
                Apodo
                <input value={hero.nickname} maxLength={16} placeholder="Ej. La Muralla" onChange={(e) => edit({ nickname: e.target.value })} />
              </label>
              <label>
                País
                <select value={hero.nationality} onChange={(e) => edit({ nationality: e.target.value })}>
                  {NATIONS.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label>
                Dorsal
                <input value={hero.number} maxLength={2} inputMode="numeric" onChange={(e) => edit({ number: e.target.value.replace(/\D/g, '') || '0' })} />
              </label>
              <div className="field">
                Mano
                <div className="seg">
                  {(['right', 'left'] as const).map((h) => (
                    <button key={h} aria-pressed={hero.hand === h} onClick={() => edit({ hand: h })}>
                      {h === 'right' ? 'Diestro' : 'Zurdo'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field wide">
                Posición en la pista
                <div className="seg">
                  {(['drive', 'reves'] as const).map((p) => (
                    <button key={p} aria-pressed={hero.position === p} onClick={() => edit({ position: p })}>
                      {p === 'drive' ? 'Drive (derecha)' : 'Revés (izquierda)'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {step === 1 && (
            <div className="look">
              <div className="field">
                Peinado
                <div className="chips">
                  {STYLES.map(([s, name]) => (
                    <button key={s} aria-pressed={hero.style === s} onClick={() => edit({ style: s })}>
                      {name}
                    </button>
                  ))}
                  <button aria-pressed={hero.beard} onClick={() => edit({ beard: !hero.beard })}>
                    Barba
                  </button>
                </div>
              </div>
              <label className="field">
                Altura <b>{hero.heightM.toFixed(2).replace('.', ',')} m</b>
                <input type="range" min={1.6} max={2.02} step={0.01} value={hero.heightM} onChange={(e) => edit({ heightM: Number(e.target.value) })} />
              </label>
              <div className="field">
                Piel
                <Swatches label="Piel" colors={SKINS} value={hero.skin} set={(skin) => edit({ skin })} />
              </div>
              <div className="field">
                Pelo
                <Swatches label="Pelo" colors={HAIRS} value={hero.hair} set={(hair) => edit({ hair })} />
              </div>
              <div className="field">
                Camiseta
                <Swatches label="Camiseta" colors={KIT} value={hero.shirt} set={(shirt) => edit({ shirt })} />
              </div>
              <div className="field">
                Detalles
                <Swatches label="Detalles" colors={['#ffffff', ...KIT]} value={hero.trim} set={(trim) => edit({ trim })} />
              </div>
              <div className="field">
                Pantalón
                <Swatches label="Pantalón" colors={KIT} value={hero.shorts} set={(shorts) => edit({ shorts })} />
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="archetypes">
              <div className="arch-grid">
                {(Object.keys(ARCHETYPES) as Archetype[]).map((a) => (
                  <button key={a} aria-pressed={hero.archetype === a} onClick={() => edit({ archetype: a })}>
                    <b>{ARCHETYPES[a].name}</b>
                    <span>{ARCHETYPES[a].text}</span>
                  </button>
                ))}
              </div>
              <div className="bonus">
                <div className="bonus-head">
                  Puntos extra <b>{BONUS - spent}</b>
                </div>
                {ATTRS.map((k) => (
                  <div key={k} className="attr-row">
                    <span>{ATTR_NAME[k]}</span>
                    <em>
                      <i style={{ width: attrs[k] + '%' }} />
                    </em>
                    <b>{attrs[k]}</b>
                    <button aria-label={'Quitar ' + ATTR_NAME[k]} disabled={bonus[k] <= 0} onClick={() => setBonus({ ...bonus, [k]: bonus[k] - 1 })}>
                      −
                    </button>
                    <button
                      aria-label={'Añadir ' + ATTR_NAME[k]}
                      disabled={spent >= BONUS || bonus[k] >= BONUS_CAP}
                      onClick={() => setBonus({ ...bonus, [k]: bonus[k] + 1 })}
                    >
                      +
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {step === 3 && (
            <div className="confirm">
              <img src={avatar(preview)} alt="" />
              <div>
                <h2>
                  {hero.first} <i>{hero.last}</i>
                </h2>
                {hero.nickname && <p className="nick">«{hero.nickname}»</p>}
                <p>
                  {ARCHETYPES[hero.archetype].name} · {hero.hand === 'right' ? 'Diestro' : 'Zurdo'} · {hero.position === 'drive' ? 'Drive' : 'Revés'} · {hero.nationality}
                </p>
                <p className="dim">Media inicial {preview.rating}. Ganarás puntos de mejora con experiencia, y entrenarás entre torneos.</p>
                {spent < BONUS && <p className="warn">Te quedan {BONUS - spent} puntos extra sin repartir.</p>}
              </div>
            </div>
          )}
        </div>
        <footer className="creator-foot">
          <button className="mix" disabled={step === 0} onClick={() => setStep(step - 1)}>
            <Icon name="prev" /> Atrás
          </button>
          {step < 3 ? (
            <button className="go" disabled={!valid} onClick={() => setStep(step + 1)} title={valid ? '' : 'Escribe nombre y apellido'}>
              Siguiente <Icon name="next" />
            </button>
          ) : (
            <button className="go" disabled={!valid} onClick={() => create({ ...hero, first: hero.first.trim(), last: hero.last.trim(), nickname: hero.nickname.trim() }, attrs)}>
              Empezar trayectoria <Icon name="play" />
            </button>
          )}
        </footer>
      </section>
    </main>
  );
}

// ---- scenes --------------------------------------------------------------------------------

function face(speaker: Speaker, d: StoryData): { name: string; role: string; img: string } {
  switch (speaker) {
    case 'partner': {
      const p = STORY_ATHLETES[d.partner];
      return { name: p.name, role: p.role, img: portraits[p.id] ?? '' };
    }
    case 'nemesis':
      return { name: STORY_ATHLETES.kai.name, role: STORY_ATHLETES.kai.role, img: portraits.st_kai ?? '' };
    case 'nemesis2':
      return { name: STORY_ATHLETES.mateo.name, role: STORY_ATHLETES.mateo.role, img: portraits.st_mateo ?? '' };
    case 'hero':
      return { name: fullName(d.hero.first, d.hero.last), role: 'Tú', img: portraits[HERO_ID] ?? '' };
    case 'sponsor': {
      const s = SPONSORS.find((x) => x.id === d.sponsor?.id);
      return { name: s?.name ?? 'Patrocinador', role: 'Patrocinio', img: avatar({ ...CAST.narrator, shirt: s?.color ?? '#333', trim: '#fff' }) };
    }
    default: {
      const c = CAST[speaker];
      return { name: c.name, role: c.role, img: avatar(c) };
    }
  }
}

function SceneLayer({ play }: { play: () => void }) {
  const d = useStory((s) => s.data)!;
  const choose = useStory((s) => s.choose);
  const scene = d.scenes[0];
  const [reply, setReply] = useState<{ id: string; index: number; text: string } | null>(null);
  if (!scene) return null;
  const who = face(scene.speaker, d);
  const other = scene.with ? face(scene.with, d) : null;
  const pick = (index: number | null) => {
    const action = index === null ? '' : (scene.choices?.[index]?.action ?? '');
    setReply(null);
    choose(index);
    if (action.startsWith('approach:')) play();
  };
  const answered = reply?.id === scene.id ? reply : null;
  return (
    <div className={'scene-layer mood-' + (scene.mood ?? 'calm')} data-modal role="dialog" aria-label={scene.title ?? who.name}>
      <section className="scene" key={scene.id}>
        {scene.title && <div className="scene-title">{scene.title}</div>}
        <div className="scene-faces">
          <figure>
            <img src={who.img} alt="" />
            <figcaption>
              <b>{who.name}</b>
              <span>{who.role}</span>
            </figcaption>
          </figure>
          {other && (
            <figure className={'other' + (scene.with === 'nemesis' || scene.with === 'nemesis2' ? ' rival' : '')}>
              <img src={other.img} alt="" />
              <figcaption>
                <b>{other.name}</b>
                <span>{other.role}</span>
              </figcaption>
            </figure>
          )}
        </div>
        <div className="scene-lines">
          {scene.lines.map((l, i) => (
            <p key={i} style={{ animationDelay: i * 0.18 + 's' }}>
              {l}
            </p>
          ))}
          {answered && <p className="reply">{answered.text}</p>}
        </div>
        <div className="scene-choices">
          {answered ? (
            <button className="go" autoFocus onClick={() => pick(answered.index)}>
              Continuar <Icon name="next" />
            </button>
          ) : scene.choices?.length ? (
            scene.choices.map((c, i) => (
              <button
                key={c.label}
                className="choice"
                autoFocus={i === 0}
                onClick={() => (c.reply ? setReply({ id: scene.id, index: i, text: c.reply }) : pick(i))}
              >
                <b>{c.label}</b>
                {c.hint && <span>{c.hint}</span>}
              </button>
            ))
          ) : (
            <button className="go" autoFocus onClick={() => pick(null)}>
              Continuar <Icon name="next" />
            </button>
          )}
        </div>
        {d.scenes.length > 1 && <div className="scene-more">{d.scenes.length - 1} más</div>}
      </section>
    </div>
  );
}

// ---- hub -----------------------------------------------------------------------------------

function Meter({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className={'meter ' + tone}>
      <span>{label}</span>
      <em>
        <i style={{ width: Math.max(2, Math.min(100, value)) + '%' }} />
      </em>
      <b>{Math.round(value)}</b>
    </div>
  );
}

function HeroCard({ d }: { d: StoryData }) {
  const train = useStory((s) => s.train);
  const profile = heroProfile(d);
  const today = effectiveDelta(d, d.cup?.approach ?? null);
  const rank = heroRank(d);
  return (
    <section className="hero-card">
      <div className="hero-id">
        <img src={portraits[HERO_ID] ?? avatar(profile)} alt="" />
        <div>
          <h2>
            {d.hero.first} <i>{d.hero.last}</i>
          </h2>
          <p>
            {d.hero.nickname ? `«${d.hero.nickname}» · ` : ''}
            {ARCHETYPES[d.hero.archetype].name} · {d.hero.position === 'drive' ? 'Drive' : 'Revés'}
          </p>
        </div>
        <div className="hero-rating">
          <b>{profile.rating}</b>
          <span>Media</span>
        </div>
      </div>
      <div className="hero-numbers">
        <div>
          <b>#{rank}</b>
          <span>Ranking</span>
        </div>
        <div>
          <b>{fmt(heroPoints(d))}</b>
          <span>Puntos</span>
        </div>
        <div>
          <b>{fmt(d.money)} €</b>
          <span>Dinero</span>
        </div>
        <div>
          <b>{fmt(d.followers)}</b>
          <span>Seguidores</span>
        </div>
      </div>
      <div className="hero-attrs">
        {ATTRS.map((k) => {
          const extra = k === 'stamina' ? 0 : today[k];
          return (
            <div key={k} className="attr-row">
              <span>{ATTR_NAME[k]}</span>
              <em>
                <i style={{ width: d.attrs[k] + '%' }} />
              </em>
              <b>
                {d.attrs[k]}
                {extra !== 0 && <small className={extra > 0 ? 'up' : 'down'}>{(extra > 0 ? '+' : '') + extra}</small>}
              </b>
              {d.skillPoints > 0 && (
                <button aria-label={'Mejorar ' + ATTR_NAME[k]} onClick={() => train(k)}>
                  +
                </button>
              )}
            </div>
          );
        })}
        <div className="xp">
          <span>Experiencia</span>
          <em>
            <i style={{ width: d.xp + '%' }} />
          </em>
          <b>{d.skillPoints > 0 ? `${d.skillPoints} punto${d.skillPoints > 1 ? 's' : ''} de mejora` : `${d.xp}/100`}</b>
        </div>
      </div>
      <div className="meters">
        <Meter label="Moral" value={d.morale} tone={d.morale < 35 ? 'bad' : 'good'} />
        <Meter label="Fatiga" value={d.fatigue} tone={d.fatigue > 65 ? 'bad' : 'warm'} />
        <Meter label={'Química con ' + STORY_ATHLETES[d.partner].name.split(' ')[0]} value={d.chem[d.partner]} tone={d.chem[d.partner] < 40 ? 'bad' : 'cool'} />
        <Meter label="Fama" value={d.fame} tone="gold" />
        {d.injury > 0 && <p className="injury">🩹 Molestias físicas (nivel {d.injury}). Descansa antes de forzar.</p>}
      </div>
    </section>
  );
}

function Calendar({ d }: { d: StoryData }) {
  const season = seasonOf(d.season);
  return (
    <section className="calendar">
      <div className="season-banner">
        <span className="kicker">
          {season.title}
          {d.season <= SEASONS.length ? ` de ${SEASONS.length}` : ''}
        </span>
        <h2>{season.subtitle}</h2>
        <p>
          <Icon name="star" /> {season.goal}
        </p>
      </div>
      <ol className="stops">
        {season.stops.map((s, i) => (
          <li key={s.name + i} className={i < d.stop ? 'done' : i === d.stop ? 'now' : ''}>
            <b>{s.name}</b>
            <span>
              {TIERS[s.tier].name} · {CONDITIONS[s.condition].name}
              {s.nemesis ? ' · ⚔ Némesis' : ''}
              {s.qualify ? ` · Top ${s.qualify.rank} o fama ${s.qualify.fame}` : ''}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Tournament({ d, play }: { d: StoryData; play: () => void }) {
  const prepare = useStory((s) => s.prepare);
  const cup = d.cup!;
  const stop = currentStop(d);
  const tie = nextTie(cup);
  const label = cup.labels[cup.rounds.length - 1];
  const nemesis = !!tie?.b.includes('st_kai');
  return (
    <section className={'tournament' + (nemesis ? ' nemesis' : '')}>
      <div className="t-head">
        <div>
          <span className="kicker">
            {TIERS[stop.tier].name} · {CONDITIONS[stop.condition].name}
          </span>
          <h2>{stop.name}</h2>
          <p>{stop.blurb}</p>
        </div>
        <div className="t-prize">
          {cup.labels.length > 1 ? (
            <>
              <b>{fmt(TIERS[stop.tier].prize[0])} €</b>
              <span>{fmt(TIERS[stop.tier].points[0])} pts al campeón</span>
            </>
          ) : (
            <>
              <b>{fmt(TIERS[stop.tier].prize[2])} €</b>
              <span>Exhibición · {fmt(TIERS[stop.tier].points[3] / 2)} pts si ganas</span>
            </>
          )}
        </div>
      </div>
      {tie && (
        <div className="versus">
          <div className="pair us">
            {tie.a.map((id) => (
              <img key={id} src={portraits[id]} alt="" />
            ))}
            <b>{pairName(tie.a)}</b>
          </div>
          <div className="vs">
            <span>{label}</span>
            <b>VS</b>
            {nemesis && <em>⚔ Némesis</em>}
          </div>
          <div className="pair them">
            {tie.b.map((id) => (
              <img key={id} src={portraits[id]} alt="" />
            ))}
            <b>{pairName(tie.b)}</b>
            <small>Media {Math.round(((ROSTER[tie.b[0]]?.rating ?? 70) + (ROSTER[tie.b[1]]?.rating ?? 70)) / 2)}</small>
          </div>
        </div>
      )}
      {cup.labels.length > 1 && (
        <div className="bracket-mini">
          {cup.labels.map((l, r) => (
            <div key={l} className="round">
              <span>{l}</span>
              {(cup.rounds[r] ?? Array.from({ length: 4 >> r })).map((t, i) =>
                t ? (
                  <div key={i} className={'tie' + (t.a[0] === HERO_ID ? ' mine' : '')}>
                    <div className={t.winner === 'a' ? 'won' : ''}>
                      {pairName(t.a)} <b>{t.score?.[0] ?? ''}</b>
                    </div>
                    <div className={t.winner === 'b' ? 'won' : ''}>
                      {pairName(t.b)} <b>{t.score?.[1] ?? ''}</b>
                    </div>
                  </div>
                ) : (
                  <div key={i} className="tie tbd">
                    Por definir
                  </div>
                ),
              )}
            </div>
          ))}
        </div>
      )}
      {tie && (
        <footer>
          {cup.approach ? (
            <span className="plan">Plan: {APPROACH_NAME[cup.approach]}</span>
          ) : (
            <span className="plan dim">Charla previa con tu equipo y elige el plan de partido.</span>
          )}
          <button className="go" onClick={() => (cup.approach ? play() : prepare())}>
            {cup.approach ? 'Jugar partido' : 'Preparar partido'} <Icon name="play" />
          </button>
        </footer>
      )}
    </section>
  );
}

function Week({ d }: { d: StoryData }) {
  const week = useStory((s) => s.week);
  const travel = useStory((s) => s.travel);
  const [note, setNote] = useState('');
  const next = seasonOf(d.season).stops[d.stop];
  return (
    <section className="week">
      <div className="t-head">
        <div>
          <span className="kicker">Semana de entrenamiento</span>
          <h2>Próximo: {next?.name ?? 'Nueva temporada'}</h2>
          <p>
            {d.days > 0
              ? `Te quedan ${d.days} día${d.days > 1 ? 's' : ''} libre${d.days > 1 ? 's' : ''}. Cada actividad gasta uno; los días que no uses servirán para descansar.`
              : 'No quedan días libres. Hora de viajar.'}
          </p>
        </div>
        <div className="days" aria-label={`${d.days} días`}>
          {[0, 1, 2].map((i) => (
            <i key={i} className={i < d.days ? 'on' : ''} />
          ))}
        </div>
      </div>
      <div className="week-grid">
        {WEEK_ACTIONS.map((a) => {
          const locked = (a.id === 'patrocinio' && !d.sponsor) || (a.id === 'campus' && d.money < 1500 * d.season);
          return (
            <button key={a.id} disabled={d.days <= 0 || locked} onClick={() => setNote(week(a.id))}>
              <span className="emoji">{a.icon}</span>
              <b>{a.name}</b>
              <small>{a.id === 'campus' ? `${a.text} (${fmt(1500 * d.season)} €)` : a.text}</small>
            </button>
          );
        })}
      </div>
      {note && <p className="note">{note}</p>}
      <footer>
        <span className="dim">
          Fatiga {Math.round(d.fatigue)} · Moral {Math.round(d.morale)}
        </span>
        <button className="go" onClick={() => { setNote(''); travel(); }}>
          Viajar al torneo <Icon name="next" />
        </button>
      </footer>
    </section>
  );
}

function Report({ d }: { d: StoryData }) {
  const dismiss = useStory((s) => s.dismissReport);
  const r = d.report!;
  return (
    <section className={'report ' + (r.win ? 'win' : 'loss')}>
      <h2>{r.title}</h2>
      {r.lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
      <button className="mix" onClick={dismiss}>
        <Icon name="check" /> Entendido
      </button>
    </section>
  );
}

type Tab = 'inbox' | 'feed' | 'partner' | 'rival' | 'sponsor' | 'gear' | 'ranking' | 'trophies';
const TABS: [Tab, string][] = [
  ['inbox', 'Bandeja'],
  ['feed', 'Redes'],
  ['partner', 'Pareja'],
  ['rival', 'Rivales'],
  ['sponsor', 'Patrocinio'],
  ['gear', 'Material'],
  ['ranking', 'Ranking'],
  ['trophies', 'Vitrina'],
];

function Tabs({ d }: { d: StoryData }) {
  const [tab, setTab] = useState<Tab>('inbox');
  const unread = d.inbox.filter((m) => !m.read).length;
  return (
    <section className="story-tabs">
      <nav role="tablist">
        {TABS.map(([id, name]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {name}
            {id === 'inbox' && unread > 0 && <i className="badge">{unread}</i>}
            {id === 'sponsor' && d.offers.length > 0 && <i className="badge">{d.offers.length}</i>}
          </button>
        ))}
      </nav>
      <div className="tab-body" role="tabpanel">
        {tab === 'inbox' && <Inbox d={d} />}
        {tab === 'feed' && <Feed d={d} />}
        {tab === 'partner' && <Partner d={d} />}
        {tab === 'rival' && <Rivals d={d} />}
        {tab === 'sponsor' && <Sponsors d={d} />}
        {tab === 'gear' && <Shop d={d} />}
        {tab === 'ranking' && <Standings d={d} />}
        {tab === 'trophies' && <Trophies d={d} />}
      </div>
    </section>
  );
}

function Inbox({ d }: { d: StoryData }) {
  const readAll = useStory((s) => s.readAll);
  return (
    <>
      {d.inbox.some((m) => !m.read) && (
        <button className="mix small" onClick={readAll}>
          <Icon name="check" /> Marcar todo como leído
        </button>
      )}
      <ul className="mails">
        {d.inbox.map((m, i) => (
          <li key={i} className={m.read ? '' : 'unread'}>
            <div>
              <b>{m.from}</b>
              <span>{m.tag}</span>
            </div>
            <strong>{m.subject}</strong>
            <p>{m.body}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

function Feed({ d }: { d: StoryData }) {
  return (
    <ul className="feed">
      {d.feed.map((p, i) => (
        <li key={i}>
          <div>
            <b>{p.author}</b> <span>{p.handle}</span>
          </div>
          <p>{p.text}</p>
          <small>♥ {fmt(p.likes)}</small>
        </li>
      ))}
    </ul>
  );
}

function Person({ id, bio, extra }: { id: string; bio: string; extra?: ReactNode }) {
  const p = ROSTER[id];
  if (!p) return null;
  return (
    <div className="person">
      <img src={portraits[id]} alt="" />
      <div>
        <h3>{p.name}</h3>
        <p className="dim">
          {p.nationality} · {p.dominantHand === 'left' ? 'Zurdo' : 'Diestro'} · Media {p.rating} (P {p.power} · V {p.speed} · C {p.control})
        </p>
        <p>{bio}</p>
        {extra}
      </div>
    </div>
  );
}

function Partner({ d }: { d: StoryData }) {
  const a = STORY_ATHLETES[d.partner];
  const chem = d.chem[d.partner];
  const mood = chem >= 80 ? 'Os entendéis con la mirada.' : chem >= 60 ? 'Buena sintonía en la pista.' : chem >= 40 ? 'Os falta rodaje juntos.' : 'La relación está tensa. Cuidado.';
  return (
    <Person
      id={a.id}
      bio={a.bio}
      extra={
        <>
          <Meter label="Química" value={chem} tone={chem < 40 ? 'bad' : 'cool'} />
          <p className="dim">
            {mood} La química mejora su nivel en pista: {chem >= 50 ? '+' : ''}
            {Math.round((chem - 50) / 7)} de control.
          </p>
          {d.flags.pacto && <p className="tag">🤝 Pacto de pareja firmado</p>}
        </>
      }
    />
  );
}

function Rivals({ d }: { d: StoryData }) {
  const met = d.h2h[0] + d.h2h[1] > 0 || d.season > 1 || d.stop >= 1;
  if (!met)
    return <p className="dim">Aún no conoces a tus rivales del circuito. Ya llegarán…</p>;
  return (
    <>
      <div className="h2h">
        Cara a cara contra Brenner / Sandoval: <b>{d.h2h[0]}</b> – <b>{d.h2h[1]}</b>
        <Meter label="Rivalidad" value={d.heat} tone="bad" />
      </div>
      <Person id="st_kai" bio={STORY_ATHLETES.kai.bio} />
      <Person id="st_mateo" bio={STORY_ATHLETES.mateo.bio} />
    </>
  );
}

function Sponsors({ d }: { d: StoryData }) {
  const sign = useStory((s) => s.signSponsor);
  const current = SPONSORS.find((s) => s.id === d.sponsor?.id);
  return (
    <>
      {current ? (
        <div className="sponsor current" style={{ borderColor: current.color }}>
          <h3 style={{ color: current.color }}>{current.name}</h3>
          <p>{current.personality}</p>
          <p>
            <b>Objetivo:</b> {current.demand}
          </p>
          <p className="dim">
            {fmt(current.fee)} € por torneo · bonus {fmt(current.bonus)} € si cumples
          </p>
          <Meter label="Satisfacción" value={d.sponsor!.satisfaction} tone={d.sponsor!.satisfaction < 35 ? 'bad' : 'good'} />
        </div>
      ) : (
        <p className="dim">Sin patrocinador. Firma una oferta para cobrar en cada torneo.</p>
      )}
      {d.offers.length > 0 && <h4>Ofertas</h4>}
      {d.offers.map((id) => {
        const s = SPONSORS.find((x) => x.id === id)!;
        return (
          <div key={id} className="sponsor" style={{ borderColor: s.color }}>
            <h3 style={{ color: s.color }}>{s.name}</h3>
            <p>{s.personality}</p>
            <p>
              <b>Exige:</b> {s.demand}
            </p>
            <p className="dim">
              {fmt(s.fee)} € por torneo · bonus {fmt(s.bonus)} €
            </p>
            <button
              className="mix small"
              onClick={() => {
                if (!current || window.confirm(`¿Dejar a ${current.name} y firmar con ${s.name}?`)) sign(id);
              }}
            >
              <Icon name="edit" /> Firmar contrato
            </button>
          </div>
        );
      })}
    </>
  );
}

function Shop({ d }: { d: StoryData }) {
  const buy = useStory((s) => s.buy);
  const equip = useStory((s) => s.equip);
  const groups: [string, string][] = [
    ['paddle', 'Palas'],
    ['shoes', 'Zapatillas'],
    ['care', 'Cuidados'],
  ];
  return (
    <>
      <p className="dim">Dinero: {fmt(d.money)} €. Tu patrocinador te vende su material a mitad de precio.</p>
      {groups.map(([slot, name]) => (
        <div key={slot} className="shop-group">
          <h4>{name}</h4>
          {GEAR.filter((g) => g.slot === slot).map((g) => {
            const owned = d.gear.includes(g.id);
            const on = d.equip.paddle === g.id || d.equip.shoes === g.id;
            const price = g.brand && d.sponsor?.id === g.brand ? Math.round(g.price / 2) : g.price;
            return (
              <div key={g.id} className={'item' + (on ? ' on' : '')}>
                <div>
                  <b>{g.name}</b>
                  <span>{g.text}</span>
                </div>
                {owned ? (
                  slot === 'care' ? (
                    <em>Contratado</em>
                  ) : on ? (
                    <em>Equipado</em>
                  ) : (
                    <button className="mix small" onClick={() => equip(g.id)}>
                      Equipar
                    </button>
                  )
                ) : (
                  <button className="mix small" disabled={d.money < price} onClick={() => buy(g.id)}>
                    {fmt(price)} €
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}

function Standings({ d }: { d: StoryData }) {
  const rows = useMemo(() => ranking(d), [d]);
  const me = rows.findIndex((r) => r.hero);
  const show = rows.map((r, i) => ({ ...r, pos: i + 1 })).filter((_r, i) => i < 15 || Math.abs(i - me) <= 2);
  return (
    <table className="standings">
      <tbody>
        {show.map((r, i) => (
          <Fragment key={r.name + r.pos}>
            {i > 0 && show[i - 1].pos !== r.pos - 1 && (
              <tr className="gap">
                <td colSpan={3}>…</td>
              </tr>
            )}
            <tr className={r.hero ? 'me' : r.nemesis ? 'nem' : ''}>
              <td>{r.pos}</td>
              <td>
                {r.name}
                {r.nemesis ? ' ⚔' : ''}
              </td>
              <td>{fmt(r.points)}</td>
            </tr>
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}

function Trophies({ d }: { d: StoryData }) {
  const reset = useStory((s) => s.reset);
  return (
    <>
      <div className="stats-row">
        <div>
          <b>{d.stats.matches}</b>
          <span>Partidos</span>
        </div>
        <div>
          <b>{d.stats.wins}</b>
          <span>Victorias</span>
        </div>
        <div>
          <b>{d.stats.titles}</b>
          <span>Títulos</span>
        </div>
        <div>
          <b>{d.stats.best}</b>
          <span>km/h máx.</span>
        </div>
        <div>
          <b>{fmt(d.earned)} €</b>
          <span>Ganado</span>
        </div>
      </div>
      {d.trophies.length > 0 && (
        <div className="trophies">
          {d.trophies.map((t, i) => (
            <span key={i}>
              🏆 {t.name} <small>{t.tag}</small>
            </span>
          ))}
        </div>
      )}
      <h4>Logros</h4>
      <div className="achievements">
        {Object.entries(ACHIEVEMENTS).map(([id, a]) => (
          <div key={id} className={d.achievements.includes(id) ? 'got' : ''}>
            <b>{d.achievements.includes(id) ? '🏅' : '🔒'} {a.name}</b>
            <span>{a.text}</span>
          </div>
        ))}
      </div>
      {d.results.length > 0 && (
        <>
          <h4>Últimos partidos</h4>
          <ul className="results">
            {d.results.map((r, i) => (
              <li key={i} className={r.win ? 'win' : 'loss'}>
                <b>{r.win ? 'V' : 'D'}</b> {r.label} · vs {r.rival} <span>{r.score}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <button
        className="mix small danger"
        onClick={() => {
          if (window.confirm('¿Borrar esta trayectoria y empezar de cero? No se puede deshacer.')) reset();
        }}
      >
        <Icon name="close" /> Borrar trayectoria
      </button>
    </>
  );
}

function Hub({ d, play }: { d: StoryData; play: () => void }) {
  return (
    <main className="story-hub">
      <div className="story-col">
        <HeroCard d={d} />
        <Calendar d={d} />
      </div>
      <div className="story-col main">
        {d.ended && (
          <div className="ended">
            ⭐ Historia completada. Tu carrera continúa en el circuito: defiende tu ranking temporada tras temporada.
          </div>
        )}
        {d.report && <Report d={d} />}
        {d.cup ? <Tournament d={d} play={play} /> : <Week d={d} />}
        <Tabs d={d} />
      </div>
    </main>
  );
}

export function StoryPage({ play }: { play: () => void }) {
  const d = useStory((s) => s.data);
  if (!d) return <Creator />;
  return (
    <>
      <Hub d={d} play={play} />
      {d.scenes.length > 0 && <SceneLayer play={play} />}
    </>
  );
}

