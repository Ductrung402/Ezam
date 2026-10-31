BEGIN;

CREATE TABLE IF NOT EXISTS giao_an (
    id_giao_an VARCHAR PRIMARY KEY,
    id_gv VARCHAR NOT NULL REFERENCES giao_vien(id_gv) ON DELETE CASCADE,
    tieu_de VARCHAR NOT NULL,
    khoi_lop VARCHAR,
    noi_dung_markdown TEXT NOT NULL,
    ngay_tao DATE DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS slide_bai_giang (
    id_slide VARCHAR PRIMARY KEY,
    id_gv VARCHAR NOT NULL REFERENCES giao_vien(id_gv) ON DELETE CASCADE,
    tieu_de VARCHAR NOT NULL,
    khoi_lop VARCHAR,
    tong_so_slide INTEGER DEFAULT 0,
    cau_truc_json TEXT NOT NULL,
    ngay_tao DATE DEFAULT CURRENT_DATE
);

COMMIT;
