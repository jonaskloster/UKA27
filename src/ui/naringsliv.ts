import { SYNLIGHET, synPhoto, type SynDef } from '../data/synlighet';
import { lightboxOpen, openLightbox } from './lightbox';
// UKA-27s profil (produktoversikten): Raleway Bold for de sperrede overskriftene, Open Sans for resten
import '@fontsource/raleway/latin-700.css';
import '@fontsource/open-sans/latin-400.css';
import '@fontsource/open-sans/latin-400-italic.css';
import '@fontsource/open-sans/latin-700.css';
import '@fontsource/open-sans/latin-800.css';

/*
 * Næringsliv: prospektet for bedrifter, med modellen som levende illustrasjon.
 *
 * Prospektet står i fokus (en stor side til venstre), og modellen bak viser hvor ting er:
 *   forside → innhold → én side per produkt (01–05) → avslutning med kontaktinfo.
 * På en produktside lyser alle stedene i kapitlet opp i modellen samtidig. Trykker man på et sted, smalner
 * siden inn til et kort, og kameraet flyr dit (lokalet i røntgen, eller kameravinkelen i Dødens dal).
 *
 * Bevisst uten priser, som resten av synlighetslaget.
 *
 * Strukturen og den visuelle profilen følger produktoversikten for UKA-27 (UKA-rødt, hvit tekst, sperrede
 * Raleway-overskrifter, runde bilder med nummermerker og «billetter» med perforering). Tekstene er våre egne.
 */

export interface NlChapter {
  id: string;
  nr: string;
  title: string;
  lead: string;
  text: string;
  color: number;
  /** Bildet i innholdet (public/synlighet/). */
  photo: string;
  /** Stikkord som vises som merkelapper (Dagens Bedrift: hva dagen kan fylles med). */
  tags?: string[];
  items: SynDef[];
}

/** Det modellen skal vise for siden som er åpen. */
export type NlView = { kind: 'cover' | 'innhold' | 'slutt' } | { kind: 'kapittel'; chapter: NlChapter } | { kind: 'produkt'; syn: SynDef; chapter: NlChapter };

const pick = (f: (d: SynDef) => boolean) => SYNLIGHET.filter(f);
export const NL_CHAPTERS: NlChapter[] = [
  {
    id: 'dagens',
    nr: '01',
    title: 'Dagens Bedrift',
    lead: 'Én dag med fullt fokus på dere',
    text: 'Mye mer enn en vanlig bedriftspresentasjon. Dere bestemmer innholdet, og UKA stiller med egne folk som planlegger og gjennomfører dagen sammen med dere.',
    color: 0xe8202f,
    photo: 'dagens-bedrift.jpg',
    tags: ['Presentasjoner', 'Stands', 'Kurs', 'Speedintervjuer', 'Konserter', 'Måltider'],
    items: pick((d) => d.id === 'dagens-bedrift'),
  },
  {
    id: 'lokaler',
    nr: '02',
    title: 'Konseptlokaler',
    lead: 'Et lokale i deres drakt',
    text: 'Barene, kafeen og klubben på Samfundet har flere tusen gjester hver dag under UKA, og lokalene bygges om før festivalen. Sammen med oss kan dere sette preg på hele rommet: veggene, baren og interiøret, med et tema vi utvikler sammen.',
    color: 0xe39b2d,
    photo: 'rundhallen-1.jpg',
    items: pick((d) => d.group === 'lokale'),
  },
  {
    id: 'vegger',
    nr: '03',
    title: 'Veggmalerier',
    lead: 'Sett deres preg på Samfundet',
    text: 'Sju vegger i trappene og rotundene, der gjestene går forbi hele kvelden gjennom alle de tre ukene. Maleriene lages for akkurat det stedet.',
    color: 0x3d9aa6,
    photo: 'veggmaleri-origo.jpg',
    items: pick((d) => d.group === 'vegg'),
  },
  {
    id: 'plakater',
    nr: '04',
    title: 'Plakater og annonser',
    lead: 'Synlighet som blir lagt merke til',
    text: 'Håndmalte plakater under taket i Storsalen og langs Ryttergangen, og annonser i Teaterprogrammet som mange tar vare på i årevis.',
    color: 0xd2382c,
    photo: 'storsal-krans.jpg',
    items: pick((d) => d.group === 'plakat' || d.id === 'teaterprogram'),
  },
  {
    id: 'dal',
    nr: '05',
    title: 'Dødens dal',
    lead: 'Bli synlig på festivalområdet',
    text: 'Festivalområdet med det store konsertteltet. Her kan dere bli synlige hele veien, fra inngangen og skråningen til baren midt i teltet og skiltet ved utgangen.',
    color: 0x5a35c9,
    photo: 'dal-telt.jpg',
    items: pick((d) => d.group === 'dal'),
  },
];
const ALL = NL_CHAPTERS.flatMap((c) => c.items.map((syn) => ({ syn, chapter: c })));
const chapterOf = (id: string) => ALL.find((x) => x.syn.id === id)?.chapter;
/** Stedet kan vises i modellen (et lokale eller en kameravinkel i Dødens dal). */
export const nlPlaced = (d: SynDef, hasVenue: (id: string) => boolean) => !!d.dalView || (!!d.venue && hasVenue(d.venue));

