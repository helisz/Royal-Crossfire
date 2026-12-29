import { useEffect, useRef } from 'react';
import { TDM_CLASSES, TDM_CLASS_ORDER, TDM_PRIMARY_WEAPONS, THROWABLES } from '../game/classes';
import { WEAPONS } from '../game/config';
import { KILLSTREAK_ORDER, KILLSTREAKS } from '../game/killStreak';
import type { KillstreakId, MatchConfig, PrimaryWeapon, SkillId, TdmClassId, WeaponId } from '../game/types';
import { CLASS_BACKGROUNDS } from './classBackgrounds';
import { ClassGlyph, KillstreakIcon, SkillIcon, ThrowableIcon } from './icons';
import { BackIcon } from './uiIcons';

export type ClassMenuMode = 'pre' | 'live';

const WEAPON_TYPE_LABEL: Record<WeaponId, string> = {
  pistol: 'PISTOL',
  smg: 'SMG',
  shotgun: 'SHOTGUN',
  rifle: 'RIFLE',
  sniper: 'SNIPER',
  lmg: 'HMG',
};

const WEAPON_CHOICE_NAME: Record<WeaponId, string> = {
  pistol: 'P-9 Sidearm',
  smg: 'Rattler',
  shotgun: 'Rustbore 12',
  rifle: 'M1 Regent',
  sniper: 'Longshot 90',
  lmg: 'M250 Butcher',
};

const SKILL_SUMMARY: Record<SkillId, string> = {
  adrenaline: '+75 HP & full shield (+50 HP to nearby allies)',
  ammoCache: 'Refill ammo & grenades (nearby allies +1 mag)',
  mark: 'Reveal all enemies through walls for 5s',
};

const KILLSTREAK_SUMMARY: Record<KillstreakId, string> = {
  clusterStrike: 'Designate a zone for 3 lethal airstrike waves',
  cruiseMissile: '5s overhead view with steerable missile strike',
  attacker: 'Fire 8 converging rockets from screen edges',
};

