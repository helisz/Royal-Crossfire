import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { formatTime, KILL_SKULL_DISPLAY_MS, WEAPONS } from '../game/config';
import { DEFAULT_TDM_CLASS, TDM_CLASSES, THROWABLES } from '../game/classes';
import { KILLSTREAKS } from '../game/killStreak';
import { ADS_OPTIC_HIDE_CROSSHAIR_AT, keepsFullCrosshairInAds } from '../game/ads';
import { damageWorldBearing, normalizeRadians, relativeDamageAngle } from '../game/damageDirection';
import type { GameStore } from '../game/store';
import type { BannerTone, GameSnapshot, KillCause } from '../game/types';
import { Minimap } from './Minimap';
import { HudPlaque } from './primitives';
import { ScoreboardTable } from './ScoreboardTable';
import {
  HeadshotIcon,
  SkullIcon,
  SkillIcon,
  CrownIcon,
  TargetIcon,
  ThrowableIcon,
  WeaponIcon,
} from './icons';
import { CoinIcon } from './uiIcons';

interface HudProps {
  store: GameStore;
  snapshot: GameSnapshot;
  gore: boolean;
  showFps?: boolean;
  touchMode?: boolean;
  gamepadMode?: boolean;
  onRespawnNow?: () => void;
  onOpenClass?: () => void;
}

interface HitmarkerState {
  id: number;
  kill: boolean;
  headshot: boolean;
  flash?: boolean;
}

interface BannerState {
  id: number;
  text: string;
  sub?: string;
  tone: BannerTone;
  duration: number;
}

interface KillPopupState {
  id: number;
  text: string;
  headshot: boolean;
  streak: number;
}

interface KillSkullState {
  id: number;
  headshot: boolean;
}

interface HitFlashState {
  id: number;
  damage: number;
  lethal: boolean;
}

interface DamageDirState {
  id: number;
  /** World bearing = atan2(dx, -dz). Null renders a full-ring pulse (omni/self damage). */
  bearing: number | null;
  shieldOnly: boolean;
  version: number;
}

function buildDamageArcPath(halfAngle = Math.PI / 7, innerR = 42.5, outerR = 49): string {
  const point = (r: number, angle: number): [number, number] => [
    Number((50 + Math.sin(angle) * r).toFixed(2)),
    Number((50 - Math.cos(angle) * r).toFixed(2)),
  ];
  const os = point(outerR, -halfAngle);
  const oe = point(outerR, halfAngle);
  const ie = point(innerR, halfAngle);
  const is = point(innerR, -halfAngle);
  return [
    `M ${os[0]} ${os[1]}`,
    `A ${outerR} ${outerR} 0 0 1 ${oe[0]} ${oe[1]}`,
    `L ${ie[0]} ${ie[1]}`,
    `A ${innerR} ${innerR} 0 0 0 ${is[0]} ${is[1]}`,
    'Z',
  ].join(' ');
}

const DAMAGE_ARC_PATH = buildDamageArcPath();

