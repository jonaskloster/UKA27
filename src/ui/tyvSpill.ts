/*
 * Det som vises på skjermen under «Fang Kirsebærtyven» (scene/tyven.ts): poengtavla øverst, «+1» når han
 * blir fanget, sluttkortet med rekorden, og musikken.
 *
 * Musikken spilles fra YouTube, i et lite kort ved høyre kant som glir inn til kanten når låta har
 * kommet i gang (fliken kan dras eller trykkes for å dra det ut igjen). Tiden i videoen leses av
 * spilleren (IFrame-API-et), så blackouten kan treffe lyden i låta.
 */

import '@fontsource/shrikhand/latin-400.css';

const BEST_KEY = 'samf3d.kirsebaertyven.rekord';

/** YouTube-spilleren i hjørnet. */
export function createMusicCard() {
  const el = document.createElement('div');
  el.className = 'music-card';
  el.innerHTML = `
    <button class="music-tab" aria-label="Dra ut musikkspilleren"><span class="music-note">♪</span><i></i></button>
    <div class="music-body"><div class="music-head">Nå spilles</div><div class="music-player"></div></div>`;
  document.body.appendChild(el);
  const holder = el.querySelector<HTMLElement>('.music-player')!;
  const tab = el.querySelector<HTMLButtonElement>('.music-tab')!;
  const body = el.querySelector<HTMLElement>('.music-body')!;
  // gjemt inntil kanten (bare fliken stikker fram); dra fliken (eller trykk) for å dra den ut
  let tucked = false;
  let tuckTimer = 0;
  const setX = (x: number) => el.style.setProperty('--x', `${x}px`);
  const tuck = (on: boolean) => {
    tucked = on;
    el.classList.toggle('tucked', on);
    setX(on ? body.offsetWidth : 0);
  };
  let drag: { id: number; x0: number; off0: number; moved: boolean } | null = null;
  tab.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    tab.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x0: e.clientX, off0: tucked ? body.offsetWidth : 0, moved: false };
    el.classList.add('dragging');
    window.clearTimeout(tuckTimer);
  });
  tab.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0;
    if (Math.abs(dx) > 4) drag.moved = true;
    setX(Math.max(0, Math.min(body.offsetWidth, drag.off0 + dx)));
  });
  const endDrag = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    el.classList.remove('dragging');
    const x = parseFloat(el.style.getPropertyValue('--x')) || 0;
    tuck(drag.moved ? x > body.offsetWidth / 2 : !tucked);
    drag = null;
  };
  tab.addEventListener('pointerup', endDrag);
  tab.addEventListener('pointercancel', endDrag);
  let frame: HTMLIFrameElement | null = null;
  let state = -1;
  let time = 0;
  let timeAt = 0;
  let ready = false;
  let listenTimer = 0;
  window.addEventListener('message', (e) => {
    if (!frame || e.source !== frame.contentWindow) return;
    let d: { event?: string; info?: unknown } | null = null;
    try {
      d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
    } catch {
      return;
    }
    if (!d?.event) return;
    if (d.event === 'onReady' || d.event === 'initialDelivery') ready = true;
    if (d.event === 'onStateChange' && typeof d.info === 'number') state = d.info;
    if (d.event === 'infoDelivery' && d.info && typeof d.info === 'object') {
      ready = true;
      const i = d.info as { playerState?: number; currentTime?: number };
      if (typeof i.playerState === 'number') state = i.playerState;
      if (typeof i.currentTime === 'number') {
        time = i.currentTime;
        timeAt = performance.now();
      }
    }
  });
  return {
    /** Spillets tid i videoen (s), anslått mellom meldingene fra spilleren; −1 før den spiller. */
    get time() {
      if (state !== 1 || !timeAt) return -1;
      return time + (performance.now() - timeAt) / 1000;
    },
    play(id: string) {
      this.stop();
      const f = document.createElement('iframe');
      const q = new URLSearchParams({ autoplay: '1', enablejsapi: '1', controls: '1', rel: '0', modestbranding: '1', playsinline: '1', origin: location.origin });
      f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${q}`;
      f.allow = 'autoplay; encrypted-media; picture-in-picture';
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      f.title = 'Musikk';
      holder.appendChild(f);
      frame = f;
      state = -1;
      time = 0;
      timeAt = 0;
      ready = false;
      const listen = () => f.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'tyv', channel: 'widget' }), '*');
      f.addEventListener('load', listen);
      listenTimer = window.setInterval(() => {
        if (ready) window.clearInterval(listenTimer);
        else listen();
      }, 300);
      el.classList.add('on');
      tuck(false);
      // glir inn til kanten når låta har kommet i gang
      window.clearTimeout(tuckTimer);
      tuckTimer = window.setTimeout(() => tuck(true), 3500);
    },
    stop() {
      window.clearTimeout(tuckTimer);
      window.clearInterval(listenTimer);
      frame?.remove();
      frame = null;
      state = -1;
      el.classList.remove('on');
    },
  };
}

/** Utropene når han blir fanget (som i en tegneserie). */
const SHOUTS = ['TATT!', 'AHA!', 'FANGET!', 'HAHA!', 'SNAPP!', 'DER!'];

/**
 * Poengtavla (et teaterskilt med lyspærer: logoen, antall tatt og en rund scenetimer), utrop midt
 * på skjermen, inspisient-beskjedene i starten og sluttkortet (en ekstrautgave av «Revybladet»).
 */
export function createTyvHud(o: { onStop(): void; onAgain(): void }) {
  const hud = document.createElement('div');
  hud.className = 'tyv-hud';
  hud.innerHTML = `
    <div class="mq">
      <img class="mq-logo" src="/tyven/logo.png" alt="Kirsebærtyven" />
      <div class="mq-row">
        <div class="mq-score"><b>0</b><span>tatt</span></div>
        <div class="mq-clock"><b>60</b></div>
      </div>
    </div>
    <button class="tyv-x" aria-label="Avslutt spillet">✕</button>`;
  document.body.appendChild(hud);
  const shout = document.createElement('div');
  shout.className = 'tyv-shout';
  shout.innerHTML = '<svg viewBox="-50 -50 100 100" aria-hidden="true"><polygon points="" /></svg><span></span>';
  document.body.appendChild(shout);
  {
    // stjerneutbrudd bak utropet
    const pts: string[] = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const r = i % 2 ? 30 : 47 - (i % 4) * 3;
      pts.push(`${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r * 0.72).toFixed(1)}`);
    }
    shout.querySelector('polygon')!.setAttribute('points', pts.join(' '));
  }
  const cue = document.createElement('div');
  cue.className = 'tyv-cue';
  document.body.appendChild(cue);
  const end = document.createElement('div');
  end.className = 'tyv-end';
  end.innerHTML = `
    <div class="np">
      <div class="np-top"><span>Ekstrautgave</span><span>Storsalen</span><span>Kr 0,–</span></div>
      <div class="np-mast">Revybladet</div>
      <h1 class="np-head"></h1>
      <div class="np-body"><img class="np-photo" alt="" /><p class="np-text"></p></div>
      <div class="np-best"></div>
      <div class="np-row"><button data-again>Spill igjen</button><button data-close>Ferdig</button></div>
      <div class="np-stamp">Ny rekord!</div>
    </div>`;
  document.body.appendChild(end);
  const score = hud.querySelector<HTMLElement>('.mq-score b')!;
  const clock = hud.querySelector<HTMLElement>('.mq-clock')!;
  const clockN = clock.querySelector('b')!;
  hud.querySelector<HTMLButtonElement>('.tyv-x')!.onclick = () => o.onStop();
  end.querySelector<HTMLButtonElement>('[data-again]')!.onclick = () => {
    end.classList.remove('on');
    o.onAgain();
  };
  end.querySelector<HTMLButtonElement>('[data-close]')!.onclick = () => end.classList.remove('on');
  for (const e of [hud, end]) e.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  let shoutTimer = 0;
  let cueTimer = 0;
  let lastScore = 0;
  let lastSec = -1;
  let lastP = -1;
  const best = () => {
    try {
      return Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
    } catch {
      return 0;
    }
  };
  return {
    show(on: boolean) {
      hud.classList.toggle('on', on);
      if (!on) {
        shout.classList.remove('on');
        cue.classList.remove('on');
      }
    },
    set(points: number, secondsLeft: number, total = 60) {
      if (points !== lastScore) {
        score.textContent = String(points);
        score.classList.remove('pop');
        void score.offsetWidth; // start animasjonen på nytt
        score.classList.add('pop');
        lastScore = points;
      }
      // bare det som har endret seg (dette kalles hver frame)
      const s = Math.ceil(secondsLeft);
      if (s !== lastSec) {
        clockN.textContent = String(s);
        clock.classList.toggle('low', s <= 10);
        lastSec = s;
      }
      const p = Math.max(0, Math.min(1, secondsLeft / total));
      if (Math.abs(p - lastP) > 0.003) {
        clock.style.setProperty('--p', p.toFixed(3));
        lastP = p;
      }
    },
    /** Utrop når han blir fanget. */
    caught(bonus: boolean) {
      const span = shout.querySelector('span')!;
      span.innerHTML = bonus ? 'KUPP!<small>+3</small>' : `${SHOUTS[Math.floor(Math.random() * SHOUTS.length)]}<small>+1</small>`;
      shout.classList.toggle('bonus', bonus);
      shout.style.setProperty('--tilt', `${(Math.random() * 16 - 8).toFixed(1)}deg`);
      shout.classList.remove('on');
      void shout.offsetWidth;
      shout.classList.add('on');
      window.clearTimeout(shoutTimer);
      shoutTimer = window.setTimeout(() => shout.classList.remove('on'), 950);
    },
    /** Inspisienten roper (stå by, lys av …). `big` for hovedbeskjeden. */
    cue(text: string, ms = 1400, big = false) {
      cue.textContent = text;
      cue.classList.toggle('big', big);
      cue.classList.remove('on');
      void cue.offsetWidth;
      cue.classList.add('on');
      window.clearTimeout(cueTimer);
      cueTimer = window.setTimeout(() => cue.classList.remove('on'), ms);
    },
    /** Sluttkortet; lagrer rekorden. */
    finish(points: number) {
      const b = best();
      const record = points > b;
      if (record)
        try {
          localStorage.setItem(BEST_KEY, String(points));
        } catch {
          /* uten lagring: rekorden huskes ikke */
        }
      const head = points === 0 ? 'TYVEN GIKK FRI!' : points === 1 ? 'TYVEN TATT!' : `TYVEN TATT ${points} GANGER!`;
      const text =
        points === 0
          ? 'Kirsebærtyven slapp unna lyskjeglen hele forestillingen. Inspisienten lover strengere lysdesign i morgen.'
          : points < 5
            ? `Teknikeren på lysbordet fikk øye på Kirsebærtyven ${points === 1 ? 'én gang' : `${points} ganger`}, men skjerfet med kirsebærene er fortsatt på frifot.`
            : `Følgespoten var ubarmhjertig i kveld: ${points} ganger ble Kirsebærtyven tatt på fersk gjerning bak kulissene.`;
      end.querySelector('.np-head')!.textContent = head;
      end.querySelector('.np-text')!.textContent = text;
      (end.querySelector('.np-photo') as HTMLImageElement).src = points === 0 ? '/tyven/slapper.png' : '/tyven/fanget.png';
      end.querySelector('.np-best')!.textContent = record ? (b ? `Forrige rekord: ${b}` : 'Første rekord satt') : `Rekorden er ${b}`;
      end.classList.toggle('record', record);
      end.classList.add('on');
    },
    hideEnd() {
      end.classList.remove('on');
    },
  };
}
