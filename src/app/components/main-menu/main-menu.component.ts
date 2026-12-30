import { supportsBodyKits } from '../../models/body-kit';
import { AuthService } from '../../services/auth.service';
import { TestDriveComponent } from '../test-drive/test-drive.component';
import { ChangeDetectionStrategy, Component, inject, signal, computed, HostListener, effect, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ChallengeService } from '../../services/challenges/challenge.service';
import { dev } from '../../services/game/dev-trials';
import { CircuitService } from '../../services/challenges/circuit/circuit.service';
import { AudioService } from '../../services/audio.service';
import { GameLoopService } from '../../services/game-loop.service';
import { GameStateService } from '../../services/game-state.service';
import { GarageService } from '../../services/garage.service';
import { CardexComponent } from '../cardex/cardex.component';
import { GarageAppComponent } from '../garage-app/garage-app.component';
import { WorkshopComponent } from '../workshop/workshop.component';
import { AuthPanelComponent } from '../auth-panel/auth-panel.component';
import { SettingsComponent } from '../settings/settings.component';
import { DevMenuComponent } from '../dev-menu/dev-menu.component';
import { VehicleType } from '../../models/types';
import { FIXED_COLORS } from '../../services/vehicles/factory/vehicle-mix';

interface CarOption {
  id: VehicleType;
  name: string;
}

/** Pintura de fábrica dos modelos sem cor própria no CarDex. */
const DEFAULT_LIVERY = 0xff2e88;

function factoryLivery(car: CarOption): number {
  return FIXED_COLORS[car.id]?.[0] ?? DEFAULT_LIVERY;
}