interface ClassMenuProps {
  match: MatchConfig;
  mode: ClassMenuMode;
  selected: TdmClassId;
  currentClassId: TdmClassId;
  pendingClassId: TdmClassId | null;
  gamepadMode?: boolean;
  primary: PrimaryWeapon;
  onPrimarySelect: (id: PrimaryWeapon) => void;
  killstreak: KillstreakId;
  onKillstreakSelect: (id: KillstreakId) => void;
  onSelect: (id: TdmClassId) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * TDM class picker. Used before the countdown (mode="pre") and in-game (mode="live",
 * opened from the touch class button, the B hotkey or the pause menu).
 *
 * Layout: full-bleed background art for the selected class, BACK top-left, class tabs
 * bottom-left, and a streamlined right-side angled folio displaying real artwork for
 * equipped weapons, text-only [TYPE] + name primary buttons, and compact ability cards.
 */
export function ClassMenu({
  match,
  mode,
  selected,
  currentClassId,
  pendingClassId,
  gamepadMode = false,
  onSelect,
  primary: mainGun,
  onPrimarySelect,
  killstreak,
  onKillstreakSelect,
  onConfirm,
  onCancel,
}: ClassMenuProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const selectedDef = TDM_CLASSES[selected];
  const throwable = THROWABLES[selectedDef.throwableId];
  const shortGun: WeaponId = 'pistol';
  const zombie = match.mapId === 'spooky-house';

  // Keep latest callbacks for the global key/gamepad handlers without resubscribing.
  const handlersRef = useRef({ onSelect, onConfirm, onCancel, onPrimarySelect, primary: mainGun, selected, mode, currentClassId });
  handlersRef.current = { onSelect, onConfirm, onCancel, onPrimarySelect, primary: mainGun, selected, mode, currentClassId };

  // Escape closes the dialog; left/right arrows cycle through the three classes.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        handlersRef.current.onCancel();
        return;
      }
      if ((event.code === 'ArrowLeft' || event.code === 'ArrowRight') && !(event.target as HTMLElement | null)?.closest('.primary-choices')) {
        event.preventDefault();
        event.stopPropagation();
        const idx = Math.max(0, TDM_CLASS_ORDER.indexOf(handlersRef.current.selected));
        const step = event.code === 'ArrowRight' ? 1 : -1;
        const next = TDM_CLASS_ORDER[(idx + step + TDM_CLASS_ORDER.length) % TDM_CLASS_ORDER.length];
        handlersRef.current.onSelect(next);
        panelRef.current?.querySelectorAll<HTMLButtonElement>('.armoury-tab')[TDM_CLASS_ORDER.indexOf(next)]?.focus();
        return;
      }
      if (event.code === 'Enter') {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName;
        if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
        event.preventDefault();
        event.stopPropagation();
        handlersRef.current.onConfirm();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  // Standard-mapping gamepad: LB/RB (or D-pad) switch class, A confirms, B cancels.
  useEffect(() => {
    if (!gamepadMode) return;
    let raf = 0;
    const prev = { lb: false, rb: false, left: false, right: false, a: false, b: false, y: false };
    const poll = () => {
      raf = requestAnimationFrame(poll);
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
      const pads = navigator.getGamepads();
      let pad: Gamepad | null = null;
      for (let i = 0; i < pads.length; i++) {
        const candidate = pads[i];
        if (candidate && candidate.connected) {
          pad = candidate;
          break;
        }
      }
      if (!pad) return;
      const down = (index: number) => {
        const b = pad!.buttons?.[index];
        return Boolean(b && (b.pressed || (typeof b.value === 'number' && b.value > 0.5)));
      };
      const lb = down(4);
      const rb = down(5);
      const left = down(14);
      const right = down(15);
      const a = down(0);
      const b = down(1);
      const y = down(3);
      const cycle = (step: number) => {
        const idx = Math.max(0, TDM_CLASS_ORDER.indexOf(handlersRef.current.selected));
        const next = TDM_CLASS_ORDER[(idx + step + TDM_CLASS_ORDER.length) % TDM_CLASS_ORDER.length];
        handlersRef.current.onSelect(next);
      };
      const cycleWeapon = (step: number) => {
        const buttons = [...(panelRef.current?.querySelectorAll<HTMLButtonElement>('.primary-choices button') ?? [])];
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (index < 0) return false;
        buttons[(index + step + buttons.length) % buttons.length].focus();
        return true;
      };
      if (lb && !prev.lb) cycle(-1);
      if (rb && !prev.rb) cycle(1);
      if (left && !prev.left && !cycleWeapon(-1)) cycle(-1);
      if (right && !prev.right && !cycleWeapon(1)) cycle(1);
      if (y && !prev.y) {
        const idx = TDM_PRIMARY_WEAPONS.indexOf(handlersRef.current.primary);
        handlersRef.current.onPrimarySelect(TDM_PRIMARY_WEAPONS[(idx + 1) % TDM_PRIMARY_WEAPONS.length]);
      }
      if (a && !prev.a) {
        const active = document.activeElement;
        if (active instanceof HTMLButtonElement && active.closest('.weapon-choices, .killstreak-choices')) active.click();
        else handlersRef.current.onConfirm();
      }
      if (b && !prev.b) handlersRef.current.onCancel();
      prev.lb = lb;
      prev.rb = rb;
      prev.left = left;
      prev.right = right;
      prev.a = a;
      prev.b = b;
      prev.y = y;
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [gamepadMode]);

  // Start keyboard focus on the selected tab so Enter/Tab work without a mouse.
  useEffect(() => {
    const target = panelRef.current?.querySelector<HTMLElement>('.armoury-tab[aria-pressed=true]');
    target?.focus({ preventScroll: true });
  }, []);

  const title = mode === 'pre' ? 'CHOOSE CLASS' : 'CHANGE CLASS';
  const confirmLabel =
    mode === 'pre'
      ? 'DEPLOY'
      : selected === currentClassId
        ? 'CONFIRM'
        : 'APPLY ON RESPAWN';
  const primary = WEAPONS[mainGun];
  const secondary = WEAPONS[shortGun];

  return (
    <div className="armoury" ref={panelRef} role="dialog" aria-modal="true" aria-label={title}>
      <div className="armoury-art" aria-hidden="true">
        {TDM_CLASS_ORDER.map((id) => (
          <img
            key={id}
            src={CLASS_BACKGROUNDS[id]}
            alt=""
            draggable={false}
            className={'class-select-bg-img' + (id === selected ? ' is-active' : '')}
          />
        ))}
      </div>
      <button
        type="button"
        className="ui-icon-btn ui-back armoury-back"
        aria-label={mode === 'pre' ? 'Back' : 'Cancel'}
        title={mode === 'pre' ? 'Back' : 'Cancel'}
        onClick={onCancel}
      >
        <BackIcon size={20} />
      </button>
      <nav className="armoury-class-nav" role="group" aria-label="Class">
        <span className="class-nav-label">CHOOSE CLASS</span>
        {TDM_CLASS_ORDER.map((id) => (
          <button
            type="button"
            key={id}
            aria-pressed={selected === id}
            className="armoury-tab"
            onClick={() => onSelect(id)}
          >
            <ClassGlyph classId={id} size={18} /> {TDM_CLASSES[id].name}
          </button>
        ))}
      </nav>
      <div className="folio">
        <header className="folio-head">
          <div className="folio-title-row">
            <h2>{selectedDef.name}</h2>
            <span className={`folio-team-pill folio-team-pill--${match.playerTeam}`}>
              {match.playerTeam}
            </span>
          </div>
          <span className="folio-mode-tag">{zombie ? 'ZOMBIE' : 'TDM'}</span>
        </header>

        <article key={selected} aria-live="polite">
          {/* Primary weapon: full-color real artwork showcase + [TYPE] Weapon Name text picker */}
          <section className="loadout-section loadout-primary" aria-label="Primary weapon">
            <div className="loadout-section-bar">
              <small>
                01 / PRIMARY{gamepadMode ? ' · Y TO CYCLE' : ''}
              </small>
              <span className="loadout-stats-line">
                {primary.damage} DMG · {primary.magSize} MAG · {primary.range}m · {primary.mode.toUpperCase()}
              </span>
            </div>

            <div className="loadout-hero">
              <div className="loadout-hero-title">
                <span className="weapon-type-chip">{WEAPON_TYPE_LABEL[mainGun]}</span>
                <strong>{WEAPON_CHOICE_NAME[mainGun]}</strong>
              </div>
              <div className="loadout-hero-art">
                <img
                  className="loadout-weapon-art"
                  src={`${import.meta.env.BASE_URL}guns/${mainGun}.png`}
                  alt={primary.name}
                  draggable={false}
                />
              </div>
            </div>

            <div className="weapon-choices primary-choices" role="group" aria-label="Primary weapon">
              {TDM_PRIMARY_WEAPONS.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={mainGun === id}
                  onClick={() => onPrimarySelect(id)}
                >
                  <em className="weapon-choice-type">[{WEAPON_TYPE_LABEL[id]}]</em>
                  <span className="weapon-choice-name">{WEAPON_CHOICE_NAME[id]}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Sidearm: compact single-row display with real artwork (no duplicate button) */}
          <section className="loadout-section loadout-sidearm" aria-label="Sidearm">
            <div className="sidearm-strip">
              <div className="sidearm-info">
                <small>02 / SIDEARM</small>
                <div className="sidearm-title">
                  <span className="weapon-type-chip">{WEAPON_TYPE_LABEL[shortGun]}</span>
                  <strong>{WEAPON_CHOICE_NAME[shortGun]}</strong>
                </div>
                <span className="loadout-stats-line">
                  {secondary.damage} DMG · {secondary.magSize} MAG · {secondary.range}m
                </span>
              </div>
              <div className="sidearm-art">
                <img
                  className="loadout-weapon-art"
                  src={`${import.meta.env.BASE_URL}guns/pistol.png`}
                  alt={secondary.name}
                  draggable={false}
                />
              </div>
            </div>
          </section>

          {zombie ? (
            <p className="survival-note">
              Survival uses its own shop rules. Class skills and killstreaks are disabled.
            </p>
          ) : (
            <div className="loadout-abilities">
              <section className="loadout-section class-ability" aria-label="Class skill">
                <div className="loadout-section-bar">
                  <small>03 / SKILL · {gamepadMode ? 'LB' : 'KEY 3'}</small>
                  <span className="loadout-meta-pill">{selectedDef.skillCooldown}s CD</span>
                </div>
                <div className="ability-compact">
                  <span className="ability-badge" aria-hidden="true">
                    <SkillIcon skill={selectedDef.skillId} size={20} />
                  </span>
                  <div className="ability-copy">
                    <strong>{selectedDef.skillName}</strong>
                    <p>{SKILL_SUMMARY[selectedDef.skillId]}</p>
                  </div>
                </div>
              </section>

              <section className="loadout-section killstreak-section" aria-label="Killstreak reward">
                <div className="loadout-section-bar">
                  <small>04 / KILLSTREAK · {gamepadMode ? 'D-PAD UP' : 'KEY 4'}</small>
                  <span className="loadout-meta-pill">2–5 STREAK</span>
                </div>
                <div className="killstreak-choices" role="group" aria-label="Killstreak">
                  {KILLSTREAK_ORDER.map((id) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={killstreak === id}
                      onClick={() => onKillstreakSelect(id)}
                    >
                      <KillstreakIcon killstreak={id} size={16} />
                      <span>{KILLSTREAKS[id].shortName}</span>
                    </button>
                  ))}
                </div>
                <p className="killstreak-blurb">
                  <strong>{KILLSTREAKS[killstreak].name}:</strong> {KILLSTREAK_SUMMARY[killstreak]}
                </p>
              </section>
            </div>
          )}
        </article>

        <footer>
          <div className="folio-footer-meta">
            {mode === 'live' && (
              <small>
                Now · {currentClassId}
                {pendingClassId ? ` / Next · ${pendingClassId}` : ''}
              </small>
            )}
            {!zombie && (
              <b>
                <ThrowableIcon throwable={selectedDef.throwableId} size={16} />
                {throwable.name} ×{selectedDef.throwableCount}
                <span className="folio-key-hint">[{gamepadMode ? 'RB' : 'G'}]</span>
              </b>
            )}
          </div>
          <button type="button" className="ui-cta" onClick={onConfirm}>
            {confirmLabel} →
          </button>
        </footer>
      </div>
    </div>
  );
}

