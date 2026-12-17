import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, inject, signal, viewChildren } from '@angular/core';
import { Vector3 } from 'three';
import { GraphicsService } from '../../services/graphics.service';
import { renderOrigin } from '../../services/graphics/render-origin';
import { PoliceService } from '../../services/police.service';

@Component({
  selector: 'app-dev-police',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { pointer-events:none; color:white; font:600 12px/1.45 monospace }
    section, .tag { position:fixed; z-index:20; background:#08101eed; border:1px solid #678; border-radius:5px }
    section { top:12px; left:50%; transform:translateX(-50%); width:min(410px,92vw); padding:6px 10px }
    .tag { top:0; left:0; padding:1px 4px; visibility:hidden }
    button { font:inherit; color:inherit; background:#21324a; border:0; padding:2px 5px; cursor:pointer; pointer-events:auto }
    .selected, b { color:#69efff; border-color:currentColor }
    em { font-style:normal; color:#ffca78 }
    @media(max-width:1050px) { section { top:auto; bottom:12px; font-size:10px; width:min(320px,90vw) } }
  `],
  template: `
    @for (u of frame()?.units; track u.id) {
      <span #tag class="tag" [class.selected]="unit()?.id === u.id">#{{u.id}}</span>
    }
    <section>
      <b>REC {{round(frame()?.time ?? 0)}}s</b>
      <button (click)="focus.set(null)" [class.selected]="!focus()">PERTO</button>
      @for (u of frame()?.units; track u.id) {
        <button [class.selected]="unit()?.id === u.id" (click)="focus.set(u.id)">{{u.id}}</button>
      }
      @if (frame()?.air; as air) {
        <div>Águia · {{frame()?.heli ? 'visual' : (air.obstruction ?? 'aguardando')}} · Guia · {{air.source}}</div>
      }
      @if (unit(); as u) {
        <div><b>#{{u.id}} {{u.role}}</b> · {{u.flags.join(' ')}} · {{u.seenAge === 0 ? 'visual' : u.radio ? 'rádio' : 'sem visual'}}</div>
        <div>Jogador {{u.gap}} m · Rota {{u.route.meters === null ? u.route.status : u.route.meters + ' m'}} @if(u.route.eta !== null){ · ETA ~{{u.route.eta}} s }</div>
        <div>Via {{u.path}} → {{u.next}} · {{u.exits.length}} saídas · {{u.lastChoice}}</div>
        <div>{{round(u.speed*3.6)}} → {{round((u.target ?? 0)*3.6)}} km/h · Freio {{round(u.brake*100)}}% <em>{{u.limits.at(-1)?.cause}}</em></div>
        @if(u.lastCancel){ <div>Último cancelamento · {{u.lastCancel}}</div> }
      } @else { <div>{{focus() ? 'Viatura fora de serviço · selecione outra' : 'Aguardando viaturas'}}</div> }
    </section>
  `
})
export class DevPoliceComponent implements OnDestroy {
  private readonly recorder = inject(PoliceService).telemetry!;
  private readonly graphics = inject(GraphicsService);
  private readonly tags = viewChildren<ElementRef<HTMLElement>>('tag');
  private readonly pos = new Vector3();
  readonly frame = signal(this.recorder.latest);
  readonly focus = signal<number | null>(null);
  readonly round = Math.round;
  readonly unit = computed(() => {
    const units = this.frame()?.units;
    if (this.focus()) return units?.find(u => u.id === this.focus());
    return units?.length ? units.reduce((a, b) => a.gap <= b.gap ? a : b) : undefined;
  });

  private readonly draw = () => {
    this.raf = requestAnimationFrame(this.draw);
    this.frame.set(this.recorder.latest);
    const camera = this.graphics.activeCamera;
    if (!camera) return;
    const tags = this.tags();
    const samples = this.frame()?.units;
    for (let i = 0; i < tags.length; i++) {
      const el = tags[i]!.nativeElement;
      const car = this.recorder.live.find(u => u.trace?.id === samples?.[i]?.id)?.car;
      if (!car) { el.style.visibility = 'hidden'; continue; }
      const p = this.pos.set(car.pos.x - renderOrigin.x, car.roadY + 2.6, car.pos.y - renderOrigin.z).project(camera);
      const visible = Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && Math.abs(p.z) <= 1;
      el.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) el.style.transform = 'translate(' + ((1+p.x)*innerWidth/2) + 'px,' + ((1-p.y)*innerHeight/2) + 'px) translate(-50%,-100%)';
    }
  };
  private raf = requestAnimationFrame(this.draw);
  ngOnDestroy(): void { cancelAnimationFrame(this.raf); }
}
