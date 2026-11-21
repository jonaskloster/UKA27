import type { SynDef } from '../data/synlighet';
import { createNaringsliv, type NlView } from './naringsliv';
import { lightboxOpen } from './lightbox';
import { createHistorie } from './historie';
import type { HistStop } from '../data/historie';

/*
 * «Ny visning»: det nye rammeverket ved siden av dagens meny (som er Backstage).
 *
 *  - Startsiden: tre innganger. Opplev UKA (for alle, kommer), Næringsliv (salgsarbeidet) og Backstage
 *    (dagens meny med alt: konserter, lysbord, revyer …).
 *  - Næringsliv: prospektet for bedrifter (ui/naringsliv.ts). Prospektet står i fokus, og modellen viser
 *    hvor stedene er. Brukes i møter (piltastene) og kan deles som lenke.
 *
 *  - Opplev UKA: for alle. «Hva er UKA?» (en kort film i modellen, se scene/hvaErUka.ts), «Ta meg til
 *    Dødens dal» (omvisningen) og etter hvert Opplev Samfundet og Historien til UKA.
 *
 * Opplev UKA er det man ser når siden åpnes (uten parameter). Nederst i menyen går en knapp til
 * utviklermenyen (Backstage). Adressen følger visningen (?visning=backstage, ?visning=start eller
 * ?visning=naringsliv), så riktig inngang kan deles som lenke.
 */

export type Visning = 'start' | 'opplev' | 'naringsliv' | 'backstage';

const UKA_LOGO =
  '<svg viewBox="0 0 2000 561" role="img" aria-label="UKA"><path d="M0 0H244V250A30 30 0 0 0 304 250V0H549V280A274.5 274.5 0 0 1 0 280Z"/><path d="M609 0H855V185L968 0H1229L1062 280L1229 561H968L855 376V561H609Z"/><path d="M1454 0H1805L2000 561H1724L1629 282L1535 561H1259Z"/></svg>';

interface Opts {
  /** Næringsliv: modellen for siden i prospektet. */
  onNlView(v: NlView): void;
  /** Næringsliv: musa over et sted på en produktside. */
  onNlHover(d: SynDef | null): void;
  /** Lokalet finnes i modellen. */
  hasVenue(id: string): boolean;
  /** Prospektet lukkes (lukk lokalet som vises). */
  onPresentEnd(): void;
  /** Opplev UKA: menyen vises (stopp det som går, kveld over Samfundet). */
  onOpplevHome(): void;
  /** Opplev UKA: start filmen «Hva er UKA?» eller omvisningen til Dødens dal. */
  onOpplev(what: 'film' | 'dal'): void;
  /** Opplev UKA lukkes (til en annen visning). */
  onOpplevLeave(): void;
  /** Historien til UKA: modellen for et stopp i tidsreisen. */
  onHistStop(stop: HistStop): void;
  /** Hvor langt låta i UKA 100-stoppet har kommet (s), eller null. */
  histSceneMusicTime?(): number | null;
}

export interface FilmOverlay {
  black: number;
  text: string | null;
  lower: string | null;
}

