"""Configuración central de la aplicación.

Todos los valores se leen de variables de entorno (o de un archivo .env en
desarrollo). Nada de configuración debería estar hardcodeada fuera de acá:
otros módulos importan `settings` desde este archivo en vez de leer
`os.environ` directamente.
"""

from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, PostgresDsn, computed_field
from pydantic_settings import BaseSettings, SettingsConfigDict

# Default de SECRET_KEY: solo sirve para desarrollo local. `create_app()`
# (app/main.py) se niega a arrancar con ENVIRONMENT=production si sigue así.
INSECURE_DEFAULT_SECRET_KEY = "change-me-in-.env-this-is-not-secure"
# Largo mínimo en producción: 32 bytes es lo que pide HS256 (RFC 7518). Además
# deja afuera el "CAMBIAR" de deploy/.env.example y una clave vacía.
MIN_SECRET_KEY_LENGTH = 32


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # --- App ---
    APP_NAME: str = "E-commerce Basic API"
    ENVIRONMENT: Literal["local", "test", "staging", "production"] = "local"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    # --- CORS ---
    # Orígenes permitidos del frontend (Angular). Separados por coma en el .env.
    CORS_ORIGINS: list[str] = ["http://localhost:4200"]

    # --- Logging ---
    LOG_LEVEL: str = "INFO"

    # --- Postgres (mismos nombres que backend/.env.example, para reusar el .env) ---
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str = "postgres"
    POSTGRES_DB: str = "ecommerce"
    POSTGRES_HOST: str = "localhost"
    POSTGRES_PORT: int = 5432
    # Requerido por proveedores managed (Neon, Supabase, Render Postgres, ...);
    # vacío en local, donde no hay TLS.
    POSTGRES_SSLMODE: str = ""

    # Si se define, pisa por completo la URL armada a partir de los POSTGRES_*
    # de arriba — útil para pegar tal cual la connection string que da un
    # proveedor managed (ej. Neon) en vez de descomponerla en sus partes.
    DATABASE_URL_OVERRIDE: str | None = Field(default=None, alias="DATABASE_URL")

    @computed_field  # type: ignore[prop-decorator]
    @property
    def DATABASE_URL(self) -> str:
        if self.DATABASE_URL_OVERRIDE:
            return self.DATABASE_URL_OVERRIDE
        dsn = PostgresDsn.build(
            scheme="postgresql+psycopg",
            username=self.POSTGRES_USER,
            password=self.POSTGRES_PASSWORD,
            host=self.POSTGRES_HOST,
            port=self.POSTGRES_PORT,
            path=self.POSTGRES_DB,
            query=f"sslmode={self.POSTGRES_SSLMODE}" if self.POSTGRES_SSLMODE else None,
        )
        return str(dsn)

    # --- Auth / JWT ---
    SECRET_KEY: str = Field(
        default=INSECURE_DEFAULT_SECRET_KEY,
        description="Clave usada para firmar los JWT. Obligatorio cambiarla fuera de local.",
    )
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 1 día

    # Límite de intentos en login/registro/reset (ver core/rate_limit.py).
    # Se puede apagar para tests o debugging local.
    RATE_LIMIT_ENABLED: bool = True

    # --- Tienda ---
    # Nombre que aparece en los emails (asunto y cuerpo).
    STORE_NAME: str = "VACONYAPA"
    # Casilla que recibe el aviso de cada pedido nuevo. Vacío = no se avisa
    # por mail (el pedido igual queda en /admin/pedidos).
    ORDER_NOTIFY_EMAIL: str = ""
    # Programa de referidos (modules/promotions): % del cupón que gana quien
    # invita cuando se entrega el primer pedido del invitado, y cuántos días
    # tiene para usarlo.
    REFERRAL_REWARD_PERCENT: Decimal = Decimal("10")
    REFERRAL_REWARD_DAYS: int = 90

    # --- Frontend (para armar el link de "olvidé mi contraseña") ---
    FRONTEND_URL: str = "http://localhost:4200"

    # --- SMTP (emails de "olvidé mi contraseña" y de pedidos) ---
    # Si SMTP_HOST queda vacío, no se manda el mail: se loguea el link de
    # reseteo en la consola del backend, para poder probar el flujo en local
    # sin credenciales de un servidor de correo real.
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_USE_TLS: bool = True
    SMTP_FROM: str = "no-reply@vaconyapa.com.ar"

    # --- Archivos estáticos (imágenes de producto) ---
    # URL pública con la que se arma el link absoluto de cada imagen
    # (ProductImage.url) — cambiar en .env si el backend no corre en localhost.
    BACKEND_PUBLIC_URL: str = "http://localhost:8000"
    STATIC_DIR: Path = Path("static")
    STATIC_URL_PREFIX: str = "/static"
    # Del archivo original que se sube: se re-codifica a WEBP mucho más
    # liviano (ver modules/products/images.py), así que puede ser generoso.
    MAX_IMAGE_SIZE_MB: int = 15


@lru_cache
def get_settings() -> Settings:
    """Cachea la instancia de Settings (se lee el entorno una sola vez)."""
    return Settings()


settings = get_settings()
