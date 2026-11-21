import { domToCanvas } from 'modern-screenshot';

/*
 * «Meld feil eller idé»: en liten knapp nede i høyre hjørne, synlig overalt.
 *
 * Når knappen trykkes, tas et skjermbilde: 3D-bildet hentes rett fra WebGL-lerretet (samme frame som det
 * tegnes, så det trengs ikke preserveDrawingBuffer), og panelene og resten av HTML-en tegnes oppå med
 * modern-screenshot. Personen kan tegne på bildet (ring rundt det som er galt), skrive hva det gjelder og sende.
 *
 * Med bildet sendes visningstilstanden (en «hopp hit»-lenke som åpner siden der personen var) og teknisk info
 * (nettleser, skjermstørrelse, de siste feilmeldingene i konsollen).
 *
 * Lagring: Supabase (tabellen `tilbakemeldinger` og bøtta `tilbakemeldinger`) når VITE_SUPABASE_URL og
 * VITE_SUPABASE_KEY er satt (se docs/tilbakemelding.md). Uten dem lagres alt i mappa tilbakemeldinger/ i
 * dev-serveren, og i det publiserte bygget vises ikke knappen.
 */

const SB_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const SB_KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
const BUCKET = 'tilbakemeldinger';
const target: 'supabase' | 'lokal' | null = SB_URL && SB_KEY ? 'supabase' : import.meta.env.DEV ? 'lokal' : null;

// de siste feilene i konsollen (fanges fra starten, så de er med når noen melder fra)
const errors: string[] = [];
const keep = (s: string) => {
  errors.push(`${new Date().toISOString().slice(11, 19)} ${s.slice(0, 500)}`);
  if (errors.length > 15) errors.shift();
};
{
  const orig = console.error.bind(console);
  console.error = (...a: unknown[]) => {
    keep(a.map((x) => (x instanceof Error ? x.stack ?? x.message : typeof x === 'string' ? x : safeJson(x))).join(' '));
    orig(...a);
  };
  window.addEventListener('error', (e) => keep(`${e.message} (${e.filename}:${e.lineno})`));
  window.addEventListener('unhandledrejection', (e) => keep(`Unhandled: ${String((e.reason as Error)?.stack ?? e.reason)}`));
}
function safeJson(x: unknown) {
  try {
    return JSON.stringify(x);
  } catch {
    return String(x);
  }
}

export interface FeedbackOpts {
  /** Tegner en frame og returnerer en kopi av 3D-bildet (leses av med en gang, før nettleseren tømmer det). */
  grabScene(): HTMLCanvasElement;
  /** Hvor personen er i modellen (lagres som JSON). */
  state(): Record<string, unknown>;
  /** Adressen som åpner siden i samme visning. */
  link(): string;
}

type Kind = 'feil' | 'ide';

