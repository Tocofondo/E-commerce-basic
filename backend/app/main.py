"""Punto de entrada de la app FastAPI."""

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.types import Scope

from app.api.v1.router import api_router
from app.core.config import INSECURE_DEFAULT_SECRET_KEY, MIN_SECRET_KEY_LENGTH, settings
from app.core.logging import setup_logging

setup_logging()
logger = logging.getLogger(__name__)


class ImmutableStaticFiles(StaticFiles):
    """Las imágenes de producto nunca cambian de contenido: cada subida es un
    archivo nuevo con nombre UUID. El navegador (y cualquier CDN delante) las
    puede cachear un año sin volver a preguntar."""

    async def get_response(self, path: str, scope: Scope):
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


def create_app() -> FastAPI:
    is_production = settings.ENVIRONMENT == "production"

    # Con una clave de ejemplo (el repo es público) o adivinable cualquiera
    # puede firmar un JWT de admin: en producción mejor no arrancar que
    # arrancar inseguro.
    if is_production and (
        settings.SECRET_KEY == INSECURE_DEFAULT_SECRET_KEY
        or len(settings.SECRET_KEY) < MIN_SECRET_KEY_LENGTH
    ):
        raise RuntimeError(
            "SECRET_KEY es la de ejemplo o tiene menos de "
            f"{MIN_SECRET_KEY_LENGTH} caracteres: definí una propia en el .env antes de "
            "levantar la API con ENVIRONMENT=production. "
            "Para generarla: openssl rand -base64 48 | tr -d '/+='"
        )

    app = FastAPI(
        title=settings.APP_NAME,
        debug=settings.DEBUG,
        # Swagger/ReDoc solo fuera de producción: no exponer el mapa de la
        # API al público.
        docs_url=None if is_production else "/docs",
        redoc_url=None if is_production else "/redoc",
        openapi_url=None if is_production else "/openapi.json",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(api_router, prefix=settings.API_V1_PREFIX)

    # Imágenes de producto subidas por el admin (ver app/modules/products).
    # El directorio se crea si no existe (repo lo trae vacío/gitignoreado).
    settings.STATIC_DIR.mkdir(parents=True, exist_ok=True)
    app.mount(
        settings.STATIC_URL_PREFIX,
        ImmutableStaticFiles(directory=settings.STATIC_DIR),
        name="static",
    )

    @app.get("/health", tags=["health"])
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()

logger.info("%s iniciada (environment=%s)", settings.APP_NAME, settings.ENVIRONMENT)

if __name__ == "__main__":
    # Alternativa a `uv run uvicorn app.main:app --reload`. Hay que
    # invocarlo como módulo (`uv run python -m app.main`), no como script
    # suelto (`uv run app/main.py`) — corrido como script, Python agrega
    # `app/` al sys.path en vez de `backend/` y los imports absolutos de
    # arriba (`from app.api...`) no encuentran el paquete `app`.
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
