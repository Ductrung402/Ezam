"""Authenticated lesson plan generation and CRUD routes."""

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_teacher
from app.models.models import GiaoVien
from app.schemas.lesson_plan import LessonPlanCreateSchema, LessonPlanGenerateRequestSchema, LessonPlanPreviewSchema, LessonPlanResponseSchema
from app.services import lesson_plan_service as service

router = APIRouter(prefix="/materials", tags=["Lesson plans"])


@router.post("/generate-lesson-plan", response_model=LessonPlanPreviewSchema)
async def generate(payload: LessonPlanGenerateRequestSchema, teacher: GiaoVien = Depends(get_current_teacher)):
    return await service.preview_lesson_plan(payload)


@router.post("/lesson-plans", response_model=LessonPlanResponseSchema, status_code=201)
def create(payload: LessonPlanCreateSchema, teacher: GiaoVien = Depends(get_current_teacher), db: Session = Depends(get_db)):
    return service.create_lesson_plan(db, teacher.id_gv, payload)


@router.get("/lesson-plans", response_model=list[LessonPlanResponseSchema])
def list_owned(teacher: GiaoVien = Depends(get_current_teacher), db: Session = Depends(get_db)):
    return service.list_lesson_plans(db, teacher.id_gv)


@router.get("/lesson-plans/{lesson_id}", response_model=LessonPlanResponseSchema)
def get(lesson_id: str, teacher: GiaoVien = Depends(get_current_teacher), db: Session = Depends(get_db)):
    return service.get_lesson_plan(db, teacher.id_gv, lesson_id)


@router.put("/lesson-plans/{lesson_id}", response_model=LessonPlanResponseSchema)
def update(lesson_id: str, payload: LessonPlanCreateSchema, teacher: GiaoVien = Depends(get_current_teacher), db: Session = Depends(get_db)):
    return service.update_lesson_plan(db, teacher.id_gv, lesson_id, payload)


@router.delete("/lesson-plans/{lesson_id}", status_code=204)
def delete(lesson_id: str, teacher: GiaoVien = Depends(get_current_teacher), db: Session = Depends(get_db)):
    service.delete_lesson_plan(db, teacher.id_gv, lesson_id)
    return Response(status_code=204)
