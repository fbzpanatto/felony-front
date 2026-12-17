import { Component, output, provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthPanelComponent } from './auth-panel.component';
import { GoogleSignInComponent } from './google-sign-in.component';
import { AuthService } from '../../services/auth.service';
import { PlayerSyncService } from '../../services/player-sync.service';
import { GameStateService } from '../../services/game-state.service';
import { GameLoopService } from '../../services/game-loop.service';

@Component({
  selector: 'app-google-sign-in',
  standalone: true,
  template: '<button (click)="credential.emit(\'signed-fixture\')">Google</button>',
})
class GoogleButtonStub {
  readonly credential = output<string>();
}

describe(AuthPanelComponent.name, () => {
  it('changes the password through the menu and retains both login options', async () => {
    const auth = {
      autenticado: signal(false),
      usuario: signal(null),
      solicitarRedefinicao: jasmine.createSpy().and.returnValue(of({ mensagem: 'Código solicitado.' })),
      redefinirSenha: jasmine.createSpy().and.returnValue(of(undefined)),
      loginGoogle: jasmine.createSpy().and.returnValue(of({})),
    };
    const hidratar = jasmine.createSpy().and.resolveTo();
    await TestBed.configureTestingModule({
      imports: [AuthPanelComponent],
      providers: [
        provideExperimentalZonelessChangeDetection(),
        { provide: AuthService, useValue: auth },
        { provide: PlayerSyncService, useValue: { hidratar } },
        { provide: GameStateService, useValue: { toast: jasmine.createSpy() } },
        { provide: GameLoopService, useValue: { devTools: false } },
      ],
    }).overrideComponent(AuthPanelComponent, {
      remove: { imports: [GoogleSignInComponent] },
      add: { imports: [GoogleButtonStub] },
    }).compileComponents();

    const fixture = TestBed.createComponent(AuthPanelComponent);
    const host = fixture.nativeElement as HTMLElement;
    async function click(selector: string) {
      host.querySelector<HTMLButtonElement>(selector)!.click();
      await fixture.whenStable();
      fixture.detectChanges();
    }
    function fill(selector: string, value: string) {
      const input = host.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }

    fixture.detectChanges();
    await fixture.whenStable();
    await click('.account-open');
    expect(host.querySelector('dialog')?.open).toBeTrue();
    await click('.account header button');
    expect(host.querySelector('dialog')?.open).toBeFalse();
    await click('.account-open');
    await click('.auth-link:nth-of-type(3)');
    expect(host.querySelector('input[type=password]')).toBeNull();
    fill('input[type=email]', 'player@example.invalid');
    await click('.auth-btn.entrar');
    expect(auth.solicitarRedefinicao).toHaveBeenCalledWith('player@example.invalid');

    fill('input[aria-label="Nova senha"]', 'nova senha de teste');
    fill('input[aria-label="Confirme a nova senha"]', 'nova senha de teste');
    fill('input[autocomplete="one-time-code"]', 'x'.repeat(43));
    await click('.auth-btn.entrar');
    expect(auth.redefinirSenha).toHaveBeenCalledWith('player@example.invalid', 'x'.repeat(43), 'nova senha de teste');
    expect(host.querySelector('.auth-btn.entrar')?.textContent?.trim()).toBe('ENTRAR');

    await click('app-google-sign-in button');
    expect(auth.loginGoogle).toHaveBeenCalledWith('signed-fixture');
    expect(hidratar).toHaveBeenCalled();
  });
});
