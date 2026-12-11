from fastapi import FastAPI
from app.api.routes import router

app = FastAPI(
    title="RoadMind Intelligence API",
    description="Self-learning road damage detection, spatial deduplication, inspection, and repair management API.",
    version="1.0.0",
)

app.include_router(router)
