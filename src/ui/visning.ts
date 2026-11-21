import { SYNLIGHET, SYN_GROUP_COLOR, SYN_GROUP_LABEL, synPhoto, type SynDef, type SynGroup } from '../data/synlighet';
import { lightboxOpen, openLightbox } from './lightbox';
import { createHistorie } from './historie';
import type { HistStop } from '../data/historie';

/*
 * «Ny visning»: det nye rammeverket ved siden av dagens meny (som er Backstage).
 *
 *  - Startsiden: tre innganger. Opplev UKA (for alle, kommer), Partner (salgsarbeidet) og Backstage
 *    (dagens meny med alt: konserter, lysbord, revyer …).
 *  - Partner-presentasjonen: styres av oss i møter. Fullskjerm uten meny, et stort kort med bilde og tekst,
 *    og kameraet flyr til stedet. Bla med piltastene (eller mellomrom), hopp mellom kapitlene nederst.
 *
 *  - Opplev UKA: for alle. «Hva er UKA?» (en kort film i modellen, se scene/hvaErUka.ts), «Ta meg til
 *    Dødens dal» (omvisningen) og etter hvert Opplev Samfundet og Historien til UKA.
 *
 * Opplev UKA er det man ser når siden åpnes (uten parameter). Nederst i menyen går en knapp til
 * utviklermenyen (Backstage). Adressen følger visningen (?visning=backstage, ?visning=start eller
 * ?visning=partner), så riktig inngang kan deles som lenke.
 */

export type Visning = 'start' | 'opplev' | 'partner' | 'backstage';

/** Ett steg i presentasjonen: åpningen (oversikt over huset) eller et synlighetssted. */
export type PresStep = { kind: 'intro' } | { kind: 'syn'; syn: SynDef };

const ORDER: SynGroup[] = ['lokale', 'vegg', 'plakat', 'dal', 'annet'];
const STEPS: PresStep[] = [{ kind: 'intro' }, ...ORDER.flatMap((g) => SYNLIGHET.filter((d) => d.group === g).map((syn) => ({ kind: 'syn', syn }) as PresStep))];

const UKA_LOGO =
  '<svg viewBox="0 0 2000 561" role="img" aria-label="UKA"><path d="M0 0H244V250A30 30 0 0 0 304 250V0H549V280A274.5 274.5 0 0 1 0 280Z"/><path d="M609 0H855V185L968 0H1229L1062 280L1229 561H968L855 376V561H609Z"/><path d="M1454 0H1805L2000 561H1724L1629 282L1535 561H1259Z"/></svg>';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

interface Opts {
  /** Kameraet og røntgenen for et steg i presentasjonen. */
  onStep(step: PresStep): void;
  /** Presentasjonen avsluttes (lukk lokalet som vises). */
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
          <h2>Partner</h2>
          <p>Stedene der en bedrift kan bli synlig under UKA, med bilder og omvisning i modellen.</p>
          <div class="vk-actions"><button class="primary" data-go="partner">Start presentasjon</button></div>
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

  // ---------- presentasjonen ----------
  const pres = document.createElement('div');
  pres.className = 'pres hidden';
  pres.innerHTML = `
    <header class="pres-top">
      <div class="pres-brand">${UKA_LOGO}<span>Synlighet på UKA-27</span></div>
      <div class="pres-tools">
        <button data-pres="fs" title="Fullskjerm (F)">⛶</button>
        <button data-pres="end" title="Avslutt (Esc)">Avslutt</button>
      </div>
    </header>
    <article class="pres-card"></article>
    <nav class="pres-nav">
      <div class="pres-chapters">${ORDER.map((g) => `<button data-chap="${g}"><i style="background:${hex(SYN_GROUP_COLOR[g])}"></i>${esc(SYN_GROUP_LABEL[g])}</button>`).join('')}</div>
      <div class="pres-step">
        <button data-pres="prev" aria-label="Forrige">‹</button>
        <span class="pres-count"></span>
        <button data-pres="next" aria-label="Neste">›</button>
      </div>
    </nav>`;
  document.body.appendChild(pres);
  const card = pres.querySelector<HTMLElement>('.pres-card')!;
  const count = pres.querySelector<HTMLElement>('.pres-count')!;
  let idx = 0;
  let current: Visning = 'backstage';
  const listeners: ((v: Visning) => void)[] = [];

