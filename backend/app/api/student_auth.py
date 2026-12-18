"""Optional student accounts and personal exam history / progress dashboard."""

from datetime import date
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from jose import JWTError, jwt
from pydantic import BaseModel, ConfigDict, EmailStr, StringConstraints
from pydantic.alias_generators import to_camel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_auth_settings
from app.core.database import get_db
from app.core.security import create_access_token, get_bearer_token, hash_password, verify_password
from app.models.models import CauHinhPhongThi, DeThi, HocSinh, KetQuaThi, LienKetHocSinh, PhongThi, TaiKhoanHocSinh, TrangThaiBaiLam

router = APIRouter(prefix="/student-auth", tags=["Student accounts"])

NonEmpty = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class CamelSchema(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class StudentRegisterSchema(CamelSchema):
    email: EmailStr
    mat_khau: Annotated[str, StringConstraints(min_length=6)]
    ho_ten: NonEmpty
    lop: Optional[str] = None
    truong: Optional[str] = None


class StudentLoginSchema(CamelSchema):
    email: EmailStr
    mat_khau: str


class StudentProfileSchema(CamelSchema):
    id_tk_hs: str
    email: str
    ho_ten: str
    lop: Optional[str] = None
    truong: Optional[str] = None
    ngay_tao: Optional[date] = None


class StudentTokenResponseSchema(CamelSchema):
    access_token: str
    token_type: str = "bearer"
    student: StudentProfileSchema


class StudentExamHistoryItemSchema(CamelSchema):
    id_kq: str
    id_phong_thi: str
    ma_code_phong_thi: str
    ten_de_thi: str
    ten_lop: str
    che_do: str
    diem_so: Optional[float] = None
    trang_thai: str
    ngay_thi: Optional[date] = None


class StudentHistoryResponseSchema(CamelSchema):
    tong_so_bai: int
    diem_trung_binh: float
    diem_cao_nhat: float
    lich_su: list[StudentExamHistoryItemSchema]


def get_current_student(
    token: str = Depends(get_bearer_token),
    db: Session = Depends(get_db),
) -> TaiKhoanHocSinh:
    settings = get_auth_settings()
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError as exc:
        raise HTTPException(status_code=401, detail="Phiên đăng nhập học sinh không hợp lệ.") from exc
    if payload.get("role") != "student" or not payload.get("sub"):
        raise HTTPException(status_code=401, detail="Token không thuộc tài khoản học sinh.")
    student = db.get(TaiKhoanHocSinh, payload["sub"])
    if student is None:
        raise HTTPException(status_code=401, detail="Tài khoản học sinh không tồn tại.")
    return student


@router.post("/register", response_model=StudentTokenResponseSchema, status_code=status.HTTP_201_CREATED)
def register(payload: StudentRegisterSchema, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    existing = db.scalar(select(TaiKhoanHocSinh).where(TaiKhoanHocSinh.email == email))
    if existing is not None:
        raise HTTPException(status_code=409, detail="Email này đã được đăng ký.")
    student = TaiKhoanHocSinh(
        email=email,
        mat_khau=hash_password(payload.mat_khau),
        ho_ten=payload.ho_ten,
        lop=(payload.lop or "").strip() or None,
        truong=(payload.truong or "").strip() or None,
    )
    db.add(student)
    db.commit()
    db.refresh(student)
    token = create_access_token({"sub": student.id_tk_hs, "role": "student"})
    return StudentTokenResponseSchema(
        access_token=token,
        student=StudentProfileSchema.model_validate(student),
    )


@router.post("/login", response_model=StudentTokenResponseSchema)
def login(payload: StudentLoginSchema, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    student = db.scalar(select(TaiKhoanHocSinh).where(TaiKhoanHocSinh.email == email))
    if student is None or not verify_password(payload.mat_khau, student.mat_khau):
        raise HTTPException(status_code=401, detail="Email hoặc mật khẩu chưa chính xác.")
    token = create_access_token({"sub": student.id_tk_hs, "role": "student"})
    return StudentTokenResponseSchema(
        access_token=token,
        student=StudentProfileSchema.model_validate(student),
    )


@router.get("/me", response_model=StudentProfileSchema)
def me(student: TaiKhoanHocSinh = Depends(get_current_student)):
    return StudentProfileSchema.model_validate(student)


@router.get("/history", response_model=StudentHistoryResponseSchema)
def history(student: TaiKhoanHocSinh = Depends(get_current_student), db: Session = Depends(get_db)):
    rows = db.execute(
        select(
            KetQuaThi.id_kq,
            PhongThi.id_phong_thi,
            PhongThi.ma_code_phong_thi,
            DeThi.ten_de_thi,
            PhongThi.ten_lop,
            CauHinhPhongThi.che_do,
            KetQuaThi.diem_so,
            KetQuaThi.trang_thai,
            PhongThi.ngay_tao_phong.label("ngay_thi"),
        )
        .join(HocSinh, HocSinh.id_hs == KetQuaThi.id_hs)
        .join(LienKetHocSinh, LienKetHocSinh.id_hs == HocSinh.id_hs)
        .join(PhongThi, PhongThi.id_phong_thi == KetQuaThi.id_phong_thi)
        .outerjoin(CauHinhPhongThi, CauHinhPhongThi.id_phong_thi == PhongThi.id_phong_thi)
        .join(DeThi, DeThi.id_de_thi == PhongThi.id_de_thi)
        .where(LienKetHocSinh.id_tk_hs == student.id_tk_hs)
        .order_by(PhongThi.ngay_tao_phong.desc(), KetQuaThi.id_kq.desc())
    ).all()

    items = [
        StudentExamHistoryItemSchema(
            id_kq=row.id_kq,
            id_phong_thi=row.id_phong_thi,
            ma_code_phong_thi=row.ma_code_phong_thi,
            ten_de_thi=row.ten_de_thi,
            ten_lop=row.ten_lop,
            che_do=row.che_do or "LIVE",
            diem_so=row.diem_so if row.trang_thai == TrangThaiBaiLam.HOAN_THANH else None,
            trang_thai=row.trang_thai.value if hasattr(row.trang_thai, "value") else str(row.trang_thai),
            ngay_thi=row.ngay_thi,
        )
        for row in rows
    ]
    completed_scores = [item.diem_so for item in items if item.diem_so is not None]
    avg_score = round(sum(completed_scores) / len(completed_scores), 2) if completed_scores else 0.0
    max_score = round(max(completed_scores), 2) if completed_scores else 0.0
    return StudentHistoryResponseSchema(
        tong_so_bai=len(completed_scores),
        diem_trung_binh=avg_score,
        diem_cao_nhat=max_score,
        lich_su=items,
    )
