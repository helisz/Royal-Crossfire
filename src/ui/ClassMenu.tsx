import { useEffect, useRef } from 'react';
import { TDM_CLASSES, TDM_CLASS_ORDER, TDM_PRIMARY_WEAPONS, THROWABLES } from '../game/classes';
import { WEAPONS } from '../game/config';
import { KILLSTREAK_ORDER, KILLSTREAKS } from '../game/killStreak';
import type { KillstreakId, MatchConfig, TdmClassId, PrimaryWeapon } from '../game/types';
import { CLASS_BACKGROUNDS } from './classBackgrounds';
import { ClassGlyph, SkillIcon, ThrowableIcon } from './icons';
import { BackIcon } from './uiIcons';

export type ClassMenuMode = 'pre' | 'live';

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
 * Layout: full-bleed background art for the selected class, BACK top-left, and a
 * right-side 3/5 panel with class tabs + DEPLOY on the first row and the selected
 * class's loadout and skill details below.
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
  const shortGun = 'pistol';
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
        if (active instanceof HTMLButtonElement && active.closest('.weapon-choices')) active.click();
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
  {
    const primary = WEAPONS[mainGun];
    const secondary = WEAPONS[shortGun];
    return (
      <div className="armoury" ref={panelRef} role="dialog" aria-modal="true" aria-label={title}>
        <div className="armoury-art" aria-hidden="true">
          {TDM_CLASS_ORDER.map(id => (
            <img key={id} src={CLASS_BACKGROUNDS[id]} alt="" draggable={false}
              className={'class-select-bg-img' + (id === selected ? ' is-active' : '')} />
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
            {TDM_CLASS_ORDER.map(id => (
              <button type="button" key={id} aria-pressed={selected === id}
                className="armoury-tab"
                onClick={() => onSelect(id)}>
                <ClassGlyph classId={id} size={18} /> {TDM_CLASSES[id].name}
              </button>
            ))}
        </nav>
        <div className="folio">
          <header><span>{match.playerTeam} team　 /　 {title}</span>
            <span>{match.mapId === 'spooky-house' ? 'Zombie survival' : 'Team deathmatch'}</span>
          </header>
          <article key={selected} aria-live="polite">
            <h2>{selectedDef.name}</h2>
            <p>{selectedDef.tagline}</p>
            <section className="loadout-section" aria-label="Sidearm">
              <div className="armoury-primary loadout-heading">
                <div><small>01　 /　 SIDEARM · {secondary.mode}</small>
                  <strong>{secondary.name}</strong>
                  <span>{secondary.damage} DMG　{secondary.magSize} MAG　{secondary.range}m</span></div>
                <img src={import.meta.env.BASE_URL + 'guns/pistol.png'} alt="" />
              </div>
              <div className="weapon-choices sidearm-choices" role="group" aria-label="Sidearm">
                <button type="button" aria-pressed="true" aria-label={'Sidearm: ' + secondary.name + ', selected'}>
                  <img src={import.meta.env.BASE_URL + 'guns/small/pistol.png'} alt="" /><span>PISTOL</span>
                </button>
              </div>
            </section>
            <section className="loadout-section" aria-label="Primary weapon">
              <div className="armoury-primary loadout-heading">
                <div><small>02　 /　 PRIMARY · {primary.mode}{gamepadMode ? '　 /　 Y TO CHANGE' : ''}</small>
                  <strong>{primary.name}</strong>
                  <span>{primary.damage} DMG　{primary.magSize} MAG　{primary.range}m</span>
                </div>
                <img src={import.meta.env.BASE_URL + 'guns/' + mainGun + '.png'} alt="" />
              </div>
              <div className="weapon-choices primary-choices" role="group" aria-label="Primary weapon">
                {TDM_PRIMARY_WEAPONS.map(id => <button key={id} type="button"
                  aria-pressed={mainGun === id} onClick={() => onPrimarySelect(id)}>
                  <img src={import.meta.env.BASE_URL + 'guns/small/' + id + '.png'} alt="" />
                  <span>{id === 'lmg' ? 'HMG' : id === 'rifle' ? 'RIFLE' : id.toUpperCase()}</span>
                </button>)}
              </div>
            </section>
            {zombie ? <p className="survival-note">Survival uses its own rules. Class skills and throwables are unavailable.</p> :
              <>
                <section className="loadout-section class-ability" aria-label="Class skill">
                  <div className="armoury-primary loadout-heading">
                    <div><small>03　 /　 CLASS SKILL · {gamepadMode ? 'LB' : 'KEY 3'}</small>
                      <strong>{selectedDef.skillName}</strong>
                      <span>{selectedDef.skillCooldown}s COOLDOWN</span></div>
                    <span className="ability-icon"><SkillIcon skill={selectedDef.skillId} size={34} /></span>
                  </div>
                  <p>{selectedDef.skillBlurb}</p>
                </section>
                <section className="loadout-section killstreak-section" aria-label="Killstreak reward">
                  <div className="armoury-primary loadout-heading">
                    <div><small>04　 /　 KILLSTREAK · {gamepadMode ? 'D-PAD UP' : 'KEY 4'}</small>
                      <strong>{KILLSTREAKS[killstreak].name}</strong>
                      <span>2+ STREAK TO CHARGE · FULL AT 5</span></div>
                  </div>
                  <div className="killstreak-choices" role="group" aria-label="Killstreak">
                    {KILLSTREAK_ORDER.map(id => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={killstreak === id}
                        onClick={() => onKillstreakSelect(id)}
                      >
                        <span>{KILLSTREAKS[id].shortName}</span>
                      </button>
                    ))}
                  </div>
                  <p className="killstreak-blurb">{KILLSTREAKS[killstreak].blurb}</p>
                </section>
              </>}
            <details>
              <summary>Equipment details</summary>
              <p>{primary.name} · {primary.mode} · {primary.damage} DMG · {primary.magSize} MAG</p>
              <p>{secondary.name} · {secondary.mode} · {secondary.damage} DMG · {secondary.magSize} MAG · {secondary.range}m</p>
              {!zombie && <p>{gamepadMode ? 'RB' : 'G'} · {throwable.name}　{throwable.blurb}</p>}
            </details>
          </article>
          <footer>
            <div>
              {mode === 'live' && <small>Now · {currentClassId} {pendingClassId && ' / Next · ' + pendingClassId}</small>}
              {!zombie && <b><ThrowableIcon throwable={selectedDef.throwableId} size={16} />{throwable.name} ×{selectedDef.throwableCount}</b>}
            </div>
            <button type="button" className="ui-cta" onClick={onConfirm}>{confirmLabel}　→</button>
          </footer>
        </div>
      </div>
    );
  }
}
