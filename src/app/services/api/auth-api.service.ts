import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthResponse, ApiUser } from './api.types';

/**
 * Comunicação HTTP pura com os endpoints de auth (SRP: sem estado, sem UI —
 * o estado da sessão vive em `AuthService`).
 *
 * `withCredentials: true` nas chamadas de sessão é o que faz o
 * browser enviar/receber o cookie httpOnly de refresh entre origens
 * (localhost:4200 → localhost:5000 em dev).
 */
@Injectable({ providedIn: 'root' })
export class AuthApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/auth`;

  register(username: string, email: string, password: string): Observable<{ mensagem: string }> {
    return this.http.post<{ mensagem: string }>(`${this.base}/register`, { username, email, password });
  }

  verifyEmail(email: string, password: string, code: string): Observable<void> {
    return this.http.post<void>(`${this.base}/verify-email`, { email, password, code });
  }

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.base}/login`, { email, password }, { withCredentials: true });
  }

  googleConfig(): Observable<{ clientId: string; nonce: string } | { clientId: null }> {
    return this.http.get<{ clientId: string; nonce: string } | { clientId: null }>(
      `${this.base}/google`, { withCredentials: true },
    );
  }

  loginGoogle(credential: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.base}/google`, { credential }, { withCredentials: true });
  }

  solicitarRedefinicao(email: string): Observable<{ mensagem: string }> {
    return this.http.post<{ mensagem: string }>(`${this.base}/password/forgot`, { email });
  }

  redefinirSenha(email: string, code: string, password: string): Observable<void> {
    return this.http.post<void>(`${this.base}/password/reset`, { email, code, password }, { withCredentials: true });
  }

  refresh(): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.base}/refresh`, {}, { withCredentials: true });
  }

  logout(): Observable<void> {
    return this.http.post<void>(`${this.base}/logout`, {}, { withCredentials: true });
  }

  me(): Observable<{ usuario: ApiUser }> {
    return this.http.get<{ usuario: ApiUser }>(`${this.base}/me`);
  }
}
