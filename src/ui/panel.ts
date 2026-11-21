import type { Room, VisibilitySpot } from '../data/types';
import { COLORS, SPOT_LABEL } from '../data/palette';
import { openLightbox } from './lightbox';
import { SYNLIGHET, SYN_GROUP_COLOR, SYN_GROUP_LABEL, synPhoto, type SynDef, type SynGroup } from '../data/synlighet';

/*
 * Panelet: først velges stedet (Samfundet eller Dødens dal, to tydelige kort med hver sin farge), og
 * resten av panelet handler om det stedet:
 *  - Samfundet: utsiden eller inne i Storsalen, lokalene, kameravinkler, og snitt gjennom bygget under
 *    «Avansert».
 *  - Dødens dal: fakta om teltet, konserten (start/stopp med aftermovie, cinematic, pyro) og kameravinkler.
 * Felles nederst: dag/kveld. Panelet kan skjules (for presentasjon) og hentes fram med menyknappen.
 */

type Info =
  | { kind: 'room'; room: Room; floorName: string; spots: VisibilitySpot[] }
  | { kind: 'spot'; spot: VisibilitySpot; roomName?: string }
  | null;

export type Mode = 'ute' | 'storsalen' | 'planer';
export type PlaceId = 'samfundet' | 'dodensdal';

export interface VenueItem {
  id: string;
  name: string;
  group: string;
  color: number;
}

export interface VenueCard {
  name: string;
  kindLabel: string;
  where: string;
  blurb: string;
  color: number;
  modeled: boolean;
  canEnter: boolean;
  spots: VisibilitySpot[];
  capacity?: number;
  /** Lokalet ligger et annet sted enn Samfundet: knapp tilbake. */
  away?: boolean;
  /** Synlighetsstedene i lokalet (fra synlighet.ts), med bilde fra produktarket øverst i kortet. */
  syn: SynDef[];
}

interface UIOptions {
  venues: VenueItem[];
  onPlace(p: PlaceId): void;
  onVenue(id: string | null): void;
  /** «Ny visning»: startsiden med inngangene Opplev UKA, Næringsliv og Backstage. */
  onNyVisning(): void;
  /** Næringsliv: prospektet for bedrifter (ui/naringsliv.ts). */
  onNaringsliv(): void;
  /** Et synlighetssted er valgt i lista (eller kortet lukkes med null). */
  onSyn(id: string | null): void;
  onVenueHover(id: string | null): void;
  onVenueEnter(): void;
  onVenueBack(): void;
  onConcert(on: boolean): void;
  /** Kameravinkler i Dødens dal (indeks i `dalViews`). */
  dalViews: string[];
  onConcertView(i: number): void;
  /** Konsertmodus i Storsalen: start (true) eller stopp. */
  onSalConcert(on: boolean): void;
  /** Revyene som kan velges i Storsalen (scenen bygges som under den UKA). */
  revyer: { id: string; name: string; uka: string }[];
  /** Vis en revy, eller den vanlige salen (null). */
  onRevy(id: string | null): void;
  /** Mimrestund: stua på gulvet (true) eller vanlig sal. */
  onMimre(on: boolean): void;
  /** Snurr film (eller stopp den). */
  onMimrePlay(): void;
  /** Slå på lyden når nettleseren startet filmen uten. */
  onMimreSound(): void;
  /** Gå rundt i salen (eller slutt å gå). */
  onMimreWalk(): void;
  onMovieFile(f: File): void;
  /**
   * Pyroknappen trykkes ned (true) eller slippes (false). `mode` er bryteren ved siden av: annenhver (`alt`)
   * eller bølge, én og én fram og tilbake (`chase`).
   */
  onPyro(down: boolean, mode: 'alt' | 'chase'): void;
  onCinematic(): void;
  /** Omvisningen: fra Samfundet med drone inn i Dødens dal. */
  onTour(): void;
  /** Bla mellom klippene i cinematic: −1 forrige, +1 neste. */
  onCineStep(dir: number): void;
  stations: string[];
  onMode(m: Mode): void;
  onStation(i: number): void;
  cutFloors: { id: string; name: string }[];
  outStations: string[];
  onOutStation(i: number): void;
  onLook(night: boolean): void;
  onCut(frac: number): void;
  onCutFloor(id: string | null): void;
}

const HINT: Record<string, string> = {
  ute: 'Velg et lokale for å se det i bygget. Dra for å rotere, rull for å zoome.',
  storsalen: 'Du står inne i Storsalen. Dra for å se deg rundt, eller velg en kameravinkel.',
  dal: 'UKAs store konserttelt. Start konserten for å se teltet fullt, med lys, pyro og visuals.',
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Navneskilt i omvisningen: lite og enkelt stedsnavn nede i hjørnet, som i en dokumentar. */
const lower = (id: string, name: string) => `<div class="tour-lower${id === 'dal' ? ' dal' : ''}" data-lower="${id}">${esc(name)}</div>`;
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const fmt = (n: number) => n.toLocaleString('nb-NO');

const FS_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';

/** Fullskjerm for hele siden (med Safari-varianten). */
async function setFullscreen(on: boolean) {
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  const doc = document as Document & { webkitExitFullscreen?: () => void; webkitFullscreenElement?: Element };
  try {
    if (on && !(document.fullscreenElement || doc.webkitFullscreenElement)) {
      if (el.requestFullscreen) await el.requestFullscreen();
      else el.webkitRequestFullscreen?.();
    } else if (!on && (document.fullscreenElement || doc.webkitFullscreenElement)) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else doc.webkitExitFullscreen?.();
    }
  } catch {
    /* nektet av nettleseren (f.eks. ikke fra et klikk): omvisningen går uansett */
  }
}

