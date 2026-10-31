"""Teacher-authenticated teaching material endpoints."""

from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import StreamingResponse
from urllib.parse import quote

from app.core.security import get_current_teacher
from app.models.models import GiaoVien
from app.schemas.material import LessonPlanExportSchema, MaterialUploadResponseSchema
from app.schemas.slide import SlideDeckSchema
from app.services.export_docx_service import generate_lesson_plan_docx
from app.services.export_pptx_service import generate_presentation_pptx
from app.services.material_service import extract_text_from_file

router = APIRouter(prefix="/materials", tags=["Teaching materials"])


@router.post("/upload", response_model=MaterialUploadResponseSchema)
def upload(file: UploadFile = File(...), teacher: GiaoVien = Depends(get_current_teacher)):
    text = extract_text_from_file(file)
    return MaterialUploadResponseSchema(raw_text=text, file_name=file.filename, character_count=len(text))


@router.post("/export/docx")
def export_docx(payload: LessonPlanExportSchema, teacher: GiaoVien = Depends(get_current_teacher)):
    content = generate_lesson_plan_docx(payload.title, payload.markdown_content, payload.grade)
    return StreamingResponse(content, media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document", headers={"Content-Disposition": f"attachment; filename*=utf-8''{quote(payload.title + '.docx', safe='')}"})


@router.post("/export/pptx")
def export_pptx(payload: SlideDeckSchema, teacher: GiaoVien = Depends(get_current_teacher)):
    content = generate_presentation_pptx(payload.model_dump())
    return StreamingResponse(content, media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation", headers={"Content-Disposition": f"attachment; filename*=utf-8''{quote(payload.title + '.pptx', safe='')}"})
