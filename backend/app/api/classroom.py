"""Teacher-owned classrooms and student roster management (with Excel/CSV import)."""

import csv
from datetime import date
from io import BytesIO, StringIO
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from openpyxl import load_workbook
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from pydantic.alias_generators import to_camel
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.core.security import get_current_teacher
from app.models.models import GiaoVien, LopHoc, ThanhVienLop

router = APIRouter(prefix="/classrooms", tags=["Classrooms"])

NonEmpty = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class CamelSchema(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class ClassroomCreateSchema(CamelSchema):
    ten_lop: NonEmpty
    khoi_lop: Optional[str] = None
    nam_hoc: Optional[str] = None


class MemberCreateSchema(CamelSchema):
    ho_va_ten: NonEmpty
    ma_hoc_sinh: Optional[str] = None
    email: Optional[str] = None


class MemberResponseSchema(CamelSchema):
    id_tv: str
    id_lop: str
    ho_va_ten: str
    ma_hoc_sinh: Optional[str] = None
    email: Optional[str] = None


class ClassroomListItemSchema(CamelSchema):
    id_lop: str
    ten_lop: str
    khoi_lop: Optional[str] = None
    nam_hoc: Optional[str] = None
    ngay_tao: Optional[date] = None
    so_hoc_sinh: int = 0


class ClassroomDetailSchema(ClassroomListItemSchema):
    thanh_vien_list: list[MemberResponseSchema] = Field(default_factory=list)


class RosterImportResponseSchema(CamelSchema):
    imported_count: int
    members: list[MemberResponseSchema]


@router.post("", response_model=ClassroomDetailSchema, status_code=status.HTTP_201_CREATED)
def create_classroom(
    payload: ClassroomCreateSchema,
    teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    classroom = LopHoc(
        id_gv=teacher.id_gv,
        ten_lop=payload.ten_lop,
        khoi_lop=(payload.khoi_lop or "").strip() or None,
        nam_hoc=(payload.nam_hoc or "").strip() or None,
    )
    db.add(classroom)
    db.commit()
    db.refresh(classroom)
    return ClassroomDetailSchema(
        id_lop=classroom.id_lop,
        ten_lop=classroom.ten_lop,
        khoi_lop=classroom.khoi_lop,
        nam_hoc=classroom.nam_hoc,
        ngay_tao=classroom.ngay_tao,
        so_hoc_sinh=0,
        thanh_vien_list=[],
    )


@router.get("", response_model=list[ClassroomListItemSchema])
def list_classrooms(
    teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    counts = (
        select(ThanhVienLop.id_lop, func.count(ThanhVienLop.id_tv).label("total"))
        .group_by(ThanhVienLop.id_lop)
        .subquery()
    )
    rows = db.execute(
        select(
            LopHoc.id_lop,
            LopHoc.ten_lop,
            LopHoc.khoi_lop,
            LopHoc.nam_hoc,
            LopHoc.ngay_tao,
            func.coalesce(counts.c.total, 0).label("so_hoc_sinh"),
        )
        .outerjoin(counts, counts.c.id_lop == LopHoc.id_lop)
        .where(LopHoc.id_gv == teacher.id_gv)
        .order_by(LopHoc.ngay_tao.desc(), LopHoc.ten_lop)
    ).all()
    return [ClassroomListItemSchema.model_validate(row._mapping) for row in rows]


@router.get("/{id_lop}", response_model=ClassroomDetailSchema)
def get_classroom(
    id_lop: str,
    teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    classroom = db.scalar(
        select(LopHoc)
        .where(LopHoc.id_lop == id_lop, LopHoc.id_gv == teacher.id_gv)
        .options(selectinload(LopHoc.thanh_vien_list))
    )
    if classroom is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy lớp học.")
    members = sorted(classroom.thanh_vien_list, key=lambda m: (m.ho_va_ten.casefold(), m.id_tv))
    return ClassroomDetailSchema(
        id_lop=classroom.id_lop,
        ten_lop=classroom.ten_lop,
        khoi_lop=classroom.khoi_lop,
        nam_hoc=classroom.nam_hoc,
        ngay_tao=classroom.ngay_tao,
        so_hoc_sinh=len(members),
        thanh_vien_list=[MemberResponseSchema.model_validate(m) for m in members],
    )


@router.delete("/{id_lop}", status_code=status.HTTP_204_NO_CONTENT)
def delete_classroom(
    id_lop: str,
    teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    classroom = db.scalar(select(LopHoc).where(LopHoc.id_lop == id_lop, LopHoc.id_gv == teacher.id_gv))
    if classroom is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy lớp học.")
    db.delete(classroom)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{id_lop}/members", response_model=MemberResponseSchema, status_code=status.HTTP_201_CREATED)
def add_member(
    id_lop: str,
    payload: MemberCreateSchema,
    teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    classroom = db.scalar(select(LopHoc).where(LopHoc.id_lop == id_lop, LopHoc.id_gv == teacher.id_gv))
    if classroom is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy lớp học.")
    member = ThanhVienLop(
        id_lop=classroom.id_lop,
        ho_va_ten=payload.ho_va_ten,
        ma_hoc_sinh=(payload.ma_hoc_sinh or "").strip() or None,
        email=(payload.email or "").strip() or None,
    )
    db.add(member)
    db.commit()
    db.refresh(member)
    return MemberResponseSchema.model_validate(member)


@router.delete("/{id_lop}/members/{id_tv}", status_code=status.HTTP_204_NO_CONTENT)
def delete_member(
    id_lop: str,
    id_tv: str,
    teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    classroom = db.scalar(select(LopHoc).where(LopHoc.id_lop == id_lop, LopHoc.id_gv == teacher.id_gv))
    if classroom is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy lớp học.")
    member = db.scalar(select(ThanhVienLop).where(ThanhVienLop.id_tv == id_tv, ThanhVienLop.id_lop == id_lop))
    if member is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy học sinh trong lớp.")
    db.delete(member)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _extract_roster_rows(filename: str, raw: bytes) -> list[tuple[str, str | None, str | None]]:
    lower = (filename or "").lower()
    rows: list[list[str]] = []
    if lower.endswith(".xlsx"):
        wb = load_workbook(BytesIO(raw), read_only=True, data_only=True)
        ws = wb.active
        for row in ws.iter_rows(values_only=True):
            rows.append(["" if cell is None else str(cell).strip() for cell in row])
    elif lower.endswith(".csv"):
        text = raw.decode("utf-8-sig", errors="replace")
        reader = csv.reader(StringIO(text))
        for row in reader:
            rows.append([cell.strip() for cell in row])
    else:
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ file danh sách .xlsx hoặc .csv.")

    parsed: list[tuple[str, str | None, str | None]] = []
    for idx, cols in enumerate(rows):
        if not cols or not cols[0]:
            continue
        first_lower = cols[0].lower()
        if idx == 0 and any(keyword in first_lower for keyword in ["họ", "ho va ten", "ho_va_ten", "name", "tên"]):
            continue
        name = cols[0]
        code = cols[1] if len(cols) > 1 and cols[1] else None
        email = cols[2] if len(cols) > 2 and cols[2] else None
        parsed.append((name, code, email))
    return parsed


@router.post("/{id_lop}/import", response_model=RosterImportResponseSchema, status_code=status.HTTP_201_CREATED)
async def import_roster(
    id_lop: str,
    file: UploadFile = File(...),
    teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    classroom = db.scalar(select(LopHoc).where(LopHoc.id_lop == id_lop, LopHoc.id_gv == teacher.id_gv))
    if classroom is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy lớp học.")
    raw = await file.read()
    try:
        entries = _extract_roster_rows(file.filename or "", raw)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Không thể đọc file danh sách học sinh.") from exc
    if not entries:
        raise HTTPException(status_code=400, detail="File không có dữ liệu học sinh hợp lệ.")
    created = []
    for name, code, email in entries:
        member = ThanhVienLop(id_lop=classroom.id_lop, ho_va_ten=name, ma_hoc_sinh=code, email=email)
        db.add(member)
        created.append(member)
    db.commit()
    for member in created:
        db.refresh(member)
    return RosterImportResponseSchema(
        imported_count=len(created),
        members=[MemberResponseSchema.model_validate(m) for m in created],
    )
