"""Explicit PostgreSQL check; fixtures live only in a disposable UUID schema."""

import os
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, inspect
from sqlalchemy.exc import DBAPIError

from app.models.models import Base

GRADES = {"de_thi": "khoi", "giao_an": "khoi_lop", "slide_bai_giang": "khoi_lop"}
MIGRATION = (Path(__file__).resolve().parents[1] / "add_material_grades.sql").read_text(encoding="utf-8")


@pytest.fixture
def db():
    url = os.environ.get("EZAM_TEST_DATABASE_URL")
    assert url, "Configure EZAM_TEST_DATABASE_URL explicitly; this check must not be skipped."
    engine = create_engine(url, isolation_level="AUTOCOMMIT", hide_parameters=True)
    assert engine.dialect.name == "postgresql", "A real PostgreSQL connection is required."
    schema = "ezam_grade_test_" + uuid4().hex
    with engine.connect() as connection:
        connection.exec_driver_sql(f'CREATE SCHEMA "{schema}"')
        try:
            connection.exec_driver_sql(f'SET search_path TO "{schema}"')
            Base.metadata.create_all(connection)
            connection.exec_driver_sql("INSERT INTO giao_vien (id_gv,email,mat_khau,ho_ten) VALUES ('owner','fixture@example.com','hash','Fixture')")
            connection.exec_driver_sql("INSERT INTO de_thi (id_de_thi,id_gv,ten_de_thi,kieu_tai_lieu,khoi) VALUES ('exam','owner','Fixture exam','TEXT','legacy')")
            connection.exec_driver_sql("INSERT INTO giao_an (id_giao_an,id_gv,tieu_de,noi_dung_markdown,khoi_lop) VALUES ('lesson','owner','Fixture lesson','# Content','6')")
            connection.exec_driver_sql("INSERT INTO slide_bai_giang (id_slide,id_gv,tieu_de,cau_truc_json,khoi_lop) VALUES ('slide','owner','Fixture slide','{}','12')")
            yield connection
        finally:
            connection.exec_driver_sql("ROLLBACK")
            connection.exec_driver_sql("SET search_path TO public")
            assert schema.startswith("ezam_grade_test_") and len(schema) == 48
            connection.exec_driver_sql(f'DROP SCHEMA "{schema}" CASCADE')
    engine.dispose()


def snapshot(db):
    inspector = inspect(db)
    result = {}
    for table in sorted(Base.metadata.tables):
        columns = [column for column in inspector.get_columns(table) if column["name"] != GRADES.get(table)]
        names = ",".join(f'"{column["name"]}"' for column in columns)
        result[table] = (
            [{**column, "type": str(column["type"])} for column in columns],
            inspector.get_foreign_keys(table),
            list(db.exec_driver_sql(f'SELECT {names} FROM "{table}"').tuples()),
        )
    return result


@pytest.mark.parametrize("missing", [[], ["slide_bai_giang"], list(GRADES)])
def test_migration_preserves_rows_columns_foreign_keys_and_grades(db, missing):
    for table in missing:
        db.exec_driver_sql(f'ALTER TABLE "{table}" DROP COLUMN "{GRADES[table]}"')
    before = snapshot(db)
    original_grades = {table: db.exec_driver_sql(f'SELECT "{column}" FROM "{table}"').scalar() for table, column in GRADES.items() if table not in missing}
    for _ in range(2):
        db.exec_driver_sql(MIGRATION)
        assert snapshot(db) == before
        for table, name in GRADES.items():
            columns = {column["name"]: column for column in inspect(db).get_columns(table)}
            assert columns[name]["nullable"] and str(columns[name]["type"]) == "VARCHAR"
            if table != "de_thi":
                assert "khoi" not in columns and "id_de_thi" not in columns
            assert db.exec_driver_sql(f'SELECT "{name}" FROM "{table}"').scalar() == original_grades.get(table)


def test_fresh_orm_has_three_nullable_grade_fields(db):
    for table, name in GRADES.items():
        column = next(column for column in inspect(db).get_columns(table) if column["name"] == name)
        assert column["nullable"] and str(column["type"]) == "VARCHAR"


def test_ddl_failure_rolls_back_all_additions(db):
    db.exec_driver_sql("ALTER TABLE de_thi DROP COLUMN khoi")
    db.exec_driver_sql("ALTER TABLE giao_an DROP COLUMN khoi_lop")
    db.exec_driver_sql("DROP TABLE slide_bai_giang")
    with pytest.raises(DBAPIError):
        db.exec_driver_sql(MIGRATION)
    db.exec_driver_sql("ROLLBACK")
    assert "khoi" not in {column["name"] for column in inspect(db).get_columns("de_thi")}
    assert "khoi_lop" not in {column["name"] for column in inspect(db).get_columns("giao_an")}