  const renderStep = () => {
    const s = STEPS[idx];
    count.textContent = `${idx + 1} / ${STEPS.length}`;
    const group = s.kind === 'syn' ? s.syn.group : null;
    pres.querySelectorAll<HTMLButtonElement>('[data-chap]').forEach((b) => b.classList.toggle('active', b.dataset.chap === group));
    if (s.kind === 'intro') {
      card.className = 'pres-card intro';
      card.innerHTML = `
        <p class="pres-kicker">UKA-27 · Studentersamfundet og Dødens dal</p>
        <h2>Bli en del av UKA</h2>
        <p>Under UKA er Samfundet og festivalområdet i Dødens dal fulle av folk i flere uker. Her er stedene der dere kan bli synlige: lokaler dere kan sette preg på, vegger, plakater og festivalområdet.</p>
        <ul class="pres-toc">${ORDER.map((g) => `<li><button data-chap="${g}"><i style="background:${hex(SYN_GROUP_COLOR[g])}"></i>${esc(SYN_GROUP_LABEL[g])} <small>${SYNLIGHET.filter((d) => d.group === g).length}</small></button></li>`).join('')}</ul>
        <p class="pres-hint">Bla med piltastene eller knappene nede til høyre.</p>`;
      card.querySelectorAll<HTMLButtonElement>('[data-chap]').forEach((b) => (b.onclick = () => goChapter(b.dataset.chap as SynGroup)));
    } else {
      const d = s.syn;
      const placed = !!d.dalView || !!d.venue;
      const note = !placed ? 'Ikke merket i modellen ennå.' : d.exact === false ? 'Den nøyaktige plasseringen merkes i modellen senere.' : '';
      card.className = `pres-card${d.photos.length ? '' : ' no-photo'}`;
      card.innerHTML = `
        ${
          d.photos.length
            ? `<figure>
                <button class="pres-photo" title="Vis bildet stort"><img src="${synPhoto(d.photos[0])}" alt="${esc(d.name)}"></button>
                ${d.photos.length > 1 ? `<div class="pres-thumbs">${d.photos.map((p, i) => `<button data-thumb="${i}"${i ? '' : ' class="active"'}><img src="${synPhoto(p)}" alt=""></button>`).join('')}</div>` : ''}
                ${d.photoNote ? `<figcaption>${esc(d.photoNote)}</figcaption>` : ''}
              </figure>`
            : ''
        }
        <div class="pres-body">
          <p class="pres-kicker"><i style="background:${hex(SYN_GROUP_COLOR[d.group])}"></i>${esc(SYN_GROUP_LABEL[d.group])} · ${esc(d.where)}</p>
          <h2>${esc(d.name)}</h2>
          <p>${esc(d.text)}</p>
          ${note ? `<p class="pres-note">${note}</p>` : ''}
        </div>`;
      let cur = 0;
      card.querySelector<HTMLButtonElement>('.pres-photo')?.addEventListener('click', () => openLightbox(d.photos, cur, d.name));
      card.querySelectorAll<HTMLButtonElement>('[data-thumb]').forEach((t) =>
        t.addEventListener('click', () => {
          cur = Number(t.dataset.thumb);
          card.querySelector<HTMLImageElement>('.pres-photo img')!.src = synPhoto(d.photos[cur]);
          card.querySelectorAll('[data-thumb]').forEach((x) => x.classList.toggle('active', x === t));
        }),
      );
    }
    // forhåndslast bildet i neste steg, så det står klart når man blar
    const n = STEPS[idx + 1];
    if (n?.kind === 'syn' && n.syn.photos[0]) new Image().src = synPhoto(n.syn.photos[0]);
  };

  const go = (i: number) => {
    idx = Math.max(0, Math.min(STEPS.length - 1, i));
    renderStep();
    opts.onStep(STEPS[idx]);
  };
  const goChapter = (g: SynGroup) => go(STEPS.findIndex((s) => s.kind === 'syn' && s.syn.group === g));
  pres.querySelectorAll<HTMLButtonElement>('.pres-chapters [data-chap]').forEach((b) => (b.onclick = () => goChapter(b.dataset.chap as SynGroup)));
  pres.querySelector<HTMLButtonElement>('[data-pres="prev"]')!.onclick = () => go(idx - 1);
  pres.querySelector<HTMLButtonElement>('[data-pres="next"]')!.onclick = () => go(idx + 1);
  pres.querySelector<HTMLButtonElement>('[data-pres="end"]')!.onclick = () => set('start');
  const toggleFs = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };
  pres.querySelector<HTMLButtonElement>('[data-pres="fs"]')!.onclick = toggleFs;

  window.addEventListener(
    'keydown',
    (e) => {
      if (current === 'backstage' || lightboxOpen()) return;
      if ((e.target as HTMLElement)?.closest?.('input, textarea')) return;
      if (current === 'partner') {
        if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') go(idx + 1);
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(idx - 1);
        else if (e.key === 'Home') go(0);
        else if (e.key === 'f' || e.key === 'F') toggleFs();
        else if (e.key === 'Escape') {
          if (document.fullscreenElement) return; // nettleseren går ut av fullskjerm først
          set('start');
        } else return;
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

  /** Bytter visning. Partner starter presentasjonen fra åpningen. */
  function set(v: Visning) {
    const was = current;
    current = v;
    start.classList.toggle('hidden', v !== 'start');
    pres.classList.toggle('hidden', v !== 'partner');
    op.classList.toggle('hidden', v !== 'opplev');
    if (v !== 'opplev' && opState === 'historie') setOp('menu');
    document.body.classList.toggle('presenting', v === 'partner');
    document.body.classList.toggle('velkommen-on', v === 'start');
    document.body.classList.toggle('opplev-on', v === 'opplev');
    if (was === 'partner' && v !== 'partner') opts.onPresentEnd();
    if (was === 'opplev' && v !== 'opplev') opts.onOpplevLeave();
    if (v === 'opplev' && was !== 'opplev') {
      setOp('menu');
      opts.onOpplevHome();
    }
    if (v === 'partner' && was !== 'partner') go(0);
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
    /** Visningen i adressen når siden åpnes: Opplev UKA uten parameter, ellers ?visning=backstage, start eller partner. */
    fromUrl(): Visning {
      const v = new URLSearchParams(location.search).get('visning');
      return v === 'start' || v === 'partner' || v === 'backstage' ? v : 'opplev';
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
