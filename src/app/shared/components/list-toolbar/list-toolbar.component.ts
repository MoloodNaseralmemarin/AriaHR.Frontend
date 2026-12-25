import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-list-toolbar',
  standalone: true,
  template: `
    <div class="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:p-4 lg:flex-row lg:items-center lg:justify-between">
      <div class="list-toolbar-search min-w-0 w-full lg:max-w-sm">
        <ng-content select="[list-search]"></ng-content>
      </div>
      <div class="list-toolbar-filters flex min-w-0 flex-wrap items-center gap-2">
        <ng-content select="[list-filters]"></ng-content>
      </div>
      <div class="list-toolbar-sort flex items-center gap-2">
        <ng-content select="[list-sort]"></ng-content>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .list-toolbar-search:empty,
    .list-toolbar-filters:empty,
    .list-toolbar-sort:empty { display: none; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ListToolbarComponent {}
