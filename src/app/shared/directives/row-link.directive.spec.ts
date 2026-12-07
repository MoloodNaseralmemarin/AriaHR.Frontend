import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ElementRef, Injector, runInInjectionContext } from '@angular/core';
import { Router } from '@angular/router';

import { RowLinkDirective } from './row-link.directive';

describe('RowLinkDirective', () => {
  let directive: RowLinkDirective;
  let navigate: ReturnType<typeof vi.fn>;
  let hostRow: HTMLTableRowElement;

  beforeEach(() => {
    navigate = vi.fn().mockResolvedValue(true);
    hostRow = document.createElement('tr');
    hostRow.innerHTML = '<td><span id="cell">کلینیک آریا</span></td>';

    const injector = Injector.create({
      providers: [
        { provide: Router, useValue: { navigate } },
        { provide: ElementRef, useValue: new ElementRef(hostRow) },
      ],
    });

    runInInjectionContext(injector, () => {
      directive = new RowLinkDirective();
      directive.appRowLink = ['/system-admin/centers', 'org-1'];
      directive.rowLinkLabel = 'مشاهده جزئیات کلینیک آریا';
    });
  });

  it('navigates with the configured router commands when the row is clicked', () => {
    directive.onClick({ target: hostRow.querySelector('#cell') } as unknown as MouseEvent);

    expect(navigate).toHaveBeenCalledWith(['/system-admin/centers', 'org-1']);
  });

  it('navigates with Enter and Space from the keyboard', () => {
    const enter = { key: 'Enter', target: hostRow, preventDefault: vi.fn(), defaultPrevented: false };
    directive.onKeydown(enter as unknown as KeyboardEvent);

    const space = { key: ' ', target: hostRow, preventDefault: vi.fn(), defaultPrevented: false };
    directive.onKeydown(space as unknown as KeyboardEvent);

    expect(navigate).toHaveBeenCalledTimes(2);
    expect(space.preventDefault).toHaveBeenCalled();
  });

  it('does not navigate when an inner action (link/button) is used', () => {
    const link = document.createElement('a');
    link.href = '/system-admin/centers/org-1/edit';
    const button = document.createElement('button');
    hostRow.querySelector('#cell')?.append(link, button);

    directive.onClick({ target: link } as unknown as MouseEvent);
    directive.onClick({ target: button } as unknown as MouseEvent);
    directive.onKeydown({
      key: 'Enter',
      target: button,
      preventDefault: vi.fn(),
      defaultPrevented: false,
    } as unknown as KeyboardEvent);

    expect(navigate).not.toHaveBeenCalled();
  });

  it('does not navigate when the icon inside an inner action is clicked', () => {
    const button = document.createElement('button');
    button.innerHTML =
      '<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14"></path></svg>';
    hostRow.querySelector('#cell')?.append(button);

    const path = button.querySelector('path') as SVGPathElement;
    const polyline = button.querySelector('polyline') as SVGPolylineElement;

    directive.onClick({ target: path } as unknown as MouseEvent);
    directive.onClick({ target: polyline } as unknown as MouseEvent);

    expect(navigate).not.toHaveBeenCalled();
  });

  it('ignores other keys and disabled rows', () => {
    directive.onKeydown({
      key: 'Tab',
      target: hostRow,
      preventDefault: vi.fn(),
      defaultPrevented: false,
    } as unknown as KeyboardEvent);

    directive.rowLinkDisabled = true;
    directive.onClick({ target: hostRow } as unknown as MouseEvent);

    expect(navigate).not.toHaveBeenCalled();
  });
});