@Component({
  selector: 'app-main-menu',
  standalone: true,
  imports: [TestDriveComponent, CommonModule, CardexComponent, GarageAppComponent, WorkshopComponent, AuthPanelComponent, SettingsComponent, DevMenuComponent],
  templateUrl: './main-menu.component.html',
  styleUrl: './main-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MainMenuComponent {
  readonly auth = inject(AuthService);
  readonly challenges = inject(ChallengeService);
  readonly circuit = inject(CircuitService);
  private readonly audio = inject(AudioService);
  private readonly gameLoop = inject(GameLoopService);
  public readonly gameState = inject(GameStateService);
  public readonly garage = inject(GarageService);
  constructor() {
    const activeId = this.garage.activeVehicleId();
    if (activeId) {
      const idx = this.ownedCars().findIndex(c => c.instanceId === activeId);
      if (idx >= 0) {
        this.currentCarIndex.set(idx);
      }
    }

    effect(() => {
      const car = this.selectedCar();
      untracked(() => {
        if (!car) return; // garagem vazia: nada a pré-visualizar
        this.gameLoop.previewCar(supportsBodyKits(car.id) ? car.instanceId : car.id, factoryLivery(car));
      });
    }, { allowSignalWrites: true });
  }

  readonly cars: CarOption[] = [
    { id: 'kansainx', name: 'Kansai NX' },
    { id: 'bavarian', name: 'Bavarian M' },
    { id: 'delta', name: 'Spear D.' },
    { id: 'gol', name: 'Square' },
    { id: 'chevette', name: 'Chevette' },
    { id: 'escort', name: 'Vau Rally RS' },
    { id: 'apex', name: 'Apex Rotary' },
    { id: 'powerrage', name: 'Strong Rage' },
    { id: 'ttrs', name: 'TT RS' },
    { id: 'ttrscup', name: 'TT RS Cup' },
    { id: 'kanjo', name: 'Kanjo R' },
    { id: 'sedan', name: 'Hound' },
    { id: 'shogun', name: 'Shogun AWD' },
    { id: 'charger69', name: 'V8 Charger 69' },
    { id: 'tofu86', name: 'Tofu 86' },
    { id: 'countach', name: 'Toro Countach' },
    { id: 'dmc', name: 'DMC Time-Machine' },
    { id: 'ronin', name: 'Ronin MK4' },
    { id: 'fuoco', name: 'Fuoco Turbo' },
    { id: 'kaido', name: 'Kaidō GT' },
    { id: 'muscle', name: 'Muscle Car' },
    { id: 'hatch', name: 'Hatchback' },
    { id: 'taxi', name: 'Táxi' },
    { id: 'pickup', name: 'Picape' },
    { id: 'van', name: 'Van' },
    { id: 'truck', name: 'Caminhão' },
    { id: 'bus', name: 'Ônibus' },
    { id: 'moto', name: 'Moto' },
    { id: 'superbike', name: 'Superbike' },
    { id: 'esprit', name: 'Flower Esprit' }
  ];
  /** Kept out of `cars`: the test pilot panel asks the server for those, and it does not know these. */
  private readonly devCars: CarOption[] = dev ? [{ id: 'deora', name: 'Deora II' }, { id: 'mach6', name: 'Mach 6' }] : [];

  currentCarIndex = signal<number>(0);

  // Seletor da tela inicial: APENAS os veículos que o jogador tem de fato na
  // garagem (storedCars ← stored_vehicles do servidor). A CarDex virou
  // enciclopédia: descobrir um carro NÃO o coloca na garagem. Além disso, só
  // instância real da garagem abre run no servidor (ver iniciarRunServidor) —
  // carro "CarDex sem instância" iniciava partida sem vínculo e sem PF.
  ownedCars = computed(() => {
    return this.garage.storedCars()
      .map(stored => {
        const base = [...this.cars, ...this.devCars].find(car => car.id === stored.type);
        if (!base) return null; // tipo novo ainda sem entrada visual no menu
        return { ...base, instanceId: stored.id, upgrades: stored.upgrades };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);
  });

  selectedCar = computed(() => {
    const list = this.ownedCars();
    if (!list.length) return null; // garagem vazia (ex.: perdeu todos)
    const idx = this.currentCarIndex() % list.length;
    return list[idx];
  });

  nextCar() {
    const count = this.ownedCars().length;
    if (count <= 1) return;
    this.currentCarIndex.update(v => (v + 1) % count);
    const car = this.selectedCar();
    if (car) this.garage.setActiveVehicle(car.instanceId);
  }

  prevCar() {
    const count = this.ownedCars().length;
    if (count <= 1) return;
    this.currentCarIndex.update(v => (v - 1 + count) % count);
    const car = this.selectedCar();
    if (car) this.garage.setActiveVehicle(car.instanceId);
  }

  startGame() {
    this.audio.init();
    this.audio.resume();
    const car = this.selectedCar();
    if (!car) {
      // Garagem vazia: a partida começa A PÉ — o jogador rouba um carro na
      // rua e o guarda em casa para reconstruir a frota.
      this.gameLoop.startGameOnFoot();
      return;
    }
    this.gameLoop.startGame(car.instanceId, factoryLivery(car));
  }

  openGarage(): void {
    this.garage.openGarageApp(this.selectedCar()?.instanceId);
  }

  openCardex() {
    this.garage.openCardex();
  }

  // Som, música e qualidade gráfica saíram do painel e moram no modal.
  openSettings() {
    this.gameState.isSettingsOpen.set(true);
  }

  @HostListener('window:keydown.arrowleft', ['$event'])
  @HostListener('window:keydown.arrowright', ['$event'])
  changeVehicle(event: KeyboardEvent): void {
    if (event.repeat || this.modalOpen() || this.ownedCars().length < 2) return;
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, dialog, app-dev-menu')) return;
    event.preventDefault();
    if (event.key === 'ArrowLeft') this.prevCar();
    else this.nextCar();
  }

  @HostListener('window:keydown.enter', ['$event'])
  onEnter(event: KeyboardEvent) {
    // Enter em um modal aberto (ou em um controle focado) não pode iniciar a
    // partida por trás dele.
    const alvo = event.target instanceof HTMLElement ? event.target : null;
    if (this.modalOpen() || alvo?.closest('button, input, textarea, select, dialog')) return;
    event.preventDefault();
    this.startGame();
  }

  modalOpen(): boolean {
    return this.gameState.isSettingsOpen() || this.gameState.isShopOpen()
      || this.garage.isCardexOpen() || this.garage.isGarageAppOpen();
  }
}
