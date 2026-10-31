"""Structured slide generation and persistence never trust client/AI JSON."""

import json
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from google.genai import types
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from material_fixtures import MaterialApiFixtures
from app.models.models import SlideBaiGiang
from app.schemas.slide import SlideDeckSchema
from app.services import gemini_service

SOURCE = {"rawText": "Nước có công thức H2O. Tài liệu cho bài giảng.", "numSlides": 2}


def make_deck(count=2):
    return {"title": "Bài giảng về nước", "slides": [{
        "slideNumber": number, "title": f"Nội dung {number}", "layoutType": "TITLE_CONTENT",
        "bulletPoints": ["Nước là H2O", "Nước có ba trạng thái", "Nước cần cho sự sống"],
        "speakerNotes": f"Lời giảng trang {number}", "visualSuggestion": "Sơ đồ vòng tuần hoàn nước",
    } for number in range(1, count + 1)]}


def saved_payload(deck=None):
    deck = make_deck() if deck is None else deck
    return {"tieuDe": deck["title"], "cauTrucJson": json.dumps(deck, ensure_ascii=False)}


class SlideDeckTests(MaterialApiFixtures, unittest.TestCase):
    def test_grade_round_trip_clear_and_legacy_put(self):
        for grade in ["1", "6", "12", None, " 6 "]:
            with self.subTest(grade=grade):
                response = self.client.post("/api/materials/slides", headers=self.headers, json={**saved_payload(), "khoiLop": grade})
                self.assertEqual(response.status_code, 201, response.text)
                created = response.json()
                expected = grade.strip() if grade else None
                self.assertEqual(created["khoiLop"], expected)
                url = "/api/materials/slides/" + created["idSlide"]
                self.assertEqual(self.client.get(url, headers=self.headers).json(), created)
                self.assertIn(created, self.client.get("/api/materials/slides", headers=self.headers).json())
                legacy = self.client.put(url, headers=self.headers, json=saved_payload(make_deck(3)))
                self.assertEqual(legacy.json()["khoiLop"], expected)
                cleared = self.client.put(url, headers=self.headers, json={**saved_payload(), "khoiLop": None})
                self.assertIsNone(cleared.json()["khoiLop"])
                changed = self.client.put(url, headers=self.headers, json={**saved_payload(), "khoiLop": "12"})
                self.assertEqual(changed.json()["khoiLop"], "12")
                self.assertNotIn("khoiLop", json.loads(changed.json()["cauTrucJson"]))
        self.assertIsNone(self.create()["khoiLop"])

    def test_invalid_grade_rejected_before_ai_or_persistence(self):
        created = self.create()
        with patch.object(gemini_service, "generate_material_content", AsyncMock()) as ai:
            for grade in ["0", "13", "06", "", "   ", 6, True, False]:
                for method, path, payload in [("post", "/generate-slides", SOURCE), ("post", "/slides", saved_payload()), ("put", "/slides/" + created["idSlide"], saved_payload())]:
                    with self.subTest(grade=grade, method=method, path=path):
                        response = self.client.request(method, "/api/materials" + path, headers=self.headers, json={**payload, "khoiLop": grade})
                        self.assertEqual(response.status_code, 422, response.text)
            ai.assert_not_called()
        self.assertEqual(self.client.get("/api/materials/slides", headers=self.headers).json(), [created])

    def test_generation_grade_is_context_not_deck_metadata(self):
        for extra in [{}, {"khoiLop": None}, {"khoiLop": "1"}, {"khoiLop": " 6 "}, {"khoiLop": "12"}]:
            with self.subTest(extra=extra), patch.object(gemini_service, "generate_material_content", AsyncMock(return_value=json.dumps(make_deck()))) as ai:
                response = self.client.post("/api/materials/generate-slides", headers=self.headers, json={**SOURCE, **extra})
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(response.json(), make_deck())
                expected = extra["khoiLop"].strip() if extra.get("khoiLop") else None
                self.assertEqual(json.loads(ai.call_args.args[0])["khoi_lop"], expected)
        deck = {**make_deck(), "khoiLop": "6"}
        self.assertEqual(self.client.post("/api/materials/slides", headers=self.headers, json=saved_payload(deck)).status_code, 422)
        self.assertEqual(self.client.post("/api/materials/export/pptx", headers=self.headers, json=deck).status_code, 422)

    def create(self, headers=None):
        response = self.client.post("/api/materials/slides", headers=headers or self.headers, json=saved_payload())
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def test_generate_slides_valid_json_schema(self):
        with patch.object(gemini_service, "generate_material_content", AsyncMock(return_value=json.dumps(make_deck()))) as ai, patch.object(Session, "commit", side_effect=AssertionError("Preview must not commit")):
            response = self.client.post("/api/materials/generate-slides", headers=self.headers, json=SOURCE)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), make_deck())
        self.assertEqual(ai.call_args.args[2], SlideDeckSchema.model_json_schema())
        self.assertEqual(json.loads(ai.call_args.args[0])["num_slides"], 2)
        with self.factory() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(SlideBaiGiang)), 0)

    def test_generate_slides_invalid_gemini_output(self):
        missing = make_deck()
        del missing["slides"][0]["bulletPoints"]
        layout = make_deck()
        layout["slides"][0]["layoutType"] = "UNKNOWN"
        bullets = make_deck()
        bullets["slides"][0]["bulletPoints"] = ["one"]
        for output in ["not-json", "{}", json.dumps(missing), json.dumps(layout), json.dumps(bullets), json.dumps(make_deck(1))]:
            with self.subTest(output=output), patch.object(gemini_service, "generate_material_content", AsyncMock(return_value=output)):
                self.assertEqual(self.client.post("/api/materials/generate-slides", headers=self.headers, json=SOURCE).status_code, 400)
        with patch.object(gemini_service, "generate_material_content", AsyncMock(side_effect=gemini_service.GeminiTimeoutError("AI xử lý quá 30 giây."))):
            self.assertEqual(self.client.post("/api/materials/generate-slides", headers=self.headers, json=SOURCE).status_code, 503)

    def test_save_and_get_slide_deck(self):
        created = self.create()
        self.assertEqual(created["idGv"], "owner")
        self.assertEqual(created["tongSoSlide"], 2)
        response = self.client.get("/api/materials/slides/" + created["idSlide"], headers=self.headers)
        self.assertEqual(response.json(), created)
        with self.factory() as db:
            stored = db.get(SlideBaiGiang, created["idSlide"])
            self.assertEqual(SlideDeckSchema.model_validate_json(stored.cau_truc_json).model_dump(by_alias=True), make_deck())

    def test_slide_deck_teacher_isolation(self):
        created = self.create()
        other = self.create(self.other_headers)
        url = "/api/materials/slides/" + created["idSlide"]
        self.assertEqual(self.client.get(url, headers=self.other_headers).status_code, 403)
        self.assertEqual(self.client.put(url, headers=self.other_headers, json={**saved_payload(), "khoiLop": "12"}).status_code, 403)
        self.assertEqual(self.client.get(url, headers=self.headers).json(), created)
        self.assertEqual(self.client.get("/api/materials/slides", headers=self.headers).json(), [created])
        self.assertEqual(self.client.get("/api/materials/slides", headers=self.other_headers).json(), [other])

    def test_generate_slides_invalid_num_slides(self):
        with patch.object(gemini_service, "generate_material_content", AsyncMock()) as ai:
            for count in [-2, 0, 31, 50, 1.5, "10", True]:
                with self.subTest(count=count):
                    self.assertEqual(self.client.post("/api/materials/generate-slides", headers=self.headers, json={**SOURCE, "numSlides": count}).status_code, 422)
            for source in ["", " " * 30, "a" * 19]:
                with self.subTest(source=source):
                    self.assertEqual(self.client.post("/api/materials/generate-slides", headers=self.headers, json={**SOURCE, "rawText": source}).status_code, 422)
            ai.assert_not_called()
        for count in [1, 30, 10]:
            payload = {**SOURCE, "numSlides": count}
            if count == 10:
                payload.pop("numSlides")
            with self.subTest(valid=count), patch.object(gemini_service, "generate_material_content", AsyncMock(return_value=json.dumps(make_deck(count)))):
                response = self.client.post("/api/materials/generate-slides", headers=self.headers, json=payload)
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(len(response.json()["slides"]), count)

    def test_delete_slide_deck_owner_only(self):
        created = self.create()
        url = "/api/materials/slides/" + created["idSlide"]
        self.assertEqual(self.client.delete(url, headers=self.other_headers).status_code, 403)
        self.assertEqual(self.client.get(url, headers=self.headers).status_code, 200)
        self.assertEqual(self.client.delete(url, headers=self.headers).status_code, 204)
        self.assertEqual(self.client.get(url, headers=self.headers).status_code, 404)

    def test_save_and_update_invalid_slide_json(self):
        created = self.create()
        invalid = ["not-json", "{}", '{"title": "Empty", "slides": []}']
        for edit in [lambda deck: deck["slides"][0].pop("bulletPoints"), lambda deck: deck["slides"][1].update(slideNumber=1), lambda deck: deck["slides"][0].update(bulletPoints=["one", " ", "three"]), lambda deck: deck["slides"][0].update(title=" "), lambda deck: deck["slides"][0].update(layoutType="BAD"), lambda deck: deck.update(extra="forbidden")]:
            deck = make_deck()
            edit(deck)
            invalid.append(json.dumps(deck))
        url = "/api/materials/slides/" + created["idSlide"]
        for content in invalid:
            for method, path in [("post", "/api/materials/slides"), ("put", url)]:
                with self.subTest(method=method, content=content):
                    self.assertEqual(self.client.request(method, path, headers=self.headers, json={"tieuDe": "Invalid", "cauTrucJson": content}).status_code, 422)
        self.assertEqual(self.client.get(url, headers=self.headers).json(), created)
        with self.factory() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(SlideBaiGiang)), 1)

    def test_slide_count_is_derived_from_content(self):
        created = self.create()
        url = "/api/materials/slides/" + created["idSlide"]
        payload = saved_payload(make_deck(3))
        payload["tieuDe"] = "Đổi tên bộ slide"
        response = self.client.put(url, headers=self.headers, json=payload)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["tongSoSlide"], 3)
        self.assertEqual(json.loads(response.json()["cauTrucJson"])["title"], "Đổi tên bộ slide")
        for field, value in [("tongSoSlide", 100), ("idGv", "other"), ("idDeThi", "exam")]:
            for method, path in [("post", "/api/materials/slides"), ("put", url)]:
                with self.subTest(field=field, method=method):
                    self.assertEqual(self.client.request(method, path, headers=self.headers, json={**payload, field: value}).status_code, 422)
        self.assertEqual(self.client.get(url, headers=self.headers).json(), response.json())

    def test_every_endpoint_requires_authentication(self):
        for method, path, payload in [("post", "/generate-slides", SOURCE), ("post", "/slides", saved_payload()), ("get", "/slides", None), ("get", "/slides/missing", None), ("put", "/slides/missing", saved_payload()), ("delete", "/slides/missing", None)]:
            with self.subTest(method=method, path=path):
                self.assertEqual(self.client.request(method, "/api/materials" + path, json=payload).status_code, 401)

    def test_failed_update_rolls_back(self):
        created = self.client.post("/api/materials/slides", headers=self.headers, json={**saved_payload(), "khoiLop": "6"}).json()
        with patch.object(Session, "commit", side_effect=SQLAlchemyError("private database detail")):
            response = self.client.put("/api/materials/slides/" + created["idSlide"], headers=self.headers, json={**saved_payload(make_deck(3)), "khoiLop": "12"})
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("private", response.text)
        self.assertEqual(self.client.get("/api/materials/slides/" + created["idSlide"], headers=self.headers).json(), created)

    def test_sdk_receives_structured_schema(self):
        ai = MagicMock()
        ai.__aenter__ = AsyncMock(return_value=ai)
        ai.__aexit__ = AsyncMock(return_value=False)
        ai.models.generate_content = AsyncMock(return_value=SimpleNamespace(candidates=[SimpleNamespace(finish_reason=types.FinishReason.STOP)], text=json.dumps(make_deck())))
        client = MagicMock(aio=ai)
        with patch.object(gemini_service, "_get_gemini_settings", return_value=("offline-key", "offline-model")), patch.object(gemini_service.genai, "Client", return_value=client):
            response = self.client.post("/api/materials/generate-slides", headers=self.headers, json=SOURCE)
        self.assertEqual(response.status_code, 200, response.text)
        config = ai.models.generate_content.call_args.kwargs["config"]
        self.assertEqual(config.response_mime_type, "application/json")
        self.assertEqual(config.response_json_schema, SlideDeckSchema.model_json_schema())
        self.assertIn("bulletPoints", config.response_json_schema["$defs"]["SlideItemSchema"]["required"])
        client.close.assert_called_once()


if __name__ == "__main__":
    unittest.main()