export function createVisning(opts: Opts) {
  // ---------- startsiden ----------
  const start = document.createElement('div');
  start.className = 'velkommen hidden';
  start.innerHTML = `
    <div class="vk-inner">
      <div class="vk-logo">${UKA_LOGO}</div>
      <p class="vk-tag">UKA-27 · Trondheim</p>
      <h1>Hva vil du se?</h1>
      <div class="vk-cards">
        <article class="vk-card">
          <span class="vk-ico" aria-hidden="true">🎪</span>
          <h2>Opplev UKA</h2>
          <p>Hva UKA er, en tur gjennom Samfundet og veien til Dødens dal. For alle som vil bli kjent med UKA.</p>
          <div class="vk-actions"><button class="primary" data-go="opplev">Opplev UKA</button></div>
        </article>
        <article class="vk-card">
          <span class="vk-ico" aria-hidden="true">🤝</span>
          <h2>Næringsliv</h2>
          <p>Prospektet for bedrifter: fem måter å bli synlig på under UKA, med stedene vist i modellen.</p>
          <div class="vk-actions"><button class="primary" data-go="naringsliv">Åpne prospektet</button></div>
        </article>
        <article class="vk-card">
          <span class="vk-ico" aria-hidden="true">🎛️</span>
          <h2>Backstage</h2>
          <p>Hele verktøykassa: konserter med pyro, lysbordet, revyene, gåmodus, snitt gjennom bygget og mer.</p>
          <div class="vk-actions"><button data-go="backstage">Åpne Backstage</button></div>
        </article>
      </div>
    </div>`;
  document.body.appendChild(start);

  // ---------- Opplev UKA ----------
  const op = document.createElement('div');
  op.className = 'opplev hidden';
  op.innerHTML = `
    <div class="op-film" aria-live="polite">
      <div class="op-black"></div>
      <p class="op-sub"></p>
      <div class="op-lower"></div>
    </div>
    <section class="op-menu">
      <div class="op-logo">${UKA_LOGO}</div>
      <h1 class="op-title"></h1>
      <p class="op-lead"></p>
      <button class="op-main" data-op="film" disabled><span class="op-play" aria-hidden="true">▶</span><span><b class="op-main-label">Hva er UKA?</b><small>Kommer snart: en kort video om hva UKA er</small></span></button>
      <div class="op-grid">
        <button data-op="samfundet" disabled><b>Opplev Samfundet</b><small>Kommer snart</small></button>
        <button data-op="dal"><b>Ta meg til Dødens dal</b><small>Dronetur rett inn i konserten</small></button>
        <button data-op="historie"><b>Historien til UKA</b><small>Fra et gammelt sirkus i 1912 til i dag</small></button>
      </div>
      <button class="op-back" data-op="dev">Utviklermeny →</button>
    </section>
    <button class="op-exit" data-op="home">✕ Avslutt</button>`;
  document.body.appendChild(op);
  const opBlack = op.querySelector<HTMLElement>('.op-black')!;
  const opSub = op.querySelector<HTMLElement>('.op-sub')!;
  const opLower = op.querySelector<HTMLElement>('.op-lower')!;
  type OpState = 'menu' | 'watch' | 'end' | 'historie';
  const hist = createHistorie({
    onStop: (s) => opts.onHistStop(s),
    sceneMusicTime: () => opts.histSceneMusicTime?.() ?? null,
    onClose() {
      setOp('menu');
      opts.onOpplevHome();
    },
  });
  let opState: OpState = 'menu';
  let subNow: string | null = null;
  let lowerNow: string | null = null;
  let blackNow = -1;
  const setOp = (st: OpState) => {
    if (opState === 'historie' && st !== 'historie') hist.close();
    opState = st;
    op.dataset.state = st;
    const end = st === 'end';
    op.querySelector('.op-title')!.textContent = end ? 'Dette er UKA.' : 'Opplev UKA';
    op.querySelector('.op-lead')!.textContent = end ? 'UKA-27 · høsten 2027. Vil du se mer?' : 'Norges største kulturfestival, drevet av over 2000 frivillige studenter. Velg hvor du vil begynne.';
    op.querySelector('.op-main-label')!.textContent = end ? 'Se filmen igjen' : 'Hva er UKA?';
    if (st !== 'watch') filmOverlay({ black: 0, text: null, lower: null });
  };
  /** Teksten og det svarte over bildet mens filmen går. */
  function filmOverlay(f: FilmOverlay) {
    const b = Math.round(f.black * 100) / 100;
    if (b !== blackNow) opBlack.style.opacity = String((blackNow = b));
    if (f.text !== subNow) {
      subNow = f.text;
      opSub.classList.remove('on');
      if (f.text) {
        opSub.textContent = f.text;
        void opSub.offsetWidth; // start animasjonen på nytt
        opSub.classList.add('on');
      }
    }
    if (f.lower !== lowerNow) {
      lowerNow = f.lower;
      opLower.classList.toggle('on', !!f.lower);
      if (f.lower) opLower.textContent = f.lower;
    }
  }
  op.querySelectorAll<HTMLButtonElement>('[data-op]').forEach(
    (b) =>
      (b.onclick = () => {
        const a = b.dataset.op!;
        if (a === 'dev') set('backstage');
        else if (a === 'home') {
          setOp('menu');
          opts.onOpplevHome();
        } else if (a === 'historie') {
          setOp('historie');
          hist.open();
        } else if (a === 'film' || a === 'dal') {
          setOp('watch');
          opts.onOpplev(a);
        }
      }),
  );

  // ---------- Næringsliv (prospektet) ----------
  let current: Visning = 'backstage';
  let booted = false; // første set() kommer fra adressen når siden lastes
  let nlFrom: Visning = 'start'; // der Næringsliv ble åpnet fra (Avslutt går tilbake dit)
  const listeners: ((v: Visning) => void)[] = [];
  const nl = createNaringsliv({
    onView: (v) => opts.onNlView(v),
    onHover: (d) => opts.onNlHover(d),
    hasVenue: (id) => opts.hasVenue(id),
    onExit: () => set(nlFrom),
  });

  window.addEventListener(
    'keydown',
    (e) => {
      if (current === 'backstage' || lightboxOpen()) return;
      if ((e.target as HTMLElement)?.closest?.('input, textarea')) return;
      if (current === 'naringsliv') {
        if (!nl.key(e)) return;
      } else if (current === 'opplev' && opState === 'historie' && e.key !== 'Escape') {
        if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') hist.next();
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') hist.prev();
        else return;
      } else if (current === 'opplev') {
        if (e.key !== 'Escape' || document.fullscreenElement) return;
        if (opState === 'menu') return; // Opplev UKA er startsiden: Esc gjør ingenting her
        else {
          setOp('menu');
          opts.onOpplevHome();
        }
      } else if (e.key === 'Escape') set('backstage');
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );

  start.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => (b.onclick = () => set(b.dataset.go as Visning)));

  /** Bytter visning. Næringsliv åpner prospektet på forsiden. */
  function set(v: Visning) {
    const was = current;
    current = v;
    start.classList.toggle('hidden', v !== 'start');
    op.classList.toggle('hidden', v !== 'opplev');
    if (v !== 'opplev' && opState === 'historie') setOp('menu');
    document.body.classList.toggle('presenting', v === 'naringsliv');
    document.body.classList.toggle('velkommen-on', v === 'start');
    document.body.classList.toggle('opplev-on', v === 'opplev');
    if (was === 'naringsliv' && v !== 'naringsliv') {
      nl.close();
      opts.onPresentEnd();
    }
    if (was === 'opplev' && v !== 'opplev') opts.onOpplevLeave();
    if (v === 'opplev' && was !== 'opplev') {
      setOp('menu');
      opts.onOpplevHome();
    }
    if (v === 'naringsliv' && was !== 'naringsliv') {
      nlFrom = booted && was === 'backstage' ? 'backstage' : 'start';
      nl.open();
    }
    booted = true;
    const url = new URL(location.href);
    if (v === 'opplev') url.searchParams.delete('visning');
    else url.searchParams.set('visning', v);
    history.replaceState(null, '', url);
    for (const f of listeners) f(v);
  }

  return {
    set,
    get current() {
      return current;
    },
    /** Visningen i adressen når siden åpnes: Opplev UKA uten parameter, ellers ?visning=backstage, start eller naringsliv. */
    fromUrl(): Visning {
      const v = new URLSearchParams(location.search).get('visning');
      if (v === 'partner') return 'naringsliv'; // gamle lenker
      return v === 'start' || v === 'naringsliv' || v === 'backstage' ? v : 'opplev';
    },
    onChange(f: (v: Visning) => void) {
      listeners.push(f);
    },
    /** Opplev UKA: tekst og svart over bildet mens filmen går. */
    filmOverlay,
    /** Filmen er ferdig: sluttkortet («Dette er UKA.») over konserten. */
    filmEnd() {
      if (current === 'opplev') setOp('end');
    },
  };
}
