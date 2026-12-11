"""Teacher-only room history and score statistics in camelCase."""

from datetime import date
from pydantic import Field

from app.schemas.room import RoomSchema, StudentScoreSchema


class RoomHistoryItemSchema(RoomSchema):
    id_phong_thi: str
    ma_code_phong_thi: str
    ten_lop: str
    ten_de_thi: str
    thoi_gian_lam_bai: int
    ngay_tao_phong: date | None
    tong_thi_sinh: int
    so_bai_nop: int


class ScoreDistributionSchema(RoomSchema):
    score_ranges: dict[str, int]
    performance_levels: dict[str, int]


class QuestionAnalysisItemSchema(RoomSchema):
    id_cau_hoi: str
    noi_dung: str
    dap_an_dung: str
    so_luot_tra_loi: int = 0
    so_luot_dung: int = 0
    ty_le_dung: float = 0.0
    phan_bo_dap_an: dict[str, int] = Field(default_factory=lambda: {"A": 0, "B": 0, "C": 0, "D": 0})


class RoomStatisticsResponseSchema(RoomSchema):
    tong_thi_sinh: int
    so_bai_hoan_thanh: int
    so_hoc_sinh_mat_ket_noi: int
    diem_trung_binh: float
    diem_cao_nhat: float
    diem_thap_nhat: float
    distribution: ScoreDistributionSchema
    students: list[StudentScoreSchema]
    question_analysis: list[QuestionAnalysisItemSchema] = Field(default_factory=list)