export function createFeedback(opts: FeedbackOpts) {
  if (!target) return;

  const btn = document.createElement('button');
  btn.className = 'fb-btn';
  btn.type = 'button';
  btn.title = 'Meld feil eller idé';
  btn.setAttribute('aria-label', 'Meld feil eller idé');
  btn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6A.5.5 0 0 1 5 19.2V16h-.5A.5.5 0 0 1 4 15.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 6.8v4.4M12 13.4v.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
  document.body.appendChild(btn);

  const root = document.createElement('div');
  root.className = 'fb hidden';
  root.innerHTML = `
    <form class="fb-card" novalidate>
      <div class="fb-head">
        <h2>Meld fra</h2>
        <button type="button" class="fb-x" aria-label="Lukk">×</button>
      </div>
      <div class="fb-kind" role="radiogroup" aria-label="Hva gjelder det?">
        <label><input type="radio" name="kind" value="feil" checked><span>Noe er feil</span></label>
        <label><input type="radio" name="kind" value="ide"><span>Jeg har en idé</span></label>
      </div>
      <div class="fb-shot">
        <div class="fb-stage"><canvas class="fb-img"></canvas><canvas class="fb-draw"></canvas><p class="fb-wait">Tar bilde …</p></div>
        <div class="fb-shot-bar">
          <span>Tegn på bildet for å vise hva du mener</span>
          <button type="button" class="fb-clear">Visk ut</button>
          <label class="fb-incl"><input type="checkbox" checked> Send bildet</label>
        </div>
      </div>
      <textarea name="tekst" rows="4" maxlength="4000" placeholder="Hva skjedde, eller hva tenker du?" required></textarea>
      <input name="navn" maxlength="120" placeholder="Navnet ditt (valgfritt)" autocomplete="name">
      <input name="nettside" class="fb-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="fb-foot">
        <p class="fb-msg" role="status"></p>
        <button type="submit" class="fb-send">Send</button>
      </div>
    </form>`;
  document.body.appendChild(root);

  const $ = <T extends Element>(s: string) => root.querySelector(s) as T;
  const form = $<HTMLFormElement>('form');
  const img = $<HTMLCanvasElement>('.fb-img');
  const draw = $<HTMLCanvasElement>('.fb-draw');
  const wait = $<HTMLElement>('.fb-wait');
  const incl = $<HTMLInputElement>('.fb-incl input');
  const msg = $<HTMLElement>('.fb-msg');
  const send = $<HTMLButtonElement>('.fb-send');
  const text = $<HTMLTextAreaElement>('textarea');
  const dctx = draw.getContext('2d')!;
  let drawn = false;
  let busy = false;
  let snap: { state: Record<string, unknown>; link: string } | null = null;

  // tastene i skjemaet skal ikke styre modellen (WASD i Storsalen, Escape osv.)
  for (const t of ['keydown', 'keyup', 'keypress'] as const) root.addEventListener(t, (e) => {
    if (t === 'keydown' && (e as KeyboardEvent).key === 'Escape') close();
    e.stopPropagation();
  });
  root.addEventListener('pointerdown', (e) => e.target === root && close());
  $<HTMLButtonElement>('.fb-x').onclick = close;
  $<HTMLButtonElement>('.fb-clear').onclick = () => {
    dctx.clearRect(0, 0, draw.width, draw.height);
    drawn = false;
  };
  incl.onchange = () => root.querySelector('.fb-stage')!.classList.toggle('off', !incl.checked);

  // tegning: rød tusj, linjebredden følger bildets oppløsning
  let last: [number, number] | null = null;
  const at = (e: PointerEvent): [number, number] => {
    const r = draw.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * draw.width, ((e.clientY - r.top) / r.height) * draw.height];
  };
  draw.addEventListener('pointerdown', (e) => {
    if (!incl.checked) return;
    draw.setPointerCapture(e.pointerId);
    last = at(e);
    dot(last);
  });
  draw.addEventListener('pointermove', (e) => {
    if (!last) return;
    const p = at(e);
    dctx.beginPath();
    dctx.moveTo(last[0], last[1]);
    dctx.lineTo(p[0], p[1]);
    dctx.stroke();
    last = p;
  });
  const up = () => (last = null);
  draw.addEventListener('pointerup', up);
  draw.addEventListener('pointercancel', up);
  function dot(p: [number, number]) {
    dctx.beginPath();
    dctx.arc(p[0], p[1], dctx.lineWidth / 2, 0, Math.PI * 2);
    dctx.fill();
    drawn = true;
  }

  btn.onclick = open;

  async function open() {
    if (!root.classList.contains('hidden')) return;
    // tilstand og 3D-bilde i samme øyeblikk som knappen trykkes
    snap = { state: opts.state(), link: opts.link() };
    const scene = opts.grabScene();
    msg.textContent = '';
    msg.className = 'fb-msg';
    send.disabled = false;
    drawn = false;
    img.width = draw.width = 0;
    wait.hidden = false;
    root.classList.remove('hidden');
    text.focus();
    try {
      const shot = await compose(scene);
      img.width = draw.width = shot.width;
      img.height = draw.height = shot.height;
      img.getContext('2d')!.drawImage(shot, 0, 0);
      dctx.strokeStyle = dctx.fillStyle = '#e8202f';
      dctx.lineWidth = Math.max(4, shot.width / 260);
      dctx.lineCap = dctx.lineJoin = 'round';
    } catch (e) {
      console.warn('Skjermbildet feilet', e);
      incl.checked = false;
      incl.onchange?.(new Event('change'));
    }
    wait.hidden = true;
  }

  function close() {
    if (busy) return;
    root.classList.add('hidden');
  }

  /** 3D-bildet nederst, så panelene og resten av siden oppå (uten knappen og dette skjemaet). */
  async function compose(scene: HTMLCanvasElement) {
    const w = innerWidth;
    const h = innerHeight;
    const scale = Math.min(1, 1600 / w);
    const out = document.createElement('canvas');
    out.width = Math.round(w * scale);
    out.height = Math.round(h * scale);
    const c = out.getContext('2d')!;
    c.fillStyle = getComputedStyle(document.body).backgroundColor || '#eeeae3';
    c.fillRect(0, 0, out.width, out.height);
    c.drawImage(scene, 0, 0, out.width, out.height);
    // panelene oppå; går det galt eller tar for lang tid, sendes bare 3D-bildet
    try {
      const dom = await Promise.race([
        domToCanvas(document.body, {
          width: w,
          height: h,
          scale,
          timeout: 3000,
          backgroundColor: null,
          style: { background: 'transparent' },
          // video (aftermovien) og iframes (YouTube) henger eller kan ikke tegnes; tomme bilder venter for evig
          filter: (n) =>
            !(n instanceof HTMLElement) ||
            !(
              n === btn ||
              n === root ||
              n.id === 'laster' ||
              n instanceof HTMLVideoElement ||
              n instanceof HTMLIFrameElement ||
              (n instanceof HTMLImageElement && !n.getAttribute('src')) ||
              (n.parentElement?.id === 'app' && n instanceof HTMLCanvasElement)
            ),
        }),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('tidsavbrudd')), 8000)),
      ]);
      c.drawImage(dom, 0, 0, out.width, out.height);
    } catch (e) {
      console.warn('Fikk ikke med panelene i skjermbildet', e);
    }
    return out;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || !snap) return;
    const tekst = text.value.trim();
    if (!tekst && !drawn) {
      text.focus();
      msg.textContent = 'Skriv litt om hva det gjelder.';
      msg.className = 'fb-msg err';
      return;
    }
    const data = new FormData(form);
    if (String(data.get('nettside') ?? '')) return close(); // honningkrukke: bare roboter fyller ut dette feltet

    busy = true;
    send.disabled = true;
    msg.className = 'fb-msg';
    msg.textContent = 'Sender …';
    try {
      let jpg: Blob | null = null;
      if (incl.checked && img.width) {
        const out = document.createElement('canvas');
        out.width = img.width;
        out.height = img.height;
        const c = out.getContext('2d')!;
        c.drawImage(img, 0, 0);
        c.drawImage(draw, 0, 0);
        jpg = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/jpeg', 0.82));
      }
      const row = {
        id: crypto.randomUUID(),
        type: (data.get('kind') as Kind) ?? 'feil',
        tekst: tekst || '(bare tegning)',
        navn: String(data.get('navn') ?? '').trim() || null,
        lenke: snap.link,
        tilstand: snap.state,
        teknisk: {
          nettleser: navigator.userAgent,
          skjerm: `${innerWidth}×${innerHeight} @${devicePixelRatio}x`,
          spraak: navigator.language,
          feil: errors.slice(),
        },
      };
      await (target === 'supabase' ? toSupabase(row, jpg) : toDevServer(row, jpg));
      msg.className = 'fb-msg ok';
      msg.textContent = 'Takk! Tilbakemeldingen er sendt.';
      text.value = '';
      busy = false;
      setTimeout(() => msg.classList.contains('ok') && close(), 1400);
    } catch (err) {
      console.warn('Tilbakemeldingen ble ikke sendt', err);
      msg.className = 'fb-msg err';
      msg.textContent = 'Fikk ikke sendt. Prøv igjen om litt.';
      send.disabled = false;
      busy = false;
    }
  });
}

