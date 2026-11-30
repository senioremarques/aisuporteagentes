import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';

/**
 * Guarda de rota: quando a autenticacao esta ativa no backend, exige que o
 * usuario esteja logado. Se nao estiver, redireciona para /login.
 * Quando a auth esta desligada, libera o acesso.
 */
export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  // Descobre (uma vez) se o backend exige login.
  try {
    await firstValueFrom(auth.carregarConfig());
  } catch {
    // se nao conseguiu falar com o backend, deixa a tela abrir e tratar o erro
    return true;
  }

  if (!auth.authEnabled()) return true; // auth desligada -> livre
  if (auth.estaLogado()) return true; // ja logado -> livre

  return router.createUrlTree(['/login']);
};
