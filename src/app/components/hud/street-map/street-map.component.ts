import { ControlsService } from '../../../services/game/controls.service';
import type { BusDriver } from '../../../services/game/bus-driver';
import { BUS_STOPS } from '../../../services/places/campos-town/bus-line';
import { CAMPOS_TOP, TAUBATE } from '../../../models/world-descriptor';
import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import type { DistrictPoint } from '../../../models/organic-district-geometry';
import type { StreetServiceSpot } from '../../../services/city/street-services';
import type { DriveWorld } from '../../../services/city/drive-world';
import { GPS_ICONS, GameStateService } from '../../../services/game-state.service';
import { PoliceService } from '../../../services/police.service';
import { StreetGps, streetServiceGpsTarget } from '../../../services/game/street-gps';
import { SP070_FUEL_TARGET } from '../../../services/places/sp070/sp070-sites';
import { CityService } from '../../../services/city.service';
import { STREET_MAP_GROUND, STREET_MAP_HEIGHT as HEIGHT, STREET_MAP_RADIUS as RADIUS, STREET_MAP_WIDTH as WIDTH,
  fitStreetMap, streetMapBounds, streetMapContains, streetMapLayer, streetMapRoads, streetMapTarget, streetMapTileLayers } from '../../../services/game/street-map';

const LABELS = { casa: 'Casa', oficina: 'Oficina', cofre: 'Banco', destino: 'Destino' };
const STATION_LABEL = 'Posto SP-070';
const EXIT_LABEL = 'Rodovia SP-070';
const FULL_TURN = 2 * Math.PI;
const ZOOM_STEP = 1.5;
const MAX_ZOOM = 4;
const RIM = 0.94;

