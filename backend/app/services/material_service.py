"""Bounded file reads and text extraction; never save uploaded files."""

from io import BytesIO
from contextlib import contextmanager
from pathlib import Path
import re
from zipfile import ZipFile

from docx import Document
from fastapi import HTTPException, UploadFile
from pypdf import PdfReader
from sqlalchemy.exc import SQLAlchemyError

MAX_UPLOAD_BYTES = 10 * 1024 * 1024


@contextmanager
def material_transaction(db):
    try:
        yield
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(503, "Không thể lưu học liệu. Vui lòng thử lại.") from exc
    except Exception:
        db.rollback()
        raise


def extract_text_from_file(file: UploadFile) -> str:
    extension = Path(file.filename or "").suffix.lower()
    if extension not in {".pdf", ".docx", ".txt"}:
        raise HTTPException(400, "Chỉ hỗ trợ tệp PDF, DOCX và TXT.")
    try:
        content = file.file.read(MAX_UPLOAD_BYTES + 1)
        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(400, "Tệp vượt quá dung lượng tối đa 10 MB.")
        if extension == ".pdf":
            if not content.startswith(b"%PDF-"):
                raise HTTPException(400, "Tệp PDF bị hỏng hoặc không đúng định dạng.")
            reader = PdfReader(BytesIO(content))
            if reader.is_encrypted:
                raise HTTPException(400, "Tệp PDF được mã hóa hoặc khóa mật khẩu.")
            text = "\n".join(page.extract_text() or "" for page in reader.pages)
            if not text.strip():
                raise HTTPException(400, "Tệp PDF không có lớp văn bản hoặc là ảnh scan.")
        elif extension == ".docx":
            with ZipFile(BytesIO(content)) as archive:
                # Bound decompressed XML too: a small ZIP can expand far beyond its upload size.
                if sum(item.file_size for item in archive.infolist()) > 50 * 1024 * 1024:
                    raise HTTPException(400, "Nội dung DOCX sau giải nén quá lớn.")
            document = Document(BytesIO(content))
            text = "\n".join(
                [paragraph.text for paragraph in document.paragraphs]
                + ["\t".join(cell.text for cell in row.cells) for table in document.tables for row in table.rows]
            )
        else:
            text = content.decode("utf-8-sig")
        text = re.sub(r"\s+", " ", text.replace("\x00", "")).strip()
        if len(text) < 20:
            raise HTTPException(400, "Tệp phải chứa ít nhất 20 ký tự văn bản.")
        return text
    except HTTPException:
        raise
    except UnicodeDecodeError as exc:
        raise HTTPException(400, "Không đọc được tệp UTF-8. Vui lòng lưu tệp dưới dạng UTF-8 rồi thử lại.") from exc
    except Exception as exc:
        raise HTTPException(400, "Không thể đọc tệp. Tệp bị hỏng hoặc không đúng định dạng.") from exc
