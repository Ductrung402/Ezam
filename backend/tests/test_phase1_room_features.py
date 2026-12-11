"""Phase 1 tests: room settings, per-student shuffle + canonical grading, and violation alerts."""

import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_auth_settings
from app.core.database import get_db
from app.core.exam_runtime import ExamRuntimeStore
from app.core.security import create_access_token, hash_password
from app.models.models import (
    Base, CauHoi, DeThi, GiaoVien, HocSinh, KetQuaThi, PhongThi,
    TrangThaiBaiLam, TrangThaiPhongThi,
)
from app.services import exam_flow_service, room_service
from main import fastapi_app as app
from socket_fixtures import SocketFixtures


class RoomSettingsApiTests(unittest.TestCase):
    def setUp(self):
        get_auth_settings.cache_clear()
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)

        @event.listens_for(self.engine, "connect")
        def enable_foreign_keys(connection, record):
            connection.execute("PRAGMA foreign_keys=ON")

        Base.metadata.create_all(self.engine)
        self.factory = sessionmaker(bind=self.engine)
        self.directory = tempfile.TemporaryDirectory(prefix="room-settings-test-")
        self.store = ExamRuntimeStore(self.directory.name)
        self.runtime_patch = patch.object(exam_flow_service, "runtime_store", self.store)
        self.runtime_patch.start()
        pw_hash = hash_password("RoomTestPass123!")
        with self.factory() as db:
            for teacher_id in ["owner", "other"]:
                teacher = GiaoVien(
                    id_gv=teacher_id, email=teacher_id + "@example.com",
                    mat_khau=pw_hash, ho_ten=teacher_id,
                )
                teacher.de_thi_list = [DeThi(
                    id_de_thi=teacher_id + "-exam", ten_de_thi="Exam", kieu_tai_lieu="TEXT",
                    so_luong_cau_hoi=1, cau_hoi_list=[CauHoi(
                        noi_dung="Q1?", dap_an_a="A1", dap_an_b="B1",
                        dap_an_c="C1", dap_an_d="D1", dap_an_dung="A",
                    )],
                )]
                db.add(teacher)
            db.commit()

        def override_db():
            with self.factory() as db:
                yield db

        app.dependency_overrides[get_db] = override_db
        self.client = TestClient(app)
        self.client.__enter__()
        self.headers = {"Authorization": "Bearer " + create_access_token({"sub": "owner"})}
        self.other_headers = {"Authorization": "Bearer " + create_access_token({"sub": "other"})}

    def tearDown(self):
        self.client.__exit__(None, None, None)
        app.dependency_overrides.clear()
        self.runtime_patch.stop()
        self.directory.cleanup()
        self.engine.dispose()

    def test_create_with_options_and_settings_endpoints(self):
        res = self.client.post("/api/rooms", headers=self.headers, json={
            "idDeThi": "owner-exam", "tenLop": "6A", "thoiGianLamBai": 30,
            "tronCauHoi": True, "daoDapAn": True, "canhBaoChuyenTab": True,
        })
        self.assertEqual(res.status_code, 201, res.text)
        room_id = res.json()["idPhongThi"]

        settings_res = self.client.get(f"/api/rooms/{room_id}/settings", headers=self.headers)
        self.assertEqual(settings_res.status_code, 200)
        self.assertEqual(settings_res.json(), {
            "tronCauHoi": True, "daoDapAn": True, "canhBaoChuyenTab": True,
        })

        self.assertEqual(self.client.get(f"/api/rooms/{room_id}/settings", headers=self.other_headers).status_code, 404)

        update_res = self.client.put(f"/api/rooms/{room_id}/settings", headers=self.headers, json={
            "tronCauHoi": False, "daoDapAn": True, "canhBaoChuyenTab": False,
        })
        self.assertEqual(update_res.status_code, 200)
        self.assertEqual(update_res.json(), {
            "tronCauHoi": False, "daoDapAn": True, "canhBaoChuyenTab": False,
        })

        with self.factory() as db:
            db.get(PhongThi, room_id).trang_thai_phong = TrangThaiPhongThi.DANG_THI
            db.commit()

        locked_res = self.client.put(f"/api/rooms/{room_id}/settings", headers=self.headers, json={
            "tronCauHoi": True, "daoDapAn": True, "canhBaoChuyenTab": True,
        })
        self.assertEqual(locked_res.status_code, 409)


