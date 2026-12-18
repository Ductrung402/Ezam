"""Phase 5 tests: Classrooms + roster import, Student accounts + history, Practice mode, Public library + clone."""

from io import BytesIO
import tempfile
import unittest
from unittest.mock import patch

from openpyxl import Workbook

from app.core.exam_runtime import ExamRuntimeStore
from app.models.models import CauHoi, DeThi, GiaoAn, SlideBaiGiang
from app.services import exam_flow_service
from material_fixtures import MaterialApiFixtures


class Phase5EcosystemTests(MaterialApiFixtures, unittest.TestCase):
    def setUp(self):
        super().setUp()
        self.directory = tempfile.TemporaryDirectory(prefix="phase5-test-")
        self.store = ExamRuntimeStore(self.directory.name)
        self.runtime_patch = patch.object(exam_flow_service, "runtime_store", self.store)
        self.runtime_patch.start()
        with self.factory() as db:
            exam = DeThi(
                id_de_thi="owner-exam", id_gv="owner", ten_de_thi="Đề Toán 9",
                khoi="9", kieu_tai_lieu="TEXT", so_luong_cau_hoi=2,
            )
            exam.cau_hoi_list = [
                CauHoi(id_cau_hoi="q-1", noi_dung="2 + 2 = ?", dap_an_a="3", dap_an_b="4", dap_an_c="5", dap_an_d="6", dap_an_dung="B"),
                CauHoi(id_cau_hoi="q-2", noi_dung="3 * 3 = ?", dap_an_a="6", dap_an_b="8", dap_an_c="9", dap_an_d="12", dap_an_dung="C"),
            ]
            db.add(exam)
            db.add(GiaoAn(id_giao_an="lp-1", id_gv="owner", tieu_de="Giáo án Hình học 9", khoi_lop="9", noi_dung_markdown="# Mục tiêu"))
            db.add(SlideBaiGiang(id_slide="sl-1", id_gv="owner", tieu_de="Slide Hình học 9", khoi_lop="9", tong_so_slide=2, cau_truc_json='{"title":"Slide","slides":[]}'))
            db.commit()

    def tearDown(self):
        self.runtime_patch.stop()
        self.directory.cleanup()
        super().tearDown()

    def test_classrooms_crud_and_xlsx_csv_import(self):
        created = self.client.post("/api/classrooms", headers=self.headers, json={
            "tenLop": "Lớp 9A1", "khoiLop": "9", "namHoc": "2026-2027",
        })
        self.assertEqual(created.status_code, 201, created.text)
        class_id = created.json()["idLop"]

        # Add manual member
        added = self.client.post(f"/api/classrooms/{class_id}/members", headers=self.headers, json={
            "hoVaTen": "Nguyễn Văn An", "maHocSinh": "HS01", "email": "an@example.com",
        })
        self.assertEqual(added.status_code, 201)
        member_id = added.json()["idTv"]

        # Import Excel
        wb = Workbook()
        ws = wb.active
        ws.append(["Họ và tên", "Mã HS", "Email"])
        ws.append(["Trần Thị Bình", "HS02", "binh@example.com"])
        ws.append(["Lê Minh Cường", "HS03", ""])
        buf = BytesIO()
        wb.save(buf)
        buf.seek(0)
        imp = self.client.post(
            f"/api/classrooms/{class_id}/import",
            headers=self.headers,
            files={"file": ("roster.xlsx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        )
        self.assertEqual(imp.status_code, 201, imp.text)
        self.assertEqual(imp.json()["importedCount"], 2)

        detail = self.client.get(f"/api/classrooms/{class_id}", headers=self.headers)
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["soHocSinh"], 3)

        # Other teacher cannot view
        self.assertEqual(self.client.get(f"/api/classrooms/{class_id}", headers=self.other_headers).status_code, 404)

        # Delete member and classroom
        self.assertEqual(self.client.delete(f"/api/classrooms/{class_id}/members/{member_id}", headers=self.headers).status_code, 204)
        self.assertEqual(self.client.delete(f"/api/classrooms/{class_id}", headers=self.headers).status_code, 204)

    def test_student_account_practice_mode_and_history(self):
        # Register & login student
        reg = self.client.post("/api/student-auth/register", json={
            "email": "hs1@example.com", "matKhau": "student123", "hoTen": "Phạm Minh Đức", "lop": "9A1",
        })
        self.assertEqual(reg.status_code, 201, reg.text)
        student_token = reg.json()["accessToken"]
        student_account_id = reg.json()["student"]["idTkHs"]
        student_headers = {"Authorization": f"Bearer {student_token}"}

        # Student token cannot access teacher-only route
        self.assertEqual(self.client.get("/api/classrooms", headers=student_headers).status_code, 401)

        # Teacher creates a TU_LUYEN (homework) room
        room_res = self.client.post("/api/rooms", headers=self.headers, json={
            "idDeThi": "owner-exam", "tenLop": "Lớp 9A1", "thoiGianLamBai": 20,
            "cheDo": "TU_LUYEN", "hanNop": "2099-12-31T23:59:00",
        })
        self.assertEqual(room_res.status_code, 201, room_res.text)
        code = room_res.json()["maCodePhongThi"]
        room_id = room_res.json()["idPhongThi"]

        # Student fetches practice exam (no answer key)
        exam_res = self.client.get(f"/api/practice/{code}")
        self.assertEqual(exam_res.status_code, 200, exam_res.text)
        self.assertEqual(len(exam_res.json()["cauHoiList"]), 2)
        self.assertNotIn("dapAnDung", exam_res.text)

        # Student submits practice exam linked to account
        sub_res = self.client.post(f"/api/practice/{code}/submit", json={
            "hoVaTen": "Phạm Minh Đức",
            "answers": {"q-1": "B", "q-2": "A"},
            "idTkHs": student_account_id,
        })
        self.assertEqual(sub_res.status_code, 200, sub_res.text)
        self.assertEqual(sub_res.json()["diemSo"], 5.0)
        self.assertEqual(sub_res.json()["soCauDung"], 1)

        # Student history shows the completed exam
        hist = self.client.get("/api/student-auth/history", headers=student_headers)
        self.assertEqual(hist.status_code, 200, hist.text)
        self.assertEqual(hist.json()["tongSoBai"], 1)
        self.assertEqual(hist.json()["diemTrungBinh"], 5.0)
        self.assertEqual(hist.json()["lichSu"][0]["cheDo"], "TU_LUYEN")

        # Teacher statistics also includes item analysis for this practice room
        stats = self.client.get(f"/api/rooms/{room_id}/statistics", headers=self.headers)
        self.assertEqual(stats.status_code, 200)
        self.assertEqual(stats.json()["questionAnalysis"][0]["tyLeDung"], 100.0)
        self.assertEqual(stats.json()["questionAnalysis"][1]["tyLeDung"], 0.0)

        # Expired practice room rejects access
        expired_room = self.client.post("/api/rooms", headers=self.headers, json={
            "idDeThi": "owner-exam", "tenLop": "Lớp 9A1", "thoiGianLamBai": 20,
            "cheDo": "TU_LUYEN", "hanNop": "2020-01-01T00:00:00",
        }).json()
        self.assertEqual(self.client.get(f"/api/practice/{expired_room['maCodePhongThi']}").status_code, 409)

    def test_community_publish_browse_and_clone(self):
        # Private exam cannot be cloned by another teacher
        self.assertEqual(self.client.post("/api/community/clone", headers=self.other_headers, json={"kind": "exam", "id": "owner-exam"}).status_code, 404)

        # Owner publishes exam & lesson plan
        pub = self.client.patch("/api/community/publish", headers=self.headers, json={"kind": "exam", "id": "owner-exam", "congKhai": True})
        self.assertEqual(pub.status_code, 200)
        self.assertTrue(pub.json()["congKhai"])
        self.assertEqual(self.client.patch("/api/community/publish", headers=self.headers, json={"kind": "lesson_plan", "id": "lp-1", "congKhai": True}).status_code, 200)

        # Other teacher browses community
        browse = self.client.get("/api/community/items?grade=9", headers=self.other_headers)
        self.assertEqual(browse.status_code, 200)
        self.assertEqual(len(browse.json()), 2)

        # Other teacher clones exam
        cloned = self.client.post("/api/community/clone", headers=self.other_headers, json={"kind": "exam", "id": "owner-exam"})
        self.assertEqual(cloned.status_code, 201, cloned.text)
        cloned_id = cloned.json()["id"]
        cloned_detail = self.client.get(f"/api/exams/{cloned_id}", headers=self.other_headers)
        self.assertEqual(cloned_detail.status_code, 200)
        self.assertEqual(len(cloned_detail.json()["cauHoiList"]), 2)
