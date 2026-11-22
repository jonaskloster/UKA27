import { HISTORIE, HIST_MUSIKK, histMood, histPhoto, type HistStop } from '../data/historie';
import { createHistorieMusikk } from './historieMusikk';
import { openLightbox } from './lightbox';

/*
 * Historien til UKA (Opplev UKA): et kort til høyre med bilde, årstall og tekst, og tidslinja nederst.
 * Modellen viser hvert stopp (main.ts: histScene). Bla med piltastene (styres fra visning.ts) eller knappene,
 * eller klikk på et årstall. Siste stopp har kildelista med kreditering for alle bildene og musikken.
 * Bakgrunnsmusikken skifter stemning underveis (historieMusikk.ts) og kan slås av med knappen i toppfeltet.
 */

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function createHistorie(opts: {
  onStop(stop: HistStop): void;
  onClose(): void;
  /** Hvor langt låta i UKA 100-stoppet har kommet (s), så bakgrunnen kan fortsette derfra. */
  sceneMusicTime?(): number | null;
}) {
  const el = document.createElement('div');
  el.className = 'hist hidden';
  el.innerHTML = `
    <header class="hist-top">
      <p class="hist-brand">Historien til UKA</p>
      <span class="hist-knapper">
        <button class="hist-close hist-lyd" data-h="lyd"></button>
        <button class="hist-close" data-h="close">✕ Lukk</button>
      </span>
    </header>
    <article class="hist-card"></article>
    <nav class="hist-line" aria-label="Tidslinje">
      <button class="hist-arrow" data-h="prev" aria-label="Forrige">‹</button>
      <ol>${HISTORIE.map((s, i) => `<li><button data-i="${i}"><i></i><span>${esc(s.year)}</span></button></li>`).join('')}</ol>
      <button class="hist-arrow" data-h="next" aria-label="Neste">›</button>
    </nav>`;
  document.body.appendChild(el);
  const card = el.querySelector<HTMLElement>('.hist-card')!;
  const years = [...el.querySelectorAll<HTMLButtonElement>('[data-i]')];
  let idx = 0;
  let sub = false; // på stoppets andre scene (HistStop.then)
  const musikk = createHistorieMusikk();
  const lydKnapp = el.querySelector<HTMLButtonElement>('.hist-lyd')!;
  const visLyd = () => {
    lydKnapp.textContent = musikk.paa ? '♪ Musikk på' : '♪ Musikk av';
    lydKnapp.setAttribute('aria-pressed', String(musikk.paa));
    lydKnapp.classList.toggle('av', !musikk.paa);
  };
  visLyd();

  const sources = () => {
    const seen = new Set<string>();
    const rows = HISTORIE.flatMap((s) => s.photos)
      .filter((p) => p.source && !seen.has(p.file) && seen.add(p.file))
      .map((p) => `<li><a href="${p.source}" target="_blank" rel="noopener">${esc(p.caption)}</a><br><small>${esc(p.credit ?? '')}</small></li>`)
      .join('');
    return `<details class="hist-sources"><summary>Bilde- og musikkilder, lisenser</summary><ul>${rows}</ul><p>Bilder merket «Foto: UKA» er fra UKAs produktark for UKA-27.</p>
      <p class="hist-sources-h">Musikk</p><ul>${HIST_MUSIKK.map((t) => `<li><a href="${t.source}" target="_blank" rel="noopener">«${esc(t.title)}»</a><br><small>${esc(t.credit)}</small></li>`).join('')}</ul></details>`;
  };

  const render = () => {
    const s = HISTORIE[idx];
    years.forEach((b, i) => {
      b.classList.toggle('active', i === idx);
      b.classList.toggle('past', i < idx);
    });
    years[idx].scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    const last = idx === HISTORIE.length - 1;
    const p0 = s.photos[0];
    card.className = `hist-card${p0 ? '' : ' no-photo'}`;
    card.innerHTML = `
      ${
        p0
          ? `<figure>
              <button class="hist-photo" title="Vis bildet stort"><img src="${histPhoto(p0)}" alt="${esc(p0.caption)}"></button>
              ${s.photos.length > 1 ? `<div class="hist-thumbs">${s.photos.map((p, i) => `<button data-thumb="${i}"${i ? '' : ' class="active"'}><img src="${histPhoto(p)}" alt=""></button>`).join('')}</div>` : ''}
              <figcaption><span class="hist-cap">${esc(p0.caption)}</span>${p0.credit ? `<small class="hist-credit">${esc(p0.credit)}</small>` : ''}</figcaption>
            </figure>`
          : ''
      }
      <div class="hist-body">
        <p class="hist-year">${esc(s.year)}</p>
        <h2>${esc(s.title)}</h2>
        <p>${esc(s.text)}</p>
        ${s.link ? `<div class="hist-links">${[s.link].flat().map((l) => `<a class="hist-link" href="${l.href}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join('')}</div>` : ''}
        ${last ? `${sources()}<div class="hist-end"><button data-h="close" class="primary">Tilbake til Opplev UKA</button><button data-h="first">Start på nytt</button></div>` : ''}
      </div>`;
    let cur = 0;
    // brede bilder (bredere enn 4:3) får en ramme i sin egen form, ikke svarte felt over og under
    const photoImg = card.querySelector<HTMLImageElement>('.hist-photo img');
    if (photoImg) {
      const fit = () => {
        const r = photoImg.naturalWidth / photoImg.naturalHeight;
        photoImg.parentElement!.style.aspectRatio = r > 4 / 3 ? String(r) : '';
      };
      photoImg.addEventListener('load', fit);
      if (photoImg.complete && photoImg.naturalWidth) fit();
    }
    card.querySelector<HTMLButtonElement>('.hist-photo')?.addEventListener('click', () =>
      openLightbox(
        s.photos.map((p) => histPhoto(p)),
        cur,
        s.photos[cur].caption,
      ),
    );
    card.querySelectorAll<HTMLButtonElement>('[data-thumb]').forEach((t) =>
      t.addEventListener('click', () => {
        cur = Number(t.dataset.thumb);
        const p = s.photos[cur];
        card.querySelector<HTMLImageElement>('.hist-photo img')!.src = histPhoto(p);
        card.querySelector('.hist-cap')!.textContent = p.caption;
        const cr = card.querySelector('.hist-credit');
        if (cr) cr.textContent = p.credit ?? '';
        card.querySelectorAll('[data-thumb]').forEach((x) => x.classList.toggle('active', x === t));
      }),
    );
    card.querySelectorAll<HTMLButtonElement>('[data-h]').forEach((b) => (b.onclick = () => act(b.dataset.h!)));
    // forhåndslast bildene i neste stopp
    for (const p of HISTORIE[idx + 1]?.photos ?? []) new Image().src = histPhoto(p);
  };

  function go(i: number) {
    const prev = HISTORIE[idx];
    idx = Math.max(0, Math.min(HISTORIE.length - 1, i));
    sub = false;
    render();
    const m = histMood(HISTORIE[idx]);
    // fra UKA 100 år og videre: «Speed» fortsetter der den var i scenen i stedet for å begynne på nytt
    musikk.mood(m, prev.id === 'uka-100' && m === 'speed' ? opts.sceneMusicTime?.() ?? undefined : undefined);
    opts.onStop(HISTORIE[idx]);
  }
  // neste/forrige går innom stoppets andre scene (then) uten å bytte kort
  function next() {
    const s = HISTORIE[idx];
    if (s.then && !sub) {
      sub = true;
      opts.onStop({ ...s, scene: s.then });
    } else go(idx + 1);
  }
  function prev() {
    if (sub) {
      sub = false;
      opts.onStop(HISTORIE[idx]);
    } else go(idx - 1);
  }
  function act(a: string) {
    if (a === 'close') opts.onClose();
    else if (a === 'prev') prev();
    else if (a === 'next') next();
    else if (a === 'first') go(0);
    else if (a === 'lyd') {
      musikk.toggle();
      visLyd();
    }
  }
  el.querySelectorAll<HTMLButtonElement>('.hist-top [data-h], .hist-line [data-h]').forEach((b) => (b.onclick = () => act(b.dataset.h!)));
  years.forEach((b) => (b.onclick = () => go(Number(b.dataset.i))));

  return {
    open() {
      el.classList.remove('hidden');
      musikk.open();
      go(0);
    },
    close() {
      el.classList.add('hidden');
      musikk.close();
    },
    next,
    prev,
  };
}
