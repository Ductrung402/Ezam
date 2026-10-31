"""HTTP routes for teacher authentication."""

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_teacher
from app.models.models import GiaoVien
from app.schemas.auth import ChangePasswordSchema, TeacherLoginSchema, TeacherProfileResponseSchema, TeacherRegisterSchema, TeacherResponseSchema, TokenSchema, UpdateTeacherSchema
from app.services.auth_service import change_teacher_password, login_teacher, register_teacher, update_teacher_profile

router = APIRouter(prefix="/auth", tags=["Teacher authentication"])


@router.post("/register", response_model=TeacherResponseSchema, status_code=status.HTTP_201_CREATED)
def register(payload: TeacherRegisterSchema, db: Session = Depends(get_db)) -> TeacherResponseSchema:
    return register_teacher(db, payload)


@router.post("/login", response_model=TokenSchema)
def login(payload: TeacherLoginSchema, db: Session = Depends(get_db)) -> TokenSchema:
    return login_teacher(db, payload)


@router.get("/me", response_model=TeacherResponseSchema)
def get_me(teacher: GiaoVien = Depends(get_current_teacher)) -> TeacherResponseSchema:
    return TeacherResponseSchema.model_validate(teacher)


@router.put("/me", response_model=TeacherProfileResponseSchema)
def update_me(
    payload: UpdateTeacherSchema, teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
) -> TeacherProfileResponseSchema:
    return update_teacher_profile(db, teacher, payload)


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    payload: ChangePasswordSchema, teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
) -> Response:
    change_teacher_password(db, teacher, payload)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
