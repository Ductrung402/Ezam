-- Phase 5 purely additive migration for PostgreSQL (safe to run multiple times; no existing tables altered)

CREATE TABLE IF NOT EXISTS lop_hoc (
    id_lop VARCHAR PRIMARY KEY,
    id_gv VARCHAR NOT NULL REFERENCES giao_vien(id_gv) ON DELETE CASCADE,
    ten_lop VARCHAR NOT NULL,
    khoi_lop VARCHAR NULL,
    nam_hoc VARCHAR NULL,
    ngay_tao DATE DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS thanh_vien_lop (
    id_tv VARCHAR PRIMARY KEY,
    id_lop VARCHAR NOT NULL REFERENCES lop_hoc(id_lop) ON DELETE CASCADE,
    ho_va_ten VARCHAR NOT NULL,
    ma_hoc_sinh VARCHAR NULL,
    email VARCHAR NULL
);

CREATE TABLE IF NOT EXISTS tai_khoan_hoc_sinh (
    id_tk_hs VARCHAR PRIMARY KEY,
    email VARCHAR UNIQUE NOT NULL,
    mat_khau VARCHAR NOT NULL,
    ho_ten VARCHAR NOT NULL,
    lop VARCHAR NULL,
    truong VARCHAR NULL,
    ngay_tao DATE DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS lien_ket_hoc_sinh (
    id_hs VARCHAR PRIMARY KEY REFERENCES hoc_sinh(id_hs) ON DELETE CASCADE,
    id_tk_hs VARCHAR NOT NULL REFERENCES tai_khoan_hoc_sinh(id_tk_hs) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS hoc_lieu_cong_khai (
    id_chia_se VARCHAR PRIMARY KEY,
    id_gv VARCHAR NOT NULL REFERENCES giao_vien(id_gv) ON DELETE CASCADE,
    loai VARCHAR NOT NULL,
    id_muc VARCHAR NOT NULL
);

CREATE TABLE IF NOT EXISTS cau_hinh_phong_thi (
    id_phong_thi VARCHAR PRIMARY KEY REFERENCES phong_thi(id_phong_thi) ON DELETE CASCADE,
    che_do VARCHAR NOT NULL DEFAULT 'LIVE',
    han_nop VARCHAR NULL,
    id_lop VARCHAR NULL REFERENCES lop_hoc(id_lop) ON DELETE SET NULL
);
