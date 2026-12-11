import { ChangeDetectionStrategy, Component, computed, ElementRef, Injector, NgZone, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { stickerImage, type CollectibleKind } from '../../models/collectibles';
import { SEMI_LIVERIES } from '../../models/vehicle-liveries';
import { FrontierMission } from '../../models/mission.model';
import type { VehicleType } from '../../models/types';
import { GarageService } from '../../services/garage.service';
import { CarIconService } from '../../services/car-icon.service';
import { MissionService } from '../../services/mission.service';
import { CollectiblesService } from '../../services/collectibles.service';
import { GameLoopService } from '../../services/game-loop.service';
import { CINEMA_ATLAS } from '../../services/graphics/cinema-posters';
import { MURAL_GRID } from '../../services/graphics/mural-art';
import { artworkImage } from './artwork-image';
import { ALBUM_CURL_DURATION, ALBUM_CURL_STRIPS, albumCurlFrame, albumDragProgress } from './album-page-curl';
import { vehicleCardStats } from './cardex-vehicle-stats';

const ITEMS_PER_PAGE = 9;
const VEHICLES_PER_PAGE = 6;
const ALBUM_CHAPTERS = [
  { key: 'stickers', label: 'Figurinhas' },
  { key: 'cinema', label: 'Cinema' },
  { key: 'mural', label: 'Murais' },
  { key: 'vehicles', label: 'Veículos' },
  { key: 'frontier', label: 'Fronteira' },
] as const;
type AlbumSection = typeof ALBUM_CHAPTERS[number]['key'];
type VehicleView = 'stock' | 'garage';
type CollectiblePreview = { id: string; kind: CollectibleKind; label: string; src: string };
type TurnDirection = -1 | 1;

interface PageDestination {
  section: AlbumSection;
  page: number;
}

interface PageTurn {
  destination: PageDestination;
  layer: HTMLDivElement;
  scrollTop: number;
  leaves: number;
  paint(progress: number, lift?: number): void;
}

interface CornerDrag {
  pointerId: number;
  direction: TurnDirection;
  nextPage: number;
  x: number;
  y: number;
  width: number;
  height: number;
  singlePage: boolean;
  moved: boolean;
  distance: number;
  progress: number;
  lift: number;
}

@Component({
  selector: 'app-cardex',
  standalone: true,
  templateUrl: './cardex.component.html',
  styleUrl: './cardex.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CardexComponent {
  readonly garage = inject(GarageService);
  private readonly carIcon = inject(CarIconService);
  readonly collectibles = inject(CollectiblesService);
  readonly devPreview = inject(GameLoopService).devTools;
  readonly chapterTabs = ALBUM_CHAPTERS;
  readonly curlStrips = Array.from({ length: ALBUM_CURL_STRIPS }, (_, index) => index);
  private readonly injector = inject(Injector);
  private readonly zone = inject(NgZone);
  private readonly mission = inject(MissionService);
  private readonly formatter = new Intl.NumberFormat('pt-BR');
  private curlFrame = 0;
  private activeTurn: PageTurn | null = null;
  private queuedChapter: AlbumSection | null = null;
  private cornerDrag: CornerDrag | null = null;
  private suppressCornerClick = false;

  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly albumScroll = viewChild.required<ElementRef<HTMLDivElement>>('albumScroll');
  private readonly turnLayer = viewChild.required<ElementRef<HTMLDivElement>>('turnLayer');
  private readonly previewDialog = viewChild.required<ElementRef<HTMLDialogElement>>('previewDialog');
  private readonly previewMedia = viewChild.required<ElementRef<HTMLDivElement>>('previewMedia');
  readonly imageFor = stickerImage;
  readonly previewId = signal<string | null>(null);

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }

  readonly section = signal<AlbumSection>('stickers');
  readonly vehicleView = signal<VehicleView>('stock');
  private readonly frontierMissionKm = signal<number | null>(null);
  readonly page = signal(0);
  private readonly turnDestination = signal<PageDestination | null>(null);
  readonly turning = computed(() => this.turnDestination() !== null);
  readonly displayedPage = computed(() => this.turnDestination()?.page ?? this.page());
  readonly displayedSection = computed(() => this.turnDestination()?.section ?? this.section());
  readonly chapterIndex = computed(() => ALBUM_CHAPTERS.findIndex(chapter => chapter.key === this.section()));
  readonly turningChapterTabs = computed(() => {
    const current = this.chapterIndex();
    const next = ALBUM_CHAPTERS.findIndex(chapter => chapter.key === this.displayedSection());
    return { first: Math.min(current, next), end: Math.max(current, next) };
  });
  readonly pagedCollection = computed(() => this.collectionFor(this.displayedSection()));
  readonly outgoingCollection = computed(() => this.collectionFor(this.section()));
  readonly artworkKind = computed(() => {
    const section = this.displayedSection();
    return section === 'cinema' || section === 'mural' ? section : null;
  });
  readonly artworkCount = computed(() => this.artworkKind() === 'cinema' ? CINEMA_ATLAS.films : MURAL_GRID ** 2);
  readonly pageCount = computed(() => this.pagesIn(this.section()));
  private readonly chapterSizes = computed(() => ALBUM_CHAPTERS.map(({ key: section }) => section === 'vehicles'
    ? Math.max(this.pagesIn(section), Math.ceil(this.garage.CATALOG.length / VEHICLES_PER_PAGE))
    : this.pagesIn(section)));
  readonly folioProgress = computed(() => this.folioProgressAt({ section: this.section(), page: this.page() }));
  readonly artworkSlots = computed(() => {
    const kind = this.artworkKind();
    if (!kind) return [];
    const start = this.displayedPage() * ITEMS_PER_PAGE;
    return Array.from({ length: Math.min(ITEMS_PER_PAGE, this.artworkCount() - start) }, (_, offset) => ({
      id: String(start + offset), ...artworkImage(kind, start + offset),
    }));
  });
  readonly stickerCount = SEMI_LIVERIES.length;
  readonly visibleCollection = computed(() => {
    if (!this.devPreview) return this.collectibles.collection();

    const numberedIds = (count: number) => new Set(Array.from({ length: count }, (_, index) => String(index)));
    return {
      sticker: new Set(SEMI_LIVERIES.map(brand => brand.id)),
      cinema: numberedIds(CINEMA_ATLAS.films),
      mural: numberedIds(MURAL_GRID ** 2),
    };
  });
  readonly pageSlots = computed(() => {
    const start = this.displayedPage() * ITEMS_PER_PAGE;
    return SEMI_LIVERIES.slice(start, start + ITEMS_PER_PAGE).map((brand, index) => ({
      brand, number: start + index + 1,
    }));
  });
  readonly previewItems = computed<CollectiblePreview[]>(() => {
    const collection = this.visibleCollection();
    const kind = this.artworkKind();
    if (kind) {
      return [...collection[kind]]
        .map(Number)
        .sort((a, b) => a - b)
        .map(index => ({ id: String(index), kind, ...artworkImage(kind, index) }));
    }
    if (this.section() !== 'stickers') return [];
    return SEMI_LIVERIES
      .filter(brand => collection.sticker.has(brand.id))
      .map(brand => ({ id: brand.id, kind: 'sticker', label: brand.name, src: this.imageFor(brand) }));
  });
  readonly previewIndex = computed(() => this.previewItems().findIndex(item => item.id === this.previewId()));
  readonly preview = computed<CollectiblePreview | null>(() => this.previewItems()[this.previewIndex()] ?? null);

  readonly missions = computed(() => this.mission.missions().filter((m): m is FrontierMission => m instanceof FrontierMission));
  readonly nextMission = computed(() => this.missions().find(m => m.state !== 'completed'));
  readonly completedMissions = computed(() => this.missions().filter(mission => mission.state === 'completed').length);
  readonly frontierMission = computed(() => this.missions().find(mission => mission.targetKm === this.frontierMissionKm())
    ?? this.nextMission() ?? this.missions().at(-1));
  readonly frontierKilometers = computed(() => Array.from({ length: this.garage.maxPfPerVehicle }, (_, index) => index + 1));
  readonly frontierRecord = computed(() => this.frontierRecords()[this.displayedPage() - 1]);
  readonly frontierVehicleBalances = computed(() => {
    const type = this.frontierRecord()?.entry.id;
    return this.garage.storedCars().flatMap((car, index) => car.type === type ? [{
      id: car.id, slot: index + 1,
      free: car.upgrades.frontierPoints, earned: car.upgrades.totalEarnedPF,
    }] : []);
  });
  readonly vehicleSlots = computed(() => {
    const start = this.displayedPage() * VEHICLES_PER_PAGE;
    const catalog = this.garage.CATALOG;
    if (this.vehicleView() === 'garage') {
      return this.garage.storedCars().slice(start, start + VEHICLES_PER_PAGE).map((car, index) => {
        const entry = catalog.find(item => item.id === car.type);
        const spec = this.garage.getModifiedVehicleSpec(car.id);
        return {
          id: car.id, type: car.type, name: entry?.name ?? car.type.toUpperCase(),
          number: `Vaga ${start + index + 1}`, livery: car.paint ?? entry?.livery,
          locked: false, stats: spec ? vehicleCardStats(spec, this.garage.getBaseVehicleSpec(car.type)) : null,
        };
      });
    }
    return catalog.slice(start, start + VEHICLES_PER_PAGE).map(entry => {
      const locked = !this.garage.isUnlocked(entry.id);
      return {
        id: entry.id, type: entry.id, name: entry.name, number: entry.num, livery: entry.livery, locked,
        stats: locked ? null : vehicleCardStats(this.garage.getBaseVehicleSpec(entry.id)),
      };
    });
  });
  readonly frontierRecords = computed(() => this.garage.CATALOG
    .filter(entry => this.garage.isUnlocked(entry.id))
    .map(entry => {
      const paid = new Set(this.garage.frontierKms()[entry.id] ?? []);
      const reached = Math.min(this.garage.maxPfPerVehicle, Math.max(this.garage.fronteiraMaxKm(), ...paid, 0));
      return { entry, paid, reached };
    }));

  money(value: number): string {
    return '$' + this.formatter.format(value);
  }

  vehiclePhoto(type: VehicleType, livery?: number): string {
    this.carIcon.iconRendered();
    return this.carIcon.getIcon(type, livery);
  }

  setSection(section: AlbumSection): void {
    if (this.activeTurn) {
      this.queuedChapter = section;
      return;
    }
    this.cornerDrag = null;
    const destination = { section, page: 0 };
    const distance = this.folioProgressAt(destination) - this.folioProgress();
    if (distance !== 0) {
      const crossed = Math.abs(distance) * this.chapterSizes().reduce((total, size) => total + size, 0);
      const leaves = Math.min(3, Math.floor(crossed / 2));
      const turn = this.prepareTurn(distance > 0 ? 1 : -1, destination, leaves);
      if (turn) {
        this.playTurn(turn, true);
        return;
      }
    }
    this.section.set(section);
    this.setPage(0);
  }

  private collectionFor(section: AlbumSection): CollectibleKind | 'vehicle' | 'frontier' {
    if (section === 'stickers') return 'sticker';
    if (section === 'vehicles') return 'vehicle';
    return section;
  }

  private pagesIn(section: AlbumSection): number {
    if (section === 'frontier') return this.frontierRecords().length + 1;
    if (section === 'vehicles') {
      const count = this.vehicleView() === 'garage' ? this.garage.storedCars().length : this.garage.CATALOG.length;
      return Math.max(1, Math.ceil(count / VEHICLES_PER_PAGE));
    }
    const count = section === 'cinema' ? CINEMA_ATLAS.films : section === 'mural' ? MURAL_GRID ** 2 : this.stickerCount;
    return Math.max(1, Math.ceil(count / ITEMS_PER_PAGE));
  }

  private folioProgressAt(destination: PageDestination): number {
    const sizes = this.chapterSizes();
    const index = ALBUM_CHAPTERS.findIndex(chapter => chapter.key === destination.section);
    const start = sizes.slice(0, index).reduce((total, size) => total + size, 0);
    const offset = Math.min(1, (destination.page + .5) / this.pagesIn(destination.section)) * sizes[index];
    return (start + offset) / sizes.reduce((total, size) => total + size, 0);
  }

  setVehicleView(view: VehicleView): void {
    if (view === this.vehicleView()) return;
    this.clearPageTurn();
    this.vehicleView.set(view);
    this.setPage(0);
  }

  selectFrontierPage(value: string): void {
    const page = Number(value);
    if (!Number.isInteger(page) || page < 0 || page >= this.pageCount()) return;
    this.clearPageTurn();
    this.setPage(page);
  }

  selectFrontierMission(value: string): void {
    this.frontierMissionKm.set(Number(value));
  }

  private setPage(page: number): void {
    this.page.set(page);
    this.albumScroll().nativeElement.scrollTop = 0;
  }

  private adjacentPage(direction: TurnDirection): number | null {
    const page = this.page() + direction;
    return page >= 0 && page < this.pageCount() ? page : null;
  }

  turnPage(direction: TurnDirection, event?: MouseEvent): void {
    if (event && this.consumeDragClick(event)) return;
    const nextPage = this.adjacentPage(direction);
    if (nextPage === null || this.activeTurn) return;
    const turn = this.prepareTurn(direction, { section: this.section(), page: nextPage });
    if (turn) this.playTurn(turn, true);
    else this.setPage(nextPage);
  }

  grabCorner(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0 || this.cornerDrag) return;
    this.suppressCornerClick = false;
    if (this.activeTurn) return;
    const handle = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button.page-corner') : null;
    if (!handle || handle.disabled) return;
    const direction = handle.classList.contains('next') ? 1 : -1;
    const nextPage = this.adjacentPage(direction);
    const spread = this.albumScroll().nativeElement.querySelector<HTMLElement>('.book-spread');
    if (nextPage === null || !spread) return;
    const singlePage = getComputedStyle(spread).display === 'flex';
    const bounds = spread.getBoundingClientRect();
    this.cornerDrag = {
      pointerId: event.pointerId, direction, nextPage, x: event.clientX, y: event.clientY,
      width: bounds.width / (singlePage ? 1 : 2), height: this.albumScroll().nativeElement.clientHeight,
      singlePage, moved: false, distance: 0, progress: 0, lift: 0,
    };
  }

  dragCorner(event: PointerEvent): void {
    const drag = this.cornerDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.type === 'pointermove' && event.pointerType === 'mouse' && event.buttons === 0) {
      this.cancelCorner(event);
      return;
    }
    const x = drag.x - event.clientX;
    const y = drag.y - event.clientY;
    if (!drag.moved) {
      if (Math.hypot(x, y) < 6) return;
      drag.moved = true;
      this.suppressCornerClick = true;
      this.prepareTurn(drag.direction, { section: this.section(), page: drag.nextPage });
    }

    drag.distance = Math.max(0, drag.direction * x);
    if (!this.activeTurn) return;
    drag.progress = albumDragProgress(drag.distance, drag.width, drag.singlePage);
    const maxLift = Math.min(.23 * drag.height, .27 * drag.width);
    drag.lift = Math.min(1, (Math.max(0, y) + Math.min(18, drag.distance * .2)) / maxLift);
    if (this.curlFrame) return;
    this.zone.runOutsideAngular(() => {
      this.curlFrame = requestAnimationFrame(() => {
        this.curlFrame = 0;
        if (this.cornerDrag === drag) this.activeTurn?.paint(drag.progress, drag.lift);
      });
    });
  }

  releaseCorner(event: PointerEvent): void {
    const drag = this.cornerDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    this.dragCorner(event);
    this.cornerDrag = null;
    if (!drag.moved) return;

    const commit = drag.distance >= drag.width * (drag.singlePage ? .45 : .82);
    if (this.activeTurn) this.playTurn(this.activeTurn, commit, drag.progress, drag.lift);
    else if (commit) this.setPage(drag.nextPage);
  }

  cancelCorner(event?: PointerEvent): void {
    const drag = this.cornerDrag;
    if (!drag || (event && drag.pointerId !== event.pointerId)) return;
    this.cornerDrag = null;
    if (this.activeTurn) this.playTurn(this.activeTurn, false, drag.progress, drag.lift);
  }

  private prepareTurn(direction: TurnDirection, destination: PageDestination, leaves = 0): PageTurn | null {
    const layer = this.turnLayer().nativeElement;
    const album = layer.closest<HTMLElement>('.album');
    const scroll = this.albumScroll().nativeElement;
    const spread = scroll.querySelector<HTMLElement>('.book-spread');
    const leaf = direction > 0 ? spread?.lastElementChild : spread?.firstElementChild;
    const opposite = direction > 0 ? spread?.firstElementChild : spread?.lastElementChild;
    const held = layer.querySelector<HTMLElement>('.turn-held');
    if (!album || !spread || !leaf || !opposite || !held || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return null;
    }

    const singlePage = getComputedStyle(leaf).display === 'contents';
    const sheetWidth = spread.getBoundingClientRect().width / (singlePage ? 1 : 2);
    const sheetHeight = spread.offsetHeight;
    const scrollTop = scroll.scrollTop;
    const visibleTop = Math.max(0, spread.offsetTop - scrollTop);
    const outgoingOffset = Math.max(0, scrollTop - spread.offsetTop);
    const visibleHeight = Math.min(sheetHeight - outgoingOffset, scroll.clientHeight - visibleTop);
    if (visibleHeight <= 0 || sheetWidth <= 0) {
      return null;
    }

    const stripWidth = sheetWidth / ALBUM_CURL_STRIPS;
    const strips = Array.from(layer.querySelectorAll<HTMLElement>('.turn-strip'));
    const fan = Array.from(layer.querySelectorAll<HTMLElement>('.turn-fan .fan-sheet'));
    const markers = Array.from(layer.querySelectorAll<HTMLElement>('.turn-markers .fan-sheet'));
    const from = this.chapterIndex();
    const to = ALBUM_CHAPTERS.findIndex(chapter => chapter.key === destination.section);
    const tabs = Array.from(album.querySelectorAll<HTMLButtonElement>('.book-dividers button'))
      .slice(Math.min(from, to), Math.max(from, to));
    if (direction < 0) tabs.reverse();
    const activeLeaves = Math.max(leaves, tabs.length);
    const paperTop = scroll.getBoundingClientRect().top + visibleTop;
    const cover = album.getBoundingClientRect();
    fan.forEach((sheet, index) => {
      sheet.hidden = index >= activeLeaves;
      const tab = tabs[index];
      const marker = markers[index];
      marker.hidden = !tab;
      const bookmark = marker.querySelector<HTMLElement>('.leaf-divider');
      if (!tab || !bookmark) return;
      const bounds = tab.getBoundingClientRect();
      const exposedWidth = direction > 0 ? bounds.right - cover.right : cover.left - bounds.left;
      const top = Math.max(0, Math.min(visibleHeight - tab.offsetHeight, bounds.top - paperTop));
      bookmark.style.top = `${top}px`;
      bookmark.style.width = `${Math.max(32, exposedWidth)}px`;
      bookmark.style.height = `${tab.offsetHeight}px`;
      bookmark.style.backgroundColor = getComputedStyle(tab).backgroundColor;
      bookmark.textContent = tab.textContent;
    });
    const frontPage = singlePage ? spread : leaf;
    const startDepth = this.folioProgress();
    const depthChange = this.folioProgressAt(destination) - startDepth;
    layer.classList.toggle('single-page', singlePage);
    layer.classList.toggle('turn-forward', direction > 0);
    layer.style.top = `${visibleTop}px`;
    layer.style.left = `${spread.offsetLeft}px`;
    layer.style.width = `${sheetWidth * (singlePage ? 1 : 2)}px`;
    layer.style.height = `${visibleHeight}px`;
    layer.style.setProperty('--sheet-width', `${sheetWidth}px`);
    layer.style.setProperty('--strip-width', `${stripWidth}px`);
    layer.style.setProperty('--outgoing-height', `${sheetHeight}px`);
    layer.style.setProperty('--outgoing-top', `${-outgoingOffset}px`);

    const paint = (progress: number, lift?: number): void => {
      const depthProgress = Math.max(0, (progress - .14) / .86);
      const depth = startDepth + depthChange * depthProgress ** 2 * (3 - 2 * depthProgress);
      album.style.setProperty('--folio-progress', String(depth));
      for (let index = 0; index < activeLeaves; index++) {
        const phase = Math.max(0, Math.min(1, (progress - .08 - index * .055) / (.82 - index * .045)));
        const angle = -direction * (singlePage ? 86 : 180) * phase;
        const rotation = `rotateY(${angle}deg)`;
        fan[index].style.transform = rotation;
        fan[index].style.opacity = String(.86 * Math.sin(Math.PI * phase));
        if (index < tabs.length) {
          const marker = markers[index];
          marker.style.transform = rotation;
          marker.style.opacity = String(Math.min(1, phase * 12, (1 - phase) * 15));
          marker.classList.toggle('reverse-label', !singlePage && phase > .5);
        }
      }
      held.style.opacity = String(1 - Math.max(0, Math.min(1, (progress - .52) / .31)));
      albumCurlFrame(sheetWidth, visibleHeight, direction, singlePage, progress, lift).forEach((frame, index) => {
        const strip = strips[index];
        strip.style.visibility = frame.transform ? 'visible' : 'hidden';
        if (!frame.transform) return;
        strip.style.transform = frame.transform;
        strip.style.zIndex = String(frame.depth);
        strip.style.setProperty('--shade-left', String(frame.leftShade));
        strip.style.setProperty('--shade-right', String(frame.rightShade));
        strip.classList.toggle('shows-back', frame.back);
      });
    };

    strips.forEach((strip, index) => {
      const frontIndex = direction > 0 ? index : strips.length - 1 - index;
      strip.style.setProperty('--front-left', `${-frontIndex * stripWidth}px`);
      strip.style.setProperty('--back-left', `${-(strips.length - 1 - frontIndex) * stripWidth}px`);
      strip.querySelector('.turn-front')?.replaceChildren(frontPage.cloneNode(true));
    });
    if (!singlePage) held.replaceChildren(opposite.cloneNode(true));
    paint(0);
    layer.hidden = false;
    scroll.scrollTop = 0;
    this.turnDestination.set(destination);
    const turn: PageTurn = { destination, layer, scrollTop, leaves: activeLeaves, paint };
    this.activeTurn = turn;
    afterNextRender(() => {
      if (this.activeTurn !== turn || singlePage) return;
      const incoming = scroll.querySelector<HTMLElement>('.book-spread');
      const back = direction > 0 ? incoming?.firstElementChild : incoming?.lastElementChild;
      if (!incoming || !back) return;
      layer.style.setProperty('--incoming-height', `${incoming.offsetHeight}px`);
      strips.forEach(strip => strip.querySelector('.turn-back')?.replaceChildren(back.cloneNode(true)));
    }, { injector: this.injector });
    return turn;
  }

  private playTurn(turn: PageTurn, commit: boolean, from = 0, lift?: number): void {
    cancelAnimationFrame(this.curlFrame);
    const target = commit ? 1 : 0;
    const duration = lift === undefined ? ALBUM_CURL_DURATION + 55 * turn.leaves
      : Math.max(145, 500 * Math.max(Math.abs(target - from), lift * .45));

    const finish = (): void => {
      if (!turn.layer.isConnected) {
        this.clearPageTurn();
        return;
      }
      const section = this.section();
      const page = this.page();
      const queued = this.queuedChapter;
      if (commit) {
        this.section.set(turn.destination.section);
        this.setPage(turn.destination.page);
      }
      this.clearPageTurn();
      if (queued !== null) {
        afterNextRender(() => { if (!this.activeTurn) this.setSection(queued); }, { injector: this.injector });
      } else if (!commit && turn.scrollTop > 0) {
        afterNextRender(() => {
          if (!this.activeTurn && this.section() === section && this.page() === page) {
            this.albumScroll().nativeElement.scrollTop = turn.scrollTop;
          }
        }, { injector: this.injector });
      }
    };

    this.zone.runOutsideAngular(() => {
      const start = performance.now();
      const tick = (now: number): void => {
        if (this.activeTurn !== turn) return;
        const time = Math.max(0, (now - start) / duration);
        if (!turn.layer.isConnected || time >= 1) {
          this.zone.run(finish);
          return;
        }
        const progress = lift === undefined ? time : 1 - (1 - time) ** 3;
        turn.paint(from + (target - from) * progress, lift === undefined ? undefined : lift * (1 - progress));
        this.curlFrame = requestAnimationFrame(tick);
      };
      this.curlFrame = requestAnimationFrame(tick);
    });
  }

  private clearPageTurn(): void {
    this.cornerDrag = null;
    this.queuedChapter = null;
    cancelAnimationFrame(this.curlFrame);
    this.curlFrame = 0;
    const turn = this.activeTurn;
    if (!turn) return;
    this.activeTurn = null;
    this.turnDestination.set(null);
    turn.layer.closest<HTMLElement>('.album')?.style.setProperty('--folio-progress', String(this.folioProgress()));
    turn.layer.hidden = true;
    turn.layer.querySelectorAll('.turn-slice, .turn-held').forEach(face => face.replaceChildren());
  }

  private consumeDragClick(event: MouseEvent): boolean {
    if (event.detail === 0 || !this.suppressCornerClick) return false;
    this.suppressCornerClick = false;
    return true;
  }

  closeFromBackdrop(event: MouseEvent): void {
    if (!this.consumeDragClick(event)) this.close();
  }

  openPreview(trigger: HTMLButtonElement, id: string): void {
    const start = trigger.getBoundingClientRect();
    this.previewId.set(id);
    afterNextRender(() => {
      if (!this.preview()) return;
      trigger.focus({ preventScroll: true });
      this.previewDialog().nativeElement.showModal();
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      const media = this.previewMedia().nativeElement;
      const end = media.getBoundingClientRect();
      const x = start.left + (start.width - end.width) / 2 - end.left;
      const y = start.top + (start.height - end.height) / 2 - end.top;
      media.animate([
        { transform: `translate(${x}px, ${y}px) scale(${start.width / end.width}, ${start.height / end.height})` },
        { transform: 'perspective(1100px) rotateX(4deg) rotate(-1deg) scale(1.025)', offset: .78 },
        { transform: 'none' },
      ], { duration: 440, easing: 'cubic-bezier(.18, .78, .24, 1)' });
    }, { injector: this.injector });
  }

  stepPreview(direction: -1 | 1): void {
    const current = this.previewIndex();
    if (current < 0) return;
    const adjacent = this.previewItems()[current + direction];
    if (adjacent) this.previewId.set(adjacent.id);
  }

  close(): void {
    this.clearPageTurn();
    this.dialog().nativeElement.close();
    this.garage.closeCardex();
  }
}
