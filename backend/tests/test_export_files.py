"""Open real exported Office files and verify formatting, notes and auth."""

from io import BytesIO
import unittest
from unittest.mock import patch
from urllib.parse import unquote

from docx import Document
from docx.shared import Cm
from pptx import Presentation
from sqlalchemy.orm import Session

from material_fixtures import MaterialApiFixtures
from test_slide_deck import make_deck
from app.services import export_docx_service, export_pptx_service

PAYLOAD = {"title": "Bài 1: Khái niệm về Lực", "grade": "10", "markdownContent": "# Mục tiêu\nNội dung bài học.\n## Thiết bị\n- **Sách giáo khoa**\n### Hoạt động\n| Nội dung | Sản phẩm |\n| --- | --- |\n| Lực tác dụng | Sơ đồ lực |\n| Ô thiếu |\n"}


class ExportFilesTests(MaterialApiFixtures, unittest.TestCase):
    def post(self, kind, payload, headers=None):
        return self.client.post("/api/materials/export/" + kind, json=payload, headers=self.headers if headers is None else headers)

    def test_export_docx_valid_content(self):
        with patch.object(Session, "commit", side_effect=AssertionError("Export must not save a draft")):
            response = self.post("docx", PAYLOAD)
        self.assertEqual(response.status_code, 200, response.text if response.status_code != 200 else "")
        self.assertEqual(response.headers["content-type"], "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
        document = Document(BytesIO(response.content))
        paragraphs = [paragraph.text for paragraph in document.paragraphs]
        self.assertIn(PAYLOAD["title"], paragraphs)
        self.assertIn("Khối lớp: 10", paragraphs)
        self.assertGreaterEqual(len(paragraphs), 3)
        for heading in ["Heading 1", "Heading 2", "Heading 3"]:
            self.assertIn(heading, [paragraph.style.name for paragraph in document.paragraphs])
            self.assertEqual(document.styles[heading].font.name, "Arial")
            self.assertEqual(document.styles[heading].font.size.pt, 12)
        self.assertEqual(document.tables[0].cell(1, 1).text, "Sơ đồ lực")
        self.assertEqual(document.tables[0].cell(2, 1).text, "")
        bullet = next(paragraph for paragraph in document.paragraphs if paragraph.style.name == "List Bullet")
        self.assertEqual(bullet.text, "Sách giáo khoa")
        self.assertTrue(any(run.bold for run in bullet.runs))
        section = document.sections[0]
        for actual, expected in [(section.page_width, 21), (section.page_height, 29.7), (section.top_margin, 2), (section.bottom_margin, 2), (section.left_margin, 3), (section.right_margin, 2)]:
            self.assertAlmostEqual(actual / Cm(1), expected, places=2)
        self.assertEqual(document.styles["Normal"].font.size.pt, 12)
        self.assertEqual(document.styles["Normal"].font.name, "Arial")
        self.assertEqual(document.styles["Normal"].paragraph_format.line_spacing, 1.2)

    def test_export_pptx_aspect_ratio_and_notes(self):
        deck = make_deck(3)
        deck["slides"][1]["layoutType"] = "TWO_COLUMN"
        with patch.object(Session, "commit", side_effect=AssertionError("Export must not save a draft")):
            response = self.post("pptx", deck)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "application/vnd.openxmlformats-officedocument.presentationml.presentation")
        presentation = Presentation(BytesIO(response.content))
        self.assertAlmostEqual(presentation.slide_width / 914400, 13.333, places=3)
        self.assertAlmostEqual(presentation.slide_height / 914400, 7.5, places=3)
        self.assertEqual(len(presentation.slides), 3)
        for slide, source in zip(presentation.slides, deck["slides"]):
            text = "\n".join(shape.text for shape in slide.shapes if shape.has_text_frame)
            self.assertIn(source["title"], text)
            for point in source["bulletPoints"]:
                self.assertIn(point, text)
            self.assertEqual(slide.notes_slide.notes_text_frame.text, source["speakerNotes"])
            self.assertEqual(str(slide.background.fill.fore_color.rgb), "1B5232")

    def test_export_filename_rfc5987_vietnamese(self):
        for kind, payload in [("docx", PAYLOAD), ("pptx", {**make_deck(), "title": PAYLOAD["title"]})]:
            with self.subTest(kind=kind):
                response = self.post(kind, payload)
                header = response.headers["content-disposition"]
                self.assertTrue(header.startswith("attachment; filename*=utf-8''"))
                self.assertEqual(unquote(header.split("''", 1)[1]), PAYLOAD["title"] + "." + kind)

    def test_export_unauthenticated(self):
        for kind, payload in [("docx", PAYLOAD), ("pptx", make_deck())]:
            self.assertEqual(self.post(kind, payload, headers={}).status_code, 401)

    def test_export_docx_empty_payload(self):
        for payload in [{}, {"title": "Title"}, {**PAYLOAD, "title": " "}, {**PAYLOAD, "markdownContent": " "}, {**PAYLOAD, "idGv": "other"}]:
            with self.subTest(payload=payload):
                self.assertEqual(self.post("docx", payload).status_code, 422)

    def test_export_pptx_empty_slides(self):
        for deck in [{"title": "Empty", "slides": []}, {"title": "Bad", "slides": [{}]}]:
            self.assertEqual(self.post("pptx", deck).status_code, 422)

    def test_export_failures_are_sanitized(self):
        for kind, module, constructor, payload in [("docx", export_docx_service, "Document", PAYLOAD), ("pptx", export_pptx_service, "Presentation", make_deck())]:
            with self.subTest(kind=kind), patch.object(module, constructor, side_effect=OSError("private detail")):
                response = self.post(kind, payload)
                self.assertEqual(response.status_code, 503)
                self.assertNotIn("private", response.text)

    def test_export_optional_notes_and_grade(self):
        deck = make_deck(1)
        deck["slides"][0].pop("speakerNotes")
        response = self.post("pptx", deck)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(Presentation(BytesIO(response.content)).slides), 1)
        response = self.post("docx", {"title": "Title", "markdownContent": "Paragraph"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual([paragraph.text for paragraph in Document(BytesIO(response.content)).paragraphs], ["Title", "Paragraph"])
