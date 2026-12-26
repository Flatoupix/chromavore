import { BASE_COLS, HUD_H, ROWS, T } from '../config/constants';

/** Part of the game canvas to show, in canvas pixels. */
export interface ViewRect { x: number; y: number; w: number; h: number }
export interface ViewTransform { scale: number; x: number; y: number }
interface Insets { top: number; right: number; bottom: number; left: number }

const PORTRAIT_TILE = 24;
const LANDSCAPE_TILE = 22;

/** Shows a whole region, as large as the screen allows. */
export function fitView(screenW: number, screenH: number, focus: ViewRect): ViewTransform {
  const scale = Math.min(screenW / focus.w, screenH / focus.h);
  return {
    scale,
    x: (screenW - focus.w * scale) / 2 - focus.x * scale,
    y: (screenH - focus.h * scale) / 2 - focus.y * scale
  };
}

/** Room for the thumb buttons: the player can always be scrolled clear of them. */
export function runInsets(screenW: number, screenH: number): Insets {
  return screenW > screenH ? { top: 44, right: 96, bottom: 0, left: 0 } : { top: 52, right: 0, bottom: 116, left: 0 };
}

/**
 * Keeps tiles at a readable size and follows the player when the arena no longer fits.
 * arenaScale is the zoom-out already drawn on the canvas for the boss arena.
 */
export function followView(
  screenW: number, screenH: number, arenaW: number, player: { x: number; y: number }, arenaScale: number = 1
): ViewTransform {
  const insets = runInsets(screenW, screenH);
  const freeW = screenW - insets.left - insets.right;
  const freeH = screenH - insets.top - insets.bottom;
  const arenaH = ROWS * T;
  // The 4:3 arena already fills a portrait screen: keep it whole rather than scroll it.
  const isPortrait = screenH >= screenW;
  const tile = !isPortrait ? LANDSCAPE_TILE : arenaW > BASE_COLS * T ? PORTRAIT_TILE : 0;
  const scale = Math.max(Math.min(screenW / arenaW, freeH / arenaH), tile / (T * arenaScale));

  const axis = (start: number, free: number, size: number, target: number, screen: number, before: number, after: number) => {
    if (size <= free) return start + (free - size) / 2;
    if (size <= screen && before + after < screen - size) return (screen - size) / 2;
    const centered = start + free / 2 - target;
    return Math.min(start, Math.max(start + free - size, centered));
  };
  return {
    scale,
    x: axis(insets.left, freeW, arenaW * scale, player.x * scale, screenW, insets.left, insets.right),
    y: axis(insets.top, freeH, arenaH * scale, player.y * scale, screenH, insets.top, insets.bottom) - HUD_H * scale
  };
}

/** Menus are drawn in the middle of a large canvas: on a phone, show only their useful part. */
export function menuFocus(state: string, canvasW: number, canvasH: number): ViewRect {
  const centered = (w: number, top: number, bottom: number): ViewRect => {
    const width = Math.min(w, canvasW);
    return { x: (canvasW - width) / 2, y: top, w: width, h: bottom - top };
  };
  switch (state) {
    case 'menu': return centered(570, 50, 602);
    case 'settings':
    case 'paused': return centered(524, 45, 575);
    case 'gameover': return centered(560, 70, 520);
    case 'waveTrans': return centered(500, 240, 560);
    case 'bonus': return centered(588, 0, HUD_H + ROWS * T);
    case 'spellsArcade': return centered(516, 210, 585);
    case 'spellsCustom': return centered(836, 210, 585);
    default: return { x: 0, y: 0, w: canvasW, h: canvasH };
  }
}

/** Moves the camera towards the player, so a Dash or a tunnel does not make the view jump. */
export function easeCamera(from: { x: number; y: number } | null, to: { x: number; y: number }, seconds: number): { x: number; y: number } {
  if (!from) return { ...to };
  const k = 1 - Math.exp(-seconds * 14);
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
}
