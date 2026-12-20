# Deploy en Hostinger (Business Web Hosting)

Una sola app Node sirve todo desde el mismo dominio, sin Docker, Caddy, PHP
ni procesos aparte:

```
navegador ──▶ Hostinger (HTTPS) ──▶ NestJS ──▶ MySQL del plan
                                      ├─ /api/v1/*   API
                                      ├─ /static/*   fotos (domains/SITIO/vaconyapa-uploads)
                                      └─ el resto    Angular compilado
```

> **Estado: modo catálogo.** Andan las cuentas y los productos con fotos, y el
> carrito manda el pedido armado al WhatsApp del admin: no queda registrado ni
> descuenta stock. Pedidos, promociones y arrepentimiento no están portados;
> sus pantallas se ocultan con `CATALOG_ONLY`
> (`frontend/src/app/core/config/app.config.constants.ts`). La versión completa
> es `backend/` (FastAPI), que necesita un VPS (ver `DEPLOY.md`).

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
| `DATABASE_URL` | `mysql://USUARIO:CLAVE@127.0.0.1:3306/BASE` |
| `SECRET_KEY` | resultado de `openssl rand -hex 32` |
| `DIAGNOSTICS_TOKEN` | otro resultado de `openssl rand -hex 32` |

Sin una `SECRET_KEY` de 32 caracteres o más, la app no arranca.

Para que salgan los mails ("olvidé mi contraseña"), con una casilla del
dominio. Sin `SMTP_HOST` no se manda ninguno:

| Variable | Valor |
|---|---|
| `PUBLIC_URL` | `https://SITIO`, va en los links de los mails |
| `SMTP_HOST` | `smtp.hostinger.com` |
| `SMTP_PORT` | `465` |
| `SMTP_USER` | la casilla completa |
| `SMTP_PASSWORD` | la clave de esa casilla |

Con eso cargado, poner `PASSWORD_RESET_ENABLED = true` en
`app.config.constants.ts`: hasta entonces el login no ofrece recuperar la clave.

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

## 5. Usuarios

Los clientes se registran solos en `/register`, que nunca crea administradores.
Para tener el primero: registrarse con ese email y promoverlo en hPanel →
Bases de datos → phpMyAdmin, en la pestaña SQL:

```sql
UPDATE users SET role = 'admin' WHERE email = 'EMAIL-EN-MINUSCULAS';
```

Después, cerrar sesión en la tienda y volver a entrar.

## Cargar productos con Claude (MCP)

`tools/mcp-productos` es un MCP local que usa la API de la tienda. Puede ver el
catálogo, crear y editar productos, pausarlos y subir fotos (JPG, PNG, WEBP, GIF
o HEIC en Mac). No borra productos ni fotos: eso se hace en el panel.

```bash
npm --prefix tools/mcp-productos ci          # una sola vez
npm --prefix tools/mcp-productos run login   # pide email y contraseña de admin
```

La sesión dura 24 horas. Se guarda solo el token, en
`~/.config/vaconyapa/session.json`; la contraseña no se guarda ni se le pasa a
Claude. Para cerrarla antes, borrar ese archivo. Después, abrir una sesión nueva
de Claude Code en este repo y aceptar el servidor `vaconyapa-productos`
(`.mcp.json`).

Para probar contra la tienda local: `run login -- http://localhost:3000`. La
sesión apunta a una sola tienda por vez; `ver_catalogo` dice a cuál.

## Tests de la API

Corren contra el MySQL local. Cada archivo de tests crea y **vacía** su propia
base (la de `DATABASE_URL` con `_test_...` al final). Si el usuario de
`DATABASE_URL` no es root, darle permiso una vez:

```sql
GRANT ALL ON `vaconyapa\_test%`.* TO 'USUARIO'@'%';
```

```bash
npm run test:api
```

## Si falla

- **`migrate deploy` no conecta durante el build:** usar `build` como script y
  avisar; las migraciones se aplican de otra forma.
- **503 y `ERR_REQUIRE_ASYNC_MODULE` en los logs:** Hostinger carga `main.js`
  con `require()`; ningún módulo puede tener un `await` fuera de una función.
- **503 y `SECRET_KEY falta`:** cargar la variable en hPanel (paso 3).
