"""Room routes: teacher-only creation/roster; anonymous student admission."""

from urllib.parse import quote
from fastapi import APIRouter, Depends, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.room_dependencies import get_room_teacher
from app.core.security import get_current_teacher
from app.models.models import GiaoVien
from app.schemas.room import (
    RoomCreateSchema, RoomDetailResponseSchema, RoomResponseSchema,
    RoomSettingsSchema, StudentJoinResponseSchema, StudentJoinSchema,
)
from app.services import export_xlsx_service, room_service, statistics_service
from app.schemas.statistics import RoomHistoryItemSchema, RoomStatisticsResponseSchema

router = APIRouter(prefix="/rooms", tags=["Exam rooms"])


@router.post("", response_model=RoomResponseSchema, status_code=status.HTTP_201_CREATED)
def create(
    payload: RoomCreateSchema, teacher: GiaoVien = Depends(get_room_teacher),
    db: Session = Depends(get_db),
) -> RoomResponseSchema:
    return room_service.create_room(db, teacher.id_gv, payload)


@router.post("/join", response_model=StudentJoinResponseSchema, status_code=status.HTTP_201_CREATED)
def join(payload: StudentJoinSchema, db: Session = Depends(get_db)) -> StudentJoinResponseSchema:
    return room_service.join_room(db, payload)


@router.get("/history", response_model=list[RoomHistoryItemSchema])
def history(teacher: GiaoVien = Depends(get_current_teacher), db: Session = Depends(get_db)):
    return statistics_service.get_teacher_room_history(db, teacher.id_gv)


@router.get("/{id_phong_thi}/statistics", response_model=RoomStatisticsResponseSchema)
def statistics(id_phong_thi: str, teacher: GiaoVien = Depends(get_current_teacher), db: Session = Depends(get_db)):
    return statistics_service.get_room_statistics(db, teacher.id_gv, id_phong_thi)


@router.get("/{id_phong_thi}/statistics/export/xlsx")
def export_statistics_xlsx(id_phong_thi: str, teacher: GiaoVien = Depends(get_current_teacher), db: Session = Depends(get_db)):
    room = room_service.get_room(db, teacher.id_gv, id_phong_thi)
    stats = statistics_service.get_room_statistics(db, teacher.id_gv, id_phong_thi)
    content = export_xlsx_service.generate_room_statistics_xlsx(room.ma_code_phong_thi, room.ten_lop, stats)
    filename = f"bang-diem-{room.ma_code_phong_thi}.xlsx"
    return StreamingResponse(
        content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename*=utf-8''{quote(filename, safe='')}"},
    )


@router.get("/{id_phong_thi}/settings", response_model=RoomSettingsSchema)
def get_settings(
    id_phong_thi: str, teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
) -> RoomSettingsSchema:
    return room_service.get_room_settings(db, teacher.id_gv, id_phong_thi)


@router.put("/{id_phong_thi}/settings", response_model=RoomSettingsSchema)
def update_settings(
    id_phong_thi: str, payload: RoomSettingsSchema,
    teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
) -> RoomSettingsSchema:
    return room_service.update_room_settings(db, teacher.id_gv, id_phong_thi, payload)


@router.get("/{id_phong_thi}", response_model=RoomDetailResponseSchema)
def get_detail(
    id_phong_thi: str, teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
) -> RoomDetailResponseSchema:
    return room_service.get_room(db, teacher.id_gv, id_phong_thi)
