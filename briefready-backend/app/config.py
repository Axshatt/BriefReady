import os
from pathlib import Path
from typing import Literal
from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="BRIEFREADY_", env_file=".env", extra="ignore")

    db_path: str = "./data/briefready.db"
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:3000", "http://localhost:5173"])
    auth_mode: Literal["required", "dev"] = "required"
    supabase_db_url: SecretStr | None = None
    supabase_ssl_root_cert: str | None = None
    jwt_secret: SecretStr | None = None
    jwt_issuer: str = "briefready"
    jwt_audience: str = "briefready-api"
    access_token_minutes: int = Field(default=15, ge=5, le=60)
    refresh_token_days: int = Field(default=14, ge=1, le=30)
    bcrypt_rounds: int = Field(default=12, ge=12, le=15)
    analysis_mode: Literal["rules", "hybrid"] = "rules"
    llm_api_key: SecretStr | None = None
    openrouter_api_key: SecretStr | None = Field(default=None, validation_alias="OPENROUTER_API_KEY")
    llm_model: str | None = None
    llm_base_url: str = "https://api.openai.com/v1"
    llm_timeout: float = Field(default=30, gt=0, le=120)

    @property
    def jwt_configured(self) -> bool:
        return bool(self.jwt_secret and len(self.jwt_secret.get_secret_value().encode("utf-8")) >= 32)

    @property
    def auth_db_configured(self) -> bool:
        return bool(self.supabase_db_url and self.supabase_db_url.get_secret_value() and self.supabase_ssl_root_cert)

    @property
    def supabase_root_cert_path(self) -> str:
        configured = Path(self.supabase_ssl_root_cert or '')
        bundled = Path(__file__).resolve().parent.parent / 'supabase/certs/prod-ca-2021.crt'
        return str(configured if configured.is_file() else bundled)

    @property
    def llm_enabled(self) -> bool:
        return self.analysis_mode == "hybrid" and bool(self.effective_llm_api_key and self.llm_model)

    @property
    def effective_llm_api_key(self) -> str | None:
        return self.llm_api_keys[0] if self.llm_api_keys else None

    @property
    def llm_api_keys(self) -> list[str]:
        configured = "".join(self.llm_api_key.get_secret_value().split()) if self.llm_api_key else ""
        openrouter_value = os.environ.get("OPENROUTER_API_KEY") or (self.openrouter_api_key.get_secret_value() if self.openrouter_api_key else "")
        openrouter = "".join(openrouter_value.split())
        if self.llm_base_url.rstrip("/") == "https://openrouter.ai/api/v1":
            return list(dict.fromkeys(key for key in (openrouter, configured) if key))
        return [configured] if configured else []
