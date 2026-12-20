import { Routes } from '@angular/router';
import { StoreLayout } from './layouts/store-layout';
import { authGuard } from './core/guards/auth.guard';
import { adminGuard } from './core/guards/admin.guard';
import { HomePage } from './pages/home.page';
import { CatalogPage } from './pages/catalog.page';
import { CATALOG_ONLY } from './core/config/app.config.constants';

/** Lo que necesita pedidos en el backend. */
const orderRoutes: Routes = [
  // Sin login: se puede comprar como invitado (deja email o teléfono).
  { path: 'checkout', loadComponent: () => import('./pages/checkout.page').then(m => m.CheckoutPage) },
  { path: 'mis-pedidos', loadComponent: () => import('./pages/orders.page').then(m => m.OrdersPage), canActivate: [authGuard] },
  // Botón de arrepentimiento: público, sin login (Res. 424/2020).
  { path: 'arrepentimiento', loadComponent: () => import('./pages/withdrawal.page').then(m => m.WithdrawalPage) },
];

// Inicio y catálogo van en el bundle inicial; el resto se baja aparte (y se
// precarga con la página ya lista, ver `withPreloading` en app.config.ts).
export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./pages/login.page').then(m => m.LoginPage) },
  { path: 'register', loadComponent: () => import('./pages/register.page').then(m => m.RegisterPage) },
  { path: 'forgot-password', loadComponent: () => import('./pages/forgot-password.page').then(m => m.ForgotPasswordPage) },
  { path: 'reset-password', loadComponent: () => import('./pages/reset-password.page').then(m => m.ResetPasswordPage) },
  { path: 'marca', loadComponent: () => import('./shared/brand/brand-demo.component').then(m => m.BrandDemoComponent) },
  {
    path: '',
    component: StoreLayout,
    children: [
      { path: '', component: HomePage },
      { path: 'productos', component: CatalogPage },
      { path: 'productos/:id', loadComponent: () => import('./pages/product-detail.page').then(m => m.ProductDetailPage) },
      { path: 'carrito', loadComponent: () => import('./pages/cart.page').then(m => m.CartPage) },
      ...(CATALOG_ONLY ? [] : orderRoutes),
      { path: 'perfil', loadComponent: () => import('./pages/profile.page').then(m => m.ProfilePage), canActivate: [authGuard] },
      { path: 'terminos', loadComponent: () => import('./pages/terms.page').then(m => m.TermsPage) },
      { path: 'privacidad', loadComponent: () => import('./pages/privacy.page').then(m => m.PrivacyPage) },
    ],
  },
  // Admin en chunks aparte (lazy): la tienda no descarga su código.
  {
    path: 'admin',
    loadComponent: () => import('./layouts/admin-layout').then(m => m.AdminLayout),
    canActivate: [adminGuard],
    loadChildren: () => import('./pages/admin/admin.routes').then(m => m.adminRoutes),
  },
  { path: '**', redirectTo: '' },
];
