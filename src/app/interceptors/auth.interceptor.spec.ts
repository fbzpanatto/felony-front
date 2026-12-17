import { HttpErrorResponse, HttpEvent, HttpHandlerFn, HttpRequest, HttpResponse } from '@angular/common/http';
import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, Subject } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from '../services/auth.service';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor request ownership', () => {
  const request = new HttpRequest('POST', `${environment.apiUrl}/runs`, {});
  const unauthorized = new HttpErrorResponse({ status: 401 });
  let auth: { usuario: () => { id: string }; sessaoAtual: number; accessToken: string; tentarRefresh: jasmine.Spy };
  let first$: Subject<HttpEvent<unknown>>;
  let handle: jasmine.Spy<HttpHandlerFn>;

  beforeEach(() => {
    first$ = new Subject();
    handle = jasmine.createSpy<HttpHandlerFn>('handle').and.returnValues(first$, of(new HttpResponse()));
    auth = {
      usuario: () => ({ id: 'account' }),
      sessaoAtual: 0,
      accessToken: 'original',
      tentarRefresh: jasmine.createSpy('refresh'),
    };
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: AuthService, useValue: auth },
    ] });
  });

  function send(): Promise<HttpEvent<unknown>> {
    return firstValueFrom(TestBed.runInInjectionContext(() => authInterceptor(request, handle)));
  }

  it('blocks gameplay requests before sending any test drive data', async () => {
    Object.assign(auth, { testDrive: () => ({}) });
    await expectAsync(send()).toBeRejected();
    expect(handle).not.toHaveBeenCalled();
  });

  it('sends the access token on logout without attempting to refresh', async () => {
    const logout = new HttpRequest('POST', `${environment.apiUrl}/auth/logout`, {});
    const result = firstValueFrom(TestBed.runInInjectionContext(() => authInterceptor(logout, handle)));
    const rejected = expectAsync(result).toBeRejectedWith(unauthorized);
    expect(handle.calls.mostRecent().args[0].headers.get('Authorization')).toBe('Bearer original');
    first$.error(unauthorized);
    await rejected;
    expect(auth.tentarRefresh).not.toHaveBeenCalled();
  });

  it('does not refresh a request whose session ended before the 401', async () => {
    const rejected = expectAsync(send()).toBeRejectedWith(unauthorized);
    auth.sessaoAtual++;
    first$.error(unauthorized);
    await rejected;
    expect(auth.tentarRefresh).not.toHaveBeenCalled();
    expect(handle.calls.count()).toBe(1);
  });

  it('does not retry a request whose session ended during the refresh', async () => {
    let complete!: (ok: boolean) => void;
    auth.tentarRefresh.and.returnValue(new Promise<boolean>(resolve => { complete = resolve; }));
    const rejected = expectAsync(send()).toBeRejectedWith(unauthorized);
    first$.error(unauthorized);
    auth.sessaoAtual++;
    auth.accessToken = 'new-login';
    complete(true);
    await rejected;
    expect(handle.calls.count()).toBe(1);
  });

  it('still retries a request with the new token when the session is the same', async () => {
    auth.tentarRefresh.and.callFake(async () => {
      auth.accessToken = 'renewed';
      return true;
    });
    const result = send();
    first$.error(unauthorized);
    await result;
    expect(handle.calls.count()).toBe(2);
    expect(handle.calls.mostRecent().args[0].headers.get('Authorization')).toBe('Bearer renewed');
  });
});
