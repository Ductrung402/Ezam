"""Aggregate completed scores without dropping participants who have not submitted."""

from fastapi import HTTPException
from sqlalchemy import and_, case, func, select
from sqlalchemy.exc import SQLAlchemyError

from app.models.models import CauHoi, DeThi, HocSinh, KetQuaThi, PhongThi, TrangThaiBaiLam, TrangThaiPhongThi
from app.schemas.room import StudentScoreSchema
from app.schemas.statistics import (
    QuestionAnalysisItemSchema, RoomHistoryItemSchema, RoomStatisticsResponseSchema,
    ScoreDistributionSchema,
)
from app.services import exam_flow_service

SCORE_RANGES = [("0-2", 0, 2), ("2-4", 2, 4), ("4-6", 4, 6), ("6-8", 6, 8), ("8-10", 8, 10)]
PERFORMANCE_LEVELS = [("yeu", 0, 5), ("trungBinh", 5, 6.5), ("kha", 6.5, 8), ("gioi", 8, 10)]


def get_teacher_room_history(db, id_gv):
    try:
        candidates = select(HocSinh.ma_code_phong_thi, func.count(HocSinh.id_hs).label("total")).group_by(HocSinh.ma_code_phong_thi).subquery()
        submitted = select(KetQuaThi.id_phong_thi, func.count(KetQuaThi.id_kq).label("total")).join(
            HocSinh, HocSinh.id_hs == KetQuaThi.id_hs,
        ).join(PhongThi, and_(PhongThi.id_phong_thi == KetQuaThi.id_phong_thi, PhongThi.ma_code_phong_thi == HocSinh.ma_code_phong_thi)).where(
            KetQuaThi.trang_thai == TrangThaiBaiLam.HOAN_THANH,
        ).group_by(KetQuaThi.id_phong_thi).subquery()
        rows = db.execute(select(
            PhongThi.id_phong_thi, PhongThi.ma_code_phong_thi, PhongThi.ten_lop,
            DeThi.ten_de_thi, PhongThi.thoi_gian_lam_bai, PhongThi.ngay_tao_phong,
            func.coalesce(candidates.c.total, 0).label("tong_thi_sinh"),
            func.coalesce(submitted.c.total, 0).label("so_bai_nop"),
        ).join(DeThi, DeThi.id_de_thi == PhongThi.id_de_thi).outerjoin(
            candidates, candidates.c.ma_code_phong_thi == PhongThi.ma_code_phong_thi,
        ).outerjoin(submitted, submitted.c.id_phong_thi == PhongThi.id_phong_thi).where(
            PhongThi.id_gv == id_gv, PhongThi.trang_thai_phong == TrangThaiPhongThi.DA_DONG,
        ).order_by(PhongThi.ngay_tao_phong.desc().nulls_last(), PhongThi.id_phong_thi)).all()
        return [RoomHistoryItemSchema.model_validate(row._mapping) for row in rows]
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(503, "Không thể tải lịch sử phòng thi. Vui lòng thử lại.") from exc


