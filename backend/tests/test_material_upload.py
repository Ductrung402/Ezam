"""Real PDF/DOCX extraction, bounded uploads and authenticated multipart requests."""

from io import BytesIO
import unittest
from unittest.mock import Mock
from zipfile import ZIP_DEFLATED, ZipFile

from docx import Document
from fastapi import HTTPException, UploadFile
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from material_fixtures import MaterialApiFixtures
from app.services.material_service import MAX_UPLOAD_BYTES, extract_text_from_file

TEXT = "Nước có công thức hóa học H2O. Tài liệu tiếng Việt có dấu."


def pdf_bytes(text="Water is H2O. This document contains readable text.", password=None):
    writer = PdfWriter()
    page = writer.add_blank_page(width=612, height=792)
    font = DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"), NameObject("/BaseFont"): NameObject("/Helvetica")})
    page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({NameObject("/F1"): writer._add_object(font)})})
    if text:
        stream = DecodedStreamObject()
        stream.set_data(f"BT /F1 12 Tf 50 700 Td ({text}) Tj ET".encode("ascii"))
        page[NameObject("/Contents")] = writer._add_object(stream)
    if password:
        writer.encrypt(password)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


class MaterialUploadTests(MaterialApiFixtures, unittest.TestCase):
    def upload(self, name, content, headers=None):
        return self.client.post("/api/materials/upload", headers=self.headers if headers is None else headers, files={"file": (name, content)})

    def test_upload_valid_txt_success(self):
        response = self.upload("bai-hoc.TXT", TEXT.encode("utf-8"))
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {"rawText": TEXT, "fileName": "bai-hoc.TXT", "characterCount": len(TEXT)})

    def test_upload_valid_docx_success(self):
        document = Document()
        document.add_paragraph(TEXT)
        table = document.add_table(rows=1, cols=2)
        table.cell(0, 0).text = "Nội dung bảng"
        table.cell(0, 1).text = "Ô thứ hai"
        buffer = BytesIO()
        document.save(buffer)
        response = self.upload("lesson.docx", buffer.getvalue())
        self.assertEqual(response.status_code, 200, response.text)
        for value in [TEXT, "Nội dung bảng", "Ô thứ hai"]:
            self.assertIn(value, response.json()["rawText"])

    def test_upload_valid_pdf_success(self):
        response = self.upload("lesson.pdf", pdf_bytes())
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn("Water is H2O", response.json()["rawText"])

    def test_upload_invalid_file_extension(self):
        for name in ["program.exe", "image.png", "no-extension"]:
            with self.subTest(name=name):
                self.assertEqual(self.upload(name, TEXT.encode()).status_code, 400)

    def test_upload_oversized_file(self):
        response = self.upload("large.txt", b"a" * (11 * 1024 * 1024))
        self.assertEqual(response.status_code, 400)
        self.assertIn("10 MB", response.json()["detail"])

    def test_upload_empty_or_too_short_text(self):
        for content in [b"", b"short", b" " * 30, b"\x00" * 30, b"a" * 19]:
            with self.subTest(content=content):
                self.assertEqual(self.upload("short.txt", content).status_code, 400)
        self.assertEqual(self.upload("boundary.txt", b"a" * 20).status_code, 200)

    def test_upload_unauthorized(self):
        self.assertEqual(self.upload("lesson.txt", TEXT.encode(), headers={}).status_code, 401)

    def test_corrupt_encrypted_and_textless_documents(self):
        for name, content in [("bad.pdf", b"not-pdf"), ("bad.pdf", b"%PDF-1.7 broken"), ("bad.docx", b"not-zip"), ("locked.pdf", pdf_bytes(password="secret")), ("scan.pdf", pdf_bytes(text="")), ("bad.txt", b"\xff\xff")]:
            with self.subTest(name=name, size=len(content)):
                response = self.upload(name, content)
                self.assertEqual(response.status_code, 400, response.text)
                self.assertIsInstance(response.json()["detail"], str)

    def test_size_boundary_and_text_normalization(self):
        self.assertEqual(self.upload("exact.txt", b"a" * MAX_UPLOAD_BYTES).status_code, 200)
        response = self.upload("spaces.txt", ("\ufeff " + TEXT + "\x00\n\t last ").encode())
        self.assertEqual(response.json()["rawText"], TEXT + " last")

    def test_read_error_is_reported(self):
        source = Mock()
        source.read.side_effect = OSError("read failed")
        with self.assertRaises(HTTPException) as error:
            extract_text_from_file(UploadFile(source, filename="lesson.txt"))
        self.assertEqual(error.exception.status_code, 400)

    def test_docx_expansion_is_bounded(self):
        output = BytesIO()
        with ZipFile(output, "w", ZIP_DEFLATED) as archive:
            archive.writestr("word/document.xml", b"a" * (50 * 1024 * 1024 + 1))
        response = self.upload("compressed.docx", output.getvalue())
        self.assertEqual(response.status_code, 400)


if __name__ == "__main__":
    unittest.main()
