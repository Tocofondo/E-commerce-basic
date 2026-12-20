# Deploy en Hostinger (Business Web Hosting)

Una sola app Node sirve todo desde el mismo dominio, sin Docker, Caddy, PHP
ni procesos aparte:

```
navegador ──▶ Hostinger (HTTPS) ──▶ NestJS ──▶ MySQL del plan
                                      ├─ /api/v1/*   API
                                      ├─ /static/*   fotos (~/vaconyapa-uploads)
                                      └─ el resto    Angular compilado
```

> **Estado: base para probar el hosting.** Todavía no están portados login,
> productos, pedidos ni promociones: la tienda abre, pero sin catálogo. Usar
> un sitio o subdominio de prueba. La versión completa sigue siendo `backend/`
> (FastAPI), que necesita un VPS (ver `DEPLOY.md`).

## 1. Base de datos

En hPanel, crear una base MySQL y anotar nombre, usuario y contraseña. Usar
una contraseña de solo letras y números: va dentro de una URL.

## 2. Crear la app

Agregar un sitio **Node.js** desde GitHub, con este repo, la rama
`feat/nestjs-hostinger` y estos valores:

| Campo | Valor |
|---|---|
| Tipo de aplicación | NestJS |
| Versión de Node | 24 |
| Directorio raíz | `./` |
| Script de build | `build:hostinger` |
| Directorio de salida | `dist` |
| Archivo de entrada | `main.js` |
| Gestor de paquetes | npm |

`build:hostinger` aplica las migraciones, compila la API y compila Angular.

## 3. Variables de entorno

Se cargan en hPanel **antes del primer build**. Nunca van al repo.

| Variable | Valor |
|---|---|
| `DATABASE_URL` | `mysql://USUARIO:CLAVE@127.0.0.1:3306/BASE` (no usar `localhost`) |
| `SECRET_KEY` | resultado de `openssl rand -hex 32` |
| `DIAGNOSTICS_TOKEN` | otro resultado de `openssl rand -hex 32` |

Sin una `SECRET_KEY` de 32 caracteres o más, la app no arranca.

## 4. Probar

```bash
curl -H "x-diagnostics-token: EL_TOKEN" https://SITIO-DE-PRUEBA/api/v1/diagnostics
```

- `mysql.ok`: la base conecta y tiene las tablas.
- `images.ok`: se pueden procesar fotos.
- `uploads.survivesDeploys`: la primera vez dice `falta otro deploy`. Hacer
  **Redeploy** y repetir: tiene que decir `true`. Si sigue igual, la carpeta se
  borró y hay que guardar las fotos en otro lado.

Al terminar, borrar `DIAGNOSTICS_TOKEN`: sin ella la ruta no existe.

## Si falla

- **`migrate deploy` no conecta durante el build:** usar `build` como script y
  avisar; las migraciones se aplican de otra forma.
- **`Access denied ... '::1'`:** `DATABASE_URL` dice `localhost`; va `127.0.0.1`.
