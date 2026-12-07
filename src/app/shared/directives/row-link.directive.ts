import {
  Directive,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  Output,
} from '@angular/core';
import { Router } from '@angular/router';

/**
 * Elements that own their own click behaviour. A row that contains one of them
 * (an edit link, a status toggle, a checkbox…) must not navigate when that
 * element is used, so the directive ignores those events.
 */
const NESTED_INTERACTIVE_SELECTOR =
  'a[href], button, input, select, textarea, label, [role="button"], [role="link"], [role="checkbox"], [data-row-action]';

/**
 * Unified "classic" list-row navigation used by the management pages
 * (Centers today, Employees and other entities later).
 *
 * The host becomes a single keyboard-operable link: `Enter`/`Space` navigate,
 * the pointer shows a pointer cursor, and nested interactive controls keep
 * their own behaviour. Visual states live in the shared `.app-row-link` style.
 *
 * Usage:
 *   <tr [appRowLink]="['/system-admin/centers', center.id]" [rowLinkLabel]="...">
 */
@Directive({
  selector: '[appRowLink]',
  host: {
    class: 'app-row-link',
    role: 'link',
    tabindex: '0',
    '[attr.aria-label]': 'rowLinkLabel || null',
    '[attr.aria-disabled]': 'rowLinkDisabled ? "true" : null',
  },
})
export class RowLinkDirective {
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Target route, as a router link string or commands array. */
  @Input({ required: true }) appRowLink!: string | readonly unknown[];

  /** Accessible name announced for the whole row. */
  @Input() rowLinkLabel = '';

  @Input() rowLinkDisabled = false;

  /** Emitted right before navigation (used by lists that track row activation). */
  @Output() readonly rowActivated = new EventEmitter<void>();

  @HostListener('click', ['$event'])
  onClick(event: MouseEvent): void {
    if (this.rowLinkDisabled || this.isNestedInteractive(event.target)) {
      return;
    }
    this.activate();
  }

  @HostListener('keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (
      this.rowLinkDisabled ||
      event.defaultPrevented ||
      this.isNestedInteractive(event.target) ||
      (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar')
    ) {
      return;
    }

    // Space scrolls the page by default; inside a row it activates the row.
    event.preventDefault();
    this.activate();
  }

  private activate(): void {
    this.rowActivated.emit();
    const target = this.appRowLink;
    void this.router.navigate(Array.isArray(target) ? [...target] : [target]);
  }

  private isNestedInteractive(target: EventTarget | null): boolean {
    // `Element` rather than `HTMLElement`: clicking the icon inside a row button
    // targets an <svg>/<path> (SVGElement), and treating that as a plain cell
    // click navigated away instead of letting the button's own action run.
    if (!(target instanceof Element)) {
      return false;
    }

    const interactive = target.closest(NESTED_INTERACTIVE_SELECTOR);
    return !!interactive && interactive !== this.host.nativeElement;
  }
}
