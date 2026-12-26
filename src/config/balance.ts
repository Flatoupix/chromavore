// ═══════════════════════════════════════════════════════════════
//  CHROMAVORE — BALANCE FORMULAS
//  Shared by the game and the headless simulator so they cannot drift apart.
// ═══════════════════════════════════════════════════════════════

import { E_SPEED, MADNESS_UNLOCK_KILLS, P_SPEED } from './constants';

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

// ─── Speed (tiles per second) ───
/** Player speed when the 16:9 arena opens, then once fully awakened. */
export const WIDE_SPEED_START = 8.5;
export const WIDE_SPEED_MAX = 12;
export const WIDE_SPEED_MAX_KILLS = 3000;
/** Longer corridors: ghosts also move faster in 16:9, by less than the player. */
export const WIDE_GHOST_SPEED = 1.25;

/** The 4:3 arena keeps one speed; the 16:9 arena accelerates with career kills instead of jumping. */
export function playerBaseSpeed(isWide: boolean, careerGhosts: number): number {
  if (!isWide) return P_SPEED;
  const progress = clamp01((careerGhosts - MADNESS_UNLOCK_KILLS) / (WIDE_SPEED_MAX_KILLS - MADNESS_UNLOCK_KILLS));
  return WIDE_SPEED_START + (WIDE_SPEED_MAX - WIDE_SPEED_START) * progress;
}

export function ghostBaseSpeed(type: string, runKills: number): number {
  const typeFactor = type === 'rusher' ? 1.3 : type === 'orbiter' ? 1.1 : 1;
  return (E_SPEED + Math.min(2.5, runKills * 0.015)) * typeFactor;
}

export function ghostArenaSpeed(isWide: boolean): number {
  return isWide ? WIDE_GHOST_SPEED : 1;
}

// ─── Score ───
/** Bump when the scale changes: personal score records of another scale are archived, not compared. */
export const SCORE_VERSION = 2;

/** Each kill in a streak is worth more, up to the tenth. */
export function killScore(streak: number): number {
  return 100 * Math.max(1, Math.min(10, streak));
}

/** Paid every 10 kills. It stops growing at 100 and no longer multiplies with the combo. */
export function streakBonusScore(streak: number): number {
  return 100 * Math.min(100, streak);
}

/** Vortex stage: hundreds of kills in 15 s, so each one stays small. */
export function vortexKillScore(kills: number, base: number = 10): number {
  return base + 2 * Math.min(20, Math.floor(kills / 5));
}

// ─── Experience ───
export function xpRequiredForLevel(level: number): number {
  if (level < 1) return 185;
  if (level >= 100) return Infinity;
  return Math.floor(120 + 65 * Math.pow(level, 1.35));
}

export const PELLET_XP = 35;
export function dotXp(comboMultiplier: number): number {
  return 3 + (comboMultiplier >= 4 ? Math.min(10, Math.floor(comboMultiplier / 2)) : 0);
}
