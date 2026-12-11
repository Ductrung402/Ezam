"""Public shared library: publish/unpublish exams, lesson plans, slides and clone into own library."""

from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.core.security import get_current_teacher
from app.models.models import CauHoi, DeThi, GiaoAn, GiaoVien, HocLieuCongKhai, SlideBaiGiang

router = APIRouter(prefix="/community", tags=["Community shared library"])

ItemKind = Literal["exam", "lesson_plan", "slide"]


class CamelSchema(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class CommunityItemSchema(CamelSchema):
    kind: ItemKind
    id: str
    title: str
    grade: Optional[str] = None
    item_count: Optional[int] = None
    ngay_tao: Optional[date] = None
    ten_giao_vien: str
    truong: Optional[str] = None
    is_owner: bool = False


class PublishToggleSchema(CamelSchema):
    kind: ItemKind
    id: str
    cong_khai: bool


class PublishToggleResponseSchema(CamelSchema):
    kind: ItemKind
    id: str
    cong_khai: bool


class CloneRequestSchema(CamelSchema):
    kind: ItemKind
    id: str


class CloneResponseSchema(CamelSchema):
    kind: ItemKind
    id: str
    title: str


def _is_published(db: Session, kind: ItemKind, item_id: str) -> bool:
    return db.scalar(select(HocLieuCongKhai.id_chia_se).where(
        HocLieuCongKhai.loai == kind, HocLieuCongKhai.id_muc == item_id,
    ).limit(1)) is not None


@router.get("/items", response_model=list[CommunityItemSchema])
def list_public_items(
    kind: Literal["all", "exam", "lesson_plan", "slide"] = Query(default="all"),
    grade: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    items: list[CommunityItemSchema] = []
    keyword = (q or "").strip().lower()
    grade_filter = (grade or "").strip()

    if kind in ("all", "exam"):
        rows = db.execute(
            select(DeThi, GiaoVien.ho_ten, GiaoVien.truong)
            .join(HocLieuCongKhai, (HocLieuCongKhai.id_muc == DeThi.id_de_thi) & (HocLieuCongKhai.loai == "exam"))
            .join(GiaoVien, GiaoVien.id_gv == DeThi.id_gv)
        ).all()
        for exam, author_name, school in rows:
            if grade_filter and (exam.khoi or "") != grade_filter:
                continue
            if keyword and keyword not in exam.ten_de_thi.lower():
                continue
            items.append(CommunityItemSchema(
                kind="exam",
                id=exam.id_de_thi,
                title=exam.ten_de_thi,
                grade=exam.khoi,
                item_count=exam.so_luong_cau_hoi,
                ngay_tao=exam.ngay_tao,
                ten_giao_vien=author_name,
                truong=school,
                is_owner=exam.id_gv == teacher.id_gv,
            ))

    if kind in ("all", "lesson_plan"):
        rows = db.execute(
            select(GiaoAn, GiaoVien.ho_ten, GiaoVien.truong)
            .join(HocLieuCongKhai, (HocLieuCongKhai.id_muc == GiaoAn.id_giao_an) & (HocLieuCongKhai.loai == "lesson_plan"))
            .join(GiaoVien, GiaoVien.id_gv == GiaoAn.id_gv)
        ).all()
        for lesson, author_name, school in rows:
            if grade_filter and (lesson.khoi_lop or "") != grade_filter:
                continue
            if keyword and keyword not in lesson.tieu_de.lower():
                continue
            items.append(CommunityItemSchema(
                kind="lesson_plan",
                id=lesson.id_giao_an,
                title=lesson.tieu_de,
                grade=lesson.khoi_lop,
                ngay_tao=lesson.ngay_tao,
                ten_giao_vien=author_name,
                truong=school,
                is_owner=lesson.id_gv == teacher.id_gv,
            ))

    if kind in ("all", "slide"):
        rows = db.execute(
            select(SlideBaiGiang, GiaoVien.ho_ten, GiaoVien.truong)
            .join(HocLieuCongKhai, (HocLieuCongKhai.id_muc == SlideBaiGiang.id_slide) & (HocLieuCongKhai.loai == "slide"))
            .join(GiaoVien, GiaoVien.id_gv == SlideBaiGiang.id_gv)
        ).all()
        for slide, author_name, school in rows:
            if grade_filter and (slide.khoi_lop or "") != grade_filter:
                continue
            if keyword and keyword not in slide.tieu_de.lower():
                continue
            items.append(CommunityItemSchema(
                kind="slide",
                id=slide.id_slide,
                title=slide.tieu_de,
                grade=slide.khoi_lop,
                item_count=slide.tong_so_slide,
                ngay_tao=slide.ngay_tao,
                ten_giao_vien=author_name,
                truong=school,
                is_owner=slide.id_gv == teacher.id_gv,
            ))

    items.sort(key=lambda item: (item.ngay_tao or date.min, item.title.casefold()), reverse=True)
    return items


@router.get("/status", response_model=PublishToggleResponseSchema)
def get_publish_status(
    kind: ItemKind = Query(...),
    id: str = Query(...),
    teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    if kind == "exam":
        obj = db.scalar(select(DeThi).where(DeThi.id_de_thi == id, DeThi.id_gv == teacher.id_gv))
    elif kind == "lesson_plan":
        obj = db.scalar(select(GiaoAn).where(GiaoAn.id_giao_an == id, GiaoAn.id_gv == teacher.id_gv))
    else:
        obj = db.scalar(select(SlideBaiGiang).where(SlideBaiGiang.id_slide == id, SlideBaiGiang.id_gv == teacher.id_gv))
    if obj is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy học liệu.")
    return PublishToggleResponseSchema(kind=kind, id=id, cong_khai=_is_published(db, kind, id))


@router.patch("/publish", response_model=PublishToggleResponseSchema)
def toggle_publish(
    payload: PublishToggleSchema,
    teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    if payload.kind == "exam":
        obj = db.scalar(select(DeThi).where(DeThi.id_de_thi == payload.id, DeThi.id_gv == teacher.id_gv))
    elif payload.kind == "lesson_plan":
        obj = db.scalar(select(GiaoAn).where(GiaoAn.id_giao_an == payload.id, GiaoAn.id_gv == teacher.id_gv))
    else:
        obj = db.scalar(select(SlideBaiGiang).where(SlideBaiGiang.id_slide == payload.id, SlideBaiGiang.id_gv == teacher.id_gv))

    if obj is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy học liệu thuộc quyền sở hữu của bạn.")

    existing = db.scalar(select(HocLieuCongKhai).where(
        HocLieuCongKhai.loai == payload.kind, HocLieuCongKhai.id_muc == payload.id,
    ))
    if payload.cong_khai and existing is None:
        db.add(HocLieuCongKhai(id_gv=teacher.id_gv, loai=payload.kind, id_muc=payload.id))
    elif not payload.cong_khai and existing is not None:
        db.delete(existing)
    db.commit()
    return PublishToggleResponseSchema(kind=payload.kind, id=payload.id, cong_khai=payload.cong_khai)


@router.post("/clone", response_model=CloneResponseSchema, status_code=status.HTTP_201_CREATED)
def clone_item(
    payload: CloneRequestSchema,
    teacher: GiaoVien = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    published = _is_published(db, payload.kind, payload.id)
    if payload.kind == "exam":
        src = db.scalar(
            select(DeThi)
            .where(DeThi.id_de_thi == payload.id)
            .options(selectinload(DeThi.cau_hoi_list))
        )
        if src is None or (not published and src.id_gv != teacher.id_gv):
            raise HTTPException(status_code=404, detail="Không tìm thấy đề thi công khai để nhân bản.")
        cloned = DeThi(
            id_gv=teacher.id_gv,
            ten_de_thi=f"{src.ten_de_thi} (Bản sao)",
            khoi=src.khoi,
            so_luong_cau_hoi=len(src.cau_hoi_list),
            kieu_tai_lieu=src.kieu_tai_lieu,
            noi_dung_tai_lieu=src.noi_dung_tai_lieu,
        )
        cloned.cau_hoi_list = [
            CauHoi(
                noi_dung=q.noi_dung,
                dap_an_a=q.dap_an_a,
                dap_an_b=q.dap_an_b,
                dap_an_c=q.dap_an_c,
                dap_an_d=q.dap_an_d,
                dap_an_dung=q.dap_an_dung,
            )
            for q in src.cau_hoi_list
        ]
        db.add(cloned)
        db.commit()
        db.refresh(cloned)
        return CloneResponseSchema(kind="exam", id=cloned.id_de_thi, title=cloned.ten_de_thi)

    if payload.kind == "lesson_plan":
        src = db.get(GiaoAn, payload.id)
        if src is None or (not published and src.id_gv != teacher.id_gv):
            raise HTTPException(status_code=404, detail="Không tìm thấy giáo án công khai để nhân bản.")
        cloned = GiaoAn(
            id_gv=teacher.id_gv,
            tieu_de=f"{src.tieu_de} (Bản sao)",
            khoi_lop=src.khoi_lop,
            noi_dung_markdown=src.noi_dung_markdown,
        )
        db.add(cloned)
        db.commit()
        db.refresh(cloned)
        return CloneResponseSchema(kind="lesson_plan", id=cloned.id_giao_an, title=cloned.tieu_de)

    src = db.get(SlideBaiGiang, payload.id)
    if src is None or (not published and src.id_gv != teacher.id_gv):
        raise HTTPException(status_code=404, detail="Không tìm thấy slide công khai để nhân bản.")
    cloned = SlideBaiGiang(
        id_gv=teacher.id_gv,
        tieu_de=f"{src.tieu_de} (Bản sao)",
        khoi_lop=src.khoi_lop,
        tong_so_slide=src.tong_so_slide,
        cau_truc_json=src.cau_truc_json,
    )
    db.add(cloned)
    db.commit()
    db.refresh(cloned)
    return CloneResponseSchema(kind="slide", id=cloned.id_slide, title=cloned.tieu_de)
