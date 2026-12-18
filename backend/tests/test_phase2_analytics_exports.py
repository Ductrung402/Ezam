"""Phase 2 tests: per-question item analysis, Excel (.xlsx) statistics export, and Exam (.docx) export."""

from io import BytesIO
import tempfile
import unittest
from unittest.mock import patch

from docx import Document
from openpyxl import load_workbook

from app.core.exam_runtime import ExamRuntimeStore
from app.models.models import CauHoi, DeThi, HocSinh, KetQuaThi, PhongThi, TrangThaiBaiLam, TrangThaiPhongThi
from app.schemas.exam_flow import ExamStartedSchema, StoredSubmissionSchema, StudentQuestionSchema
from app.services import exam_flow_service
from material_fixtures import MaterialApiFixtures


class Phase2AnalyticsAndExportsTests(MaterialApiFixtures, unittest.TestCase):
    def setUp(self):
        super().setUp()
        self.directory = tempfile.TemporaryDirectory(prefix="phase2-test-")
        self.store = ExamRuntimeStore(self.directory.name)
        self.runtime_patch = patch.object(exam_flow_service, "runtime_store", self.store)
        self.runtime_patch.start()
        with self.factory() as db:
            exam = DeThi(
                id_de_thi="owner-exam", id_gv="owner", ten_de_thi="Đề kiểm tra Hóa 8",
                khoi="8", kieu_tai_lieu="TEXT", so_luong_cau_hoi=2,
            )
            exam.cau_hoi_list = [
                CauHoi(id_cau_hoi="q-1", noi_dung="Công thức nước?", dap_an_a="H2O", dap_an_b="CO2", dap_an_c="O2", dap_an_d="NaCl", dap_an_dung="A"),
                CauHoi(id_cau_hoi="q-2", noi_dung="Khí nào nhẹ nhất?", dap_an_a="O2", dap_an_b="H2", dap_an_c="N2", dap_an_d="CO2", dap_an_dung="B"),
            ]
            db.add(exam)
            db.flush()
            room = PhongThi(
                id_phong_thi="room-closed", id_gv="owner", id_de_thi="owner-exam",
                ma_code_phong_thi="AB12CD", ten_lop="Lớp 8A", thoi_gian_lam_bai=15,
                trang_thai_phong=TrangThaiPhongThi.DA_DONG,
            )
            db.add(room)
            db.flush()
            for idx, (name, score) in enumerate([("Nguyễn An", 10.0), ("Trần Bình", 5.0)], start=1):
                sid = f"hs-{idx}"
                db.add(HocSinh(id_hs=sid, ho_va_ten=name, ma_code_phong_thi="AB12CD"))
                db.flush()
                db.add(KetQuaThi(id_hs=sid, id_phong_thi="room-closed", diem_so=score, trang_thai=TrangThaiBaiLam.HOAN_THANH))
            db.commit()

        run = ExamStartedSchema(
            run_id="run-1", id_phong_thi="room-closed", id_de_thi="owner-exam",
            ma_code_phong_thi="AB12CD", ten_de_thi="Đề kiểm tra Hóa 8", ten_lop="Lớp 8A",
            thoi_gian_lam_bai=15, starts_at=1000, ends_at=1000 + 15 * 60000, server_time=1000,
            cau_hoi_list=[
                StudentQuestionSchema(id_cau_hoi="q-1", noi_dung="Công thức nước?", dap_an_a="H2O", dap_an_b="CO2", dap_an_c="O2", dap_an_d="NaCl"),
                StudentQuestionSchema(id_cau_hoi="q-2", noi_dung="Khí nào nhẹ nhất?", dap_an_a="O2", dap_an_b="H2", dap_an_c="N2", dap_an_d="CO2"),
            ],
        )
        self.store.write_run(run)
        self.store.receive_submission(StoredSubmissionSchema(
            submission_id="sub-1", run_id="run-1", id_hs="hs-1",
            received_at=2000, received_late=False, reason="manual",
            answers={"q-1": "A", "q-2": "B"},
        ))
        self.store.receive_submission(StoredSubmissionSchema(
            submission_id="sub-2", run_id="run-1", id_hs="hs-2",
            received_at=2500, received_late=False, reason="manual",
            answers={"q-1": "A", "q-2": "C"},
        ))

    def tearDown(self):
        self.runtime_patch.stop()
        self.directory.cleanup()
        super().tearDown()

    def test_item_analysis_and_xlsx_export(self):
        stats_res = self.client.get("/api/rooms/room-closed/statistics", headers=self.headers)
        self.assertEqual(stats_res.status_code, 200, stats_res.text)
        qa = stats_res.json()["questionAnalysis"]
        self.assertEqual(len(qa), 2)
        self.assertEqual(qa[0]["tyLeDung"], 100.0)
        self.assertEqual(qa[0]["phanBoDapAn"], {"A": 2, "B": 0, "C": 0, "D": 0})
        self.assertEqual(qa[1]["tyLeDung"], 50.0)
        self.assertEqual(qa[1]["phanBoDapAn"], {"A": 0, "B": 1, "C": 1, "D": 0})

        xlsx_res = self.client.get("/api/rooms/room-closed/statistics/export/xlsx", headers=self.headers)
        self.assertEqual(xlsx_res.status_code, 200)
        self.assertEqual(xlsx_res.headers["content-type"], "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        wb = load_workbook(BytesIO(xlsx_res.content))
        self.assertEqual(wb.sheetnames, ["Bảng điểm", "Phân tích câu hỏi"])
        self.assertEqual(wb["Bảng điểm"].cell(row=5, column=2).value, "Nguyễn An")
        self.assertEqual(wb["Phân tích câu hỏi"].cell(row=4, column=6).value, 100.0)
        self.assertEqual(wb["Phân tích câu hỏi"].cell(row=5, column=6).value, 50.0)

        self.assertEqual(self.client.get("/api/rooms/room-closed/statistics/export/xlsx", headers=self.other_headers).status_code, 404)

    def test_export_exam_docx_with_and_without_answers(self):
        res_with = self.client.get("/api/exams/owner-exam/export/docx?include_answers=true", headers=self.headers)
        self.assertEqual(res_with.status_code, 200)
        self.assertEqual(res_with.headers["content-type"], "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
        doc_with = Document(BytesIO(res_with.content))
        text_with = "\n".join(p.text for p in doc_with.paragraphs)
        self.assertIn("Đề kiểm tra Hóa 8", text_with)
        self.assertIn("Công thức nước?", text_with)
        self.assertIn("BẢNG ĐÁP ÁN", text_with)
        self.assertEqual(len(doc_with.tables), 1)
        self.assertEqual(doc_with.tables[0].rows[1].cells[1].text, "A")
        self.assertEqual(doc_with.tables[0].rows[2].cells[1].text, "B")

        res_without = self.client.get("/api/exams/owner-exam/export/docx?include_answers=false", headers=self.headers)
        self.assertEqual(res_without.status_code, 200)
        doc_without = Document(BytesIO(res_without.content))
        self.assertEqual(len(doc_without.tables), 0)

        self.assertEqual(self.client.get("/api/exams/owner-exam/export/docx", headers=self.other_headers).status_code, 404)