def get_room_statistics(db, id_gv, id_phong_thi):
    try:
        room = db.get(PhongThi, id_phong_thi)
        if room is None:
            raise HTTPException(404, "Không tìm thấy phòng thi.")
        if room.id_gv != id_gv:
            raise HTTPException(403, "Bạn không có quyền xem thống kê phòng thi này.")
        completed = KetQuaThi.trang_thai == TrangThaiBaiLam.HOAN_THANH
        score = case((completed, KetQuaThi.diem_so), else_=None)
        join_condition = and_(KetQuaThi.id_hs == HocSinh.id_hs, KetQuaThi.id_phong_thi == room.id_phong_thi)
        ranges = SCORE_RANGES + PERFORMANCE_LEVELS
        groups = []
        for index, (_, low, high) in enumerate(ranges):
            upper_bound = KetQuaThi.diem_so <= high if high == 10 else KetQuaThi.diem_so < high
            in_range = and_(completed, KetQuaThi.diem_so >= low, upper_bound)
            groups.append(func.coalesce(func.sum(case((in_range, 1), else_=0)), 0).label(f"bucket_{index}"))
        aggregate = db.execute(select(
            func.count(HocSinh.id_hs).label("total"),
            func.coalesce(func.sum(case((completed, 1), else_=0)), 0).label("submitted"),
            func.coalesce(func.sum(case((KetQuaThi.trang_thai == TrangThaiBaiLam.MAT_KET_NOI, 1), else_=0)), 0).label("disconnected"),
            func.coalesce(func.avg(score), 0.0).label("average"),
            func.coalesce(func.max(score), 0.0).label("maximum"),
            func.coalesce(func.min(score), 0.0).label("minimum"), *groups,
        ).select_from(HocSinh).outerjoin(KetQuaThi, join_condition).where(HocSinh.ma_code_phong_thi == room.ma_code_phong_thi)).one()
        rows = db.execute(select(
            HocSinh.id_hs, HocSinh.ho_va_ten, HocSinh.ma_code_phong_thi,
            KetQuaThi.trang_thai, score.label("diem_so"),
        ).select_from(HocSinh).outerjoin(KetQuaThi, join_condition).where(
            HocSinh.ma_code_phong_thi == room.ma_code_phong_thi,
        ).order_by(case((completed, 0), else_=1), score.desc().nulls_last(), HocSinh.ho_va_ten, HocSinh.id_hs)).all()
        buckets = {name: aggregate._mapping[f"bucket_{index}"] for index, (name, _, _) in enumerate(ranges)}
        run = exam_flow_service.runtime_store.read_run(room.ma_code_phong_thi)
        question_analysis = []
        if run is not None and run.id_phong_thi == room.id_phong_thi:
            question_rows = db.execute(select(
                CauHoi.id_cau_hoi, CauHoi.noi_dung, CauHoi.dap_an_dung,
            ).where(CauHoi.id_de_thi == room.id_de_thi).order_by(CauHoi.id_cau_hoi)).all()
            question_analysis = _build_question_analysis(run, rows, question_rows)
        return RoomStatisticsResponseSchema(
            tong_thi_sinh=aggregate.total, so_bai_hoan_thanh=aggregate.submitted,
            so_hoc_sinh_mat_ket_noi=aggregate.disconnected, diem_trung_binh=aggregate.average,
            diem_cao_nhat=aggregate.maximum, diem_thap_nhat=aggregate.minimum,
            distribution=ScoreDistributionSchema(
                score_ranges={name: buckets[name] for name, _, _ in SCORE_RANGES},
                performance_levels={name: buckets[name] for name, _, _ in PERFORMANCE_LEVELS},
            ),
            students=[StudentScoreSchema.model_validate(row._mapping) for row in rows],
            question_analysis=question_analysis,
        )
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(503, "Không thể tải thống kê phòng thi. Vui lòng thử lại.") from exc


def _build_question_analysis(run, student_rows, question_rows):
    if not question_rows:
        return []
    store = exam_flow_service.runtime_store
    submissions = []
    for student in student_rows:
        if student.trang_thai == TrangThaiBaiLam.HOAN_THANH:
            stored = store.read_submission(run.run_id, student.id_hs)
            if stored is not None:
                submissions.append(stored.answers)
    items = []
    for q in question_rows:
        dist = {"A": 0, "B": 0, "C": 0, "D": 0}
        answered = 0
        correct = 0
        for answers in submissions:
            choice = answers.get(q.id_cau_hoi)
            if choice in dist:
                dist[choice] += 1
                answered += 1
                if choice == q.dap_an_dung:
                    correct += 1
        rate = round((correct / answered) * 100, 1) if answered else 0.0
        items.append(QuestionAnalysisItemSchema(
            id_cau_hoi=q.id_cau_hoi,
            noi_dung=q.noi_dung,
            dap_an_dung=q.dap_an_dung,
            so_luot_tra_loi=answered,
            so_luot_dung=correct,
            ty_le_dung=rate,
            phan_bo_dap_an=dist,
        ))
    return items
