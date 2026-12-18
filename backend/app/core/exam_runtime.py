"""Persistent exam runtime data and a filesystem store for isolated tests."""

import hashlib
import os
from pathlib import Path
import tempfile
import threading

from sqlalchemy.exc import IntegrityError

from app.core.database import SessionLocal
from app.models.models import ExamRuntimeData
from app.schemas.exam_flow import ExamStartedSchema, StoredSubmissionSchema
from app.schemas.room import RoomSettingsSchema
from app.schemas.socket import RoomViolationsSchema, StudentRecoveryStateSchema, StudentViolationStateSchema
from app.schemas.submission import StoredGradeSchema


class ExamRuntimeStore:
    def __init__(self, directory=None, session_factory=None):
        if (directory is None) == (session_factory is None):
            raise ValueError("Provide exactly one of directory or session_factory.")
        self.directory = Path(directory) if directory is not None else None
        self.session_factory = session_factory
        self.lock = threading.RLock()

    def _read(self, key, path, schema):
        if self.session_factory is not None:
            with self.session_factory() as session:
                record = session.get(ExamRuntimeData, key)
                return schema.model_validate_json(record.payload_json) if record else None
        if path.exists():
            return schema.model_validate_json(path.read_text(encoding="utf-8"))
        return None

    def _write(self, key, path, model):
        payload = model.model_dump_json(by_alias=True)
        if self.session_factory is not None:
            try:
                with self.session_factory() as session:
                    record = session.get(ExamRuntimeData, key)
                    if record is None:
                        session.add(ExamRuntimeData(runtime_key=key, payload_json=payload))
                    else:
                        record.payload_json = payload
                    session.commit()
                return
            except IntegrityError:
                with self.session_factory() as session:
                    record = session.get(ExamRuntimeData, key)
                    if record is None:
                        raise
                    record.payload_json = payload
                    session.commit()
                return

        self.directory.mkdir(parents=True, exist_ok=True)
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=self.directory, delete=False) as stream:
                temporary = Path(stream.name)
                stream.write(payload)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, path)
        finally:
            if temporary and temporary.exists():
                temporary.unlink()

    def read_run(self, code):
        with self.lock:
            return self._read(f"run:{code}", self._path(f"run-{code}.json"), ExamStartedSchema)

    def write_run(self, run):
        with self.lock:
            self._write(f"run:{run.ma_code_phong_thi}", self._path(f"run-{run.ma_code_phong_thi}.json"), run)

    def _path(self, filename):
        return self.directory / filename if self.directory is not None else Path(filename)

    def _submission_path(self, run_id, student_id):
        digest = hashlib.sha256(f"{run_id}:{student_id}".encode()).hexdigest()
        return self._path(f"submission-{digest}.json")

    @staticmethod
    def _submission_key(run_id, student_id):
        digest = hashlib.sha256(f"{run_id}:{student_id}".encode()).hexdigest()
        return f"submission:{digest}"

    def read_submission(self, run_id, student_id):
        with self.lock:
            return self._read(
                self._submission_key(run_id, student_id),
                self._submission_path(run_id, student_id),
                StoredSubmissionSchema,
            )

    def receive_submission(self, submission):
        with self.lock:
            key = self._submission_key(submission.run_id, submission.id_hs)
            path = self._submission_path(submission.run_id, submission.id_hs)
            existing = self._read(key, path, StoredSubmissionSchema)
            if existing is not None:
                return existing.model_copy(update={"duplicate": True})
            if self.session_factory is not None:
                try:
                    with self.session_factory() as session:
                        session.add(ExamRuntimeData(
                            runtime_key=key,
                            payload_json=submission.model_dump_json(by_alias=True),
                        ))
                        session.commit()
                except IntegrityError:
                    existing = self._read(key, path, StoredSubmissionSchema)
                    if existing is None:
                        raise
                    return existing.model_copy(update={"duplicate": True})
                return submission
            self._write(key, path, submission)
            return submission

    def _recovery_path(self, room_id, student_id):
        digest = hashlib.sha256(f"{room_id}:{student_id}".encode()).hexdigest()
        return self._path(f"recovery-{digest}.json")

    @staticmethod
    def _recovery_key(room_id, student_id):
        digest = hashlib.sha256(f"{room_id}:{student_id}".encode()).hexdigest()
        return f"recovery:{digest}"

    def read_recovery(self, room_id, student_id):
        with self.lock:
            return self._read(
                self._recovery_key(room_id, student_id),
                self._recovery_path(room_id, student_id),
                StudentRecoveryStateSchema,
            )

    def write_recovery(self, state):
        with self.lock:
            self._write(
                self._recovery_key(state.id_phong_thi, state.id_hs),
                self._recovery_path(state.id_phong_thi, state.id_hs),
                state,
            )

    def _grade_path(self, room_id, student_id):
        digest = hashlib.sha256(f"{room_id}:{student_id}".encode()).hexdigest()
        return self._path(f"grade-{digest}.json")

    @staticmethod
    def _grade_key(room_id, student_id):
        digest = hashlib.sha256(f"{room_id}:{student_id}".encode()).hexdigest()
        return f"grade:{digest}"

    def read_grade(self, room_id, student_id):
        with self.lock:
            return self._read(
                self._grade_key(room_id, student_id),
                self._grade_path(room_id, student_id),
                StoredGradeSchema,
            )

    def write_grade(self, grade):
        with self.lock:
            self._write(
                self._grade_key(grade.id_phong_thi, grade.result.id_hs),
                self._grade_path(grade.id_phong_thi, grade.result.id_hs),
                grade,
            )

    def _settings_path(self, room_id):
        digest = hashlib.sha256(str(room_id).encode()).hexdigest()
        return self._path(f"settings-{digest}.json")

    @staticmethod
    def _settings_key(room_id):
        digest = hashlib.sha256(str(room_id).encode()).hexdigest()
        return f"settings:{digest}"

    def read_room_settings(self, room_id):
        with self.lock:
            stored = self._read(
                self._settings_key(room_id),
                self._settings_path(room_id),
                RoomSettingsSchema,
            )
            return stored if stored is not None else RoomSettingsSchema()

    def write_room_settings(self, room_id, settings):
        with self.lock:
            self._write(
                self._settings_key(room_id),
                self._settings_path(room_id),
                settings,
            )

    def _violations_path(self, room_id):
        digest = hashlib.sha256(str(room_id).encode()).hexdigest()
        return self._path(f"violations-{digest}.json")

    @staticmethod
    def _violations_key(room_id):
        digest = hashlib.sha256(str(room_id).encode()).hexdigest()
        return f"violations:{digest}"

    def read_room_violations(self, room_id, code):
        with self.lock:
            stored = self._read(
                self._violations_key(room_id),
                self._violations_path(room_id),
                RoomViolationsSchema,
            )
            return stored if stored is not None else RoomViolationsSchema(ma_code_phong_thi=code)

    def record_violation(self, room_id, code, student_id, student_name, kind, timestamp):
        with self.lock:
            current = self.read_room_violations(room_id, code)
            by_student = {item.id_hs: item for item in current.vi_pham_list}
            prev = by_student.get(student_id)
            updated = StudentViolationStateSchema(
                id_hs=student_id,
                ho_va_ten=student_name,
                ma_code_phong_thi=code,
                so_lan_vi_pham=(prev.so_lan_vi_pham if prev else 0) + 1,
                loai_vi_pham_gan_nhat=kind,
                lan_cuoi_luc=timestamp,
            )
            by_student[student_id] = updated
            self._write(
                self._violations_key(room_id),
                self._violations_path(room_id),
                RoomViolationsSchema(ma_code_phong_thi=code, vi_pham_list=list(by_student.values())),
            )
            return updated


runtime_store = ExamRuntimeStore(session_factory=SessionLocal)
