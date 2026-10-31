"""Lesson plans: real ORM writes, teacher isolation and offline AI failures."""

import asyncio
import json
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from google.genai import types
import httpx
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from material_fixtures import MaterialApiFixtures
from app.models.models import GiaoAn
from app.services import gemini_service, lesson_plan_service

CONTENT = """# I. MỤC TIÊU
- Kiến thức về nước
# II. THIẾT BỊ DẠY HỌC VÀ HỌC LIỆU
Sách giáo khoa
# III. TIẾN TRÌNH DẠY HỌC
## Hoạt động 1: Khởi động
## Hoạt động 2: Hình thành kiến thức
## Hoạt động 3: Luyện tập
## Hoạt động 4: Vận dụng
"""
PAYLOAD = {"tieuDe": "Bài học về nước", "khoiLop": "6", "noiDungMarkdown": CONTENT}
SOURCE = {"rawText": "Nước có công thức H2O. Đây là tài liệu học tập.", "tieuDe": "Nước", "khoiLop": "6"}


class LessonPlanTests(MaterialApiFixtures, unittest.TestCase):
    def create(self, headers=None):
        response = self.client.post("/api/materials/lesson-plans", json=PAYLOAD, headers=headers or self.headers)
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def test_generate_lesson_plan_structure(self):
        with patch.object(gemini_service, "generate_material_content", AsyncMock(return_value=CONTENT)) as ai, patch.object(Session, "commit", side_effect=AssertionError("Preview must not commit")):
            response = self.client.post("/api/materials/generate-lesson-plan", json=SOURCE, headers=self.headers)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {"noiDungMarkdown": CONTENT})
        self.assertEqual(json.loads(ai.call_args.args[0])["source_text"], SOURCE["rawText"])
        self.assertIn("source_text", ai.call_args.args[1])
        with self.factory() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(GiaoAn)), 0)

    def test_generate_lesson_plan_timeout_handling(self):
        with patch.object(gemini_service, "generate_material_content", AsyncMock(side_effect=gemini_service.GeminiTimeoutError("AI xử lý quá 30 giây."))):
            response = self.client.post("/api/materials/generate-lesson-plan", json=SOURCE, headers=self.headers)
        self.assertEqual(response.status_code, 503)
        self.assertIn("30", response.json()["detail"])

    def test_create_and_get_lesson_plan(self):
        created = self.create()
        self.assertEqual(created["idGv"], "owner")
        response = self.client.get("/api/materials/lesson-plans/" + created["idGiaoAn"], headers=self.headers)
        self.assertEqual(response.json(), created)
        with self.factory() as db:
            self.assertEqual(db.get(GiaoAn, created["idGiaoAn"]).noi_dung_markdown, CONTENT.strip())

    def test_list_lesson_plans_multi_tenant_isolation(self):
        created = self.create()
        self.create(self.other_headers)
        response = self.client.get("/api/materials/lesson-plans", headers=self.headers)
        self.assertEqual(response.json(), [created])

    def test_update_lesson_plan_forbidden_for_other_teacher(self):
        created = self.create()
        response = self.client.put("/api/materials/lesson-plans/" + created["idGiaoAn"], json={**PAYLOAD, "tieuDe": "Stolen"}, headers=self.other_headers)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.client.get("/api/materials/lesson-plans/" + created["idGiaoAn"], headers=self.headers).json(), created)

    def test_delete_lesson_plan_forbidden_for_other_teacher(self):
        created = self.create()
        response = self.client.delete("/api/materials/lesson-plans/" + created["idGiaoAn"], headers=self.other_headers)
        self.assertEqual(response.status_code, 403)
        with self.factory() as db:
            self.assertIsNotNone(db.get(GiaoAn, created["idGiaoAn"]))

    def test_generate_with_empty_text(self):
        with patch.object(gemini_service, "generate_material_content", AsyncMock()) as ai:
            for value in ["", "  ", None, 42]:
                with self.subTest(value=value):
                    self.assertEqual(self.client.post("/api/materials/generate-lesson-plan", json={"rawText": value}, headers=self.headers).status_code, 422)
            ai.assert_not_called()

    def test_get_forbidden_and_owner_update_delete(self):
        created = self.create()
        url = "/api/materials/lesson-plans/" + created["idGiaoAn"]
        self.assertEqual(self.client.get(url, headers=self.other_headers).status_code, 403)
        updated = self.client.put(url, headers=self.headers, json={**PAYLOAD, "tieuDe": "Đã sửa"})
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["tieuDe"], "Đã sửa")
        self.assertEqual(self.client.delete(url, headers=self.headers).status_code, 204)
        self.assertEqual(self.client.get(url, headers=self.headers).status_code, 404)

    def test_invalid_saved_payloads_and_owner_spoofing(self):
        for payload in [{}, {**PAYLOAD, "tieuDe": " "}, {**PAYLOAD, "noiDungMarkdown": " "}, {**PAYLOAD, "idGv": "other"}, {**PAYLOAD, "idDeThi": "exam"}]:
            with self.subTest(payload=payload):
                self.assertEqual(self.client.post("/api/materials/lesson-plans", headers=self.headers, json=payload).status_code, 422)

    def test_every_endpoint_requires_authentication(self):
        for method, path, payload in [("post", "/generate-lesson-plan", SOURCE), ("post", "/lesson-plans", PAYLOAD), ("get", "/lesson-plans", None), ("get", "/lesson-plans/missing", None), ("put", "/lesson-plans/missing", PAYLOAD), ("delete", "/lesson-plans/missing", None)]:
            with self.subTest(method=method, path=path):
                self.assertEqual(self.client.request(method, "/api/materials" + path, json=payload).status_code, 401)

    def test_database_write_failure_rolls_back(self):
        original_rollback = Session.rollback
        with patch.object(Session, "commit", side_effect=SQLAlchemyError("private database detail")), patch.object(Session, "rollback", autospec=True, side_effect=original_rollback) as rollback:
            response = self.client.post("/api/materials/lesson-plans", json=PAYLOAD, headers=self.headers)
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("private", response.text)
        self.assertTrue(rollback.called)
        with self.factory() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(GiaoAn)), 0)

    def test_invalid_ai_structure_and_provider_failure(self):
        for output in ["", "# I. MỤC TIÊU", CONTENT.replace("Hoạt động 4", "Missing activity")]:
            with self.subTest(output=output), patch.object(gemini_service, "generate_material_content", AsyncMock(return_value=output)):
                self.assertEqual(self.client.post("/api/materials/generate-lesson-plan", json=SOURCE, headers=self.headers).status_code, 400)
        with patch.object(gemini_service, "generate_material_content", AsyncMock(side_effect=gemini_service.GeminiServiceError("private provider detail"))):
            response = self.client.post("/api/materials/generate-lesson-plan", json=SOURCE, headers=self.headers)
            self.assertEqual(response.status_code, 503)
            self.assertNotIn("private", response.text)

    def test_sdk_configuration_cancellation_and_transport_errors(self):
        ai = MagicMock()
        ai.__aenter__ = AsyncMock(return_value=ai)
        ai.__aexit__ = AsyncMock(return_value=False)
        response = SimpleNamespace(candidates=[SimpleNamespace(finish_reason=types.FinishReason.STOP)], text=CONTENT)
        ai.models.generate_content = AsyncMock(return_value=response)
        client = MagicMock(aio=ai)
        with patch.object(gemini_service, "_get_gemini_settings", return_value=("offline-key", "offline-model")), patch.object(gemini_service.genai, "Client", return_value=client) as constructor:
            self.assertEqual(asyncio.run(lesson_plan_service.generate_lesson_plan_ai(SOURCE["rawText"], None, None)), CONTENT.strip())
            self.assertEqual(constructor.call_args.kwargs["http_options"].timeout, 30000)
            self.assertEqual(constructor.call_args.kwargs["http_options"].retry_options.attempts, 1)
            for failure in [httpx.ReadTimeout("private"), httpx.ConnectError("private")]:
                ai.models.generate_content.side_effect = failure
                with self.subTest(failure=type(failure).__name__), self.assertRaises(gemini_service.GeminiServiceError) as error:
                    asyncio.run(lesson_plan_service.generate_lesson_plan_ai(SOURCE["rawText"], None, None))
                self.assertNotIn("private", str(error.exception))
            cancelled = []
            async def slow(**kwargs):
                try:
                    await asyncio.sleep(1)
                finally:
                    cancelled.append(True)
            ai.models.generate_content.side_effect = slow
            with patch.object(gemini_service, "MATERIAL_TIMEOUT_SECONDS", 0.01), self.assertRaises(gemini_service.GeminiTimeoutError):
                asyncio.run(lesson_plan_service.generate_lesson_plan_ai(SOURCE["rawText"], None, None))
            self.assertEqual(cancelled, [True])
            self.assertEqual(client.close.call_count, 4)


if __name__ == "__main__":
    unittest.main()
