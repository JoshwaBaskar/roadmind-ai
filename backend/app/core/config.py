import secrets
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    APP_NAME: str = "RoadMind API"
    DATABASE_URL: str = "postgresql+asyncpg://roadmind:roadmind_dev@postgres:5432/roadmind"
    JWT_SECRET: str = secrets.token_urlsafe(32)
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    AI_ENGINE_URL: str = "http://ai-engine:8001"
    DUPLICATE_RADIUS_METERS: float = 75.0
    DUPLICATE_WINDOW_HOURS: int = 168

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