class ShuffleAndViolationTests(SocketFixtures, unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        super().setUp()
        self.directory = tempfile.TemporaryDirectory(prefix="phase1-socket-test-")
        self.store = ExamRuntimeStore(self.directory.name)
        self.runtime_patch = patch.object(exam_flow_service, "runtime_store", self.store)
        self.runtime_patch.start()
        with self.factory() as db:
            for idx, (answer_text, key) in enumerate([("H2O", "A"), ("Paris", "C"), ("4", "D")], start=1):
                db.add(CauHoi(
                    id_cau_hoi=f"q-{idx}", id_de_thi="owner-exam",
                    noi_dung=f"Question {idx}?",
                    dap_an_a=answer_text if key == "A" else f"WrongA-{idx}",
                    dap_an_b=answer_text if key == "B" else f"WrongB-{idx}",
                    dap_an_c=answer_text if key == "C" else f"WrongC-{idx}",
                    dap_an_d=answer_text if key == "D" else f"WrongD-{idx}",
                    dap_an_dung=key,
                ))
            db.add(HocSinh(id_hs="student-two", ho_va_ten="Trần Bình", ma_code_phong_thi="AB12CD"))
            db.add(KetQuaThi(id_hs="student-two", id_phong_thi="owner-room", trang_thai=TrangThaiBaiLam.DANG_THI, diem_so=0.0))
            db.commit()

    def tearDown(self):
        self.runtime_patch.stop()
        self.directory.cleanup()
        super().tearDown()

    async def test_personalized_shuffle_sync_and_canonical_grading(self):
        from app.schemas.room import RoomSettingsSchema

        self.store.write_room_settings(
            "owner-room",
            RoomSettingsSchema(tron_cau_hoi=True, dao_dap_an=True, canh_bao_chuyen_tab=False),
        )
        emitted_to_students = {}

        async def capture(event_name, packet, **kwargs):
            if event_name == "exam_started" and "to" in kwargs:
                emitted_to_students[kwargs["to"]] = packet

        self.server.emit.side_effect = capture

        await self.connect("teacher-sid", "owner")
        await self.manager.join_exam_room("teacher-sid", {"maCodePhongThi": "AB12CD", "userType": "teacher"})
        await self.connect("s1-sid")
        await self.manager.join_exam_room("s1-sid", self.student)
        await self.connect("s2-sid")
        await self.manager.join_exam_room("s2-sid", {"maCodePhongThi": "AB12CD", "userType": "student", "idHs": "student-two"})

        started = await self.manager.start_exam("teacher-sid", {"maCodePhongThi": "AB12CD"})
        self.assertEqual(started["status"], "ok")
        run_id = started["exam"]["runId"]

        s1_exam = emitted_to_students["s1-sid"]
        sync_s1 = await self.manager.sync_exam("s1-sid", {"maCodePhongThi": "AB12CD"})
        self.assertEqual(sync_s1["exam"]["cauHoiList"], s1_exam["cauHoiList"])

        expected_correct_texts = {"q-1": "H2O", "q-2": "Paris", "q-3": "4"}
        displayed_answers = {}
        for q in s1_exam["cauHoiList"]:
            target = expected_correct_texts[q["idCauHoi"]]
            for letter in ["A", "B", "C", "D"]:
                if q[f"dapAn{letter}"] == target:
                    displayed_answers[q["idCauHoi"]] = letter
                    break

        res = await self.manager.submit_exam("s1-sid", {
            "maCodePhongThi": "AB12CD",
            "runId": run_id,
            "answers": displayed_answers,
            "reason": "manual",
        })
        self.assertEqual(res["status"], "ok", res)
        self.assertEqual(res["result"]["diemSo"], 10.0)
        self.assertEqual(res["result"]["soCauDung"], 3)
        stored = self.store.read_submission(run_id, "owner-student")
        self.assertEqual(stored.answers, {"q-1": "A", "q-2": "C", "q-3": "D"})

    async def test_violation_reporting_broadcasts_and_persists_for_teacher_sync(self):
        from app.schemas.room import RoomSettingsSchema

        self.store.write_room_settings(
            "owner-room",
            RoomSettingsSchema(tron_cau_hoi=False, dao_dap_an=False, canh_bao_chuyen_tab=True),
        )
        events = []

        async def capture(event_name, packet, **kwargs):
            events.append((event_name, packet, kwargs))

        self.server.emit.side_effect = capture

        await self.connect("teacher-sid", "owner")
        await self.manager.join_exam_room("teacher-sid", {"maCodePhongThi": "AB12CD", "userType": "teacher"})
        started = await self.manager.start_exam("teacher-sid", {"maCodePhongThi": "AB12CD"})
        run_id = started["exam"]["runId"]

        await self.connect("student-sid")
        await self.manager.join_exam_room("student-sid", self.student)

        v1 = await self.manager.report_violation("student-sid", {
            "maCodePhongThi": "AB12CD", "runId": run_id, "loaiViPham": "TAB_SWITCH",
        })
        self.assertEqual(v1["status"], "ok")
        self.assertEqual(v1["soLanViPham"], 1)

        v2 = await self.manager.report_violation("student-sid", {
            "maCodePhongThi": "AB12CD", "runId": run_id, "loaiViPham": "COPY_PASTE",
        })
        self.assertEqual(v2["soLanViPham"], 2)
        self.assertEqual(v2["loaiViPhamGanNhat"], "COPY_PASTE")

        teacher_broadcasts = [pkt for name, pkt, kw in events if name == "student_violation_updated" and kw.get("room") == "teachers:AB12CD"]
        self.assertEqual(len(teacher_broadcasts), 2)
        self.assertEqual(teacher_broadcasts[-1]["soLanViPham"], 2)

        events.clear()
        await self.manager.sync_exam("teacher-sid", {"maCodePhongThi": "AB12CD"})
        room_violations = [pkt for name, pkt, _ in events if name == "room_violations_updated"]
        self.assertEqual(len(room_violations), 1)
        self.assertEqual(room_violations[0]["viPhamList"][0]["soLanViPham"], 2)
