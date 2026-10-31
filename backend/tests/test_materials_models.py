"""Independent teaching materials, real foreign keys and safe schema creation."""

from datetime import date
import json
from pathlib import Path
import unittest
from uuid import UUID

from sqlalchemy import create_engine, event, func, inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.models.models import Base, DeThi, GiaoAn, GiaoVien, SlideBaiGiang


class MaterialsModelTests(unittest.TestCase):
    def test_nullable_grade_mapping(self):
        for model, name in [(DeThi, "khoi"), (GiaoAn, "khoi_lop"), (SlideBaiGiang, "khoi_lop")]:
            self.assertTrue(model.__table__.c[name].nullable)
            if model is not DeThi:
                self.assertNotIn("khoi", model.__table__.c)

    def setUp(self):
        self.engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool,
        )

        @event.listens_for(self.engine, "connect")
        def foreign_keys(connection, record):
            connection.execute("PRAGMA foreign_keys=ON")

        Base.metadata.create_all(self.engine)
        self.factory = sessionmaker(bind=self.engine)
        with self.engine.connect() as connection:
            self.assertEqual(connection.exec_driver_sql("PRAGMA foreign_keys").scalar(), 1)
        with self.factory() as db:
            db.add(GiaoVien(id_gv="owner", email="owner@example.com", mat_khau="test-hash", ho_ten="Owner"))
            db.commit()

    def tearDown(self):
        self.engine.dispose()

    def lesson(self, **values):
        return GiaoAn(id_gv="owner", tieu_de="Lesson", noi_dung_markdown="# Content", **values)

    def slides(self):
        return SlideBaiGiang(id_gv="owner", tieu_de="Slides", tong_so_slide=1, cau_truc_json='{"slides": [{"title": "One"}]}')

    def test_create_giao_an_record(self):
        with self.factory() as db:
            lesson = self.lesson(khoi_lop="10")
            db.add(lesson)
            db.commit()
            self.assertEqual(str(UUID(lesson.id_giao_an)), lesson.id_giao_an)
            self.assertEqual(lesson.ngay_tao, date.today())
            self.assertEqual(lesson.khoi_lop, "10")

    def test_create_slide_record(self):
        with self.factory() as db:
            slides = self.slides()
            db.add(slides)
            db.commit()
            self.assertEqual(str(UUID(slides.id_slide)), slides.id_slide)
            self.assertEqual(json.loads(slides.cau_truc_json)["slides"][0]["title"], "One")
            self.assertEqual(slides.ngay_tao, date.today())

    def test_no_id_de_thi_column(self):
        inspector = inspect(self.engine)
        for name in ["giao_an", "slide_bai_giang"]:
            self.assertNotIn("id_de_thi", [column["name"] for column in inspector.get_columns(name)])
            self.assertEqual(inspector.get_foreign_keys(name)[0]["options"]["ondelete"], "CASCADE")

    def test_cascade_delete_teacher_deletes_materials(self):
        with self.factory() as db:
            db.add_all([self.lesson(), self.lesson(), self.slides()])
            db.commit()
            db.delete(db.get(GiaoVien, "owner"))
            db.commit()
            for model in [GiaoAn, SlideBaiGiang]:
                self.assertEqual(db.scalar(select(func.count()).select_from(model)), 0)

    def test_foreign_key_constraint_invalid_teacher(self):
        with self.factory() as db:
            for material in [self.lesson(), self.slides()]:
                with self.subTest(model=type(material).__name__):
                    material.id_gv = "missing"
                    db.add(material)
                    with self.assertRaises(IntegrityError):
                        db.commit()
                    db.rollback()
            self.assertIsNotNone(db.get(GiaoVien, "owner"))

    def test_teacher_relationship_access(self):
        with self.factory() as db:
            db.add_all([self.lesson(), self.slides()])
            db.commit()
        with self.factory() as db:
            teacher = db.get(GiaoVien, "owner")
            self.assertEqual(len(teacher.giao_an_list), 1)
            self.assertEqual(len(teacher.slide_list), 1)
            self.assertIs(teacher.giao_an_list[0].giao_vien, teacher)
            self.assertIs(teacher.slide_list[0].giao_vien, teacher)

    def test_sql_migration_is_repeatable_and_preserves_existing_rows(self):
        sql = (Path(__file__).resolve().parents[1] / "create_materials_tables.sql").read_text()
        with self.engine.connect() as connection:
            GiaoAn.__table__.drop(connection)
            SlideBaiGiang.__table__.drop(connection)
            def columns():
                return {table: [{**column, "type": str(column["type"])} for column in inspect(connection).get_columns(table)] for table in inspect(connection).get_table_names() if table not in {"giao_an", "slide_bai_giang"}}
            original_columns = columns()
            connection.connection.driver_connection.executescript(sql)
            self.assertEqual(set(inspect(connection).get_table_names()), set(original_columns) | {"giao_an", "slide_bai_giang"})
            self.assertEqual(columns(), original_columns)
        with self.factory() as db:
            db.add(self.lesson())
            db.commit()
        with self.engine.connect() as connection:
            before = {table: connection.exec_driver_sql(f'SELECT COUNT(*) FROM "{table}"').scalar() for table in inspect(connection).get_table_names()}
            connection.connection.driver_connection.executescript(sql)
            connection.connection.driver_connection.executescript(sql)
            after = {table: connection.exec_driver_sql(f'SELECT COUNT(*) FROM "{table}"').scalar() for table in inspect(connection).get_table_names()}
            self.assertEqual(after, before)


if __name__ == "__main__":
    unittest.main()
