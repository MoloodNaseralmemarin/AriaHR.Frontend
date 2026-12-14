import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AttendanceCircleComponent } from './attendance-circle.component';

describe('AttendanceCircleComponent', () => {
  let fixture: ComponentFixture<AttendanceCircleComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AttendanceCircleComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(AttendanceCircleComponent);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('starts in idle state', () => {
    expect(fixture.componentInstance.state).toBe('idle');
  });
});
