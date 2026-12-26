// ═══════════════════════════════════════════════════════════════
//  CHROMAVORE — MOBILE CONTROLS & RESPONSIVE FULLSCREEN (OPTION A)
// ═══════════════════════════════════════════════════════════════

import { CW, CH } from '../config/constants';
import { input } from '../core/InputManager';
import type { ViewTransform } from './MobileView';

export function isMobileOrTablet(): boolean {
  return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
         (window.innerWidth <= 1024 && (('ontouchstart' in window) || navigator.maxTouchPoints > 0));
}

const RING_CIRCUMFERENCE = 175.9; // 2 * Math.PI * 28

export class TouchDeckManager {
  private mobileControls: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private touchActivated: boolean = false;
  private isControlsVisible: boolean = false;
  private dashRing: SVGCircleElement | null = null;
  private hud = document.getElementById('phone-hud');
  private stick = document.getElementById('touch-stick');
  private hudKey = '';

  constructor() {
    this.mobileControls = document.getElementById('mobile-controls') || document.getElementById('touch-deck');
    this.canvas = document.getElementById('c') as HTMLCanvasElement;
    this.dashRing = document.getElementById('dash-ring-prog') as unknown as SVGCircleElement;
    this.touchActivated = isMobileOrTablet();

    this.bindButtons();
    this.bindTouchActivation();
    this.bindResize();
  }

  public isTouch(): boolean {
    return this.touchActivated;
  }

  public isPhone(): boolean {
    return this.touchActivated && Math.min(window.innerWidth, window.innerHeight) <= 600;
  }

  public screenSize(): { w: number; h: number } {
    return { w: window.innerWidth, h: window.innerHeight };
  }

  /** Moves the canvas with a CSS transform: the arena itself is not redrawn at another size. */
  public setView(view: ViewTransform, showHud: boolean) {
    if (!this.canvas) return;
    this.canvas.classList.add('phone-view');
    this.canvas.style.width = `${this.canvas.width}px`;
    this.canvas.style.height = `${this.canvas.height}px`;
    this.canvas.style.transform = `translate(${view.x.toFixed(1)}px, ${view.y.toFixed(1)}px) scale(${view.scale.toFixed(4)})`;
    this.hud?.classList.toggle('active', showHud);
    document.body.classList.toggle('phone-run', showHud);
  }

  public clearView() {
    if (!this.canvas?.classList.contains('phone-view')) return;
    this.canvas.classList.remove('phone-view');
    this.canvas.style.transform = '';
    this.hud?.classList.remove('active');
    document.body.classList.remove('phone-run');
    this.resize();
  }

  public updateHud(score: string, status: string, bar: { ratio: number; color: string }) {
    const key = `${score}|${status}|${bar.color}|${Math.round(bar.ratio * 100)}`;
    if (!this.hud || key === this.hudKey) return;
    this.hudKey = key;
    this.hud.querySelector('.phone-score')!.textContent = score;
    this.hud.querySelector('.phone-status')!.textContent = status;
    const fill = this.hud.querySelector<HTMLElement>('.phone-bar i')!;
    fill.style.transform = `scaleX(${Math.max(0, Math.min(1, bar.ratio))})`;
    fill.style.background = bar.color;
  }

  public showStick(origin: { x: number; y: number }, dir: { x: number; y: number } = { x: 0, y: 0 }) {
    if (!this.stick) return;
    this.stick.style.transform = `translate(${origin.x}px, ${origin.y}px)`;
    this.stick.firstElementChild!.setAttribute('style', `transform:translate(${dir.x * 22}px, ${dir.y * 22}px)`);
    this.stick.classList.add('active');
  }

  public hideStick() {
    this.stick?.classList.remove('active');
  }

  public setVisible(show: boolean) {
    this.isControlsVisible = show;
    if (this.mobileControls) {
      if (show && this.touchActivated) {
        this.mobileControls.classList.add('active');
      } else {
        this.mobileControls.classList.remove('active');
      }
    }
  }

  public updateDashGauge(dashCd: number, maxCd: number, isOverdrive: boolean, dashCharges: number = 1) {
    if (!this.dashRing) {
      this.dashRing = document.getElementById('dash-ring-prog') as unknown as SVGCircleElement;
    }
    if (!this.dashRing) return;

    if (isOverdrive || dashCharges > 0 || dashCd <= 0) {
      this.dashRing.style.strokeDashoffset = '0';
      this.dashRing.style.stroke = isOverdrive ? '#00ffcc' : '#00f0ff';
    } else {
      const prog = Math.max(0, Math.min(1, 1 - dashCd / Math.max(0.1, maxCd)));
      const offset = RING_CIRCUMFERENCE * (1 - prog);
      this.dashRing.style.strokeDashoffset = offset.toFixed(1);
      this.dashRing.style.stroke = '#ff007f';
    }
  }

  private bindTouchActivation() {
    window.addEventListener('touchstart', () => {
      if (!this.touchActivated && isMobileOrTablet()) {
        this.touchActivated = true;
        this.resize();
        if (this.isControlsVisible) {
          this.setVisible(true);
        }
      }
    }, { passive: true, once: true });
  }

  private bindButtons() {
    const bindBtn = (id: string, onPress: () => void) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (input.isInputBlocked) return;
        onPress();
      });
    };

    bindBtn('dash-btn', () => {
      input.isDashRequested = true;
      input.isStartRequested = true;
    });

    const chronoBtn = document.getElementById('chrono-btn');
    if (chronoBtn) {
      chronoBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (input.isInputBlocked) return;
        chronoBtn.setPointerCapture(e.pointerId);
        input.handleChronoDown();
        input.isChronoRequested = true;
        chronoBtn.classList.add('active-chrono');
      });
      const releaseChrono = (e: Event) => {
        e.preventDefault();
        if (input.isInputBlocked) {
          input.cancelChronoInput();
          chronoBtn.classList.remove('active-chrono');
          return;
        }
        input.handleChronoUp();
        input.isChronoRequested = false;
        chronoBtn.classList.remove('active-chrono');
      };
      chronoBtn.addEventListener('pointerup', releaseChrono);
      chronoBtn.addEventListener('pointercancel', (e) => {
        e.preventDefault();
        input.cancelChronoInput();
        input.isChronoRequested = false;
        chronoBtn.classList.remove('active-chrono');
      });
    }

    bindBtn('btn-pause', () => { input.isPauseRequested = true; });
    bindBtn('btn-mute', () => { input.isAudioToggleRequested = true; });
  }

  private bindResize() {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 100));
    this.resize();
  }

  public isMobileLandscape(): boolean {
    return window.innerWidth > window.innerHeight && window.innerHeight <= 520;
  }

  public resize() {
    if (!this.canvas || this.isPhone()) return; // Phones: see setView.

    const isLandscape = this.isMobileLandscape();

    // In Option A, mobile controls are an overlay: 0px vertical penalty!
    const padW = isLandscape ? 32 : 12;
    const padH = 12;

    const availW = Math.max(200, window.innerWidth - padW);
    const availH = Math.max(160, window.innerHeight - padH);
    const curCw = this.canvas.width || CW;
    const curCh = this.canvas.height || CH;
    const s = Math.min(availW / curCw, availH / curCh, 2.5);

    this.canvas.style.width = Math.round(curCw * s) + 'px';
    this.canvas.style.height = Math.round(curCh * s) + 'px';
  }
}
