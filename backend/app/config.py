from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Hermes Admin Console"
    app_host: str = "0.0.0.0"
    app_port: int = 9180
    admin_username: str = "admin"
    admin_password: str = "change-me-now"
    admin_password_hash: str | None = None
    jwt_secret: str = "1VQDB-jKfJRGFlONI02hyl4uwjaAI3LqbuvUD9CO5BctHI3n-FprfIN7deiSxGTV"
    jwt_expire_minutes: int = 720

    hermes_api_base_url: str = "http://127.0.0.1:9119"
    hermes_api_timeout_seconds: float = 60.0
    hermes_basic_auth_username: str | None = None
    hermes_basic_auth_password: str | None = None
    hermes_bearer_token: str | None = None

    data_dir: Path = Path("./data")
    static_dir: Path = Path("./static")
    cors_origins: str = ""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)

    @property
    def cors_origin_list(self) -> list[str]:
        return [x.strip() for x in self.cors_origins.split(",") if x.strip()]


settings = Settings()
settings.data_dir.mkdir(parents=True, exist_ok=True)
