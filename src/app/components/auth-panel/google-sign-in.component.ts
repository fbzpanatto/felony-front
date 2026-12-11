import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy,
  inject, output, signal, viewChild,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { AuthApiService } from '../../services/api/auth-api.service';

interface GoogleIdentity {
  initialize(options: { client_id: string; nonce: string; callback(response: { credential: string }): void }): void;
  renderButton(container: HTMLElement, options: { theme: 'outline'; size: 'medium'; text: 'continue_with'; locale: string }): void;
}

const googleScript = 'https://accounts.google.com/gsi/client';
let scriptReady: Promise<GoogleIdentity> | undefined;

function loadIdentity(document: Document): Promise<GoogleIdentity> {
  const win = document.defaultView as (Window & { google?: { accounts: { id: GoogleIdentity } } }) | null;
  const ready = win?.google?.accounts.id;
  if (ready) return Promise.resolve(ready);

  return scriptReady ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = googleScript;
    script.async = true;
    function fail() {
      script.remove();
      scriptReady = undefined;
      reject(new Error('Google Identity Services unavailable'));
    }
    script.onload = () => {
      const identity = win?.google?.accounts.id;
      if (identity) resolve(identity);
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  });
}

@Component({
  selector: 'app-google-sign-in',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<div #button></div>@if (unavailable()) { <small role="status">Google indisponível no momento.</small> }',
})
export class GoogleSignInComponent implements AfterViewInit, OnDestroy {
  private readonly document = inject(DOCUMENT);
  private readonly api = inject(AuthApiService);
  private readonly zone = inject(NgZone);
  private readonly button = viewChild.required<ElementRef<HTMLElement>>('button');
  private generation = 0;

  readonly credential = output<string>();
  readonly unavailable = signal(false);

  ngAfterViewInit(): void { void this.recarregar(); }
  ngOnDestroy(): void { this.generation++; }

  async recarregar(): Promise<void> {
    const generation = ++this.generation;
    const host = this.button().nativeElement;
    const challenge = await firstValueFrom(this.api.googleConfig()).catch(() => null);
    if (!challenge?.clientId || generation !== this.generation) return;

    try {
      const google = await loadIdentity(this.document);
      if (generation !== this.generation) return;
      google.initialize({
        client_id: challenge.clientId,
        nonce: challenge.nonce,
        callback: ({ credential }) => {
          if (credential && generation === this.generation) this.zone.run(() => this.credential.emit(credential));
        },
      });
      host.replaceChildren();
      google.renderButton(host, { theme: 'outline', size: 'medium', text: 'continue_with', locale: 'pt_BR' });
      this.unavailable.set(false);
    } catch {
      if (generation === this.generation) this.unavailable.set(true);
    }
  }
}
