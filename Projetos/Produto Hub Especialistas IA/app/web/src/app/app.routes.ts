import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';

export const routes: Routes = [
  // Rotas publicas de autenticacao.
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login').then((m) => m.Login),
  },
  {
    path: 'cadastro',
    loadComponent: () => import('./pages/cadastro/cadastro').then((m) => m.Cadastro),
  },
  // Admin de usuarios: publica (protegida pelo ADMIN_SECRET, nao pelo login).
  {
    path: 'admin-usuarios',
    loadComponent: () =>
      import('./pages/admin-usuarios/admin-usuarios').then((m) => m.AdminUsuarios),
  },

  // Rotas protegidas (exigem login quando AUTH_ENABLED=true).
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
  },
  {
    path: 'curadoria',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/curadoria/curadoria').then((m) => m.Curadoria),
  },
  {
    path: 'tarefa',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/tarefa/tarefa').then((m) => m.Tarefa),
  },
  {
    path: 'agente/:id',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/agente/agente').then((m) => m.Agente),
  },
  {
    // Chat com contexto continuo (Leva 2) para os agentes de texto.
    path: 'chat/:id',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/chat/chat').then((m) => m.Chat),
  },
  {
    path: 'em-breve/:id',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/em-breve/em-breve').then((m) => m.EmBreve),
  },
  {
    path: 'admin',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/admin/admin').then((m) => m.Admin),
  },
  // Monitor de execucoes: publica na rota (protegida pelo ADMIN_SECRET, como admin-usuarios).
  {
    path: 'monitor',
    loadComponent: () => import('./pages/monitor/monitor').then((m) => m.Monitor),
  },
  { path: '**', redirectTo: '' },
];
