import { Component, ChangeDetectionStrategy, inject, signal, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MissionService } from '../../services/mission.service';

@Component({
  selector: 'app-mission-phone',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './mission-phone.component.html',
  styleUrl: './mission-phone.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MissionPhoneComponent {
  public readonly missionService = inject(MissionService);

  public transform = signal<string>('translate(0px, 0px)');
  
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private currentX = 0;
  private currentY = 0;

  startDrag(e: MouseEvent) {
    if ((e.target as HTMLElement).closest('.close-btn')) return;
    this.isDragging = true;
    this.dragStartX = e.clientX - this.currentX;
    this.dragStartY = e.clientY - this.currentY;
    e.preventDefault();
  }

  @HostListener('document:mousemove', ['$event'])
  onMouseMove(e: MouseEvent) {
    if (!this.isDragging) return;
    this.currentX = e.clientX - this.dragStartX;
    this.currentY = e.clientY - this.dragStartY;
    this.transform.set(`translate(${this.currentX}px, ${this.currentY}px)`);
  }

  @HostListener('document:mouseup')
  onMouseUp() {
    this.isDragging = false;
  }
}
