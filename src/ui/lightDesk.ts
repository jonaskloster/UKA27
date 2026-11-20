/*
 * Lysbordet som panel på skjermen (se scene/lysbord.ts): vises når man står ved pulten på teknikkplassen
 * og trykker E (eller på hinten). Presettaster med lampe, en masterfader, følgespot, discokule og en
 * blinderknapp som holdes inne. Tastatur mens panelet er åpent: 1–7 presets, F følgespot, H styr
 * følgespoten med hånden (webkamera), K discokule, B blinder (hold), E/Esc lukker.
 */

export interface LightDeskUIOptions {
  presets: { id: string; name: string; led: string }[];
  onPreset(id: string): void;
  onMaster(v: number): void;
  onFollow(on: boolean): void;
  /** Styr følgespoten med hånden foran webkameraet. */
  onHand(on: boolean): void;
  /** Start (eller avslutt) «Fang Kirsebærtyven». */
  onGame(): void;
  onDisco(on: boolean): void;
  onBlinder(down: boolean): void;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function createLightDeskUI(opts: LightDeskUIOptions) {
  const hint = document.createElement('button');
  hint.className = 'ld-hint';
  hint.innerHTML = '<span aria-hidden="true">🎚️</span> Lysbordet <kbd>E</kbd>';
  document.body.appendChild(hint);

  const el = document.createElement('div');
  el.className = 'ld';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Lysbordet');
  el.innerHTML = `
    <div class="ld-head">
      <span class="ld-title">LYSBORD <small>STORSALEN</small></span>
      <span class="ld-lcd"><b class="ld-name">SALSLYS</b><i class="ld-pct">100%</i></span>
      <button class="ld-x" aria-label="Lukk lysbordet">✕</button>
    </div>
    <button class="ld-game" data-game><img src="/tyven/logo.png" alt="Kirsebærtyven" /><span>Start spillet</span></button>
    <div class="ld-keys">
      ${opts.presets.map((p, i) => `<button class="ld-key" data-p="${esc(p.id)}" style="--led:${esc(p.led)}"><span class="ld-led"></span><b>${esc(p.name)}</b><small>${i + 1}</small></button>`).join('')}
    </div>
    <div class="ld-bottom">
      <label class="ld-fader"><span>MASTER</span><input type="range" min="0" max="100" value="100" aria-label="Master" /></label>
      <button class="ld-tog" data-follow title="Følgespoten følger blikket ditt (F)"><span class="ld-led"></span>Følgespot <small>F</small></button>
      <button class="ld-tog" data-hand title="Ta tak i følgespoten med hånden foran webkameraet (H)"><span class="ld-led"></span>✋ Hånd <small>H</small></button>
      <button class="ld-tog" data-disco title="Discokula senkes ned fra kransen (K)"><span class="ld-led"></span>Discokule <small>K</small></button>
      <button class="ld-blinder" title="Hold inne (B)">BLINDER <small>hold B</small></button>
    </div>`;
  document.body.appendChild(el);

  const name = el.querySelector<HTMLElement>('.ld-name')!;
  const pct = el.querySelector<HTMLElement>('.ld-pct')!;
  const fader = el.querySelector<HTMLInputElement>('input[type=range]')!;
  const followBtn = el.querySelector<HTMLButtonElement>('[data-follow]')!;
  const discoBtn = el.querySelector<HTMLButtonElement>('[data-disco]')!;
  const handBtn = el.querySelector<HTMLButtonElement>('[data-hand]')!;
  const gameBtn = el.querySelector<HTMLButtonElement>('[data-game]')!;
  gameBtn.onclick = () => opts.onGame();
  const blinderBtn = el.querySelector<HTMLButtonElement>('.ld-blinder')!;
  let near = false;
  let open = false;
  let follow = false;
  let disco = false;
  let hand = false;

  const show = () => {
    el.classList.toggle('on', open && near);
    hint.classList.toggle('on', near && !open);
  };
  const setOpen = (o: boolean) => {
    open = o;
    show();
  };
  hint.onclick = () => setOpen(true);
  el.querySelector<HTMLButtonElement>('.ld-x')!.onclick = () => setOpen(false);
  el.querySelectorAll<HTMLButtonElement>('[data-p]').forEach((b) => (b.onclick = () => opts.onPreset(b.dataset.p!)));
  fader.oninput = () => opts.onMaster(Number(fader.value) / 100);
  followBtn.onclick = () => opts.onFollow(!follow);
  discoBtn.onclick = () => opts.onDisco(!disco);
  handBtn.onclick = () => opts.onHand(!hand);
  const blind = (down: boolean) => {
    blinderBtn.classList.toggle('down', down);
    opts.onBlinder(down);
  };
  blinderBtn.addEventListener('pointerdown', (e) => {
    blinderBtn.setPointerCapture(e.pointerId);
    blind(true);
  });
  blinderBtn.addEventListener('pointerup', () => blind(false));
  blinderBtn.addEventListener('pointercancel', () => blind(false));
  // panelet skal ikke dra blikket (walk.ts lytter på canvas, men vær sikker)
  el.addEventListener('pointerdown', (e) => e.stopPropagation());

  window.addEventListener('keydown', (e) => {
    if (!near || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' && t.getAttribute('type') !== 'range')) return;
    const k = e.key.toLowerCase();
    if (k === 'e') return setOpen(!open);
    if (!open) return;
    if (k === 'escape') {
      e.stopImmediatePropagation();
      return setOpen(false);
    }
    const n = Number(e.key);
    if (n >= 1 && n <= opts.presets.length) opts.onPreset(opts.presets[n - 1].id);
    else if (k === 'f') opts.onFollow(!follow);
    else if (k === 'k') opts.onDisco(!disco);
    else if (k === 'h') opts.onHand(!hand);
    else if (k === 'b') blind(true);
  });
  window.addEventListener('keyup', (e) => {
    if (e.key.toLowerCase() === 'b' && blinderBtn.classList.contains('down')) blind(false);
  });

  return {
    get open() {
      return open && near;
    },
    /** Lukk panelet (åpnes igjen med E). */
    close() {
      setOpen(false);
    },
    /** Står man ved pulten? Går man bort, lukkes panelet. */
    setNear(n: boolean) {
      if (n === near) return;
      near = n;
      if (!n) {
        open = false;
        if (blinderBtn.classList.contains('down')) blind(false);
      }
      show();
    },
    setState(s: { preset: string; master: number; follow: boolean; disco: boolean; hand: boolean; game: boolean }) {
      gameBtn.classList.toggle('active', s.game);
      gameBtn.querySelector('span')!.textContent = s.game ? '■ Avslutt' : 'Start spillet';
      follow = s.follow;
      disco = s.disco;
      hand = s.hand;
      handBtn.classList.toggle('active', s.hand);
      el.querySelectorAll<HTMLButtonElement>('[data-p]').forEach((b) => b.classList.toggle('active', b.dataset.p === s.preset));
      name.textContent = (opts.presets.find((p) => p.id === s.preset)?.name ?? '').toUpperCase();
      pct.textContent = `${Math.round(s.master * 100)}%`;
      if (document.activeElement !== fader) fader.value = String(Math.round(s.master * 100));
      followBtn.classList.toggle('active', s.follow);
      discoBtn.classList.toggle('active', s.disco);
    },
  };
}
