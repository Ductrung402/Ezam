"""Authentication integration tests against an isolated, in-memory database."""

from datetime import datetime, timedelta, timezone
import os
import unittest
from unittest.mock import patch

# Use a test-only JWT key before importing the application.
os.environ["JWT_SECRET_KEY"] = "test-only-key-never-use-outside-tests-123456789"

from fastapi import HTTPException
from fastapi.testclient import TestClient
from jose import jwt
from sqlalchemy import create_engine, func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_auth_settings
from app.core.database import get_db
from app.core.security import create_access_token, hash_password, verify_password
from app.models.models import Base, DeThi, GiaoVien
from app.schemas.auth import ChangePasswordSchema, UpdateTeacherSchema
from app.services.auth_service import change_teacher_password, update_teacher_profile
from main import fastapi_app as app


class TeacherAuthTests(unittest.TestCase):
    def setUp(self):
        get_auth_settings.cache_clear()
        self.engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool,
        )
        # Create only the existing teacher model in the test database.
        GiaoVien.__table__.create(self.engine)
        self.session_factory = sessionmaker(bind=self.engine)

        def override_get_db():
            with self.session_factory() as db:
                yield db

        app.dependency_overrides[get_db] = override_get_db
        self.client = TestClient(app)
        self.client.__enter__()
        self.payload = {
            "email": "teacher@example.com", "mat_khau": "TeacherPass123!",
            "ho_ten": "Nguyen Van A", "truong": "THPT A", "tinh": "TP HCM",
        }

    def tearDown(self):
        self.client.__exit__(None, None, None)
        app.dependency_overrides.clear()
        self.engine.dispose()

    def register(self):
        response = self.client.post("/api/auth/register", json=self.payload)
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def login(self):
        response = self.client.post("/api/auth/login", json={
            "email": self.payload["email"], "mat_khau": self.payload["mat_khau"],
        })
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_register_login_me_and_stored_bcrypt_hash(self):
        teacher = self.register()
        self.assertEqual(set(teacher), {"id_gv", "email", "ho_ten", "truong", "tinh"})
        self.assertIsInstance(teacher["id_gv"], str)
        with self.session_factory() as db:
            stored = db.get(GiaoVien, teacher["id_gv"])
            self.assertNotEqual(stored.mat_khau, self.payload["mat_khau"])
            self.assertTrue(stored.mat_khau.startswith("$2b$"))
            self.assertTrue(verify_password(self.payload["mat_khau"], stored.mat_khau))
        token = self.login()
        self.assertEqual(set(token), {"access_token", "token_type"})
        self.assertEqual(token["token_type"], "bearer")
        settings = get_auth_settings()
        claims = jwt.decode(token["access_token"], settings.secret_key, algorithms=[settings.algorithm])
        self.assertEqual(claims["sub"], teacher["id_gv"])
        self.assertGreater(claims["exp"], claims["iat"])
        self.assertEqual(set(claims), {"sub", "exp", "iat"})
        response = self.client.get("/api/auth/me", headers={"Authorization": "Bearer " + token["access_token"]})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), teacher)
        self.assertNotIn("mat_khau", response.json())

    def test_nullable_school_and_province(self):
        del self.payload["truong"]
        del self.payload["tinh"]
        teacher = self.register()
        self.assertIsNone(teacher["truong"])
        self.assertIsNone(teacher["tinh"])

    def test_duplicate_email_normalization(self):
        self.payload["email"] = "Teacher@EXAMPLE.COM"
        teacher = self.register()
        self.assertEqual(teacher["email"], "teacher@example.com")
        self.payload["email"] = "teacher@example.com"
        self.assertEqual(self.client.post("/api/auth/register", json=self.payload).status_code, 409)
        with self.session_factory() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(GiaoVien)), 1)

    def test_invalid_payloads_do_not_query_database(self):
        invalid_payloads = [
            {**self.payload, "email": "invalid"},
            {**self.payload, "mat_khau": "short"},
            {**self.payload, "mat_khau": "x" * 73},
            {**self.payload, "mat_khau": "\u00e9" * 37},
            {**self.payload, "mat_khau": "abcdefg\x00h"},
            {**self.payload, "ho_ten": "   "},
            {**self.payload, "truong": 123},
            {**self.payload, "id_gv": "forbidden"},
            {key: value for key, value in self.payload.items() if key != "ho_ten"},
        ]
        with patch.object(Session, "execute", side_effect=AssertionError("Validation touched DB")), patch.object(Session, "_execute_internal", side_effect=AssertionError("Validation touched DB")):
            for payload in invalid_payloads:
                with self.subTest(payload=list(payload)):
                    self.assertEqual(self.client.post("/api/auth/register", json=payload).status_code, 422)
            self.assertEqual(self.client.post("/api/auth/login", json={"email": "invalid", "mat_khau": "validpass"}).status_code, 422)
            self.assertEqual(self.client.post("/api/auth/login", json={"email": "teacher@example.com"}).status_code, 422)

    def test_wrong_password_and_unknown_email(self):
        self.register()
        for email, password in [(self.payload["email"], "WrongPass123!"), ("missing@example.com", "WrongPass123!")]:
            response = self.client.post("/api/auth/login", json={"email": email, "mat_khau": password})
            self.assertEqual(response.status_code, 401)
            self.assertEqual(response.headers["www-authenticate"], "Bearer")

    def test_missing_malformed_and_wrong_auth_scheme(self):
        for headers in [{}, {"Authorization": "Bearer broken"}, {"Authorization": "Basic abc"}]:
            response = self.client.get("/api/auth/me", headers=headers)
            self.assertEqual(response.status_code, 401)
            self.assertEqual(response.headers["www-authenticate"], "Bearer")

    def test_expired_forged_missing_claims_and_unknown_teacher_tokens(self):
        teacher = self.register()
        settings = get_auth_settings()
        future = datetime.now(timezone.utc) + timedelta(minutes=5)
        tokens = [
            create_access_token({"sub": teacher["id_gv"]}, timedelta(seconds=-60)),
            create_access_token({"sub": "unknown-teacher"}),
            jwt.encode({"sub": teacher["id_gv"], "exp": future}, "wrong-signing-key-12345678901234567890", algorithm="HS256"),
            jwt.encode({"sub": teacher["id_gv"]}, settings.secret_key, algorithm="HS256"),
            jwt.encode({"exp": future}, settings.secret_key, algorithm="HS256"),
            jwt.encode({"sub": "", "exp": future}, settings.secret_key, algorithm="HS256"),
            jwt.encode({"sub": 123, "exp": future}, settings.secret_key, algorithm="HS256"),
            jwt.encode({"sub": teacher["id_gv"], "exp": future}, settings.secret_key, algorithm="HS384"),
        ]
        for index, token in enumerate(tokens):
            with self.subTest(token_case=index):
                response = self.client.get("/api/auth/me", headers={"Authorization": "Bearer " + token})
                self.assertEqual(response.status_code, 401, response.text)

    def test_commit_failure_rolls_back_insert(self):
        original_rollback = Session.rollback
        with patch.object(Session, "commit", side_effect=SQLAlchemyError("simulated commit failure")), patch.object(Session, "rollback", autospec=True, side_effect=original_rollback) as rollback:
            response = self.client.post("/api/auth/register", json=self.payload)
            self.assertEqual(response.status_code, 503)
            rollback.assert_called_once()
        with self.session_factory() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(GiaoVien)), 0)
        self.register()

    def test_unique_email_race_rolls_back(self):
        original_flush = Session.flush
        original_rollback = Session.rollback
        def flush_with_concurrent_duplicate(db, *args, **kwargs):
            if db.new:
                raise IntegrityError("INSERT", {}, Exception("UNIQUE constraint failed: giao_vien.email"))
            return original_flush(db, *args, **kwargs)
        with patch.object(Session, "flush", autospec=True, side_effect=flush_with_concurrent_duplicate), patch.object(Session, "rollback", autospec=True, side_effect=original_rollback) as rollback:
            response = self.client.post("/api/auth/register", json=self.payload)
            self.assertEqual(response.status_code, 409)
            rollback.assert_called_once()
        with self.session_factory() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(GiaoVien)), 0)

    def test_unexpected_error_after_flush_rolls_back(self):
        original_rollback = Session.rollback
        with patch("app.services.auth_service.TeacherResponseSchema.model_validate", side_effect=RuntimeError("simulated response failure")), patch.object(Session, "rollback", autospec=True, side_effect=original_rollback) as rollback:
            with self.assertRaises(RuntimeError):
                self.client.post("/api/auth/register", json=self.payload)
            rollback.assert_called_once()
        with self.session_factory() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(GiaoVien)), 0)

    def test_password_hash_helpers_reject_invalid_hash_and_long_password(self):
        self.assertFalse(verify_password("TeacherPass123!", "plain-text-or-invalid-hash"))
        with self.assertRaises(ValueError):
            hash_password("x" * 73)

    def test_health_and_openapi_response_exclude_password(self):
        self.assertEqual(self.client.get("/api/health").json(), {"status": "ok", "app": "Ezam"})
        spec = self.client.get("/openapi.json").json()
        self.assertEqual(set(spec["components"]["schemas"]["TeacherResponseSchema"]["properties"]), {"id_gv", "email", "ho_ten", "truong", "tinh"})
        self.assertEqual(spec["components"]["securitySchemes"]["HTTPBearer"]["scheme"], "bearer")

    def password_request(self, token, current=None, new="NewTeacherPass123!", **extra):
        return self.client.post("/api/auth/change-password", headers={"Authorization": "Bearer " + token}, json={
            "currentPassword": current if current is not None else self.payload["mat_khau"],
            "newPassword": new, **extra,
        })

    def profile_request(self, token, payload=None):
        return self.client.put("/api/auth/me", headers={"Authorization": "Bearer " + token} if token else {},
                               json=payload if payload is not None else {"fullName": "  Nguyễn Thị Ánh  ", "school": "  THPT Mới  ", "province": "  Đà Nẵng  "})

    def test_profile_updates_only_three_owned_fields_and_preserves_login(self):
        teacher = self.register()
        token = self.login()["access_token"]
        Base.metadata.create_all(self.engine)
        with self.session_factory() as db:
            db.add(GiaoVien(id_gv="other", email="other@example.com", mat_khau=hash_password("OtherPass123!"), ho_ten="Other"))
            db.add(DeThi(id_gv=teacher["id_gv"], ten_de_thi="Keep exam", kieu_tai_lieu="TEXT", khoi="6"))
            db.commit()
        def snapshot():
            with self.engine.connect() as connection:
                return {table.name: [dict(row) for row in connection.execute(select(table)).mappings()]
                        for table in Base.metadata.sorted_tables}
        before = snapshot()
        response = self.profile_request(token)
        expected = {"idGv": teacher["id_gv"], "email": teacher["email"], "fullName": "Nguyễn Thị Ánh", "school": "THPT Mới", "province": "Đà Nẵng"}
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), expected)
        after = snapshot()
        updated = next(row for row in after["giao_vien"] if row["id_gv"] == teacher["id_gv"])
        self.assertEqual([updated[key] for key in ["ho_ten", "truong", "tinh"]], [expected[key] for key in ["fullName", "school", "province"]])
        updated.update({key: teacher[key] for key in ["ho_ten", "truong", "tinh"]})
        self.assertEqual(before, after)
        self.assertEqual(self.client.get("/api/auth/me", headers={"Authorization": "Bearer " + token}).json(),
                         {**teacher, "ho_ten": "Nguyễn Thị Ánh", "truong": "THPT Mới", "tinh": "Đà Nẵng"})
        self.assertEqual(self.profile_request(token).json(), expected)
        self.login()
        # A second JWT can update only its own teacher, never the first one.
        other = self.profile_request(create_access_token({"sub": "other"}), {"fullName": "Other New", "school": None, "province": None})
        self.assertEqual(other.json()["idGv"], "other")
        self.assertEqual(self.client.get("/api/auth/me", headers={"Authorization": "Bearer " + token}).json()["ho_ten"], "Nguyễn Thị Ánh")

    def test_profile_optional_blanks_and_unicode_boundaries(self):
        self.register()
        token = self.login()["access_token"]
        for school, province in [(None, None), ("", ""), (" \t ", "\n "), ("é" * 255, "🙂" * 255)]:
            with self.subTest(school=school):
                response = self.profile_request(token, {"fullName": "  " + "Á" * 255 + "  ", "school": school, "province": province})
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(response.json()["fullName"], "Á" * 255)
                self.assertEqual(response.json()["school"], school.strip() or None if isinstance(school, str) else None)
                self.assertEqual(response.json()["province"], province.strip() or None if isinstance(province, str) else None)

    def test_profile_rejects_invalid_and_uneditable_fields_without_writing(self):
        teacher = self.register()
        token = self.login()["access_token"]
        valid = {"fullName": "New", "school": None, "province": None}
        invalid = [{}, [], "invalid", *[{key: value for key, value in valid.items() if key != field} for field in valid],
                   *[{**valid, "fullName": value} for value in [None, "", "  \t ", 123, "x" * 256, "a\0b"]],
                   *[{**valid, field: value} for field in ["school", "province"] for value in [123, [], "x" * 256, "a\0b"]],
                   *[{**valid, field: "other"} for field in ["id_gv", "idGv", "email", "mat_khau", "password", "full_name", "ho_ten", "truong", "tinh"]]]
        for index, payload in enumerate(invalid):
            with self.subTest(case=index):
                response = self.profile_request(token, payload)
                self.assertEqual(response.status_code, 422, response.text)
        self.assertEqual(self.client.get("/api/auth/me", headers={"Authorization": "Bearer " + token}).json(), teacher)
        self.login()

    def test_profile_requires_valid_jwt(self):
        teacher = self.register()
        settings = get_auth_settings()
        tokens = [None, "broken", create_access_token({"sub": teacher["id_gv"]}, timedelta(seconds=-60)),
                  create_access_token({"sub": "missing"}),
                  jwt.encode({"sub": teacher["id_gv"], "exp": datetime.now(timezone.utc) + timedelta(minutes=5)}, "different-secret-at-least-32-characters", algorithm=settings.algorithm)]
        for index, token in enumerate(tokens):
            with self.subTest(case=index):
                response = self.profile_request(token)
                self.assertEqual(response.status_code, 401)
                self.assertEqual(response.headers["www-authenticate"], "Bearer")

    def test_profile_db_failures_roll_back_all_fields(self):
        teacher = self.register()
        token = self.login()["access_token"]
        original_rollback = Session.rollback
        for method in ["flush", "commit"]:
            with self.subTest(method=method), patch.object(Session, method, side_effect=SQLAlchemyError("private DB detail")), patch.object(Session, "rollback", autospec=True, side_effect=original_rollback) as rollback:
                response = self.profile_request(token)
                self.assertEqual(response.status_code, 503)
                self.assertNotIn("private DB detail", response.text)
                rollback.assert_called_once()
            self.assertEqual(self.client.get("/api/auth/me", headers={"Authorization": "Bearer " + token}).json(), teacher)
        with patch.object(Session, "commit", side_effect=RuntimeError("simulated failure")), patch.object(Session, "rollback", autospec=True, side_effect=original_rollback) as rollback:
            with self.assertRaises(RuntimeError):
                self.profile_request(token)
            rollback.assert_called_once()
        self.assertEqual(self.client.get("/api/auth/me", headers={"Authorization": "Bearer " + token}).json(), teacher)

    def test_profile_stale_session_cannot_overwrite_concurrent_password_change(self):
        teacher = self.register()
        with self.session_factory() as first, self.session_factory() as second:
            stale = first.get(GiaoVien, teacher["id_gv"])
            current = second.get(GiaoVien, teacher["id_gv"])
            change_teacher_password(second, current, ChangePasswordSchema(currentPassword=self.payload["mat_khau"], newPassword="WinningPass123!"))
            update_teacher_profile(first, stale, UpdateTeacherSchema(fullName="New Name", school=None, province=None))
        with self.session_factory() as db:
            stored = db.get(GiaoVien, teacher["id_gv"])
            self.assertTrue(verify_password("WinningPass123!", stored.mat_khau))
            self.assertEqual(stored.ho_ten, "New Name")

    def test_change_password_updates_only_own_hash_and_old_jwt_expires_normally(self):
        teacher = self.register()
        token = self.login()["access_token"]
        Base.metadata.create_all(self.engine)
        with self.session_factory() as db:
            db.add(GiaoVien(id_gv="other", email="other@example.com", mat_khau=hash_password("OtherPass123!"), ho_ten="Other"))
            db.add(DeThi(id_gv=teacher["id_gv"], ten_de_thi="Keep exam", kieu_tai_lieu="TEXT", khoi="6"))
            db.commit()
        def snapshot():
            with self.engine.connect() as connection:
                return {table.name: [dict(row) for row in connection.execute(select(table)).mappings()]
                        for table in Base.metadata.sorted_tables}
        before = snapshot()
        new_password = "  Mật khẩu mới!  "
        response = self.password_request(token, new=new_password)
        self.assertEqual(response.status_code, 204, response.text)
        self.assertEqual(response.content, b"")
        after = snapshot()
        old_hash = before["giao_vien"][0]["mat_khau"]
        new_row = next(row for row in after["giao_vien"] if row["id_gv"] == teacher["id_gv"])
        self.assertNotEqual(old_hash, new_row["mat_khau"])
        self.assertTrue(verify_password(new_password, new_row["mat_khau"]))
        new_row["mat_khau"] = old_hash
        self.assertEqual(before, after)
        self.assertEqual(self.client.post("/api/auth/login", json={"email": self.payload["email"], "mat_khau": self.payload["mat_khau"]}).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/login", json={"email": self.payload["email"], "mat_khau": new_password}).status_code, 200)
        # Option A deliberately does not revoke tokens on other devices.
        self.assertEqual(self.client.get("/api/auth/me", headers={"Authorization": "Bearer " + token}).json(), teacher)

    def test_change_wrong_current_and_same_password_are_400_and_preserve_session(self):
        teacher = self.register()
        token = self.login()["access_token"]
        for current, new in [("WrongPass123!", "NewTeacherPass123!"), (self.payload["mat_khau"], self.payload["mat_khau"])]:
            with self.subTest(case="same" if current == new else "wrong"):
                response = self.password_request(token, current=current, new=new)
                self.assertEqual(response.status_code, 400)
                self.assertNotIn(current, response.text)
                self.assertNotIn(new, response.text)
                self.assertEqual(self.client.get("/api/auth/me", headers={"Authorization": "Bearer " + token}).json(), teacher)
        self.login()

    def test_change_validation_never_echoes_secrets_and_forbids_owner_fields(self):
        self.register()
        token = self.login()["access_token"]
        valid = {"currentPassword": self.payload["mat_khau"], "newPassword": "NewTeacherPass123!"}
        invalid = [
            {}, {"currentPassword": valid["currentPassword"]},
            *[{**valid, field: value} for field in valid for value in ["", "short", "x" * 73, "é" * 37, "abcdefgh\0", 123, None]],
            *[{**valid, field: "other"} for field in ["id_gv", "idGv", "email", "confirmPassword", "current_password", "new_password"]],
            [], "request-secret-do-not-echo",
        ]
        for index, payload in enumerate(invalid):
            with self.subTest(case=index):
                response = self.client.post("/api/auth/change-password", json=payload, headers={"Authorization": "Bearer " + token})
                self.assertEqual(response.status_code, 422)
                self.assertEqual(response.json(), {"detail": "Thông tin đổi mật khẩu chưa hợp lệ."})
        response = self.client.post("/api/auth/change-password", content='{"newPassword":"json-secret",', headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
        self.assertEqual(response.status_code, 422)
        self.assertNotIn("json-secret", response.text)
        self.assertNotIn("TeacherPass", repr(ChangePasswordSchema(**valid)))
        self.login()

    def test_change_requires_valid_jwt_including_expired_and_forged_tokens(self):
        teacher = self.register()
        settings = get_auth_settings()
        tokens = [None, "broken", create_access_token({"sub": teacher["id_gv"]}, timedelta(seconds=-60)),
                  create_access_token({"sub": "missing"}),
                  jwt.encode({"sub": teacher["id_gv"], "exp": datetime.now(timezone.utc) + timedelta(minutes=5)}, "different-secret-at-least-32-characters", algorithm=settings.algorithm)]
        for index, token in enumerate(tokens):
            with self.subTest(case=index):
                response = self.client.post("/api/auth/change-password", headers={"Authorization": "Bearer " + token} if token else {},
                                            json={"currentPassword": self.payload["mat_khau"], "newPassword": "NewTeacherPass123!"})
                self.assertEqual(response.status_code, 401)
                self.assertEqual(response.headers["www-authenticate"], "Bearer")
        self.login()

    def test_change_accepts_utf8_boundary_and_does_not_trim(self):
        self.register()
        token = self.login()["access_token"]
        current = self.payload["mat_khau"]
        for index, password in enumerate(["12345678", "x" * 72, "é" * 36, "🙂" * 18, "  spaced password  "]):
            with self.subTest(case=index):
                self.assertEqual(self.password_request(token, current=current, new=password).status_code, 204)
                self.assertEqual(self.client.post("/api/auth/login", json={"email": self.payload["email"], "mat_khau": password}).status_code, 200)
                current = password

    def test_change_commit_failure_rolls_back_password(self):
        self.register()
        token = self.login()["access_token"]
        original_rollback = Session.rollback
        with patch.object(Session, "commit", side_effect=SQLAlchemyError("private DB detail")), patch.object(Session, "rollback", autospec=True, side_effect=original_rollback) as rollback:
            response = self.password_request(token)
            self.assertEqual(response.status_code, 503)
            self.assertNotIn("private DB detail", response.text)
            rollback.assert_called_once()
        self.login()
        self.assertEqual(self.client.post("/api/auth/login", json={"email": self.payload["email"], "mat_khau": "NewTeacherPass123!"}).status_code, 401)

    def test_change_write_failure_rolls_back_without_echoing_hash(self):
        self.register()
        token = self.login()["access_token"]
        original_rollback = Session.rollback
        with patch.object(Session, "execute", side_effect=SQLAlchemyError("private hash detail")), patch.object(Session, "rollback", autospec=True, side_effect=original_rollback) as rollback:
            response = self.password_request(token)
            self.assertEqual(response.status_code, 503)
            self.assertNotIn("private hash detail", response.text)
            rollback.assert_called_once()
        self.login()

    def test_change_concurrent_stale_hash_cannot_overwrite_the_winner(self):
        teacher = self.register()
        with self.session_factory() as first, self.session_factory() as second:
            stale_teacher = first.get(GiaoVien, teacher["id_gv"])
            current_teacher = second.get(GiaoVien, teacher["id_gv"])
            change_teacher_password(second, current_teacher, ChangePasswordSchema(currentPassword=self.payload["mat_khau"], newPassword="WinningPass123!"))
            with self.assertRaises(HTTPException) as caught:
                change_teacher_password(first, stale_teacher, ChangePasswordSchema(currentPassword=self.payload["mat_khau"], newPassword="LosingPass123!"))
            self.assertEqual(caught.exception.status_code, 409)
        with self.session_factory() as db:
            self.assertTrue(verify_password("WinningPass123!", db.get(GiaoVien, teacher["id_gv"]).mat_khau))
            self.assertFalse(verify_password("LosingPass123!", db.get(GiaoVien, teacher["id_gv"]).mat_khau))

    def test_change_unexpected_failure_also_rolls_back(self):
        self.register()
        token = self.login()["access_token"]
        original_rollback = Session.rollback
        with patch.object(Session, "commit", side_effect=RuntimeError("simulated failure")), patch.object(Session, "rollback", autospec=True, side_effect=original_rollback) as rollback:
            with self.assertRaises(RuntimeError):
                self.password_request(token)
            rollback.assert_called_once()
        self.login()


if __name__ == "__main__":
    unittest.main()
