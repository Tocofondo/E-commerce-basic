import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { PreloadingStrategy, Route, provideRouter, withPreloading } from '@angular/router';
import { EMPTY, Observable } from 'rxjs';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { routes } from './app.routes';

/** Precarga las páginas de la tienda con la primera ya lista, para que navegar
 * sea instantáneo. El admin no: los clientes no lo usan. */
class PreloadStorePages implements PreloadingStrategy {
  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    return route.path === 'admin' ? EMPTY : load();
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    PreloadStorePages,
    provideRouter(routes, withPreloading(PreloadStorePages)),
    provideHttpClient(withInterceptors([authInterceptor])),
  ]
};
