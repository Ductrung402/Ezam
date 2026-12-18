import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.exam_runtime import ExamRuntimeStore
from app.models.models import Base
from app.schemas.exam_flow import ExamStartedSchema, StoredSubmissionSchema


class ExamRuntimeDatabaseTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine)
        self.store = ExamRuntimeStore(session_factory=self.session_factory)

    def tearDown(self):
        self.engine.dispose()

    def test_runtime_data_survives_store_recreation_and_duplicate_submission(self):
        run = ExamStartedSchema(
            run_id="run-1",
            id_phong_thi="room-1",
            id_de_thi="exam-1",
            ma_code_phong_thi="AB12CD",
            ten_de_thi="Kiểm tra",
            ten_lop="6A",
            thoi_gian_lam_bai=30,
            starts_at=1000,
            ends_at=1801000,
            server_time=1000,
            cau_hoi_list=[{
                "id_cau_hoi": "question-1",
                "noi_dung": "Question?",
                "dap_an_a": "A",
                "dap_an_b": "B",
                "dap_an_c": "C",
                "dap_an_d": "D",
            }],
        )
        submission = StoredSubmissionSchema(
            submission_id="submission-1",
            run_id=run.run_id,
            id_hs="student-1",
            received_at=2000,
            received_late=False,
            reason="manual",
            answers={"question-1": "B"},
        )

        self.store.write_run(run)
        self.store.receive_submission(submission)
        recreated_store = ExamRuntimeStore(session_factory=self.session_factory)

        self.assertEqual(recreated_store.read_run("AB12CD").run_id, "run-1")
        self.assertEqual(
            recreated_store.receive_submission(submission.model_copy(update={"answers": {"question-1": "A"}})).answers,
            {"question-1": "B"},
        )
        self.assertTrue(
            recreated_store.receive_submission(submission).duplicate
        )


if __name__ == "__main__":
    unittest.main()