const UKA_LOGO =
  '<svg viewBox="0 0 2000 561" role="img" aria-label="UKA"><path d="M0 0H244V250A30 30 0 0 0 304 250V0H549V280A274.5 274.5 0 0 1 0 280Z"/><path d="M609 0H855V185L968 0H1229L1062 280L1229 561H968L855 376V561H609Z"/><path d="M1454 0H1805L2000 561H1724L1629 282L1535 561H1259Z"/></svg>';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

interface Opts {
  /** Modellen for siden som vises. */
  onView(v: NlView): void;
  /** Musa over et sted på en produktside (null når den forlater det). */
  onHover(d: SynDef | null): void;
  /** Lokalet finnes i modellen. */
  hasVenue(id: string): boolean;
  /** Prospektet lukkes (Avslutt eller Esc). */
  onExit(): void;
  /** Modellen vises om kvelden. */
  isNight(): boolean;
  /** Bytter mellom dag og kveld i modellen. */
  setNight(n: boolean): void;
}

type Page = { kind: 'cover' } | { kind: 'innhold' } | { kind: 'kapittel'; ci: number } | { kind: 'slutt' };
const PAGES: Page[] = [{ kind: 'cover' }, { kind: 'innhold' }, ...NL_CHAPTERS.map((_, ci) => ({ kind: 'kapittel', ci }) as Page), { kind: 'slutt' }];

