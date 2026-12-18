"""Isolated database and authenticated teachers for teaching material API tests."""

import os
import tempfile
from unittest.mock import patch

os.environ["JWT_SECRET_KEY"] = "test-only-key-never-use-outside-tests-123456789"

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_auth_settings
from app.core.database import get_db
from app.core.exam_runtime import ExamRuntimeStore
from app.core.security import create_access_token
from app.models.models import Base, GiaoVien
from app.services import exam_flow_service
from main import fastapi_app


class MaterialApiFixtures:
    def setUp(self):
        get_auth_settings.cache_clear()
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)

        @event.listens_for(self.engine, "connect")
        def foreign_keys(connection, record):
            connection.execute("PRAGMA foreign_keys=ON")

        Base.metadata.create_all(self.engine)
        self.factory = sessionmaker(bind=self.engine)
        with self.factory() as db:
            db.add_all([GiaoVien(id_gv=name, email=name + "@example.com", mat_khau="test-only-hash", ho_ten=name) for name in ["owner", "other"]])
            db.commit()

        def override_db():
            with self.factory() as db:
                yield db

        fastapi_app.dependency_overrides[get_db] = override_db
        self.runtime_directory = tempfile.TemporaryDirectory(prefix="material-test-runtime-")
        self.runtime_patch = patch.object(
            exam_flow_service,
            "runtime_store",
            ExamRuntimeStore(self.runtime_directory.name),
        )
        self.runtime_patch.start()
        self.client = TestClient(fastapi_app)
        self.client.__enter__()
        self.headers = {"Authorization": "Bearer " + create_access_token({"sub": "owner"})}
        self.other_headers = {"Authorization": "Bearer " + create_access_token({"sub": "other"})}

    def tearDown(self):
        self.client.__exit__(None, None, None)
        self.runtime_patch.stop()
        self.runtime_directory.cleanup()
        fastapi_app.dependency_overrides.clear()
        self.engine.dispose()
