"""Authenticated slide generation and CRUD routes."""

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_teacher
from app.models.models import GiaoVien
from app.schemas.slide import SlideCreateSchema, SlideDeckSchema, SlideGenerateRequestSchema, SlideResponseSchema
from app.services import slide_service as service

router = APIRouter(prefix="/materials", tags=["Slide decks"])


@router.post("/generate-slides", response_model=SlideDeckSchema)
async def generate(payload: SlideGenerateRequestSchema, teacher: GiaoVien = Depends(get_current_teacher)):
    return await service.generate_slide_deck(payload)


@router.post("/slides", response_model=SlideResponseSchema, status_code=201)
def create(payload: SlideCreateSchema, teacher: GiaoVien = Depends(get_current_teacher), db: Session = Depends(get_db)):
    return service.create_slide_deck(db, teacher.id_gv, payload)


@router.get("/slides", response_model=list[SlideResponseSchema])
def list_owned(teacher: GiaoVien = Depends(get_current_teacher), db: Session = Depends(get_db)):
    return service.list_slide_decks(db, teacher.id_gv)


@router.get("/slides/{slide_id}", response_model=SlideResponseSchema)
def get(slide_id: str, teacher: GiaoVien = Depends(get_current_teacher), db: Session = Depends(get_db)):
    return service.get_slide_deck(db, teacher.id_gv, slide_id)


@router.put("/slides/{slide_id}", response_model=SlideResponseSchema)
def update(slide_id: str, payload: SlideCreateSchema, teacher: GiaoVien = Depends(get_current_teacher), db: Session = Depends(get_db)):
    return service.update_slide_deck(db, teacher.id_gv, slide_id, payload)


@router.delete("/slides/{slide_id}", status_code=204)
def delete(slide_id: str, teacher: GiaoVien = Depends(get_current_teacher), db: Session = Depends(get_db)):
    service.delete_slide_deck(db, teacher.id_gv, slide_id)
    return Response(status_code=204)
