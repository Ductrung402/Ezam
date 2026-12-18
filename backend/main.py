"""FastAPI entry point. Run Uvicorn from the backend directory."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import socketio

from app.core.config import get_auth_settings
from app.core.cors import get_cors_origins
from app.core.socket_manager import sio, socket_manager
from app.api.auth import router as auth_router
from app.api.exam import router as exam_router
from app.api.health import router as health_router
from app.api.room import router as room_router
from app.api.submission import router as submission_router
from app.api.material import router as material_router
from app.api.lesson_plan import router as lesson_plan_router
from app.api.slide import router as slide_router
from app.api.classroom import router as classroom_router
from app.api.student_auth import router as student_auth_router
from app.api.practice import router as practice_router
from app.api.community import router as community_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    get_auth_settings()
    try:
        yield
    finally:
        await socket_manager.shutdown()


fastapi_app = FastAPI(
    title="Ezam API",
    description="Ezam: tạo đề bằng AI và tổ chức thi trực tuyến.",
    version="0.1.0",
    lifespan=lifespan,
)


@fastapi_app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError):
    # FastAPI's default validation response echoes invalid input, including passwords.
    if request.url.path == "/api/auth/change-password":
        return JSONResponse(status_code=422, content={"detail": "Thông tin đổi mật khẩu chưa hợp lệ."})
    return await request_validation_exception_handler(request, exc)


fastapi_app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

fastapi_app.include_router(health_router, prefix="/api")
fastapi_app.include_router(auth_router, prefix="/api")
fastapi_app.include_router(exam_router, prefix="/api")
fastapi_app.include_router(room_router, prefix="/api")
fastapi_app.include_router(submission_router, prefix="/api")
fastapi_app.include_router(material_router, prefix="/api")
fastapi_app.include_router(lesson_plan_router, prefix="/api")
fastapi_app.include_router(slide_router, prefix="/api")
fastapi_app.include_router(classroom_router, prefix="/api")
fastapi_app.include_router(student_auth_router, prefix="/api")
fastapi_app.include_router(practice_router, prefix="/api")
fastapi_app.include_router(community_router, prefix="/api")

# Engine.IO handles /socket.io; all REST/docs/lifespan traffic goes to FastAPI.
app = socketio.ASGIApp(sio, other_asgi_app=fastapi_app)
