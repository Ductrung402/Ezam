"""Response contract for the application health endpoint."""

from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    app: Literal["Ezam"] = "Ezam"
