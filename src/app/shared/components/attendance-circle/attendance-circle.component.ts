import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  PLATFORM_ID,
  SimpleChanges,
  inject,
  ChangeDetectorRef,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { PersianDigitsPipe } from '../../pipes/persian-digits.pipe';

export type AttendanceState = 'idle' | 'working' | 'done';

export interface CheckOutPayload {
  in: Date;
  out: Date;
  minutes: number;
}

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

@Component({
  selector: 'app-attendance-circle',
  standalone: true,
  imports: [PersianDigitsPipe],
  templateUrl: './attendance-circle.component.html',
  styleUrl: './attendance-circle.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttendanceCircleComponent implements OnChanges, OnDestroy {
  @Input() size: 'sm' | 'md' | 'lg' = 'md';
  @Input() shiftLabel = 'شیفت صبح';
  @Input() shiftStart = '08:00';
  @Input() shiftEnd = '16:00';
  @Input() checkInAt: Date | null = null;

  @Output() checkIn = new EventEmitter<Date>();
  @Output() checkOut = new EventEmitter<CheckOutPayload>();

  state: AttendanceState = 'idle';
  elapsed = '00:00:00';
  totalDuration = '00:00';
  checkInTimeLabel = '';
  clock = '';
  shiftProgress = 0;
  sweeping = false;

  private internalCheckIn: Date | null = null;
  private intervalId: ReturnType<typeof setInterval> | null = null;

  private readonly platformId = inject(PLATFORM_ID);
  private readonly ngZone = inject(NgZone);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor() {
    afterNextRender(() => {
      this.tick();
      this.ngZone.runOutsideAngular(() => {
        this.intervalId = setInterval(() => {
          this.tick();
        }, 1000);
      });
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['checkInAt']) {
      this.applyCheckInAt(this.checkInAt);
    }
  }

  ngOnDestroy(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  get hasShift(): boolean {
    return !!this.shiftStart && !!this.shiftEnd;
  }

  get ariaLabel(): string {
    if (this.state === 'idle') {
      return 'ثبت ورود';
    }
    if (this.state === 'working') {
      const persianElapsed = this.elapsed.replace(/[0-9]/g, (digit) => PERSIAN_DIGITS[Number(digit)]);
      return `ثبت خروج، مدت حضور ${persianElapsed}`;
    }
    return 'ثبت خروج انجام شد';
  }

  get buttonClasses(): string {
    if (this.state === 'working') {
      return 'bg-[#160709] shadow-[0_18px_45px_-12px_rgba(185,28,28,0.5),0_0_0_1px_rgba(248,113,113,0.22)] focus-visible:ring-red-500/40';
    }
    return 'bg-[#071528] shadow-[0_18px_45px_-12px_rgba(4,3,83,0.55),0_0_0_1px_rgba(143,227,210,0.18)] focus-visible:ring-[#087f75]/40';
  }

  get glowBackground(): string {
    if (this.state === 'working') {
      return 'radial-gradient(circle,rgba(239,68,68,0.28),transparent 70%)';
    }
    return 'radial-gradient(circle,rgba(8,127,117,0.22),transparent 70%)';
  }

  get bodyBackground(): string {
    if (this.state === 'working') {
      return 'radial-gradient(120% 120% at 30% 18%, #7f1d1d 0%, #58130f 42%, #2a0908 100%)';
    }
    return 'radial-gradient(120% 120% at 30% 18%, #16395f 0%, #0e2440 45%, #061426 100%)';
  }

  get statusText(): string {
    if (this.state === 'idle') {
      return 'ثبت ورود';
    }
    if (this.state === 'working') {
      return 'در حال کار';
    }
    return 'ثبت شد';
  }

  toggle(): void {
    if (this.state === 'idle') {
      const now = new Date();
      this.internalCheckIn = now;
      this.state = 'working';
      this.triggerSweep();
      this.checkIn.emit(now);
    } else if (this.state === 'working') {
      const inTime = this.effectiveCheckIn ?? new Date();
      const outTime = new Date();
      const minutes = Math.max(0, Math.round((outTime.getTime() - inTime.getTime()) / 60000));
      this.state = 'done';
      this.totalDuration = this.formatDuration(minutes);
      this.checkInTimeLabel = this.formatTime(inTime);
      this.triggerSweep();
      this.checkOut.emit({ in: inTime, out: outTime, minutes });
    }
    this.cdr.markForCheck();
  }

  private get effectiveCheckIn(): Date | null {
    return this.internalCheckIn ?? this.checkInAt;
  }

  private applyCheckInAt(value: Date | null): void {
    if (value) {
      this.internalCheckIn = value;
      if (this.state === 'idle') {
        this.state = 'working';
      }
    } else {
      this.internalCheckIn = null;
      this.state = 'idle';
      this.elapsed = '00:00:00';
      this.totalDuration = '00:00';
      this.checkInTimeLabel = '';
      this.shiftProgress = 0;
    }
    this.cdr.markForCheck();
  }

  private triggerSweep(): void {
    this.sweeping = true;
    if (isPlatformBrowser(this.platformId)) {
      setTimeout(() => {
        this.sweeping = false;
        this.cdr.markForCheck();
      }, 650);
    } else {
      this.sweeping = false;
    }
  }

  private tick(): void {
    const now = new Date();
    this.clock = this.formatTime(now);
    if (this.state === 'working') {
      const start = this.effectiveCheckIn;
      if (start) {
        const ms = now.getTime() - start.getTime();
        this.elapsed = this.formatElapsed(ms);
      }
      this.shiftProgress = this.computeProgress(now);
    }
    this.cdr.markForCheck();
  }

  private formatTime(date: Date): string {
    const h = date.getHours().toString().padStart(2, '0');
    const m = date.getMinutes().toString().padStart(2, '0');
    return `${h}:${m}`;
  }

  private formatElapsed(ms: number): string {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  private formatDuration(minutes: number): string {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
  }

  private computeProgress(now: Date): number {
    if (!this.shiftStart || !this.shiftEnd) {
      return 0;
    }
    const startParts = this.shiftStart.split(':').map((part) => Number(part));
    const endParts = this.shiftEnd.split(':').map((part) => Number(part));
    if (startParts.some((n) => Number.isNaN(n)) || endParts.some((n) => Number.isNaN(n))) {
      return 0;
    }
    const [sh, sm] = startParts;
    const [eh, em] = endParts;
    const start = new Date(now);
    start.setHours(sh, sm, 0, 0);
    const end = new Date(now);
    end.setHours(eh, em, 0, 0);
    if (end.getTime() <= start.getTime()) {
      end.setDate(end.getDate() + 1);
    }
    const total = end.getTime() - start.getTime();
    if (total <= 0) {
      return 0;
    }
    const pct = ((now.getTime() - start.getTime()) / total) * 100;
    return Math.min(100, Math.max(0, pct));
  }
}

// Backward-compatible alias for callers/tests expecting the spec's class name.
export { AttendanceCircleComponent as AttendanceCircle };