@Component({
  selector: 'app-street-map',
  standalone: true,
  templateUrl: './street-map.component.html',
  styleUrl: './street-map.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StreetMapComponent {
  protected readonly controls = inject(ControlsService);
  readonly world = input.required<DriveWorld>();
  readonly bus = input<BusDriver>();
  protected readonly stops = computed(() => {
    const driver = this.bus();
    if (!driver?.stop()) return [];
    const { x, z, scale } = this.view();
    return BUS_STOPS.flatMap((stop, index) => {
      if (!streetMapContains(this.origin(), stop.x, stop.z)) return [];
      const left = 50 + (stop.x - x) * scale / WIDTH * 100;
      const top = 50 + (stop.z - z) * scale / HEIGHT * 100;
      if (left < 2 || left > 98 || top < 3 || top > 97) return [];
      return [{ stop, index, left, top, active: driver.stop() === stop }];
    });
  });
  private readonly state = inject(GameStateService);
  private readonly police = inject(PoliceService);
  private readonly city = inject(CityService);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly origin = signal(this.playerPosition());
  private readonly center = signal<DistrictPoint | null>(null);
  private readonly fit = computed(() => fitStreetMap(streetMapBounds(this.world()), this.origin()));
  private readonly gps = computed(() => new StreetGps(this.world().lanes));
  private readonly view = computed(() => ({ ...(this.center() ?? this.fit()), scale: this.fit().scale * this.zoom() }));
  private drag: { id: number; x: number; y: number; center: DistrictPoint; moved: boolean } | null = null;

  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
  protected readonly zoom = signal(1);
  protected readonly maxZoom = MAX_ZOOM;
  protected readonly target = this.state.gpsTarget.asReadonly();
  protected readonly commercialReworks = computed(() => this.world().commercialReworks ?? []);
  protected readonly targetLabel = computed(() => {
    const target = this.target(), office = this.world().centralOffice?.target;
    if (!target) return '';
    if (target.x === TAUBATE.x && target.z === TAUBATE.z) return 'Trevo de Taubaté';
    if (target.x === CAMPOS_TOP.x && target.z === CAMPOS_TOP.z) return 'Campos do Jordão';
    const rework = this.commercialReworks().find(({ target: spot }) => target.x === spot.x && target.z === spot.z);
    if (target.x === SP070_FUEL_TARGET.x && target.z === SP070_FUEL_TARGET.z) return STATION_LABEL;
    const stop = BUS_STOPS.find(({ x, z }) => target.x === x && target.z === z);
    if (stop?.street) return stop.street;
    const exit = this.city.placeExit;
    if (exit &&target.x === exit.x && target.z === exit.z) return EXIT_LABEL;
    return office && target.x === office.x && target.z === office.z ? 'Edifício Central' : rework?.name ?? LABELS[target.kind];
  });
  protected readonly routeAvailable = signal(false);
  protected readonly labels = LABELS;
  protected readonly icons = GPS_ICONS;
  protected readonly heading = this.state.navigationHeading.asReadonly();
  protected readonly playerVisible = computed(() => streetMapContains(this.origin(), this.state.playerX(), this.state.playerZ()));
  protected readonly playerLeft = computed(() => 50 + (this.state.playerX() - this.view().x) * this.view().scale / WIDTH * 100);
  protected readonly playerTop = computed(() => 50 + (this.state.playerZ() - this.view().z) * this.view().scale / HEIGHT * 100);
  protected readonly scaleMeters = computed(() => {
    const meters = 110 / this.view().scale;
    return meters >= 350 ? 500 : meters >= 140 ? 200 : meters >= 70 ? 100 : meters >= 35 ? 50 : 25;
  });
  protected readonly scalePercent = computed(() => this.scaleMeters() * this.view().scale / WIDTH * 100);
  protected readonly centralOfficeMarker = computed(() => {
    const spot = this.world().centralOffice?.target;
    if (!spot || !streetMapContains(this.origin(), spot.x, spot.z)) return null;
    const { x, z, scale } = this.view();
    const left = 50 + (spot.x - x) * scale / WIDTH * 100;
    const top = 50 + (spot.z - z) * scale / HEIGHT * 100;
    return left >= 2 && left <= 98 && top >= 3 && top <= 97 ? { spot, left, top } : null;
  });
  protected readonly corridorMarker = computed(() => {
    const campos = this.origin().z < TAUBATE.z + 600;
    const pin = this.rimPin(campos ? CAMPOS_TOP : TAUBATE);
    if (!pin || !this.city.placeExit) return null;
    const station = this.stationMarker();
    const close = station && Math.abs(pin.left-station.left) < 15 && Math.abs(pin.top-station.top) < 9;
    return { ...pin, top: close ? pin.top + (pin.top < 50 ? 11 : -11) : pin.top,
      label: campos ? 'Campos do Jordão' : 'Trevo de Taubaté' };
  });
  protected readonly stationMarker = computed(() => this.rimPin(SP070_FUEL_TARGET));
  protected readonly exitMarker = computed(() => {
    const exit = this.city.placeExit;
    return exit ? this.rimPin(exit) : null;
  });
  protected readonly markers = computed(() => {
    this.world().servicesMoved?.();
    const { x, z, scale } = this.view();
    const respawn = this.state.streetRespawn();
    const origin = this.origin();
    const nearestFar = new Map<StreetServiceSpot['type'], { spot: StreetServiceSpot; d: number }>();
    for (const spot of this.world().services) {
      const d = Math.hypot(spot.x - origin.x, spot.z - origin.z);
      if (d <= RADIUS || d >= (nearestFar.get(spot.type)?.d ?? Infinity)) continue;
      nearestFar.set(spot.type, { spot, d });
    }
    const far = new Map([...nearestFar.values()].map(({ spot, d }) => [spot, d]));
    return this.world().services.flatMap(spot => {
      const d = far.get(spot);
      if (d === undefined && !streetMapContains(origin, spot.x, spot.z)) return [];
      const k = d === undefined ? 1 : RADIUS * RIM / d;
      const at = { x: origin.x + (spot.x - origin.x) * k, z: origin.z + (spot.z - origin.z) * k };
      const left = 50 + (at.x - x) * scale / WIDTH * 100;
      const top = 50 + (at.z - z) * scale / HEIGHT * 100;
      if (left < 2 || left > 98 || top < 3 || top > 97) return [];
      const isRespawn = respawn ? spot.chunk?.cx === respawn.cx && spot.chunk?.cy === respawn.cy : spot.type === 'home';
      const distance = d === undefined ? '' : this.state.formatDistance(d);
      return [{ spot, kind: streetServiceGpsTarget(spot).kind, left, top, isRespawn, distance }];
    });
  });

  constructor() {
    effect(() => this.draw(), { allowSignalWrites: true });
    afterNextRender(() => this.panel()?.nativeElement.focus({ preventScroll: true }));
  }

  protected close(): void { this.state.isMapOpen.set(false); }
  protected clear(): void { this.state.setStreetGpsTarget(null); }
  protected pickService(spot: StreetServiceSpot): void { this.state.setStreetGpsTarget(streetServiceGpsTarget(spot)); }
  protected pickCentralOffice(spot: DistrictPoint): void { this.state.setStreetGpsTarget(spot); }
  protected pickStation(): void { this.state.setStreetGpsTarget({ x: SP070_FUEL_TARGET.x, z: SP070_FUEL_TARGET.z, kind: 'destino' }); }
  protected pickExit(spot: DistrictPoint): void { this.state.setStreetGpsTarget({ x: spot.x, z: spot.z, kind: 'destino' }); }

  private rimPin(spot: DistrictPoint): { spot: DistrictPoint; left: number; top: number; distance: string } | null {
    const origin = this.origin(), { x, z, scale } = this.view();
    const d = Math.hypot(spot.x - origin.x, spot.z - origin.z);
    const ox = 50 + (origin.x - x) * scale / WIDTH * 100, oz = 50 + (origin.z - z) * scale / HEIGHT * 100;
    const ux = (spot.x - origin.x) * scale / WIDTH * 100, uz = (spot.z - origin.z) * scale / HEIGHT * 100;
    let k = d <= RADIUS ? 1 : RADIUS * RIM / d;
    if (ux) k = Math.min(k, ((ux > 0 ? 98 : 2) - ox) / ux);
    if (uz) k = Math.min(k, ((uz > 0 ? 97 : 3) - oz) / uz);
    if (k < 0) return null;
    return { spot, left: ox + ux * k, top: oz + uz * k, distance: k < 1 ? this.state.formatDistance(d) : '' };
  }
  protected pickCommercialRework(id: string): void {
    const building = this.commercialReworks().find(({ placementId }) => placementId === id);
    if (building) this.state.setStreetGpsTarget(building.target);
  }

  protected recenter(): void {
    this.origin.set(this.playerPosition());
    this.center.set(null);
    this.zoom.set(1);
  }

  protected changeZoom(direction: number): void {
    this.zoom.update(value => Math.min(MAX_ZOOM, Math.max(1, value * ZOOM_STEP ** direction)));
  }

  protected onWheel(event: WheelEvent): void {
    event.preventDefault();
    this.changeZoom(-Math.sign(event.deltaY));
  }

  protected onKey(event: KeyboardEvent): void {
    switch (event.key) {
      case 'Escape': this.close(); break;
      case 'Enter': {
        if (event.target !== this.canvas()?.nativeElement) return;
        const { x, z } = this.view();
        this.pickPoint(x, z);
        break;
      }
      case '+': case '=': this.changeZoom(1); break;
      case '-': this.changeZoom(-1); break;
      case 'ArrowUp': this.pan(0, -60); break;
      case 'ArrowDown': this.pan(0, 60); break;
      case 'ArrowLeft': this.pan(-60, 0); break;
      case 'ArrowRight': this.pan(60, 0); break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  protected startDrag(event: PointerEvent, canvas: HTMLCanvasElement): void {
    if (event.button !== 0 || this.drag) return;
    this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, center: this.view(), moved: false };
    canvas.setPointerCapture(event.pointerId);
  }

  protected moveDrag(event: PointerEvent, canvas: HTMLCanvasElement): void {
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    const rect = canvas.getBoundingClientRect();
    this.pan(-dx * WIDTH / rect.width, -dy * HEIGHT / rect.height, drag.center);
  }

  protected endDrag(event: PointerEvent, canvas: HTMLCanvasElement): void {
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId) return;
    this.drag = null;
    if (drag.moved || event.type !== 'pointerup') return;
    const rect = canvas.getBoundingClientRect(), view = this.view();
    const x = view.x + ((event.clientX - rect.left) / rect.width - 0.5) * WIDTH / view.scale;
    const z = view.z + ((event.clientY - rect.top) / rect.height - 0.5) * HEIGHT / view.scale;
    this.pickPoint(x, z);
  }

  private playerPosition(): DistrictPoint { return { x: this.state.playerX(), z: this.state.playerZ() }; }

  private pickPoint(x: number, z: number): void {
    const target = streetMapTarget(this.world().lanes, this.origin(), x, z);
    if (target) this.state.setStreetGpsTarget(target);
  }

  private pan(dx: number, dz: number, center: DistrictPoint = this.view()): void {
    const origin = this.origin(), scale = this.view().scale, bounds = streetMapBounds(this.world());
    this.center.set({
      x: Math.min(bounds.maxX, origin.x + RADIUS, Math.max(bounds.minX, origin.x - RADIUS, center.x + dx / scale)),
      z: Math.min(bounds.maxZ, origin.z + RADIUS, Math.max(bounds.minZ, origin.z - RADIUS, center.z + dz / scale)),
    });
  }

  private draw(): void {
    const canvas = this.canvas()?.nativeElement;
    const g = canvas?.getContext('2d');
    if (!g || !canvas) return;
    const world = this.world(), { x, z, scale } = this.view(), origin = this.origin();
    const heading = this.heading() * Math.PI / 180;
    const px = this.state.playerX(), pz = this.state.playerZ(), target = this.target(), gps = this.gps();
    this.state.clock();
    gps.update(0.5, target, px, pz, Math.PI - heading);
    this.routeAvailable.set(gps.hasRoute);
    const layers = world.tiles ? streetMapTileLayers(world, canvas.ownerDocument) : [streetMapLayer(world, canvas.ownerDocument)];

    g.clearRect(0, 0, WIDTH, HEIGHT);
    g.save();
    g.setTransform(scale, 0, 0, scale, WIDTH / 2 - x * scale, HEIGHT / 2 - z * scale);
    g.beginPath();
    g.arc(origin.x, origin.z, RADIUS, 0, FULL_TURN);
    g.clip();
    if (world.tiles) {
      g.fillStyle = STREET_MAP_GROUND;
      g.fill();
    }
    for (const layer of layers) {
      if (!layer) continue;
      const { minX, minZ, maxX, maxZ } = layer.bounds;
      g.drawImage(layer.canvas, minX, minZ, maxX - minX, maxZ - minZ);
      if (world.tiles) continue;
      g.strokeStyle = '#62707b';
      g.lineWidth = 1 / scale;
      g.strokeRect(minX, minZ, maxX - minX, maxZ - minZ);
    }
    if (world.tiles && !world.tiles.size) {
      g.lineCap = g.lineJoin = 'round';
      g.lineWidth = 6;
      g.strokeStyle = '#546274';
      g.stroke(streetMapRoads(world.lanes, this.view()));
    }
    if (target) {
      g.beginPath();
      gps.trace(g);
      g.lineCap = g.lineJoin = 'round';
      g.strokeStyle = '#23221d';
      g.lineWidth = 8 / scale;
      g.stroke();
      g.strokeStyle = '#ffcc62';
      g.lineWidth = 4 / scale;
      g.stroke();
      g.fillStyle = '#ffcc62';
      g.beginPath();
      g.arc(target.x, target.z, 5 / scale, 0, FULL_TURN);
      g.fill();
    }
    const flash = (performance.now() / 200 | 0) % 2 ? '#ff3b3b' : '#4a8dff';
    const headOn = this.police.headOn();
    for (const cop of this.police.list()) {
      if (!cop.alive || cop.isBlock) continue;
      g.beginPath();
      if (headOn.includes(cop)) {
        const size = 6 / scale, fx = Math.sin(cop.angle) * size, fz = Math.cos(cop.angle) * size;
        g.fillStyle = '#ff2d2d';
        g.moveTo(cop.pos.x + fx, cop.pos.y + fz);
        g.lineTo(cop.pos.x - fx - fz * 0.6, cop.pos.y - fz + fx * 0.6);
        g.lineTo(cop.pos.x - fx + fz * 0.6, cop.pos.y - fz - fx * 0.6);
        g.closePath();
        g.fill();
        continue;
      }
      g.fillStyle = cop.pursuing ? flash : '#7a91b4';
      g.arc(cop.pos.x, cop.pos.y, 3 / scale, 0, FULL_TURN);
      g.fill();
    }
    g.restore();
  }
}
