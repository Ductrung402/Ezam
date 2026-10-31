"""Closed-room history, exact aggregates, score boundaries and teacher isolation."""

import unittest
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy import event
from sqlalchemy.exc import SQLAlchemyError

from material_fixtures import MaterialApiFixtures
from app.models.models import DeThi, HocSinh, KetQuaThi, PhongThi, TrangThaiBaiLam, TrangThaiPhongThi
from app.services import statistics_service


class RoomStatisticsTests(MaterialApiFixtures, unittest.TestCase):
    def setUp(self):
        super().setUp()
        with self.factory() as db:
            db.add_all([DeThi(id_de_thi=owner + "-exam", id_gv=owner, ten_de_thi="Đề " + owner, kieu_tai_lieu="TEXT") for owner in ["owner", "other"]])
            db.flush()
            for room_id, owner, code, state in [("closed", "owner", "AB12CD", TrangThaiPhongThi.DA_DONG), ("active", "owner", "OP12CD", TrangThaiPhongThi.DANG_THI), ("other", "other", "QR34ST", TrangThaiPhongThi.DA_DONG)]:
                db.add(PhongThi(id_phong_thi=room_id, id_gv=owner, id_de_thi=owner + "-exam", ma_code_phong_thi=code, ten_lop="Lớp " + room_id, thoi_gian_lam_bai=30, trang_thai_phong=state))
            db.commit()

    def add_students(self, scores, states=None, room_id="closed", names=None):
        with self.factory() as db:
            room = db.get(PhongThi, room_id)
            for index, score in enumerate(scores):
                student_id = room_id + "-" + str(index)
                db.add(HocSinh(id_hs=student_id, ho_va_ten=names[index] if names else "Học sinh " + str(index), ma_code_phong_thi=room.ma_code_phong_thi))
                db.flush()
                state = states[index] if states else TrangThaiBaiLam.HOAN_THANH
                if state is not None:
                    db.add(KetQuaThi(id_hs=student_id, id_phong_thi=room_id, diem_so=score, trang_thai=state))
            db.commit()

    def statistics(self, room_id="closed", headers=None):
        return self.client.get(f"/api/rooms/{room_id}/statistics", headers=self.headers if headers is None else headers)

    def test_history_returns_only_closed_rooms(self):
        self.add_students([2, 4, 0], [TrangThaiBaiLam.HOAN_THANH, TrangThaiBaiLam.HOAN_THANH, TrangThaiBaiLam.DANG_THI])
        response = self.client.get("/api/rooms/history", headers=self.headers)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(len(response.json()), 1)
        room = response.json()[0]
        self.assertEqual(room["idPhongThi"], "closed")
        self.assertEqual((room["tongThiSinh"], room["soBaiNop"]), (3, 2))
        self.assertEqual(room["tenDeThi"], "Đề owner")
        self.assertEqual(self.client.get("/api/rooms/closed", headers=self.headers).status_code, 200)

    def test_history_teacher_isolation(self):
        for headers, room_id in [(self.headers, "closed"), (self.other_headers, "other")]:
            response = self.client.get("/api/rooms/history", headers=headers)
            self.assertEqual([row["idPhongThi"] for row in response.json()], [room_id])

    def test_statistics_exact_calculation(self):
        self.add_students([2, 4, 6, 8, 10])
        response = self.statistics()
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertEqual((data["tongThiSinh"], data["soBaiHoanThanh"]), (5, 5))
        self.assertEqual((data["diemTrungBinh"], data["diemCaoNhat"], data["diemThapNhat"]), (6, 10, 2))
        self.assertEqual(list(data["distribution"]["scoreRanges"].values()), [0, 1, 1, 1, 2])
        self.assertEqual(data["distribution"]["performanceLevels"], {"yeu": 2, "trungBinh": 1, "kha": 0, "gioi": 2})

    def test_statistics_zero_candidates_no_division_by_zero(self):
        empty = self.statistics().json()
        self.assertEqual(empty["tongThiSinh"], 0)
        self.add_students([0, 0], [TrangThaiBaiLam.DANG_THI, TrangThaiBaiLam.MAT_KET_NOI])
        waiting = self.statistics().json()
        self.assertEqual(waiting["tongThiSinh"], 2)
        for data in [empty, waiting]:
            self.assertEqual(data["soBaiHoanThanh"], 0)
            self.assertEqual([data[key] for key in ["diemTrungBinh", "diemCaoNhat", "diemThapNhat"]], [0, 0, 0])
            self.assertTrue(all(value == 0 for groups in data["distribution"].values() for value in groups.values()))

    def test_statistics_with_disconnected_students(self):
        self.add_students([10, 0, 0], [TrangThaiBaiLam.HOAN_THANH, TrangThaiBaiLam.MAT_KET_NOI, TrangThaiBaiLam.DANG_THI])
        data = self.statistics().json()
        self.assertEqual((data["tongThiSinh"], data["soBaiHoanThanh"], data["soHocSinhMatKetNoi"]), (3, 1, 1))
        self.assertEqual([data[key] for key in ["diemTrungBinh", "diemCaoNhat", "diemThapNhat"]], [10, 10, 10])
        self.assertEqual(list(data["distribution"]["scoreRanges"].values()), [0, 0, 0, 0, 1])
        self.assertTrue(all(row["diemSo"] is None for row in data["students"] if row["trangThai"] != "HOAN_THANH"))

    def test_statistics_forbidden_access(self):
        self.assertEqual(self.statistics(headers=self.other_headers).status_code, 403)
        self.assertEqual(self.statistics(room_id="other").status_code, 403)

    def test_statistics_student_list_sorted(self):
        self.add_students([0, 10, 10, 0, 0], [TrangThaiBaiLam.HOAN_THANH] * 3 + [TrangThaiBaiLam.DANG_THI, TrangThaiBaiLam.MAT_KET_NOI], names=["Bình", "An", "An", "Chưa nộp", "Mất kết nối"])
        students = self.statistics().json()["students"]
        self.assertEqual([row["idHs"] for row in students], ["closed-1", "closed-2", "closed-0", "closed-3", "closed-4"])
        self.assertEqual(students[2]["diemSo"], 0)
        self.assertIsNone(students[3]["diemSo"])

    def test_statistics_boundary_scores(self):
        self.add_students([0, 2, 4, 5, 6, 6.5, 8, 10])
        data = self.statistics().json()
        self.assertEqual(list(data["distribution"]["scoreRanges"].values()), [1, 1, 2, 2, 2])
        self.assertEqual(list(data["distribution"]["performanceLevels"].values()), [3, 2, 1, 2])
        self.assertEqual(sum(data["distribution"]["scoreRanges"].values()), data["soBaiHoanThanh"])

    def test_candidates_without_result_rows_are_included(self):
        self.add_students([10, 0], [TrangThaiBaiLam.HOAN_THANH, None])
        data = self.statistics().json()
        self.assertEqual((data["tongThiSinh"], data["soBaiHoanThanh"]), (2, 1))
        self.assertEqual(data["students"][1]["idHs"], "closed-1")
        self.assertIsNone(data["students"][1]["diemSo"])

    def test_authentication_and_missing_room(self):
        self.assertEqual(self.statistics(headers={}).status_code, 401)
        self.assertEqual(self.client.get("/api/rooms/history").status_code, 401)
        self.assertEqual(self.statistics(room_id="missing").status_code, 404)

    def test_database_failures_are_sanitized_and_rolled_back(self):
        for action in [lambda db: statistics_service.get_teacher_room_history(db, "owner"), lambda db: statistics_service.get_room_statistics(db, "owner", "closed")]:
            with self.factory() as db, patch.object(db, "execute", side_effect=SQLAlchemyError("private database detail")), patch.object(db, "rollback", wraps=db.rollback) as rollback:
                with self.assertRaises(HTTPException) as error:
                    action(db)
                self.assertEqual(error.exception.status_code, 503)
                self.assertNotIn("private", error.exception.detail)
                rollback.assert_called_once()

    def test_query_count_does_not_grow_with_students(self):
        queries = []
        def count_query(connection, cursor, statement, parameters, context, executemany):
            if statement.lstrip().upper().startswith("SELECT"):
                queries.append(statement)
        event.listen(self.engine, "before_cursor_execute", count_query)
        try:
            self.assertEqual(self.statistics().status_code, 200)
            first_count = len(queries)
            self.add_students([float(index % 11) for index in range(40)])
            queries.clear()
            self.assertEqual(self.statistics().status_code, 200)
            self.assertEqual(len(queries), first_count)
            self.assertLessEqual(len(queries), 4)
            queries.clear()
            self.assertEqual(self.client.get("/api/rooms/history", headers=self.headers).status_code, 200)
            self.assertLessEqual(len(queries), 2)
        finally:
            event.remove(self.engine, "before_cursor_execute", count_query)
