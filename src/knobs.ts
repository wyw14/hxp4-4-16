import type { KnobState } from './types';
import { clamp } from './signal';

export type KnobParam = 'vhf' | 'uhf' | 'antenna';

export interface KnobConfig {
  param: KnobParam;
  element: HTMLElement;
  valueElement: HTMLElement;
  sliderElement?: HTMLElement;
  sliderValueElement?: HTMLElement;
  min: number;
  max: number;
  initialValue: number;
  sensitivity?: number;
}

export class KnobController {
  private configs: Map<KnobParam, KnobConfig>;
  private states: Map<KnobParam, KnobState>;
  private onChange: (param: KnobParam, value: number) => void;
  private activeSliderParam: KnobParam | null = null;

  constructor(configs: KnobConfig[], onChange: (param: KnobParam, value: number) => void) {
    this.configs = new Map();
    this.states = new Map();
    this.onChange = onChange;

    for (const cfg of configs) {
      this.configs.set(cfg.param, cfg);
      this.states.set(cfg.param, {
        param: cfg.param,
        value: cfg.initialValue,
        min: cfg.min,
        max: cfg.max,
        isDragging: false,
        startY: 0,
        startValue: cfg.initialValue
      });
      this.attachKnobEvents(cfg);
      if (cfg.sliderElement) {
        this.attachSliderEvents(cfg);
      }
      this.updateVisual(cfg.param);
    }

    this.attachGlobalEvents();
  }

  private attachGlobalEvents(): void {
    window.addEventListener('mousemove', (e) => {
      for (const state of this.states.values()) {
        if (state.isDragging) {
          this.handleKnobDrag(state, e.clientY);
        }
      }
      if (this.activeSliderParam) {
        this.handleSliderMove(e.clientY);
      }
    });

    window.addEventListener('touchmove', (e) => {
      if (e.touches.length > 0) {
        const clientY = e.touches[0].clientY;
        for (const state of this.states.values()) {
          if (state.isDragging) {
            this.handleKnobDrag(state, clientY);
          }
        }
        if (this.activeSliderParam) {
          this.handleSliderMove(clientY);
        }
      }
    }, { passive: false });

    window.addEventListener('mouseup', () => this.stopAllDrags());
    window.addEventListener('touchend', () => this.stopAllDrags());
    window.addEventListener('touchcancel', () => this.stopAllDrags());
  }

  private attachKnobEvents(config: KnobConfig): void {
    const { element } = config;
    const param = config.param;

    element.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const state = this.states.get(param)!;
      state.isDragging = true;
      state.startY = e.clientY;
      state.startValue = state.value;
      element.style.cursor = 'grabbing';
    });

    element.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const state = this.states.get(param)!;
      state.isDragging = true;
      state.startY = e.touches[0].clientY;
      state.startValue = state.value;
    });

    element.addEventListener('wheel', (e) => {
      e.preventDefault();
      const state = this.states.get(param)!;
      const delta = e.deltaY > 0 ? -1 : 1;
      const step = param === 'antenna' ? 2 : (param === 'uhf' ? 3 : 1);
      const newValue = clamp(state.value + delta * step, state.min, state.max);
      state.value = newValue;
      this.updateVisual(param);
      this.onChange(param, newValue);
    }, { passive: false });
  }

  private attachSliderEvents(config: KnobConfig): void {
    const { sliderElement } = config;
    if (!sliderElement) return;
    const param = config.param;

    sliderElement.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.activeSliderParam = param;
      this.handleSliderMove(e.clientY);
    });

    sliderElement.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (e.touches.length > 0) {
        this.activeSliderParam = param;
        this.handleSliderMove(e.touches[0].clientY);
      }
    }, { passive: false });
  }

  private handleSliderMove(clientY: number): void {
    if (!this.activeSliderParam) return;
    const config = this.configs.get(this.activeSliderParam)!;
    const state = this.states.get(this.activeSliderParam)!;
    if (!config.sliderElement) return;

    const newValue = this.calculateSliderValue(config.sliderElement, clientY, state.min, state.max);
    if (Math.abs(newValue - state.value) > 0.01) {
      state.value = newValue;
      this.updateVisual(this.activeSliderParam);
      this.onChange(this.activeSliderParam, newValue);
    }
  }

  private calculateSliderValue(sliderElement: HTMLElement, clientY: number, min: number, max: number): number {
    const rect = sliderElement.getBoundingClientRect();
    const trackHeight = rect.height;
    const thumbOffset = 12;
    const usableHeight = trackHeight - thumbOffset * 2;
    const relativeY = clientY - rect.top - thumbOffset;
    const normalized = 1 - clamp(relativeY / usableHeight, 0, 1);
    return min + normalized * (max - min);
  }

  private handleKnobDrag(state: KnobState, currentY: number): void {
    const config = this.configs.get(state.param)!;
    const sensitivity = config.sensitivity ?? 0.8;
    const deltaY = state.startY - currentY;
    const range = state.max - state.min;
    const deltaValue = (deltaY * sensitivity * range) / 300;
    const newValue = clamp(state.startValue + deltaValue, state.min, state.max);

    if (Math.abs(newValue - state.value) > 0.01) {
      state.value = newValue;
      this.updateVisual(state.param);
      this.onChange(state.param, newValue);
    }
  }

  private stopAllDrags(): void {
    for (const [param, state] of this.states) {
      if (state.isDragging) {
        state.isDragging = false;
        const cfg = this.configs.get(param);
        if (cfg) cfg.element.style.cursor = 'grab';
      }
    }
    this.activeSliderParam = null;
  }

  private updateVisual(param: KnobParam): void {
    const state = this.states.get(param)!;
    const config = this.configs.get(param)!;
    const normalized = (state.value - state.min) / (state.max - state.min);
    const rotation = normalized * 270 - 135;

    config.element.style.transform = `rotate(${rotation}deg)`;

    let displayValue: string;
    if (param === 'antenna') {
      displayValue = `${Math.round(state.value)}°`;
    } else {
      displayValue = Math.round(state.value).toString().padStart(3, '0');
    }
    config.valueElement.textContent = displayValue;

    if (config.sliderElement && config.sliderValueElement) {
      config.sliderValueElement.textContent = displayValue;
      const fillElement = config.sliderElement.querySelector('.slider-fill') as HTMLElement;
      const thumbElement = config.sliderElement.querySelector('.slider-thumb') as HTMLElement;
      const trackHeight = config.sliderElement.offsetHeight;

      if (trackHeight > 0) {
        const thumbOffset = 12;
        const usableHeight = trackHeight - thumbOffset * 2;
        const fillHeight = normalized * usableHeight + thumbOffset;
        const thumbBottom = fillHeight - 12;

        if (fillElement) {
          fillElement.style.height = `${fillHeight}px`;
        }
        if (thumbElement) {
          thumbElement.style.bottom = `${thumbBottom}px`;
        }
      }
    }
  }

  getValue(param: KnobParam): number {
    return this.states.get(param)?.value ?? 0;
  }

  setValue(param: KnobParam, value: number): void {
    const state = this.states.get(param);
    if (state) {
      state.value = clamp(value, state.min, state.max);
      this.updateVisual(param);
    }
  }
}
