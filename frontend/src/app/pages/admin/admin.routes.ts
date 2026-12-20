import { Routes } from '@angular/router';
import { CATALOG_ONLY } from '../../core/config/app.config.constants';

/** Lo que necesita pedidos y promociones en el backend. */
const orderRoutes: Routes = [
  { path: '', loadComponent: () => import('./admin-dashboard.page').then(m => m.AdminDashboardPage) },
  { path: 'pedidos', loadComponent: () => import('./admin-orders.page').then(m => m.AdminOrdersPage) },
  { path: 'arrepentimientos', loadComponent: () => import('./admin-withdrawals.page').then(m => m.AdminWithdrawalsPage) },
  { path: 'promociones', loadComponent: () => import('./admin-promotions.page').then(m => m.AdminPromotionsPage) },
];

/** Aparte de `app.routes.ts` para que la precarga de la tienda no baje el
 * admin: lo que está acá recién se carga al entrar a `/admin`. */
export const adminRoutes: Routes = [
  ...(CATALOG_ONLY ? [{ path: '', pathMatch: 'full' as const, redirectTo: 'productos' }] : orderRoutes),
  { path: 'productos', loadComponent: () => import('./admin-products.page').then(m => m.AdminProductsPage) },
  { path: 'productos/nuevo', loadComponent: () => import('./admin-product-form.page').then(m => m.AdminProductFormPage) },
  { path: 'productos/:id', loadComponent: () => import('./admin-product-form.page').then(m => m.AdminProductFormPage) },
];