interface Row {
  id: string;
  type: Kind;
  tekst: string;
  navn: string | null;
  lenke: string;
  tilstand: Record<string, unknown>;
  teknisk: Record<string, unknown>;
}

/** Nye nøkler (sb_publishable_…) sendes bare som apikey; de gamle anon-nøklene (JWT) også som Bearer. */
function sbHeaders(extra: Record<string, string>) {
  const h: Record<string, string> = { apikey: SB_KEY!, ...extra };
  if (!SB_KEY!.startsWith('sb_')) h.Authorization = `Bearer ${SB_KEY}`;
  return h;
}

async function toSupabase(row: Row, jpg: Blob | null) {
  let bilde: string | null = null;
  if (jpg) {
    bilde = `${new Date().toISOString().slice(0, 10)}/${row.id}.jpg`;
    const r = await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${bilde}`, {
      method: 'POST',
      headers: sbHeaders({ 'Content-Type': 'image/jpeg' }),
      body: jpg,
    });
    if (!r.ok) throw new Error(`bilde: ${r.status} ${await r.text()}`);
  }
  const r = await fetch(`${SB_URL}/rest/v1/tilbakemeldinger`, {
    method: 'POST',
    headers: sbHeaders({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
    body: JSON.stringify({ ...row, bilde }),
  });
  if (!r.ok) throw new Error(`rad: ${r.status} ${await r.text()}`);
}

async function toDevServer(row: Row, jpg: Blob | null) {
  const bilde = jpg ? await new Promise<string>((res) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result));
    fr.readAsDataURL(jpg);
  }) : null;
  const r = await fetch('/__tilbakemelding', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...row, bilde }),
  });
  if (!r.ok) throw new Error(`dev: ${r.status}`);
}
