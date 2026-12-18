import os


def get_cors_origins() -> list[str]:
    configured = os.getenv("CORS_ORIGINS")
    if configured is None:
        return ["http://localhost:5173", "http://localhost:3000"]

    origins = [origin.strip().rstrip("/") for origin in configured.split(",") if origin.strip()]
    if not origins:
        raise RuntimeError("CORS_ORIGINS must contain at least one origin.")
    if "*" in origins:
        raise RuntimeError("CORS_ORIGINS must list explicit origins; '*' is not allowed.")
    return origins
