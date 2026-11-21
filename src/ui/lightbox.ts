import { synPhoto } from '../data/synlighet';

/*
 * Bildevisning over hele skjermen for bildene fra produktarkene (synlighetskortene og Næringsliv-presentasjonen).
 * Bla med knappene eller piltastene, lukk med Esc, krysset eller klikk på bildet/bakgrunnen.
 */

let el: HTMLDivElement | null = null;
let img: HTMLImageElement;
let cap: HTMLElement;
const st = { photos: [] as string[], i: 0, title: '' };

function show(i: number) {
  const n = st.photos.length;
  st.i = ((i % n) + n) % n;
  const f = st.photos[st.i];
  img.src = f.includes('/') ? f : synPhoto(f); // filnavn i public/synlighet/, eller en hel adresse (historien)
  cap.textContent = n > 1 ? `${st.title} · ${st.i + 1} / ${n}` : st.title;
  el!.classList.toggle('single', n < 2);
}

function close() {
  el?.classList.add('hidden');
}

function build() {
  el = document.createElement('div');
  el.className = 'lightbox hidden';
  el.innerHTML = `<img alt=""><p class="lb-cap"></p><button class="lb-nav prev" aria-label="Forrige bilde">‹</button><button class="lb-nav next" aria-label="Neste bilde">›</button><button class="lb-close" aria-label="Lukk">×</button>`;
  document.body.appendChild(el);
  img = el.querySelector('img')!;
  cap = el.querySelector<HTMLElement>('.lb-cap')!;
  el.onclick = (e) => {
    if (e.target === el || e.target === img) close();
  };
  el.querySelector<HTMLButtonElement>('.lb-close')!.onclick = close;
  el.querySelector<HTMLButtonElement>('.prev')!.onclick = () => show(st.i - 1);
  el.querySelector<HTMLButtonElement>('.next')!.onclick = () => show(st.i + 1);
  window.addEventListener(
    'keydown',
    (e) => {
      if (!lightboxOpen()) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') show(st.i - 1);
      else if (e.key === 'ArrowRight') show(st.i + 1);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation(); // ikke styr kameraet, gåmodusen eller presentasjonen samtidig
    },
    true,
  );
}

export function openLightbox(photos: string[], i: number, title: string) {
  if (!photos.length) return;
  if (!el) build();
  Object.assign(st, { photos, title });
  show(i);
  el!.classList.remove('hidden');
}

export function lightboxOpen() {
  return !!el && !el.classList.contains('hidden');
}
