"""Async Homework / Self-Practice mode (TU_LUYEN) without requiring a live waiting room."""

from datetime import datetime
from typing import Annotated, Literal, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, StringConstraints
from pydantic.alias_generators import to_camel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.models import (
    CauHoi, CauHinhPhongThi, DeThi, HocSinh, KetQuaThi, LienKetHocSinh, PhongThi,
    TaiKhoanHocSinh, TrangThaiBaiLam, TrangThaiPhongThi,
)
from app.schemas.exam_flow import ExamStartedSchema, StoredSubmissionSchema, StudentQuestionSchema
from app.services import exam_flow_service

router = APIRouter(prefix="/practice", tags=["Self-practice / Homework"])

NonEmpty = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class CamelSchema(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class PracticeExamResponseSchema(CamelSchema):
    id_phong_thi: str
    ma_code_phong_thi: str
    ten_de_thi: str
    ten_lop: str
    thoi_gian_lam_bai: int
    han_nop: Optional[str] = None
    cau_hoi_list: list[StudentQuestionSchema]


class PracticeSubmitSchema(CamelSchema):
    ho_va_ten: NonEmpty
    answers: dict[str, Literal["A", "B", "C", "D"]]
    id_tk_hs: Optional[str] = None


class PracticeReviewItemSchema(CamelSchema):
    id_cau_hoi: str
    noi_dung: str
    dap_an_chon: Optional[str] = None
    dap_an_dung: str
    dung: bool


class PracticeSubmitResponseSchema(CamelSchema):
    id_hs: str
    diem_so: float
    so_cau_dung: int
    tong_so_cau: int
    chi_tiet: list[PracticeReviewItemSchema]


def _check_practice_room(db: Session, code: str) -> tuple[PhongThi, CauHinhPhongThi, str, list[CauHoi]]:
    normalized = code.strip().upper()
    room = db.scalar(select(PhongThi).where(PhongThi.ma_code_phong_thi == normalized))
    if room is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy phòng tự luyện.")
    config = db.get(CauHinhPhongThi, room.id_phong_thi)
    if config is None or config.che_do != "TU_LUYEN":
        raise HTTPException(status_code=409, detail="Phòng này là phòng thi trực tiếp, vui lòng vào từ trang tham gia phòng thi.")
    if room.trang_thai_phong == TrangThaiPhongThi.DA_DONG:
        raise HTTPException(status_code=409, detail="Phòng tự luyện đã đóng.")
    if config.han_nop:
        try:
            deadline = datetime.fromisoformat(config.han_nop.replace("Z", "+00:00"))
            now = datetime.now(deadline.tzinfo) if deadline.tzinfo else datetime.now()
            if now > deadline:
                raise HTTPException(status_code=409, detail="Đã quá hạn nộp bài của phòng tự luyện này.")
        except HTTPException:
            raise
        except ValueError:
            pass
    title = db.scalar(select(DeThi.ten_de_thi).where(DeThi.id_de_thi == room.id_de_thi)) or "Bài tự luyện"
    questions = list(
        db.scalars(select(CauHoi).where(CauHoi.id_de_thi == room.id_de_thi).order_by(CauHoi.id_cau_hoi)).all()
    )
    if not questions:
        raise HTTPException(status_code=409, detail="Đề thi chưa có câu hỏi.")
    return room, config, title, questions


@router.get("/{code}", response_model=PracticeExamResponseSchema)
def get_practice_exam(code: str, db: Session = Depends(get_db)):
    room, config, title, questions = _check_practice_room(db, code)
    public_questions = [
        StudentQuestionSchema(
            id_cau_hoi=q.id_cau_hoi,
            noi_dung=q.noi_dung,
            dap_an_a=q.dap_an_a,
            dap_an_b=q.dap_an_b,
            dap_an_c=q.dap_an_c,
            dap_an_d=q.dap_an_d,
        )
        for q in questions
    ]
    return PracticeExamResponseSchema(
        id_phong_thi=room.id_phong_thi,
        ma_code_phong_thi=room.ma_code_phong_thi,
        ten_de_thi=title,
        ten_lop=room.ten_lop,
        thoi_gian_lam_bai=room.thoi_gian_lam_bai,
        han_nop=config.han_nop,
        cau_hoi_list=public_questions,
    )


@router.post("/{code}/submit", response_model=PracticeSubmitResponseSchema)
def submit_practice_exam(code: str, payload: PracticeSubmitSchema, db: Session = Depends(get_db)):
    room, _config, title, questions = _check_practice_room(db, code)
    valid_ids = {q.id_cau_hoi for q in questions}
    if not set(payload.answers).issubset(valid_ids):
        raise HTTPException(status_code=422, detail="Bài nộp chứa câu hỏi không thuộc đề này.")

    linked_account_id = None
    if payload.id_tk_hs:
        if db.get(TaiKhoanHocSinh, payload.id_tk_hs) is not None:
            linked_account_id = payload.id_tk_hs

    correct_count = 0
    review: list[PracticeReviewItemSchema] = []
    for q in questions:
        chosen = payload.answers.get(q.id_cau_hoi)
        is_correct = chosen == q.dap_an_dung
        if is_correct:
            correct_count += 1
        review.append(PracticeReviewItemSchema(
            id_cau_hoi=q.id_cau_hoi,
            noi_dung=q.noi_dung,
            dap_an_chon=chosen,
            dap_an_dung=q.dap_an_dung,
            dung=is_correct,
        ))
    total = len(questions)
    score = round((correct_count / total) * 10, 2)

    student = HocSinh(
        ho_va_ten=payload.ho_va_ten,
        ma_code_phong_thi=room.ma_code_phong_thi,
    )
    db.add(student)
    db.flush()
    if linked_account_id:
        db.add(LienKetHocSinh(id_hs=student.id_hs, id_tk_hs=linked_account_id))
    result = KetQuaThi(
        id_hs=student.id_hs,
        id_phong_thi=room.id_phong_thi,
        diem_so=score,
        trang_thai=TrangThaiBaiLam.HOAN_THANH,
    )
    db.add(result)
    db.commit()

    # Record runtime submission so Phase 2 Item Analysis works for practice rooms too.
    store = exam_flow_service.runtime_store
    run = store.read_run(room.ma_code_phong_thi)
    now = exam_flow_service.now_ms()
    if run is None or run.id_phong_thi != room.id_phong_thi:
        run = ExamStartedSchema(
            run_id=f"practice-{room.id_phong_thi}",
            id_phong_thi=room.id_phong_thi,
            id_de_thi=room.id_de_thi,
            ma_code_phong_thi=room.ma_code_phong_thi,
            ten_de_thi=title,
            ten_lop=room.ten_lop,
            thoi_gian_lam_bai=room.thoi_gian_lam_bai,
            starts_at=now,
            ends_at=now + room.thoi_gian_lam_bai * 60000,
            server_time=now,
            cau_hoi_list=[
                StudentQuestionSchema(
                    id_cau_hoi=q.id_cau_hoi,
                    noi_dung=q.noi_dung,
                    dap_an_a=q.dap_an_a,
                    dap_an_b=q.dap_an_b,
                    dap_an_c=q.dap_an_c,
                    dap_an_d=q.dap_an_d,
                )
                for q in questions
            ],
        )
        store.write_run(run)
    store.receive_submission(StoredSubmissionSchema(
        submission_id=str(uuid.uuid4()),
        run_id=run.run_id,
        id_hs=student.id_hs,
        received_at=now,
        received_late=False,
        reason="manual",
        answers=payload.answers,
    ))

    return PracticeSubmitResponseSchema(
        id_hs=student.id_hs,
        diem_so=score,
        so_cau_dung=correct_count,
        tong_so_cau=total,
        chi_tiet=review,
    )