function KillSkullBadge({ headshot }: { headshot: boolean }) {
  const accent = headshot ? '#A63A32' : '#B89455';
  const rays = [
    '44,2 49,25 44,31 39,25',
    '44,86 49,63 44,57 39,63',
    '2,44 25,39 31,44 25,49',
    '86,44 63,39 57,44 63,49',
    '12,12 31,24 33,31 26,33',
    '76,12 57,24 55,31 62,33',
    '12,76 31,64 33,57 26,55',
    '76,76 57,64 55,57 62,55',
  ];
  return (
    <svg
      className="kill-badge-svg"
      viewBox="0 0 88 88"
      width="42"
      height="42"
      aria-hidden="true"
      focusable="false"
    >
      {/* Flat ink-and-brass sunburst rays behind the medallion */}
      <g fill={accent} stroke="#2B241E" strokeWidth="1.8" strokeLinejoin="round">
        {rays.map((points) => (
          <polygon key={points} points={points} />
        ))}
      </g>
      {/* Riveted parchment medallion */}
      <circle cx="44" cy="44" r="29" fill={accent} stroke="#2B241E" strokeWidth="3" />
      <circle cx="44" cy="44" r="23.5" fill="#D6BE96" stroke="#2B241E" strokeWidth="2.2" />
      <circle cx="44" cy="44" r="23.5" fill="none" stroke="#B89455" strokeWidth="1.2" strokeDasharray="4 4" opacity="0.85" />
      {headshot && (
        <path
          d="M31.5 22.5l5.5 5.2 7-8.2 7 8.2 5.5-5.2-2.2 9.4H33.7z"
          fill="#B89455"
          stroke="#2B241E"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
      {/* Hand-inked skull */}
      <g className="kill-skull-group" transform={headshot ? 'translate(0, 3)' : 'translate(0, 0)'}>
        <path
          d="M44 25c-9.4 0-15.6 6.2-15.6 14.4 0 4.8 2.1 8.4 5.1 10.8v4.2c0 2.1 1.7 3.8 3.8 3.8h1.6v3.6h10.2v-3.6h1.6c2.1 0 3.8-1.7 3.8-3.8v-4.2c3-2.4 5.1-6 5.1-10.8C59.6 31.2 53.4 25 44 25z"
          fill="#EFE5CE"
          stroke="#2B241E"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        <path d="M32.6 37.4l8.6 2.8-2 5-7-2.1z" fill="#2B241E" />
        <path d="M55.4 37.4l-8.6 2.8 2 5 7-2.1z" fill="#2B241E" />
        <circle cx="36.8" cy="41.4" r="1.8" fill={accent} />
        <circle cx="51.2" cy="41.4" r="1.8" fill={accent} />
        <path d="M44 46l-2.4 5h4.8z" fill="#2B241E" />
        <path d="M38.8 55.4v6.8M42.3 55.4v6.8M45.7 55.4v6.8M49.2 55.4v6.8" stroke="#2B241E" strokeWidth="1.9" strokeLinecap="round" />
      </g>
    </svg>
  );
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Display name for a kill cause (guns plus the slot-3 frag grenade). */
function killCauseLabel(cause: KillCause): string {
  if (cause === 'grenade') return 'GRENADE';
  if (cause === 'killstreak') return 'KILLSTREAK';
  return WEAPONS[cause]?.shortName ?? cause;
}


function BloodSplatter() {
  return (
    <svg
      className="blood-splatter"
      viewBox="0 0 1440 900"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <g id="fb-blood-cluster">
          <path
            d="M10 22C40 -8 80 -14 114 6C146 2 170 34 156 62C184 82 162 112 132 116C122 148 80 154 52 136C26 152 -2 138 -4 110C-30 96 -28 64 -8 50C-22 30 2 12 10 22Z"
            fill="#A63A32"
          />
          <path d="M52 136C62 168 54 188 72 218" fill="none" stroke="#A63A32" strokeWidth="10" strokeLinecap="round" />
          <path d="M132 116C150 136 146 170 164 196" fill="none" stroke="#A63A32" strokeWidth="6" strokeLinecap="round" />
          <path d="M-4 110C-14 128 -6 146 -16 160" fill="none" stroke="#A63A32" strokeWidth="5" strokeLinecap="round" />
          <circle cx="160" cy="34" r="12" fill="#A63A32" />
          <circle cx="184" cy="44" r="5" fill="#A63A32" />
          <circle cx="176" cy="72" r="7" fill="#A63A32" />
          <circle cx="-18" cy="42" r="9" fill="#A63A32" />
          <circle cx="-30" cy="88" r="4" fill="#A63A32" />
          <circle cx="210" cy="124" r="6" fill="#A63A32" />
          <circle cx="102" cy="170" r="4" fill="#A63A32" />
          <circle cx="38" cy="168" r="5" fill="#A63A32" />
          <circle cx="196" cy="10" r="3.5" fill="#A63A32" />
          <path d="M0 50C12 44 22 52 20 62C16 74 -4 74 -8 62Z" fill="#A63A32" />
        </g>
      </defs>
      <use href="#fb-blood-cluster" transform="translate(-36 -44) scale(1.28)" />
      <use href="#fb-blood-cluster" transform="translate(1486 12) scale(-1.12 1.12)" />
      <use href="#fb-blood-cluster" transform="translate(1452 952) rotate(180) scale(1.08)" />
      <use href="#fb-blood-cluster" transform="translate(248 968) scale(-0.96 -0.96)" />
      <g fill="#A63A32">
        <circle cx="1010" cy="84" r="5" />
        <circle cx="1064" cy="126" r="3" />
        <circle cx="962" cy="210" r="3.5" />
        <circle cx="1410" cy="310" r="4" />
        <circle cx="1380" cy="364" r="2.5" />
        <circle cx="54" cy="304" r="5" />
        <circle cx="94" cy="356" r="2.8" />
        <circle cx="28" cy="626" r="4" />
        <circle cx="575" cy="878" r="4.5" />
        <circle cx="634" cy="836" r="2.6" />
        <circle cx="878" cy="958" r="3.5" />
      </g>
      <g fill="none" stroke="#A63A32" strokeLinecap="round">
        <path d="M1362 0C1372 34 1358 52 1372 84" strokeWidth="5" />
        <path d="M0 536C22 546 34 540 52 552" strokeWidth="4" />
      </g>
    </svg>
  );
}

export function Hud({
  store,
  snapshot,
  gore,
  showFps = false,
  touchMode = false,
  gamepadMode = false,
  onRespawnNow,
  onOpenClass,
}: HudProps) {
  const { player, blueScore, redScore, timeLeft, scoreLimit, feed, weapons, scoreRows, zombie } = snapshot;
  const zombieRun = !!zombie;
  const castle = snapshot.mapId === 'de-castle';
  const [hitmarker, setHitmarker] = useState<HitmarkerState | null>(null);
  const [immuneNotice, setImmuneNotice] = useState<{ id: number } | null>(null);
  const [shieldPing, setShieldPing] = useState<{ id: number } | null>(null);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [killPopup, setKillPopup] = useState<KillPopupState | null>(null);
  const [killSkulls, setKillSkulls] = useState<KillSkullState[]>([]);
  const [hitFlash, setHitFlash] = useState<HitFlashState | null>(null);
  const [shieldBreak, setShieldBreak] = useState<{ id: number } | null>(null);
  const [scopeFlash, setScopeFlash] = useState<{ id: number; color: string } | null>(null);
  const [damageDirs, setDamageDirs] = useState<DamageDirState[]>([]);
  const damageDirsRef = useRef<DamageDirState[]>([]);
  const [showScore, setShowScore] = useState(false);
  const seq = useRef(0);
  const timers = useRef<Record<string, number | null>>({});
  const [fps, setFps] = useState<number | null>(null);

  const schedule = (key: string, fn: () => void, ms: number) => {
    const prev = timers.current[key];
    if (prev) window.clearTimeout(prev);
    timers.current[key] = window.setTimeout(fn, ms);
  };

  const addDamageDirection = (event: {
    damage: number;
    fromX?: number;
    fromZ?: number;
    attackerId?: string;
    shieldOnly?: boolean;
  }) => {
    const snap = store.getSnapshot();
    const playerBlip = snap.radar.find((b) => b.isPlayer);
    let bearing: number | null = null;
    if (
      event.fromX !== undefined &&
      event.fromZ !== undefined &&
      playerBlip &&
      event.attackerId !== 'self'
    ) {
      const dx = event.fromX - playerBlip.x;
      const dz = event.fromZ - playerBlip.z;
      if (Math.hypot(dx, dz) >= 0.75) bearing = damageWorldBearing(dx, dz);
    }
    const shieldOnly = !!event.shieldOnly;
    const current = damageDirsRef.current;
    let merged: DamageDirState | null = null;
    for (const existing of current) {
      if (existing.bearing === null || bearing === null) {
        if (existing.bearing === null && bearing === null) {
          merged = existing;
          break;
        }
        continue;
      }
      if (Math.abs(normalizeRadians(existing.bearing - bearing)) <= 0.24) {
        merged = existing;
        break;
      }
    }
    seq.current++;
    const version = seq.current;
    let next: DamageDirState[];
    if (merged) {
      const mergedId = merged.id;
      next = current.map((item) =>
        item.id === mergedId
          ? {
              ...item,
              shieldOnly: item.shieldOnly && shieldOnly,
              version,
            }
          : item,
      );
    } else {
      next = [
        ...current.slice(-5),
        { id: version, bearing, shieldOnly, version },
      ];
    }
    damageDirsRef.current = next;
    setDamageDirs(next);
    const id = merged ? merged.id : version;
    schedule('damage-dir-' + id, () => {
      const filtered = damageDirsRef.current.filter((item) => item.id !== id);
      damageDirsRef.current = filtered;
      setDamageDirs(filtered);
    }, 1150);
  };

  useEffect(() => {
    const off = store.subscribeEvents((event) => {
      if (event.type === 'hitmarker') {
        seq.current++;
        const hitId = seq.current;
        setHitmarker({
          id: hitId,
          kill: event.kill,
          headshot: event.headshot,
          flash: event.flash,
        });
        schedule(
          'hitmarker',
          () =>
            setHitmarker((current) => (current && current.id === hitId ? null : current)),
          event.flash ? 360 : event.kill ? 460 : 260,
        );
        if (event.shield) {
          setShieldPing({ id: seq.current });
          schedule('shieldping', () => setShieldPing(null), 460);
        }
      } else if (event.type === 'immune') {
        seq.current++;
        setImmuneNotice({ id: seq.current });
        schedule('immune', () => setImmuneNotice(null), 380);
      } else if (event.type === 'player-hit') {
        seq.current++;
        setHitFlash({ id: seq.current, damage: event.damage, lethal: event.lethal });
        schedule('hitflash', () => setHitFlash(null), event.lethal ? 900 : 480);
        addDamageDirection(event);
      } else if (event.type === 'shield-break') {
        seq.current++;
        setShieldBreak({ id: seq.current });
        schedule('shieldbreak', () => setShieldBreak(null), 460);
      } else if (event.type === 'banner') {
        seq.current++;
        setBanner({
          id: seq.current,
          text: event.text,
          sub: event.sub,
          tone: event.tone,
          duration: event.duration ?? 2000,
        });
        schedule('banner', () => setBanner(null), (event.duration ?? 2000) + 150);
      } else if (event.type === 'kill-popup') {
        seq.current++;
        const skullId = seq.current;
        // BF1-style: every kill adds its own skull in a horizontal row; each skull has a fixed
        // lifetime (older skulls are not refreshed by later kills) and disappears independently.
        setKillSkulls((prev) => [...prev, { id: skullId, headshot: event.headshot }]);
        const skullTimerKey = `killskull-${skullId}`;
        schedule(
          skullTimerKey,
          () => {
            setKillSkulls((prev) => prev.filter((skull) => skull.id !== skullId));
            delete timers.current[skullTimerKey];
          },
          KILL_SKULL_DISPLAY_MS,
        );
        setKillPopup({
          id: skullId,
          text: event.text,
          headshot: event.headshot,
          streak: event.streak ?? 1,
        });
        schedule('killpopup', () => setKillPopup(null), KILL_SKULL_DISPLAY_MS);
      } else if (event.type === 'scope-flash') {
        seq.current++;
        setScopeFlash({ id: seq.current, color: event.color });
        schedule('scopeflash', () => setScopeFlash(null), Math.max(90, Math.round(event.duration * 1000) + 40));
      }
    });
    return () => {
      off();
      for (const key of Object.keys(timers.current)) {
        const id = timers.current[key];
        if (id) window.clearTimeout(id);
      }
      timers.current = {};
    };
  }, [store]);

  useEffect(() => {
    if (snapshot.phase !== 'playing') {
      damageDirsRef.current = [];
      setDamageDirs([]);
    }
  }, [snapshot.phase]);

  useEffect(() => {
    if (snapshot.phase !== 'playing' || zombieRun) {
      setShowScore(false);
      return;
    }
    const handleDown = (event: KeyboardEvent) => {
      if (event.code === 'Tab') {
        event.preventDefault();
        setShowScore(true);
      }
    };
    const handleUp = (event: KeyboardEvent) => {
      if (event.code === 'Tab') setShowScore(false);
    };
    const handleBlur = () => setShowScore(false);
    window.addEventListener('keydown', handleDown);
    window.addEventListener('keyup', handleUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleDown);
      window.removeEventListener('keyup', handleUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [snapshot.phase, zombieRun]);

  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      frames++;
      const elapsed = now - last;
      if (elapsed >= 500) {
        setFps(Math.round((frames * 1000) / elapsed));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const def = WEAPONS[player.weaponId];
  const tdmClass = TDM_CLASSES[player.classId] ?? TDM_CLASSES[DEFAULT_TDM_CLASS];
  const pendingClass = !zombieRun && player.pendingClassId !== player.classId ? TDM_CLASSES[player.pendingClassId] : null;
  const nextLifeClass = TDM_CLASSES[player.pendingClassId] ?? tdmClass;
  const throwableDef = !zombieRun && player.throwableId ? THROWABLES[player.throwableId] : null;
  const skillCooling = !zombieRun && player.skillCooldown > 0;
  const activeWeaponIndex = Math.max(
    0,
    weapons.findIndex((w) => w.active),
  );
  const switchWeapon =
    weapons.length > 1 ? weapons[(activeWeaponIndex + 1) % weapons.length] : null;
  const dangerThreshold = player.maxHealth * 0.25;
  const lowHealth =
    player.alive && player.danger
      ? 0.35 + 0.65 * clamp01((dangerThreshold - player.health) / Math.max(1, dangerThreshold))
      : 0;
  const weaponType = def.weaponType;
  const sniperScoped = player.alive && player.scoped && weaponType === 'sniper' && player.adsProgress >= 0.999;
  const aiming = player.alive && player.scoped;
  const ads = aiming && weaponType !== 'sniper';
  // The HMG keeps the full non-ADS crosshair (dot + four bars, same styles) while aiming.
  // Other ADS weapons keep their existing iron-sight dot-only / 3D optic behavior.
  const fullCrosshairInAds = keepsFullCrosshairInAds(player.weaponId);
  const ironSightsCastle =
    snapshot.mapId === 'de-castle' &&
    (player.weaponId === 'smg' || player.weaponId === 'pistol' || player.weaponId === 'shotgun');
  const adsOpticWeapon =
    player.weaponId === 'lmg' ||
    (!ironSightsCastle && (player.weaponId === 'smg' || player.weaponId === 'pistol'));
  const adsOpticActive =
    player.alive &&
    player.scoped &&
    adsOpticWeapon &&
    !player.reloading &&
    !player.switching;
  const adsHideCrosshair =
    !fullCrosshairInAds && adsOpticActive && player.adsProgress >= ADS_OPTIC_HIDE_CROSSHAIR_AT;
  const respawnProgress = clamp01(1 - player.respawnIn / 3);
  const crosshairStyle = { '--gap': `${player.spreadPx}px` } as CSSProperties;

  if (player.killstreakActive === 'cruise') {
    const alt = Math.max(0, snapshot.cruiseAlt ?? 0);
    const spd = Math.max(0, snapshot.cruiseSpeed ?? 0);
    const elapsed = Math.max(0, snapshot.cruiseElapsed ?? 0);
    const introOpacity = Math.max(0, Math.min(1, 1 - elapsed / 0.5));
    const titleOpacity = elapsed < 1.8 ? 1 : Math.max(0, 1 - (elapsed - 1.8) / 0.6);
    const altPct = Math.min(100, (alt / 60) * 100);
    const spdPct = Math.min(100, (spd / 70) * 100);
    return (
      <div className="hud-root">
        <div
          className="ks-cruise-overlay"
          role="status"
          aria-label="Cruise missile overhead view"
        >
          {introOpacity > 0.01 && (
            <div
              className="ks-cruise-intro"
              style={{ opacity: introOpacity }}
              aria-hidden="true"
            />
          )}
          {titleOpacity > 0.01 && (
            <div
              className="ks-cruise-title"
              style={{ opacity: titleOpacity }}
            >
              CRUISE MISSILE DROPPED
            </div>
          )}

          <div className="ks-cruise-gauge ks-cruise-gauge--alt" aria-label={`Altitude ${alt} meters`}>
            <span className="ks-cruise-gauge-label">ALT</span>
            <div className="ks-cruise-gauge-track">
              <div className="ks-cruise-gauge-ticks" aria-hidden="true" />
              <div className="ks-cruise-gauge-fill" style={{ height: `${altPct}%` }} />
            </div>
            <strong className="ks-cruise-gauge-val">{alt}m</strong>
          </div>

          <div className="ks-cruise-gauge ks-cruise-gauge--spd" aria-label={`Speed ${spd} meters per second`}>
            <span className="ks-cruise-gauge-label">SPD</span>
            <div className="ks-cruise-gauge-track">
              <div className="ks-cruise-gauge-ticks" aria-hidden="true" />
              <div className="ks-cruise-gauge-fill" style={{ height: `${spdPct}%` }} />
            </div>
            <strong className="ks-cruise-gauge-val">{spd}m/s</strong>
          </div>

          {(snapshot.cruiseTargets ?? []).map((t) => (
            <div
              key={t.id}
              className="ks-cruise-box"
              style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%` }}
              aria-hidden="true"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={`hud-root${sniperScoped ? ' is-scoped' : ''}${ads ? ' is-ads' : ''}${zombieRun ? ' is-zombie' : ''}`}>
      {snapshot.phase === 'playing' && (
        <div className="fps-counter typo-hud-number" aria-label="Frames per second">
          {fps ?? '--'} FPS
        </div>
      )}
      {damageDirs.length > 0 && (
        <div className="damage-dir-layer" aria-hidden="true">
          {damageDirs.map((indicator) => {
            const rotation = relativeDamageAngle(indicator.bearing, snapshot.viewYaw);
            return (
              <div
                key={indicator.id}
                className={
                  'damage-dir' +
                  (indicator.shieldOnly ? ' is-shield' : ' is-health') +
                  (indicator.bearing === null ? ' is-omni' : '')
                }
                style={{ '--damage-rot': `${rotation}rad` } as CSSProperties}
              >
                <div key={indicator.version} className="damage-dir-anim">
                  <svg viewBox="0 0 100 100" focusable="false">
                    {indicator.bearing === null ? (
                      <circle
                        cx="50"
                        cy="50"
                        r="46"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.6"
                      />
                    ) : (
                      <path d={DAMAGE_ARC_PATH} fill="currentColor" stroke="rgba(255,255,255,0.35)" strokeWidth="0.35" />
                    )}
                  </svg>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {sniperScoped && (
        <div className="scope-overlay" aria-hidden="true">
          <div className="scope-lens">
            <span className="scope-line scope-line--h" />
            <span className="scope-line scope-line--v" />
            <span className="scope-hash scope-hash--l1" />
            <span className="scope-hash scope-hash--l2" />
            <span className="scope-hash scope-hash--r1" />
            <span className="scope-hash scope-hash--r2" />
            <span className="scope-hash scope-hash--u1" />
            <span className="scope-hash scope-hash--d1" />
            <span className="scope-dot" />
          </div>
        </div>
      )}

      {gore && player.alive && lowHealth > 0 && (
        <div className="low-health-vignette" style={{ opacity: lowHealth }} aria-hidden="true" />
      )}

      {hitFlash && (
        <div
          key={`hit-${hitFlash.id}`}
          className={`damage-flash${gore ? ' damage-flash--gore' : ''}${hitFlash.lethal ? ' is-lethal' : ''}`}
          aria-hidden="true"
        />
      )}

      {shieldBreak && (
        <div key={`shield-break-${shieldBreak.id}`} className="shield-break-flash" aria-hidden="true" />
      )}

      {gore && hitFlash && (
        <div key={`splat-${hitFlash.id}`} className={`blood-splatter-wrap${hitFlash.lethal ? ' is-lethal' : ''}`}>
          <BloodSplatter />
        </div>
      )}

      {scopeFlash && (
        <div
          key={`scope-flash-${scopeFlash.id}`}
          className="scope-edge-flash"
          style={{ '--scope-flash-color': scopeFlash.color } as CSSProperties}
          aria-hidden="true"
        />
      )}

      {showFps && snapshot.fps > 0 && (
        <div className="hud-fps-badge hud-plaque typo-hud-number" aria-label={`Framerate ${snapshot.fps} FPS`}>
          {snapshot.fps} FPS
        </div>
      )}

      {zombie ? (
        <header className="hud-top hud-top--zombie">
          <div
            className="zombie-wave-pill"
            aria-label={'Wave ' + zombie.wave + ', ' + zombie.remaining + ' left, ' + zombie.kills + ' kills, ' + zombie.points + ' points'}
          >
            <strong className="zombie-wave-number typo-hud-number">{'W' + zombie.wave}</strong>
            <div className="zombie-wave-right">
              <span title="Remaining"><SkullIcon size={14} /><b className="typo-hud-number">{zombie.remaining}</b></span>
              <span title="Kills"><TargetIcon size={14} /><b className="typo-hud-number">{zombie.kills}</b></span>
              <span title="Points"><CoinIcon size={14} /><b className="typo-hud-number">{zombie.points}</b></span>
            </div>
          </div>
          {zombie.boss && (
            <div className="zombie-boss-panel" role="group" aria-label={`${zombie.boss.name} health`}>
              <div className="zombie-boss-head">
                <span>{zombie.boss.name.toUpperCase()}</span>
              </div>
              <div className="zombie-boss-track">
                <span style={{ width: `${clamp01(zombie.boss.health / zombie.boss.maxHealth) * 100}%` }} />
              </div>
            </div>
          )}
        </header>
      ) : (
        <header className="hud-top">
          {castle ? (
            <div className="scoreboard-pill court-score" aria-label={`Blue ${blueScore}, red ${redScore}, first to ${scoreLimit}`}>
              <b className="court-blue" key={'b'+blueScore}><CrownIcon size={16}/>{blueScore}</b>
              <div className={timeLeft <= 30 ? 'urgent' : ''}>{formatTime(timeLeft)}<small>FIRST TO {scoreLimit}</small></div>
              <b className="court-red" key={'r'+redScore}>{redScore}<CrownIcon size={16}/></b>
            </div>
          ) : (
          <HudPlaque className="scoreboard-pill" aria-label="Match score">
            <div className="score-side score-side--blue">
              <span className="score-team typo-hud-label">BLUE</span>
              <span className="team-shield team-shield--blue">
                <span className="score-value typo-hud-number">{blueScore}</span>
              </span>
            </div>
            <div className="score-middle">
              <span className={`match-timer typo-hud-number${timeLeft <= 30 && snapshot.phase === 'playing' ? ' is-low' : ''}`}>
                {formatTime(timeLeft)}
              </span>
              <span className="match-rule">FIRST TO {scoreLimit}</span>
            </div>
            <div className="score-side score-side--red">
              <span className="team-shield team-shield--red">
                <span className="score-value typo-hud-number">{redScore}</span>
              </span>
              <span className="score-team typo-hud-label">RED</span>
            </div>
          </HudPlaque>
          )}
        </header>
      )}

      {!zombieRun && <Minimap mapId={snapshot.mapId} blips={snapshot.radar} />}

      <div className="kill-feed" aria-live="polite">
        {feed
          .slice()
          .reverse()
          .map((entry) => (
            <div
              key={entry.id}
              className={`feed-item${entry.playerKill ? ' is-player-kill' : ''}${entry.playerDeath ? ' is-player-death' : ''}`}
            >
              <span className={`feed-name feed-name--${entry.killerTeam}`}>{entry.killer}</span>
              <span className="feed-weapon" title={killCauseLabel(entry.weaponId)}>
                <WeaponIcon weapon={entry.weaponId} size={34} />
              </span>
              {entry.headshot && (
                <span className="feed-headshot" title="Headshot">
                  <HeadshotIcon size={14} />
                </span>
              )}
              <span className={`feed-name feed-name--${entry.victimTeam}`}>{entry.victim}</span>
            </div>
          ))}
      </div>

      {!sniperScoped && player.alive && !adsHideCrosshair && (
        <div className={`crosshair${hitmarker ? ' has-hit' : ''}${ads && !fullCrosshairInAds ? ' is-ads' : ''}`} style={crosshairStyle} aria-hidden="true">
          <span className="crosshair-bar crosshair-bar--top" />
          <span className="crosshair-bar crosshair-bar--bottom" />
          <span className="crosshair-bar crosshair-bar--left" />
          <span className="crosshair-bar crosshair-bar--right" />
          <span className="crosshair-dot" />
        </div>
      )}
      {snapshot.phase === 'playing' &&
        player.alive &&
        player.killstreakReady &&
        !player.killstreakActive && (
          <div className="ks-ready-hint" role="status" aria-live="polite">
            KILLSTREAK READY
          </div>
        )}

      {hitmarker && (
        <div
          key={hitmarker.id}
          className={`hitmarker${hitmarker.kill ? ' is-kill' : ''}${hitmarker.headshot ? ' is-head' : ''}${hitmarker.flash ? ' is-flash' : ''}`}
          aria-hidden="true"
          onAnimationEnd={(event) => {
            if (event.target !== event.currentTarget) return;
            const finishedId = hitmarker.id;
            setHitmarker((current) => (current && current.id === finishedId ? null : current));
          }}
        >
          <span />
          <span />
          <span />
          <span />
        </div>
      )}

      {shieldPing && (
        <div key={shieldPing.id} className="shield-hit-indicator" aria-hidden="true">
          <svg viewBox="0 0 16 18" focusable="false">
            <path
              d="M8 1.2 14.4 3.7v5.1c0 3.9-2.7 6.8-6.4 8.4-3.7-1.6-6.4-4.5-6.4-8.4V3.7L8 1.2Z"
              fill="currentColor"
              stroke="rgba(6, 24, 42, 0.9)"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}

      {immuneNotice && (
        <div key={`immune-${immuneNotice.id}`} className="immune-notice" role="status">
          IMMUNE
        </div>
      )}

      {killSkulls.length > 0 && (
        <div
          className={`kill-popup${killPopup?.headshot ? ' is-head' : ''}${killPopup && killPopup.streak >= 2 ? ' is-streak' : ''}`}
          style={{ '--kill-popup-duration': `${KILL_SKULL_DISPLAY_MS}ms` } as CSSProperties}
          aria-hidden="true"
        >
          <div className="kill-skull-row">
            {killSkulls.map((skull) => (
              <span
                key={skull.id}
                className={`kill-skull-slot${skull.headshot ? ' is-head' : ''}`}
              >
                <KillSkullBadge headshot={skull.headshot} />
              </span>
            ))}
          </div>
          {killPopup && (
            <span key={killPopup.id} className="kill-popup-label typo-comic-sfx">
              {killPopup.text}
            </span>
          )}
        </div>
      )}

      {snapshot.debugColliders && (
        <div className="debug-collider-badge" aria-live="polite">
          <span>COLLIDER WIREFRAME [F1]</span>
          <span className="debug-collider-row">
            <i className="debug-swatch debug-swatch--red" /> BulletHitbox
          </span>
          <span className="debug-collider-row">
            <i className="debug-swatch debug-swatch--green" /> PlayerCollider
          </span>
          <span className="debug-collider-row">
            <i className="debug-swatch debug-swatch--yellow" /> OutOfBounds
          </span>
        </div>
      )}

      {banner && (
        <div
          key={banner.id}
          className={`hud-banner hud-banner--${banner.tone}`}
          style={{ '--banner-duration': `${banner.duration}ms` } as CSSProperties}
          role="status"
        >
          {zombieRun ? <SkullIcon className="hud-banner-flake" size={26} /> : <CrownIcon className="hud-banner-flake" size={26} />}
          <span className="hud-banner-text">{banner.text}</span>
          {banner.sub && <span className="hud-banner-sub">{banner.sub}</span>}
        </div>
      )}

      <div
        className={`hud-health${player.danger ? ' is-danger' : ''}${player.health / Math.max(1, player.maxHealth) < 0.3 ? ' is-low-hp' : ''}`}
        aria-label={`Shield ${Math.round(clamp01(player.shield / Math.max(1, player.maxShield)) * 100)}%, health ${Math.round(clamp01(player.health / Math.max(1, player.maxHealth)) * 100)}%`}
      >
        <div className="health-main">
          {touchMode && (
            <span className="hud-health-class">
              {zombieRun ? 'Survivor' : tdmClass.name}
            </span>
          )}
          {castle && <div className="court-condition">
            <span>✚ {Math.ceil(player.health)}</span>
            <span>◆ {Math.ceil(player.shield)}</span>
          </div>}
          <div className="vitals-bars">
            <div className="vitals-frame vitals-frame--shield">
              <div
                className="vitals-fill vitals-fill--shield"
                style={{ width: `${clamp01(player.shield / Math.max(1, player.maxShield)) * 100}%` }}
              />
            </div>
            <div className="vitals-frame vitals-frame--health">
              <div
                className="vitals-fill vitals-fill--health"
                style={{ width: `${clamp01(player.health / Math.max(1, player.maxHealth)) * 100}%` }}
              />
            </div>
          </div>
        </div>
        {pendingClass && (
          <span className="pending-class-chip" aria-live="polite" title={`Next life: ${pendingClass.name}`}>
            NEXT LIFE: {pendingClass.shortName}
          </span>
        )}
      </div>

      <div className="hud-weapon">
        <div className="weapon-readout hud-plaque">
          <span className="hud-label typo-hud-label">{def.shortName}</span>
          <div className="ammo-line">
            <span className={`ammo-mag typo-hud-number${player.ammo === 0 ? ' is-empty' : ''}`}>{player.ammo}</span>
            <span className="ammo-slash typo-hud-number">/</span>
            <span className={`ammo-reserve typo-hud-number${player.reserveAmmo === 0 ? ' is-empty' : ''}`}>
              {player.reserveAmmo}
            </span>
          </div>
          {castle && <div className="court-magazine" aria-hidden="true">
            <i style={{width: (100 * clamp01(player.ammo / Math.max(1,player.magSize)))+'%'}} />
          </div>}
          <div className="weapon-status">
            {player.reloading ? (
              <>
                <span className="status-text">RELOADING</span>
                <span className="reload-bar">
                  <span style={{ width: `${player.reloadProgress * 100}%` }} />
                </span>
              </>
            ) : player.switching ? (
              <span className="status-text">SWITCHING</span>
            ) : player.ammo === 0 && player.reserveAmmo === 0 ? (
              <span className="status-text status-text--warn">NO AMMO</span>
            ) : null}
          </div>
        </div>

        <div className={`weapon-slots${zombieRun ? '' : ' weapon-slots--tdm'}`} aria-label="Weapon loadout">
          {gamepadMode
            ? switchWeapon && (
                <div
                  key={switchWeapon.id}
                  className="weapon-slot weapon-slot--weapon weapon-slot--swap slot-card"
                  title={`Switch to ${switchWeapon.name}`}
                >
                  <span className="slot-key slot-key--pad">Y</span>
                  <WeaponIcon
                    weapon={switchWeapon.id}
                    size={60}
                    className="slot-icon slot-weapon-icon"
                  />
                </div>
              )
            : weapons.map((w, i) => (
                <div
                  key={w.id}
                  className={`weapon-slot weapon-slot--weapon slot-card${w.active ? ' is-active' : ''}`}
                  title={w.name}
                >
                  <span className="slot-key">{i + 1}</span>
                  <WeaponIcon
                    weapon={w.id}
                    size={60}
                    className="slot-icon slot-weapon-icon"
                  />
                </div>
              ))}
          {!zombieRun && (
            <>
              <div
                className={`weapon-slot weapon-slot--skill slot-card${skillCooling ? ' is-cooling' : ' is-ready'}`}
                title={`${tdmClass.skillName} skill`}
              >
                <span className={'slot-key' + (gamepadMode ? ' slot-key--pad' : '')}>
                  {gamepadMode ? 'LB' : '3'}
                </span>
                {player.skillId && <SkillIcon skill={player.skillId} size={14} className="slot-icon" />}
                <span className="slot-name">{tdmClass.skillName}</span>
              </div>
              {player.killstreakId && (
                <div
                  className={`weapon-slot weapon-slot--killstreak slot-card${player.killstreakReady ? ' is-ready' : ' is-charging'}${player.killstreakActive ? ' is-active' : ''}`}
                  title={KILLSTREAKS[player.killstreakId].name}
                >
                  <span className={'slot-key' + (gamepadMode ? ' slot-key--pad' : '')}>
                    {gamepadMode ? '▲' : '4'}
                  </span>
                  <span className="slot-name slot-ks-name">{KILLSTREAKS[player.killstreakId].shortName}</span>
                  <span className="slot-ks-bar" aria-hidden="true">
                    <span
                      className="slot-ks-bar-fill"
                      style={{ width: `${Math.min(100, player.killstreakCharge)}%` }}
                    />
                  </span>
                </div>
              )}
              <div
                className={`weapon-slot weapon-slot--throwable slot-card${player.throwableCount <= 0 ? ' is-empty' : ''}`}
                title={throwableDef ? `${throwableDef.name}, ${player.throwableCount} remaining` : 'No throwable'}
              >
                <span className={'slot-key' + (gamepadMode ? ' slot-key--pad' : '')}>
                  {gamepadMode ? 'RB' : 'G'}
                </span>
                {player.throwableId && (
                  <ThrowableIcon throwable={player.throwableId} size={14} className="slot-icon" />
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {touchMode && (
        <div
          className="hud-mobile-ammo"
          aria-label={
            def.shortName +
            ' ammunition, ' +
            player.ammo +
            ' in magazine, ' +
            player.reserveAmmo +
            ' in reserve'
          }
        >
          <span className="hud-mobile-weapon typo-hud-label">{castle && player.reloading ? 'RELOAD' : def.shortName}</span>
          {castle && player.reloading && <div className="court-mobile-progress" style={{width: player.reloadProgress * 100 + '%'}} />}
          <span className="hud-mobile-ammo-line">
            <span className={'hud-mobile-mag typo-hud-number' + (player.ammo === 0 ? ' is-empty' : '')}>{player.ammo}</span>
            <span className="hud-mobile-slash typo-hud-number">/</span>
            <span className={'hud-mobile-reserve typo-hud-number' + (player.reserveAmmo === 0 ? ' is-empty' : '')}>
              {player.reserveAmmo}
            </span>
          </span>
        </div>
      )}

      {!player.alive && !zombieRun && (
        <div className="death-overlay" role="alert">
          <div className="death-card">
            <div className="death-info">
              <div className="death-title-row">
                <SkullIcon size={36} />
                <h2 className="death-title">YOU DIED</h2>
              </div>
              <p className="death-cause">
                <span>{player.killerName || 'THE COLD'}</span>
                {player.killerWeapon && <span> · {killCauseLabel(player.killerWeapon)}</span>}
                {player.killerHeadshot && <HeadshotIcon size={13} />}
              </p>
              <div className="death-class-row">
                <span>RESPAWN AS</span>
                <strong>{nextLifeClass.shortName}</strong>
              </div>
              <div className="respawn-row">
                <span>RESPAWN</span>
                <strong className="typo-hud-number">{Math.max(0, player.respawnIn).toFixed(1)}s</strong>
              </div>
              <div className="respawn-bar">
                <span style={{ width: respawnProgress * 100 + '%' }} />
              </div>
            </div>
            {(onOpenClass || onRespawnNow) && (
              <div className="death-actions">
                {onOpenClass && (
                  <button
                    type="button"
                    className="ui-btn death-class-btn"
                    onClick={onOpenClass}
                  >
                    CHANGE CLASS
                  </button>
                )}
                {onRespawnNow && (
                  <button
                    type="button"
                    className="ui-btn ui-btn--primary death-respawn-btn"
                    onClick={onRespawnNow}
                  >
                    RESPAWN NOW
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {showScore && snapshot.phase === 'playing' && (
        <div className="scoreboard-overlay" role="dialog" aria-label="Scoreboard">
          <div className="scoreboard-card">
            <div className="scoreboard-head">
              <div>
                <h2>Scoreboard</h2>
              </div>
              <div className="scoreboard-score">
                <span className="score-blue">{blueScore}</span>
                <span className="score-dash">—</span>
                <span className="score-red">{redScore}</span>
              </div>
            </div>
            <ScoreboardTable rows={scoreRows} compact />
          </div>
        </div>
      )}
      {player.killstreakActive === 'laser' && (
        <div className="ks-laser-hint" role="status" aria-live="polite">
          <strong>CLUSTER DESIGNATOR</strong>
          <span>FIRE to mark target · 3s laser lock then 3-wave airstrike</span>
        </div>
      )}

      {typeof snapshot.attackerFx === 'number' && (
        <div
          className="ks-attacker-overlay"
          style={{ '--ks-p': snapshot.attackerFx } as CSSProperties}
          aria-hidden="true"
        >
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <div
              key={deg}
              className="ks-arrow"
              style={{ '--ks-angle': `${deg}deg` } as CSSProperties}
            >
              <span className="ks-arrow-head" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
