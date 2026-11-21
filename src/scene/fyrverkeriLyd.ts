/*
 * Fyrverkerilyd i bakgrunnen (UKA 100 år i historien): smell og sus fra public/historie/fyrverkeri.m4a
 * (56 s, gjentas) mens rakettene går over Samfundet og Dødens dal, tonet inn med låta og ut når kameraet
 * går inn i teltet. Spilles gjennom Web Audio, så volumet kan tones jevnt også på iPhone.
 */

const URL_LYD = `${import.meta.env.BASE_URL}historie/fyrverkeri.m4a`;
const VOLUM = 0.55; // under låta

export function createFyrverkeriLyd() {
  let ctx: AudioContext | null = null;
  let gain: GainNode | null = null;
  let buf: AudioBuffer | null = null;
  let laster: Promise<void> | null = null;
  let src: AudioBufferSourceNode | null = null;
  /** Ønsket tilstand: spilles (med inntoning i sekunder), eller ikke. */
  let vil: { inn: number } | null = null;

  function last() {
    if (!ctx) {
      ctx = new AudioContext();
      gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(ctx.destination);
    }
    void ctx.resume();
    laster ??= fetch(URL_LYD)
      .then((r) => r.arrayBuffer())
      .then((b) => ctx!.decodeAudioData(b))
      .then((b) => {
        buf = b;
        if (vil) spill(vil.inn);
      })
      .catch(() => {});
  }

  function spill(inn: number) {
    if (!ctx || !gain || !buf || src) return;
    src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(gain);
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(VOLUM, now + inn);
    src.start(now, Math.random() * 20); // et tilfeldig sted i opptaket, så det ikke låter likt hver gang
  }

  function tonUt(sek: number) {
    vil = null;
    if (!ctx || !gain || !src) return;
    const now = ctx.currentTime;
    const s = src;
    src = null;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + sek);
    s.stop(now + sek + 0.05);
  }

  return {
    /** Lastes (og lydkonteksten låses opp) mens vi er i klikket som starter stoppet. */
    forbered: last,
    /** Start, tonet inn over `inn` sekunder. */
    start(inn = 3) {
      vil = { inn };
      last();
      spill(inn);
    },
    tonUt,
    stopp: () => tonUt(0.3),
  };
}