export function createNaringsliv(opts: Opts) {
  const root = document.createElement('div');
  root.className = 'nl hidden';
  root.innerHTML = `
    <section class="nl-page" aria-live="polite">
      <header class="nl-head">
        <button class="nl-brand" data-nl="cover" title="Til forsiden">${UKA_LOGO}<span>Næringsliv</span></button>
        <nav class="nl-tabs">
          ${NL_CHAPTERS.map((c, ci) => `<button data-ci="${ci}" title="${esc(c.title)}"><b>${c.nr}</b><span>${esc(c.title)}</span></button>`).join('')}
        </nav>
      </header>
      <div class="nl-body"></div>
      <footer class="nl-foot">
        <span class="nl-foot-logo">${UKA_LOGO}</span>
        <span class="nl-where"></span>
        <span class="nl-num"></span>
        <button data-nl="prev" aria-label="Forrige">‹</button>
        <button data-nl="next" aria-label="Neste">›</button>
      </footer>
      <button class="nl-resize" aria-label="Endre bredden på prospektet" title="Dra for å endre bredden (dobbeltklikk: standard, eller + og −)"></button>
    </section>
    <div class="nl-tools">
      <button data-nl="look" title="Bytt mellom dag og kveld"></button>
      <button data-nl="fs" title="Fullskjerm (F)">⛶</button>
      <button data-nl="exit" title="Avslutt (Esc)">Avslutt</button>
    </div>`;
  document.body.appendChild(root);
  const page = root.querySelector<HTMLElement>('.nl-page')!;
  const body = root.querySelector<HTMLElement>('.nl-body')!;
  const where = root.querySelector<HTMLElement>('.nl-where')!;
  const num = root.querySelector<HTMLElement>('.nl-num')!;
  // siden endrer bredde (kapittel ↔ sted): kameraet sentreres på nytt når overgangen er ferdig
  page.addEventListener('transitionend', (e) => {
    if (e.target === page && e.propertyName === 'width') window.dispatchEvent(new Event('resize'));
  });

  // ---------- bredden: prospektet kan gjøres bredere eller smalere (huskes i nettleseren) ----------
  // scale er bredden som andel av vinduet på de vanlige sidene; et åpent sted (kortet) er PROD_RATIO så bredt
  const PROD_RATIO = 0.68;
  const SCALE_KEY = 'nl-bredde';
  let scale: number | null = null;
  try {
    const v = Number(localStorage.getItem(SCALE_KEY));
    if (v >= 0.25 && v <= 0.95) scale = v;
  } catch {}
  function setScale(f: number | null, save = true) {
    scale = f === null ? null : Math.min(0.95, Math.max(0.25, f));
    if (scale === null) {
      root.style.removeProperty('--nl-w');
      root.style.removeProperty('--nl-wp');
    } else {
      root.style.setProperty('--nl-w', `${(scale * 100).toFixed(2)}vw`);
      root.style.setProperty('--nl-wp', `${(scale * PROD_RATIO * 100).toFixed(2)}vw`);
    }
    if (save)
      try {
        if (scale === null) localStorage.removeItem(SCALE_KEY);
        else localStorage.setItem(SCALE_KEY, scale.toFixed(3));
      } catch {}
  }
  setScale(scale, false);
  /** Bredden nå som andel av vinduet (regnet om til de vanlige sidene når et sted er åpent). */
  const curScale = () => page.offsetWidth / innerWidth / (page.dataset.kind === 'produkt' ? PROD_RATIO : 1);
  let resizeQueued = false;
  const recenter = () => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      window.dispatchEvent(new Event('resize'));
    });
  };
  const handle = root.querySelector<HTMLButtonElement>('.nl-resize')!;
  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    page.classList.add('resizing');
    const ratio = page.dataset.kind === 'produkt' ? PROD_RATIO : 1;
    const move = (ev: PointerEvent) => {
      setScale((ev.clientX - page.offsetLeft) / innerWidth / ratio, false);
      recenter();
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      page.classList.remove('resizing');
      setScale(scale);
      recenter();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
  handle.addEventListener('dblclick', () => {
    setScale(null);
    recenter();
  });
  const nudge = (d: number) => setScale((scale ?? curScale()) + d); // bredden animeres, og transitionend sentrerer kameraet

  let pi = 0; // siden i PAGES
  let prod: string | null = null; // stedet som er åpnet (kortet), ellers null
  let open = false;

  // ---------- sidene ----------
  const img = (f: string, alt = '') => `<img src="${synPhoto(f)}" alt="${esc(alt)}">`;

  function coverHtml() {
    return `
      <div class="nl-cover">
        <div class="nl-cover-logo">${UKA_LOGO}</div>
        <p class="nl-cover-title">Synlighet under UKA-27</p>
        <p class="nl-lead">Fra plakater til hele konseptlokaler. Vi gir bedriften deres muligheten til å bli sett, husket og opplevd under UKA-27.</p>
        <div class="nl-stats">
          <div><b>84 000</b><span>solgte billetter under UKA-25</span></div>
          <div><b>2 000</b><span>frivillige studenter</span></div>
          <div><b>3 uker</b><span>festival i oktober 2027</span></div>
        </div>
        <button class="nl-cta" data-nl="next">Bla i prospektet <span aria-hidden="true">→</span></button>
        <p class="nl-meta"><span>UKA-27</span><span>Oktober 2027</span><span>Trondheim</span></p>
      </div>`;
  }
  function innholdHtml() {
    return `
      <h2 class="nl-h">Sett deres preg på UKA</h2>
      <div class="nl-toc">
        ${NL_CHAPTERS.map(
          (c, ci) => `
          <button data-ci="${ci}">
            <span class="nl-circle">${img(c.photo)}<i class="nl-badge">${c.nr}</i></span>
            <b>${esc(c.title)}</b>
            <span class="nl-toc-lead">${esc(c.lead)}</span>
          </button>`,
        ).join('')}
      </div>`;
  }
  function ticket(d: SynDef, c: NlChapter) {
    const placed = nlPlaced(d, opts.hasVenue);
    return `
      <article class="nl-ticket" data-prod="${d.id}">
        <button data-prod-open="${d.id}">
          <span class="nl-ticket-img">${d.photos[0] ? img(d.photos[0]) : `<i>${c.nr}</i>`}</span>
          <span class="nl-ticket-txt">
            <b>${esc(d.name)}</b>
            <small>${esc(d.where)}</small>
            <span class="nl-ticket-loc${placed ? '' : ' off'}">${placed ? 'Vis i modellen →' : 'Les mer →'}</span>
          </span>
          <span class="nl-ticket-stub" aria-hidden="true">UKA-27</span>
        </button>
      </article>`;
  }
  function kapittelHtml(c: NlChapter) {
    const single = c.items.length === 1 ? c.items[0] : null;
    return `
      <button class="nl-back" data-nl="innhold">← Innhold</button>
      <h2 class="nl-h">${esc(c.lead)}</h2>
      <p class="nl-text">${esc(c.text)}</p>
      ${c.tags ? `<p class="nl-sub">Dagen kan fylles med</p><ul class="nl-tags">${c.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${
        single
          ? single.photos[0]
            ? `<button class="nl-hero" data-photos="${single.id}">${img(single.photos[0], single.name)}</button>`
            : ''
          : `<div class="nl-tickets">${c.items.map((d) => ticket(d, c)).join('')}</div>`
      }`;
  }
  function sluttHtml() {
    return `
      <div class="nl-cover">
        <div class="nl-cover-logo">${UKA_LOGO}</div>
        <h2 class="nl-h big">Vi gleder oss til å skape UKA-27 med dere!</h2>
        <p class="nl-lead">Ta kontakt, så finner vi sammen ut hvilken synlighet som passer for dere.</p>
        <div class="nl-actions">
          <a class="nl-cta" href="https://www.uka.no" target="_blank" rel="noopener">uka.no <span aria-hidden="true">→</span></a>
          <button class="nl-ghost" data-nl="innhold">Tilbake til innholdet</button>
        </div>
        <p class="nl-meta"><span>UKA-27</span><span>Oktober 2027</span><span>Trondheim</span></p>
      </div>`;
  }
  function produktHtml(d: SynDef, c: NlChapter) {
    const placed = nlPlaced(d, opts.hasVenue);
    const note = !placed ? 'Ikke merket i modellen ennå.' : d.exact === false ? 'Den nøyaktige plasseringen merkes i modellen senere.' : '';
    return `
      ${
        d.photos.length
          ? `<figure class="nl-fig">
              <button class="nl-photo" data-photos="${d.id}" title="Vis bildet stort"><img src="${synPhoto(d.photos[0])}" alt="${esc(d.name)}"></button>
              ${d.photos.length > 1 ? `<div class="nl-thumbs">${d.photos.map((p, k) => `<button data-thumb="${k}"${k ? '' : ' class="active"'}><img src="${synPhoto(p)}" alt=""></button>`).join('')}</div>` : ''}
            </figure>`
          : ''
      }
      <div class="nl-prod">
        <button class="nl-back" data-nl="back">← ${esc(c.title)}</button>
        <h2 class="nl-h">${esc(d.name)}</h2>
        <p class="nl-sub">${esc(d.where)}</p>
        <p class="nl-text">${esc(d.text)}</p>
        ${d.photoNote ? `<p class="nl-note">Bildet: ${esc(d.photoNote.charAt(0).toLowerCase() + d.photoNote.slice(1))}.</p>` : ''}
        ${note ? `<p class="nl-note">${note}</p>` : ''}
      </div>`;
  }

  /** Tegner siden og (når `move`) sier fra til modellen. */
  function render(move = true) {
    syncLook();
    const p = PAGES[pi];
    const prodItem = prod ? ALL.find((x) => x.syn.id === prod) : undefined;
    const ci = prodItem ? NL_CHAPTERS.indexOf(prodItem.chapter) : p.kind === 'kapittel' ? p.ci : -1;
    const scroll = body.scrollTop;
    page.dataset.kind = prodItem ? 'produkt' : p.kind;
    root.querySelectorAll<HTMLButtonElement>('.nl-tabs [data-ci]').forEach((b) => b.classList.toggle('active', Number(b.dataset.ci) === ci));
    if (prodItem) body.innerHTML = produktHtml(prodItem.syn, prodItem.chapter);
    else if (p.kind === 'cover') body.innerHTML = coverHtml();
    else if (p.kind === 'innhold') body.innerHTML = innholdHtml();
    else if (p.kind === 'kapittel') body.innerHTML = kapittelHtml(NL_CHAPTERS[p.ci]);
    else body.innerHTML = sluttHtml();
    where.textContent = prodItem ? prodItem.syn.name : p.kind === 'kapittel' ? NL_CHAPTERS[p.ci].title : 'Næringsliv UKA-27';
    num.textContent = `${pi + 1} / ${PAGES.length}`;
    wire(prodItem?.syn);
    if (move) {
      body.scrollTop = 0;
      page.classList.remove('turn');
      void page.offsetWidth;
      page.classList.add('turn');
      if (prodItem) opts.onView({ kind: 'produkt', syn: prodItem.syn, chapter: prodItem.chapter });
      else if (p.kind === 'kapittel') opts.onView({ kind: 'kapittel', chapter: NL_CHAPTERS[p.ci] });
      else opts.onView({ kind: p.kind });
      // forhåndslast bildene på neste side
      const n = PAGES[pi + 1];
      if (!prodItem && n?.kind === 'kapittel') for (const d of NL_CHAPTERS[n.ci].items) if (d.photos[0]) new Image().src = synPhoto(d.photos[0]);
    } else body.scrollTop = scroll;
  }

  function wire(d?: SynDef) {
    body.querySelectorAll<HTMLButtonElement>('[data-ci]').forEach((b) => (b.onclick = () => goPage(PAGES.findIndex((p) => p.kind === 'kapittel' && p.ci === Number(b.dataset.ci)))));
    body.querySelectorAll<HTMLButtonElement>('[data-prod-open]').forEach((b) => (b.onclick = () => openProd(b.dataset.prodOpen!)));
    body.querySelectorAll<HTMLElement>('.nl-ticket').forEach((el) => {
      const s = SYNLIGHET.find((x) => x.id === el.dataset.prod);
      el.onmouseenter = () => s && opts.onHover(s);
      el.onmouseleave = () => opts.onHover(null);
    });
    let cur = 0;
    body.querySelectorAll<HTMLButtonElement>('[data-photos]').forEach((b) => {
      const s = SYNLIGHET.find((x) => x.id === b.dataset.photos)!;
      b.onclick = () => openLightbox(s.photos, cur, s.name);
    });
    if (d)
      body.querySelectorAll<HTMLButtonElement>('[data-thumb]').forEach(
        (t) =>
          (t.onclick = () => {
            cur = Number(t.dataset.thumb);
            body.querySelector<HTMLImageElement>('.nl-photo img')!.src = synPhoto(d.photos[cur]);
            body.querySelectorAll('[data-thumb]').forEach((x) => x.classList.toggle('active', x === t));
          }),
      );
    body.querySelectorAll<HTMLButtonElement>('[data-nl]').forEach((b) => (b.onclick = () => act(b.dataset.nl!)));
  }

  function goPage(i: number) {
    if (i < 0 || i >= PAGES.length) return;
    opts.onHover(null);
    pi = i;
    prod = null;
    render();
  }
  function openProd(id: string) {
    const c = chapterOf(id);
    if (!c) return;
    opts.onHover(null);
    prod = id;
    pi = PAGES.findIndex((p) => p.kind === 'kapittel' && p.ci === NL_CHAPTERS.indexOf(c));
    render();
  }
  function step(dir: 1 | -1) {
    if (prod) {
      const k = ALL.findIndex((x) => x.syn.id === prod) + dir;
      if (k >= 0 && k < ALL.length) openProd(ALL[k].syn.id);
      else goPage(dir > 0 ? PAGES.length - 1 : 1);
    } else goPage(pi + dir);
  }
  const toggleFs = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };

  /** Knappen viser det man bytter til. */
  function syncLook() {
    const b = root.querySelector<HTMLButtonElement>('[data-nl="look"]');
    if (b) b.textContent = opts.isNight() ? '☀ Dag' : '☾ Kveld';
  }
  syncLook();

  function act(a: string) {
    if (a === 'next') step(1);
    else if (a === 'prev') step(-1);
    else if (a === 'cover') goPage(0);
    else if (a === 'innhold') goPage(1);
    else if (a === 'back') goPage(pi);
    else if (a === 'fs') toggleFs();
    else if (a === 'look') {
      opts.setNight(!opts.isNight());
      syncLook();
    }
    else if (a === 'exit') opts.onExit();
  }
  root.querySelectorAll<HTMLButtonElement>('.nl-head [data-nl], .nl-foot [data-nl], .nl-tools [data-nl]').forEach((b) => (b.onclick = () => act(b.dataset.nl!)));
  root.querySelectorAll<HTMLButtonElement>('.nl-tabs [data-ci]').forEach((b) => (b.onclick = () => goPage(PAGES.findIndex((p) => p.kind === 'kapittel' && p.ci === Number(b.dataset.ci)))));

  return {
    /** Åpner prospektet på forsiden. */
    open() {
      open = true;
      root.classList.remove('hidden');
      pi = 0;
      prod = null;
      render();
    },
    close() {
      open = false;
      root.classList.add('hidden');
      opts.onHover(null);
    },
    /** Tastene mens prospektet er åpent. Gir true når tasten er brukt. */
    key(e: KeyboardEvent): boolean {
      if (!open || lightboxOpen()) return false;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !(e.target as HTMLElement)?.closest?.('button'))) step(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') step(-1);
      else if (e.key === 'Home') goPage(0);
      else if (e.key === 'End') goPage(PAGES.length - 1);
      else if (e.key === 'f' || e.key === 'F') toggleFs();
      else if (e.key === '+' || e.key === '=') nudge(0.05);
      else if (e.key === '-' || e.key === '−') nudge(-0.05);
      else if (e.key === 'Escape') {
        if (document.fullscreenElement) return false; // nettleseren går ut av fullskjerm først
        if (prod) goPage(pi);
        else opts.onExit();
      } else return false;
      return true;
    },
  };
}
