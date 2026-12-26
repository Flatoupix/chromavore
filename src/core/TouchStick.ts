export interface StickDirection { x: number; y: number }

const DEAD_ZONE = 12;
/** The anchor trails the thumb, so a turn always takes the same short movement. */
const MAX_REACH = 30;
/** Changing axis needs a clear intent; small diagonal drifts keep the current direction. */
const AXIS_BIAS = 1.35;
const TAP_MS = 220;
const DOUBLE_TAP_MS = 300;

/** Thumb stick that appears wherever the player touches. It follows one finger and ignores all others. */
export class TouchStick {
  private id: number | null = null;
  private anchor = { x: 0, y: 0 };
  private direction: StickDirection | null = null;
  private startedAt = 0;
  private moved = false;
  private lastTapAt = -Infinity;

  public get active(): boolean { return this.id !== null; }
  public get origin(): { x: number; y: number } { return this.anchor; }

  public start(id: number, x: number, y: number, now: number): boolean {
    if (this.id !== null) return false;
    this.id = id;
    this.anchor = { x, y };
    this.direction = null;
    this.startedAt = now;
    this.moved = false;
    return true;
  }

  /** Returns a direction only when it changes. */
  public move(id: number, x: number, y: number): StickDirection | null {
    if (id !== this.id) return null;
    const dx = x - this.anchor.x, dy = y - this.anchor.y;
    const distance = Math.hypot(dx, dy);
    if (distance < DEAD_ZONE) return null;
    this.moved = true;

    const current = this.direction;
    const horizontal = !current ? Math.abs(dx) >= Math.abs(dy)
      : current.x !== 0 ? Math.abs(dy) < Math.abs(dx) * AXIS_BIAS
      : Math.abs(dx) > Math.abs(dy) * AXIS_BIAS;
    const next = horizontal ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };

    if (distance > MAX_REACH) {
      const pull = (distance - MAX_REACH) / distance;
      this.anchor = { x: this.anchor.x + dx * pull, y: this.anchor.y + dy * pull };
    }
    if (current && current.x === next.x && current.y === next.y) return null;
    this.direction = next;
    return next;
  }

  /** Returns true when this release completes a double tap. Swipes never count as taps. */
  public end(id: number, now: number): boolean {
    if (id !== this.id) return false;
    this.id = null;
    const tapped = !this.moved && now - this.startedAt <= TAP_MS;
    const isDouble = tapped && now - this.lastTapAt <= DOUBLE_TAP_MS;
    this.lastTapAt = tapped && !isDouble ? now : -Infinity;
    return isDouble;
  }

  public cancel() {
    this.id = null;
    this.lastTapAt = -Infinity;
  }
}
