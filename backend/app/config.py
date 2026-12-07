from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration, read from environment variables or a .env file."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "production"  # "development" enables /api/docs
    database_url: str = "sqlite:///./clientharbour.db"
    frontend_origin: str = "http://localhost:5173"
    cookie_secure: bool = True
    session_hours: int = 12

    # Login rate limit: attempts per window, per IP and per email
    login_max_attempts: int = 5
    login_window_seconds: int = 300

    # AI (off by default). Provider can also be changed in Settings by an admin,
    # but secrets only ever come from the environment.
    ai_provider: str = "off"  # off | ollama | anthropic
    ollama_url: str = "http://ollama:11434"
    ollama_model: str = "llama3.2"
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-haiku-5-5"

    # Encrypts connector secrets (Gmail tokens, SMTP passwords). Required for connectors.
    secret_key: str = ""
    # Google OAuth client for the Gmail connector (Google Cloud console > Credentials)
    google_client_id: str = ""
    google_client_secret: str = ""

    @property
    def public_url(self) -> str:
        """The address people open ClientHarbour at (used for OAuth redirects)."""
        return self.frontend_origin.rstrip("/")

    @property
    def is_dev(self) -> bool:
        return self.app_env == "development"


@lru_cache
def get_settings() -> Settings:
    return Settings()
