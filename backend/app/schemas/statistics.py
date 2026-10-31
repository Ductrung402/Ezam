"""Teacher-only room history and score statistics in camelCase."""

from datetime import date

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


class RoomStatisticsResponseSchema(RoomSchema):
    tong_thi_sinh: int
    so_bai_hoan_thanh: int
    so_hoc_sinh_mat_ket_noi: int
    diem_trung_binh: float
    diem_cao_nhat: float
    diem_thap_nhat: float
    distribution: ScoreDistributionSchema
    students: list[StudentScoreSchema]
