"""Isolated database and authenticated teachers for teaching material API tests."""

import os

os.environ["JWT_SECRET_KEY"] = "test-only-key-never-use-outside-tests-123456789"

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_auth_settings
from app.core.database import get_db
from app.core.security import create_access_token
from app.models.models import Base, GiaoVien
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
        self.client = TestClient(fastapi_app)
        self.client.__enter__()
        self.headers = {"Authorization": "Bearer " + create_access_token({"sub": "owner"})}
        self.other_headers = {"Authorization": "Bearer " + create_access_token({"sub": "other"})}

    def tearDown(self):
        self.client.__exit__(None, None, None)
        fastapi_app.dependency_overrides.clear()
        self.engine.dispose()
