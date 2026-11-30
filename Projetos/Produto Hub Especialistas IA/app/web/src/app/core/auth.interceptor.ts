import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

const CHAVE_TOKEN = 'hub_token';
const CHAVE_USER = 'hub_user';

/**
 * - Adiciona o header Authorization: Bearer <token> quando houver token salvo.
 * - Se uma chamada retornar 401 (token invalido/expirado), limpa a sessao e
 *   manda o usuario para o login.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const token = localStorage.getItem(CHAVE_TOKEN);

  const reqFinal = token
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(reqFinal).pipe(
    catchError((err) => {
      const ehLoginOuConfig = req.url.includes('/auth/login') || req.url.includes('/auth/config');
      if (err?.status === 401 && !ehLoginOuConfig) {
        localStorage.removeItem(CHAVE_TOKEN);
        localStorage.removeItem(CHAVE_USER);
        router.navigate(['/login']);
      }
      return throwError(() => err);
    }),
  );
};