/** Lista over synlighetsstedene, gruppert (samme stil som lokalvelgeren). */
function synList(groups: SynGroup[]) {
  return `<div class="venues syn">${groups
    .map((g) => {
      const items = SYNLIGHET.filter((d) => d.group === g);
      const head = groups.length > 1 ? `<p class="vgroup">${esc(SYN_GROUP_LABEL[g])}</p>` : '';
      return `${head}<div class="stations">${items
        .map((d) => `<button data-syn="${d.id}"${d.venue ? ` data-syn-venue="${d.venue}"` : ''}><i style="background:${hex(SYN_GROUP_COLOR[g])}"></i>${esc(d.name)}</button>`)
        .join('')}</div>`;
    })
    .join('')}</div>`;
}

/** Bildene øverst i et kort: stort bilde, små bilder under når det er flere, og bildetekst. */
function photoBlock(photos: string[], note?: string, label?: string) {
  if (!photos.length) return '';
  return `<figure class="syn-photo">
    <button class="syn-main" data-photo="0" title="Vis bildet stort"><img src="${synPhoto(photos[0])}" alt="${esc(label ?? '')}" loading="lazy"></button>
    ${photos.length > 1 ? `<div class="syn-thumbs">${photos.map((p, i) => `<button data-thumb="${i}"${i === 0 ? ' class="active"' : ''}><img src="${synPhoto(p)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
    ${note ? `<figcaption>${esc(note)}</figcaption>` : ''}
  </figure>`;
}

export function createUI(opts: UIOptions) {
  const side = document.createElement('aside');
  side.className = 'side';
  const groups = [...new Set(opts.venues.map((v) => v.group))];
  side.innerHTML = `
    <header class="brand">
      <div>
        <h1 class="brand-logo"><svg viewBox="0 0 2000 561" role="img" aria-label="UKA"><path d="M0 0H244V250A30 30 0 0 0 304 250V0H549V280A274.5 274.5 0 0 1 0 280Z"/><path d="M609 0H855V185L968 0H1229L1062 280L1229 561H968L855 376V561H609Z"/><path d="M1454 0H1805L2000 561H1724L1629 282L1535 561H1259Z"/></svg></h1>
        <p class="brand-tag">Det du har ventet på</p>
        <p class="muted">Lokaler og synlighet for næringslivet</p>
      </div>
      <button class="icon" data-collapse title="Skjul panelet" aria-label="Skjul panelet">‹</button>
    </header>
    <nav class="places" role="tablist">
      <button role="tab" data-place="samfundet">
        <b>Samfundet</b><span>Elgeseter gate · ${opts.venues.length} lokaler</span>
      </button>
      <button role="tab" data-place="dodensdal">
        <b>Dødens dal</b><span>Konserttelt · 6&nbsp;400 plasser</span>
      </button>
    </nav>
    <button class="ny-visning" data-ny-visning><b>✦ Ny visning</b><span>Opplev UKA · Næringsliv · Backstage</span></button>
    <button class="nl-open" data-naringsliv><b>Næringsliv</b><span>Prospektet: fem måter å bli synlig på under UKA</span></button>
    <div class="tour-row">
      <button class="tour-btn" data-tour><b><i>▶</i>Veien til Dødens dal</b></button>
      <button class="tour-fs-start" data-tour-fs title="Veien til Dødens dal i fullskjerm" aria-label="Veien til Dødens dal i fullskjerm">${FS_ICON}</button>
    </div>

    <section data-place-panel="samfundet">
      <div class="modes" role="tablist">
        <button role="tab" data-mode="ute">Utsiden</button>
        <button role="tab" data-mode="storsalen">Inne i Storsalen</button>
      </div>
      <p class="hint" data-hint></p>
      <div data-for="ute">
        <h2>Synlighet</h2>
        ${synList(['lokale', 'vegg', 'plakat', 'annet'])}
        <h2>Lokaler</h2>
        <div class="venues">${groups
          .map(
            (g) =>
              `<p class="vgroup">${esc(g)}</p><div class="stations">${opts.venues
                .filter((v) => v.group === g)
                .map((v) => `<button data-venue="${v.id}"><i style="background:${hex(v.color)}"></i>${esc(v.name)}</button>`)
                .join('')}</div>`,
          )
          .join('')}</div>
        <h2>Kamera</h2>
        <div class="stations">${opts.outStations.map((s, i) => `<button data-out="${i}">${esc(s)}</button>`).join('')}</div>
        <details class="adv">
          <summary>Avansert: snitt gjennom bygget</summary>
          <input type="range" id="cut" min="0" max="1000" value="0" aria-label="Snitt ovenfra" />
          <p class="muted" id="cutLabel">Lukket</p>
          <div class="cutfloors"><button data-cut="">Lukk</button>${opts.cutFloors.map((f) => `<button data-cut="${f.id}">${esc(f.name.replace('Plan ', ''))}</button>`).join('')}</div>
        </details>
      </div>
      <div data-for="storsalen">
        <h2>UKErevyen</h2>
        <p class="muted revy-hint">Velg en revy for å se scenen slik den var bygd den UKA.</p>
        <div class="stations revyer">
          <button data-revy="" class="active">Vanlig sal</button>
          ${opts.revyer.map((r) => `<button data-revy="${esc(r.id)}">${esc(r.name)} <small>${esc(r.uka)}</small></button>`).join('')}
        </div>
        <div class="mimre">
          <button class="mimre-btn" data-mimre><span aria-hidden="true">🛋️</span> Mimrestund</button>
          <p class="muted mimre-hint">Sofa, stålampe og popkorn midt i salen. Snurr filmen og se traileren fra revyen.</p>
          <div class="row mimre-play">
            <button data-mimre-play>▶ Snurr film</button>
            <button data-mimre-sound class="mimre-sound">🔊 Slå på lyden</button>
          </div>
          <div class="row"><button data-mimre-walk title="Gå rundt i salen og opp på galleriet">🚶 Gå rundt</button></div>
          <p class="muted mimre-walk-hint"><span class="hint-keys">W A S D eller piltastene for å gå, Shift for å gå fort. Dra for å se deg rundt, Esc for å stoppe.</span><span class="hint-touch">Styrespaken nede til venstre for å gå, dra for å se deg rundt.</span> Galleriet nås via trappene i midtgangene.</p>
        </div>
        <h2>Konsert</h2>
        <button class="big" data-sal-concert>▶ Start konsert</button>
        <div class="row sal-on-only">
          <button data-cine title="Kameraet klipper mellom vinkler i takt med musikken">Cinematic</button>
        </div>
        <div class="row cine-only sal-on-only">
          <button data-cstep="-1" title="Forrige klipp">◀ Forrige</button>
          <button data-cstep="1" title="Neste klipp">Neste ▶</button>
        </div>
        <h2>Kamera</h2>
        <div class="stations">${opts.stations.map((s, i) => `<button data-station="${i}">${esc(s)}</button>`).join('')}</div>
        <h2>Synlighetsflater</h2>
        <ul class="legend">${Object.entries(SPOT_LABEL)
          .map(([k, v]) => `<li><i style="background:${hex(COLORS.spot[k as VisibilitySpot['type']])}"></i>${v}</li>`)
          .join('')}</ul>
      </div>
    </section>

    <section data-place-panel="dodensdal">
      <p class="hint">${HINT.dal}</p>
      <div class="facts">
        <div><b>6&nbsp;400</b><span>publikum</span></div>
        <div><b>80 × 40</b><span>meter</span></div>
        <div><b>3</b><span>LED-skjermer</span></div>
      </div>
      <h2>Konsert</h2>
      <button class="big" data-concert>▶ Start konsert</button>
      <div class="row">
        <button data-cine class="on-only" title="Kameraet klipper mellom vinkler i takt med musikken">Cinematic</button>
        <button data-pyro class="on-only pyro" title="Trykk for å fyre alle. Hold inne for å fyre annenhver."><i class="pyro-led" aria-hidden="true"></i><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8.6 1c.3 2.2-.6 3.4-1.6 4.6C6 6.8 5 8 5 9.9 5 12.2 6.3 14 8 14s3-1.6 3-3.6c0-1.1-.4-2-1-2.8.1 1.1-.3 1.9-1 2.2.4-2.6-.3-5.6-.4-8.8Z"/></svg>Pyro</button>
        <button data-pyro-mode class="on-only pyro-mode" aria-pressed="false" title="Bølge: hvert trykk på pyroknappen fyrer den neste i rekka, og holder man inne, går bølgen bortover og tilbake"><i class="pyro-led" aria-hidden="true"></i>Bølge</button>
      </div>
      <div class="row cine-only">
        <button data-cstep="-1" title="Forrige klipp">◀ Forrige</button>
        <button data-cstep="1" title="Neste klipp">Neste ▶</button>
      </div>
      <h2>Synlighet</h2>
      ${synList(['dal'])}
      <h2>Kamera</h2>
      <div class="stations">${opts.dalViews.map((s, i) => `<button data-cview="${i}">${esc(s)}</button>`).join('')}</div>
    </section>

    <footer>
      <h2>Lys</h2>
      <div class="modes look"><button data-look="day" aria-selected="true">Dag</button><button data-look="night">Kveld</button></div>
      <details class="credits">
        <summary>Kilder for kartet</summary>
        <p>Omgivelser: Digital 3D-bymodell Trondheim © Trondheim kommune (NLOD), via NTNU PyGemini.</p>
        <p>Nidarosdomen, bruer, grøntområder og vann: © OpenStreetMap-bidragsytere (ODbL).</p>
        <p>Terreng: © Kartverket (CC BY 4.0).</p>
      </details>
    </footer>
    <input type="file" accept="video/*" hidden>
  `;
  document.body.appendChild(side);

  // skjul / vis panelet
  const pill = document.createElement('button');
  pill.className = 'menu-pill hidden';
  pill.innerHTML = '☰ Meny';
  document.body.appendChild(pill);
  // på mobil sentrerer main.ts kameraet over bunnarket; si fra når det skjules eller vises
  const relayout = () => window.dispatchEvent(new Event('resize'));
  const collapse = (on: boolean) => {
    side.classList.toggle('collapsed', on);
    pill.classList.toggle('hidden', !on);
    relayout();
  };
  side.querySelector<HTMLButtonElement>('[data-collapse]')!.onclick = () => collapse(true);
  pill.onclick = () => collapse(false);

  side.querySelectorAll<HTMLButtonElement>('[data-place]').forEach((b) => (b.onclick = () => opts.onPlace(b.dataset.place as PlaceId)));
  const modeButtons = [...side.querySelectorAll<HTMLButtonElement>('[data-mode]')];
  modeButtons.forEach((b) => (b.onclick = () => opts.onMode(b.dataset.mode as Mode)));
  side.querySelectorAll<HTMLButtonElement>('[data-station]').forEach((b) => (b.onclick = () => opts.onStation(Number(b.dataset.station))));
  side.querySelectorAll<HTMLButtonElement>('[data-out]').forEach((b) => (b.onclick = () => opts.onOutStation(Number(b.dataset.out))));
  side.querySelectorAll<HTMLButtonElement>('[data-look]').forEach((b) => (b.onclick = () => opts.onLook(b.dataset.look === 'night')));
  side.querySelectorAll<HTMLButtonElement>('[data-venue]').forEach((b) => {
    b.onclick = () => opts.onVenue(b.classList.contains('active') ? null : b.dataset.venue!);
    b.onpointerenter = () => opts.onVenueHover(b.dataset.venue!);
    b.onpointerleave = () => opts.onVenueHover(null);
  });
  side.querySelector<HTMLButtonElement>('[data-ny-visning]')!.onclick = () => opts.onNyVisning();
  side.querySelector<HTMLButtonElement>('[data-naringsliv]')!.onclick = () => opts.onNaringsliv();
  side.querySelectorAll<HTMLButtonElement>('[data-syn]').forEach((b) => {
    b.onclick = () => opts.onSyn(b.classList.contains('active') ? null : b.dataset.syn!);
    const v = b.dataset.synVenue;
    if (v) {
      b.onpointerenter = () => opts.onVenueHover(v);
      b.onpointerleave = () => opts.onVenueHover(null);
    }
  });
  const setSynActive = (id: string | null) => side.querySelectorAll<HTMLButtonElement>('[data-syn]').forEach((b) => b.classList.toggle('active', b.dataset.syn === id));

  /** Kobler bildene i kortet: små bilder bytter det store, det store åpnes over hele skjermen. */
  const wirePhotos = (photos: string[], title: string) => {
    let cur = 0;
    const main = info.querySelector<HTMLImageElement>('.syn-main img');
    info.querySelector<HTMLButtonElement>('.syn-main')?.addEventListener('click', () => openLightbox(photos, cur, title));
    info.querySelectorAll<HTMLButtonElement>('[data-thumb]').forEach((t) =>
      t.addEventListener('click', () => {
        cur = Number(t.dataset.thumb);
        main!.src = synPhoto(photos[cur]);
        info.querySelectorAll('[data-thumb]').forEach((x) => x.classList.toggle('active', x === t));
      }),
    );
  };

  const cut = side.querySelector<HTMLInputElement>('#cut')!;
  cut.oninput = () => opts.onCut(Number(cut.value) / 1000);
  side.querySelectorAll<HTMLButtonElement>('[data-cut]').forEach((b) => (b.onclick = () => opts.onCutFloor(b.dataset.cut || null)));

  // konserten i Storsalen
  let salConcertOn = false;
  const salConcertBtn = side.querySelector<HTMLButtonElement>('[data-sal-concert]')!;
  salConcertBtn.onclick = () => opts.onSalConcert(!salConcertOn);
  // revyene
  side.querySelectorAll<HTMLButtonElement>('[data-revy]').forEach((b) => (b.onclick = () => opts.onRevy(b.dataset.revy || null)));
  // mimrestunden
  let mimreOn = false;
  const mimreBtn = side.querySelector<HTMLButtonElement>('[data-mimre]')!;
  const mimrePlayBtn = side.querySelector<HTMLButtonElement>('[data-mimre-play]')!;
  mimreBtn.onclick = () => opts.onMimre(!mimreOn);
  mimrePlayBtn.onclick = () => opts.onMimrePlay();
  side.querySelector<HTMLButtonElement>('[data-mimre-sound]')!.onclick = () => opts.onMimreSound();
  const mimreWalkBtn = side.querySelector<HTMLButtonElement>('[data-mimre-walk]')!;
  mimreWalkBtn.onclick = () => opts.onMimreWalk();

  // konserten i Dødens dal
  let concertOn = false;
  side.querySelector<HTMLButtonElement>('[data-concert]')!.onclick = () => opts.onConcert(!concertOn);
  side.querySelectorAll<HTMLButtonElement>('[data-cview]').forEach((b) => (b.onclick = () => opts.onConcertView(Number(b.dataset.cview))));
  {
    const b = side.querySelector<HTMLButtonElement>('[data-pyro]')!;
    const m = side.querySelector<HTMLButtonElement>('[data-pyro-mode]')!;
    let mode: 'alt' | 'chase' = 'alt';
    m.onclick = () => {
      mode = mode === 'alt' ? 'chase' : 'alt';
      m.setAttribute('aria-pressed', String(mode === 'chase'));
      b.title = mode === 'chase' ? 'Trykk for å fyre den neste i rekka. Hold inne for å fyre én og én bortover og tilbake.' : 'Trykk for å fyre alle. Hold inne for å fyre annenhver.';
    };
    b.onpointerdown = (e) => {
      b.setPointerCapture(e.pointerId);
      b.classList.add('active');
      opts.onPyro(true, mode);
    };
    const up = () => {
      b.classList.remove('active');
      opts.onPyro(false, mode);
    };
    b.onpointerup = up;
    b.onpointercancel = up;
  }
  side.querySelectorAll<HTMLButtonElement>('[data-cine]').forEach((b) => (b.onclick = () => opts.onCinematic()));
  side.querySelector<HTMLButtonElement>('[data-tour]')!.onclick = () => opts.onTour();
  // fullskjerm: starter omvisningen i fullskjerm (hele siden, så overlegget og panelet følger med)
  side.querySelector<HTMLButtonElement>('[data-tour-fs]')!.onclick = () => {
    void setFullscreen(true);
    if (!document.body.classList.contains('touring')) opts.onTour();
  };
  // omvisningen: svart åpning, UKA-logoen og navneskilt nederst (over kinoformatet). Logoen er tegnet etter
  // logofila (2000 × 561 piksler, samme mål som UKA-skiltet i Dødens dal): bokstavene slår inn én etter én,
  // et lysglimt går over dem, og når logoen forsvinner flyr kameraet «gjennom» den.
  const tourEl = document.createElement('div');
  tourEl.className = 'tour hidden';
  tourEl.innerHTML = `
    <div class="tour-black"></div>
    <div class="tour-logo">
      <svg viewBox="-40 -40 2080 641" aria-label="UKA">
        <defs>
          <clipPath id="uka-clip">
            <path d="M0 0H244V250A30 30 0 0 0 304 250V0H549V280A274.5 274.5 0 0 1 0 280Z"/>
            <path d="M609 0H855V185L968 0H1229L1062 280L1229 561H968L855 376V561H609Z"/>
            <path d="M1454 0H1805L2000 561H1724L1629 282L1535 561H1259Z"/>
          </clipPath>
          <linearGradient id="uka-shine" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stop-color="#fff" stop-opacity="0"/>
            <stop offset="0.5" stop-color="#fff" stop-opacity="0.85"/>
            <stop offset="1" stop-color="#fff" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <g class="uka-letters">
          <path class="l" d="M0 0H244V250A30 30 0 0 0 304 250V0H549V280A274.5 274.5 0 0 1 0 280Z"/>
          <path class="l" d="M609 0H855V185L968 0H1229L1062 280L1229 561H968L855 376V561H609Z"/>
          <path class="l" d="M1454 0H1805L2000 561H1724L1629 282L1535 561H1259Z"/>
        </g>
        <g clip-path="url(#uka-clip)"><rect class="uka-shine" x="-700" y="-40" width="520" height="641" fill="url(#uka-shine)" transform="skewX(-18)"/></g>
      </svg>
      <p>UKA-27 · Trondheim</p>
    </div>
    ${lower('trafon', 'Trafon')}
    ${lower('samfundet', 'Samfundet')}
    ${lower('dal', 'Dødens dal')}
    <button class="tour-fs" data-fs>${FS_ICON}<span>Fullskjerm</span></button>
    <p class="tour-skip">${matchMedia('(pointer: coarse)').matches ? 'Trykk på skjermen for å ta over kameraet' : 'Klikk eller trykk Esc for å ta over kameraet'}</p>`;
  document.body.appendChild(tourEl);
  const tourBlack = tourEl.querySelector<HTMLElement>('.tour-black')!;
  const tourBlocks = tourEl.querySelectorAll<HTMLElement>('.tour-lower');
  const fsBtn = tourEl.querySelector<HTMLButtonElement>('[data-fs]')!;
  fsBtn.onclick = (e) => {
    e.stopPropagation(); // ikke ta over kameraet
    void setFullscreen(!document.fullscreenElement);
  };
  const syncFs = () => {
    const on = !!document.fullscreenElement;
    fsBtn.querySelector('span')!.textContent = on ? 'Avslutt fullskjerm' : 'Fullskjerm';
    fsBtn.classList.toggle('on', on);
  };
  document.addEventListener('fullscreenchange', syncFs);
  let tourBlackNow = -1;
  side.querySelectorAll<HTMLButtonElement>('[data-cstep]').forEach((b) => (b.onclick = () => opts.onCineStep(Number(b.dataset.cstep))));
  // cinematic: kinoformat (svarte striper oppe og nede) og «LIVE»-merking i helikopterklippene
  const cineFrame = document.createElement('div');
  cineFrame.className = 'cine-frame hidden';
  cineFrame.innerHTML = '<div class="bar top"></div><div class="bar bottom"></div><div class="heli-hud"><span class="rec">●</span> LIVE · DØDENS DAL<span class="tc"></span></div>';
  document.body.appendChild(cineFrame);
  const tc = cineFrame.querySelector<HTMLElement>('.tc')!;
  // liten timer nede i hjørnet: hvor langt aftermovien har spilt (til referanse)
  const vtime = document.createElement('div');
  vtime.className = 'video-time hidden';
  document.body.appendChild(vtime);
  let vtimeNow = '';
  // credit for aftermovien: tittel og hvem som har laget den
  const credit = document.createElement('div');
  credit.className = 'movie-credit';
  credit.innerHTML = '<b>ARIF × STIG BRENNER</b><span>UKA · Dødens Dal</span><small>Video av Blindt</small>';
  document.body.appendChild(credit);
  let creditOn = false;
  // nummeret og navnet på kameravinkelen i cinematic (så det er lett å si hvilke som skal bort)
  const shotTag = document.createElement('div');
  shotTag.className = 'shot-tag hidden';
  document.body.appendChild(shotTag);
  let shotNow = '';
  const movieInput = side.querySelector<HTMLInputElement>('input[type=file]')!;
  movieInput.addEventListener('change', () => {
    const f = movieInput.files?.[0];
    if (f) opts.onMovieFile(f);
    movieInput.value = '';
  });
  // en videofil kan også dras inn i vinduet
  window.addEventListener('dragover', (e) => {
    if ([...(e.dataTransfer?.items ?? [])].some((i) => i.type.startsWith('video/'))) e.preventDefault();
  });
  window.addEventListener('drop', (e) => {
    const f = [...(e.dataTransfer?.files ?? [])].find((x) => x.type.startsWith('video/'));
    if (!f) return;
    e.preventDefault();
    opts.onMovieFile(f);
  });

  const info = document.createElement('section');
  info.className = 'info hidden';
  document.body.appendChild(info);

  let mode: Mode = 'ute';
  let placeNow: PlaceId = 'samfundet';
  const refresh = () => {
    side.classList.toggle('dal', placeNow === 'dodensdal');
    side.querySelectorAll<HTMLButtonElement>('[data-place]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.place === placeNow)));
    side.querySelectorAll<HTMLElement>('[data-place-panel]').forEach((s) => (s.hidden = s.dataset.placePanel !== placeNow));
    modeButtons.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === mode)));
    side.querySelectorAll<HTMLElement>('[data-for]').forEach((s) => (s.hidden = s.dataset.for !== mode));
    side.querySelector('[data-hint]')!.textContent = HINT[mode] ?? '';
  };
  refresh();

  return {
    setMode(m: Mode) {
      mode = m;
      refresh();
    },
    /** Hvilket sted som vises (panelet bytter innhold og farge). */
    setPlace(p: PlaceId) {
      placeNow = p;
      refresh();
    },
    setCut(frac: number, text: string) {
      cut.value = String(Math.round(frac * 1000));
      side.querySelector('#cutLabel')!.textContent = text;
    },
    setOutStation(i: number | null) {
      side.querySelectorAll<HTMLButtonElement>('[data-out]').forEach((b) => b.classList.toggle('active', Number(b.dataset.out) === i));
    },
    setLook(night: boolean) {
      side.querySelectorAll<HTMLButtonElement>('[data-look]').forEach((b) => b.setAttribute('aria-selected', String((b.dataset.look === 'night') === night)));
    },
    /** Revyen som står i salen (null = vanlig sal). */
    setRevy(id: string | null) {
      side.querySelectorAll<HTMLButtonElement>('[data-revy]').forEach((b) => b.classList.toggle('active', (b.dataset.revy || null) === id));
    },
    /** Mimrestunden: knappen vises når revyen har en film; spilleknappen når stua står. */
    setMimre(s: { available: boolean; on: boolean; playing: boolean; sound: boolean; leaving: boolean; walking: boolean }) {
      mimreOn = s.on;
      side.classList.toggle('mimre-avail', s.available);
      side.classList.toggle('mimre-on', s.on);
      side.classList.toggle('mimre-leaving', s.leaving);
      side.classList.toggle('mimre-walking', s.walking);
      mimreWalkBtn.textContent = s.walking ? '■ Slutt å gå' : '🚶 Gå rundt';
      mimreWalkBtn.classList.toggle('active', s.walking);
      side.classList.toggle('mimre-sound-on', s.sound);
      mimreBtn.classList.toggle('active', s.on);
      mimreBtn.innerHTML = `<span aria-hidden="true">🛋️</span> ${s.leaving ? 'Lyset kommer på …' : s.on ? 'Reis deg fra sofaen' : 'Mimrestund'}`;
      mimrePlayBtn.textContent = s.playing ? '■ Stopp filmen' : '▶ Snurr film';
      mimrePlayBtn.classList.toggle('active', s.playing);
    },
    /** Konserten i Storsalen (knappen i Storsal-panelet). */
    setSalConcert(on: boolean) {
      salConcertOn = on;
      side.classList.toggle('sal-concert-on', on);
      salConcertBtn.textContent = on ? '■ Stopp konsert' : '▶ Start konsert';
    },
    /** Konsertens tilstand (knappene i Dødens dal-panelet). */
    setConcert(_visible: boolean, on: boolean) {
      concertOn = on;
      side.classList.toggle('concert-on', on);
      side.querySelector('[data-concert]')!.textContent = on ? '■ Stopp konsert' : '▶ Start konsert';
    },
    /** Kinoformat og helikopter-merking mens cinematic går. */
    setCineFrame(on: boolean, heli: boolean, t = 0) {
      cineFrame.classList.toggle('hidden', !on);
      cineFrame.classList.toggle('heli', heli);
      if (heli) {
        const sec = Math.floor(t);
        tc.textContent = `  ${String(Math.floor(sec / 3600) % 24).padStart(2, '0')}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
      }
    },
    /** Kameravinkelen i cinematic («12 · kran mot scenen»), eller null for å skjule den. */
    setShot(text: string | null) {
      shotTag.classList.toggle('hidden', text === null);
      if (text !== null && text !== shotNow) shotTag.textContent = shotNow = text;
    },
    /** Timeren for videoen (sekunder), eller null for å skjule den. */
    setVideoTime(t: number | null) {
      vtime.classList.toggle('hidden', t === null);
      if (t === null) return;
      const s = `${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(1).padStart(4, '0')}`;
      if (s !== vtimeNow) vtime.textContent = vtimeNow = s;
    },
    /** Skjuler panelet (bak «Meny»-knappen) eller viser det igjen. */
    collapse,
    /** Omvisningen pågår: panelet skjules og overlegget vises. */
    setTour(on: boolean) {
      tourEl.classList.toggle('hidden', !on);
      if (document.body.classList.contains('touring') !== on) {
        document.body.classList.toggle('touring', on);
        relayout();
      }
      if (!on) {
        tourEl.classList.remove('show-logo');
        tourBlocks.forEach((el) => el.classList.remove('on'));
      }
    },
    setTourFrame(f: { black: number; logo: boolean; lower: string | null }) {
      const b = Math.round(f.black * 100) / 100;
      if (b !== tourBlackNow) tourBlack.style.opacity = String((tourBlackNow = b));
      tourEl.classList.toggle('show-logo', f.logo);
      tourBlocks.forEach((el) => el.classList.toggle('on', el.dataset.lower === f.lower));
    },
    /** Cinematic-knappens tilstand. */
    setCinematic(on: boolean) {
      side.classList.toggle('cine-on', on);
      side.querySelectorAll('[data-cine]').forEach((b) => {
        b.classList.toggle('active', on);
        b.textContent = on ? 'Cinematic ●' : 'Cinematic';
      });
    },
    /** Credit for aftermovien nede til høyre (tones inn og ut). */
    setCredit(on: boolean) {
      if (on !== creditOn) credit.classList.toggle('on', (creditOn = on));
    },
    /** Kameravinkelen som er valgt i Dødens dal (eller null). */
    setDalView(i: number | null) {
      side.querySelectorAll<HTMLButtonElement>('[data-cview]').forEach((b) => b.classList.toggle('active', Number(b.dataset.cview) === i));
    },
    /** Åpner filvelgeren for videoen. */
    pickMovie() {
      movieInput.click();
    },
    setVenue(id: string | null) {
      side.querySelectorAll<HTMLButtonElement>('[data-venue]').forEach((b) => b.classList.toggle('active', b.dataset.venue === id));
    },
    /** Kort for et valgt lokale (eller null for å skjule). */
    showVenue(v: VenueCard | null) {
      setSynActive(null);
      if (!v) {
        info.classList.add('hidden');
        return;
      }
      info.classList.remove('hidden');
      // bildet fra produktarket: helst et bilde av selve lokalet (konseptlokalet), ellers det første som finnes
      const own = v.syn.find((d) => d.group === 'lokale' && d.exact !== false && d.photos.length);
      const photos = own?.photos ?? [];
      info.innerHTML = `
        ${photoBlock(photos, own?.photoNote, v.name)}
        <p class="muted"><i class="dot" style="background:${hex(v.color)}"></i>${esc(v.kindLabel)} · ${esc(v.where)}</p>
        <h2>${esc(v.name)}</h2>
        <p>${esc(v.blurb)}</p>
        ${v.capacity ? `<p>Kapasitet: <b>${fmt(v.capacity)}</b></p>` : ''}
        ${v.modeled ? '' : '<p class="muted">Innredningen kommer. Foreløpig vises bare hvor lokalet ligger.</p>'}
        ${v.syn.length ? `<h3>Synlighet her</h3><div class="syn-chips">${v.syn.map((d) => `<button data-chip="${d.id}"><i style="background:${hex(SYN_GROUP_COLOR[d.group])}"></i>${esc(d.name)}</button>`).join('')}</div>` : ''}
        <div class="card-actions">${v.canEnter ? '<button class="primary" data-act="enter">Gå inn</button>' : ''}${v.away ? '<button data-act="back">Til Samfundet</button>' : ''}<button data-act="close">Lukk</button></div>`;
      info.querySelector<HTMLButtonElement>('[data-act="back"]')?.addEventListener('click', () => opts.onVenueBack());
      info.querySelector<HTMLButtonElement>('[data-act="enter"]')?.addEventListener('click', () => opts.onVenueEnter());
      info.querySelector<HTMLButtonElement>('[data-act="close"]')!.addEventListener('click', () => opts.onVenue(null));
      info.querySelectorAll<HTMLButtonElement>('[data-chip]').forEach((b) => b.addEventListener('click', () => opts.onSyn(b.dataset.chip!)));
      wirePhotos(photos, v.name);
    },
    /**
     * Kort for et synlighetssted: bilde fra produktarket, tekst og hvor det er. `venueName` er lokalet som vises
     * i modellen (knapp for å se kortet for lokalet); `placed` sier om modellen viser stedet (lokalet eller
     * kameravinkelen i Dødens dal).
     */
    showSyn(d: SynDef | null, o: { venueName?: string; placed: boolean } = { placed: false }) {
      setSynActive(d?.id ?? null);
      if (!d) {
        info.classList.add('hidden');
        return;
      }
      info.classList.remove('hidden');
      const note = !o.placed ? 'Ikke merket i modellen ennå.' : d.exact === false ? 'Den nøyaktige plasseringen merkes i modellen senere.' : '';
      info.innerHTML = `
        ${photoBlock(d.photos, d.photoNote, d.name)}
        <p class="muted"><i class="dot" style="background:${hex(SYN_GROUP_COLOR[d.group])}"></i>${esc(SYN_GROUP_LABEL[d.group])} · ${esc(d.where)}</p>
        <h2>${esc(d.name)}</h2>
        <p>${esc(d.text)}</p>
        ${note ? `<p class="muted syn-note">${note}</p>` : ''}
        <div class="card-actions">${o.venueName ? `<button data-act="venue">Om ${esc(o.venueName)}</button>` : ''}<button data-act="close">Lukk</button></div>`;
      info.querySelector<HTMLButtonElement>('[data-act="venue"]')?.addEventListener('click', () => opts.onVenue(d.venue!));
      info.querySelector<HTMLButtonElement>('[data-act="close"]')!.addEventListener('click', () => opts.onSyn(null));
      wirePhotos(d.photos, d.name);
    },
    setStation(i: number | null) {
      side.querySelectorAll<HTMLButtonElement>('[data-station]').forEach((b) => b.classList.toggle('active', Number(b.dataset.station) === i));
    },
    showInfo(data: Info) {
      if (!data) {
        info.classList.add('hidden');
        return;
      }
      info.classList.remove('hidden');
      if (data.kind === 'room') {
        const { room, floorName, spots } = data;
        info.innerHTML = `
          <p class="muted">${esc(floorName)}</p>
          <h2>${esc(room.name)}</h2>
          ${room.capacity ? `<p>Kapasitet: <b>${fmt(room.capacity)}</b></p>` : ''}
          ${room.description ? `<p>${esc(room.description)}</p>` : ''}
          ${
            spots.length
              ? `<h3>Synlighet her</h3><ul>${spots.map((s) => `<li>${esc(s.name)} <span class="tag">${SPOT_LABEL[s.type]}</span></li>`).join('')}</ul>`
              : '<p class="muted">Ingen registrerte synlighetsflater.</p>'
          }`;
      } else {
        const { spot, roomName } = data;
        info.innerHTML = `
          <p class="muted">${SPOT_LABEL[spot.type]}${roomName ? ` · ${esc(roomName)}` : ''}</p>
          <h2>${esc(spot.name)}</h2>
          ${spot.mount ? `<p>Størrelse: <b>${String(spot.mount.width).replace('.', ',')} × ${String(spot.mount.height).replace('.', ',')} m</b></p>` : ''}
          ${spot.description ? `<p>${esc(spot.description)}</p>` : ''}
          ${spot.reach ? `<p>Estimert eksponering: <b>${fmt(spot.reach)}</b> gjester</p>` : ''}
          ${spot.priceTier ? `<p>Prisklasse: <b>${spot.priceTier}</b></p>` : ''}`;
      }
    },
  };
}
