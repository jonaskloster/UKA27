import { HIST_MUSIKK, histTrackUrl, type HistMood } from '../data/historie';
import { lightboxOpen } from './lightbox';

/*
 * Bakgrunnsmusikken i historien. Ett lydspor per stemning (se HIST_MUSIKK), lastet først når stemningen trengs.
 * Sporene går gjennom Web Audio med hver sin GainNode, fordi iOS Safari ignorerer `volume` på <audio>.
 * Bytte av stemning toner over på ~1,5 s; et spor som tones ut settes på pause og fortsetter der det slapp
 * hvis man blar tilbake. Musikken dempes mens et bilde er åpent i lysboksen. Av/på huskes i localStorage.
 */

const VOLUM = 0.35;
const DEMPET = 0.12; // mens lysboksen er åpen
const FADE_S = 1.5;
const LAGRE = 'uka.historie.musikk';

interface Spor {
  audio: HTMLAudioElement;
  gain: GainNode;
  nivaa: number;
}

export function createHistorieMusikk() {
  let ctx: AudioContext | null = null;
  const spor = new Map<HistMood, Spor>();
  let aktiv: HistMood | null = null;
  let aapen = false;
  let paa = true;
  try {
    paa = localStorage.getItem(LAGRE) !== 'av';
  } catch {
    /* ingen lagring: musikken er på */
  }
  let raf = 0;
  let sist = 0;

  const hent = (m: HistMood): Spor | null => {
    if (!ctx) return null;
    let s = spor.get(m);
    if (!s) {
      const t = HIST_MUSIKK.find((x) => x.mood === m);
      if (!t) return null; // stille: ingen bakgrunnsmusikk på dette stoppet
      const audio = new Audio(histTrackUrl(t));
      audio.loop = true;
      audio.preload = 'auto';
      const gain = ctx.createGain();
      gain.gain.value = 0;
      ctx.createMediaElementSource(audio).connect(gain).connect(ctx.destination);
      s = { audio, gain, nivaa: 0 };
      spor.set(m, s);
    }
    return s;
  };

  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - sist) / 1000);
    sist = now;
    let levende = false;
    for (const [m, s] of spor) {
      const maal = aapen && paa && m === aktiv ? (lightboxOpen() ? DEMPET : VOLUM) : 0;
      const steg = (VOLUM / FADE_S) * dt;
      s.nivaa = s.nivaa < maal ? Math.min(maal, s.nivaa + steg) : Math.max(maal, s.nivaa - steg);
      s.gain.gain.value = s.nivaa;
      if (maal > 0) {
        if (s.audio.paused) s.audio.play().catch(() => {});
        levende = true;
      } else if (s.nivaa > 0) levende = true;
      else if (!s.audio.paused) s.audio.pause();
    }
    raf = levende || aapen ? requestAnimationFrame(tick) : 0;
  };
  const kick = () => {
    if (!raf) {
      sist = performance.now();
      raf = requestAnimationFrame(tick);
    }
  };

  // Lyd krever et klikk/tastetrykk først. open() kalles fra et klikk, men vi låser også opp ved neste trykk.
  const laasOpp = () => {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  };
  const vedTrykk = () => {
    if (!aapen) return;
    laasOpp();
    if (aktiv) hent(aktiv);
    kick();
  };
  window.addEventListener('pointerdown', vedTrykk, true);
  window.addEventListener('keydown', vedTrykk, true);

  return {
    get paa() {
      return paa;
    },
    open() {
      aapen = true;
      try {
        laasOpp();
      } catch {
        /* Web Audio mangler: ingen musikk */
      }
      kick();
    },
    close() {
      aapen = false;
      kick();
    },
    /** Sett stemningen for stoppet man står på. */
    /** `at`: start sporet herfra (s), og hopp rett inn i full styrke (fortsetter en låt som spilte). */
    mood(m: HistMood, at?: number) {
      aktiv = m;
      const s = paa ? hent(m) : null;
      if (s && at !== undefined && Number.isFinite(at)) {
        try {
          s.audio.currentTime = at;
        } catch {
          /* ikke lastet ennå */
        }
        s.nivaa = VOLUM;
      }
      kick();
    },
    /** Slår musikken av/på; returnerer ny tilstand. */
    toggle() {
      paa = !paa;
      try {
        localStorage.setItem(LAGRE, paa ? 'paa' : 'av');
      } catch {
        /* ignorer */
      }
      laasOpp();
      if (paa && aktiv) hent(aktiv);
      kick();
      return paa;
    },
  };
}
