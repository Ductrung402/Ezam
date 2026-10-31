"""Export the same basic Markdown blocks supported by the lesson editor."""

from io import BytesIO
import re

from docx import Document
from docx.shared import Cm, Pt
from fastapi import HTTPException


def _add_inline(paragraph, text):
    for part in re.split(r"(\*\*[^*]+\*\*)", text):
        run = paragraph.add_run(part[2:-2] if part.startswith("**") and part.endswith("**") else part)
        run.bold = part.startswith("**") and part.endswith("**")


def generate_lesson_plan_docx(title: str, markdown_content: str, grade: str | None) -> BytesIO:
    try:
        document = Document()
        section = document.sections[0]
        section.page_width, section.page_height = Cm(21), Cm(29.7)
        section.top_margin = section.bottom_margin = section.right_margin = Cm(2)
        section.left_margin = Cm(3)
        for name in ["Normal", "Title", "Heading 1", "Heading 2", "Heading 3", "List Bullet"]:
            style = document.styles[name]
            style.font.name, style.font.size = "Arial", Pt(12)
            style.paragraph_format.line_spacing = 1.2
        document.add_heading(title, 0)
        if grade:
            document.add_paragraph(f"Khối lớp: {grade}")
        lines = markdown_content.splitlines()
        index = 0
        while index < len(lines):
            line = lines[index].strip()
            if not line:
                index += 1
                continue
            heading = re.match(r"^(#{1,3})\s+(.+)$", line)
            if heading:
                _add_inline(document.add_heading(level=len(heading[1])), heading[2])
            elif re.match(r"^[-*+]\s+", line):
                _add_inline(document.add_paragraph(style="List Bullet"), re.sub(r"^[-*+]\s+", "", line))
            elif line.startswith("|") and line.endswith("|"):
                rows = []
                while index < len(lines) and lines[index].strip().startswith("|") and lines[index].strip().endswith("|"):
                    cells = [cell.strip().replace(r"\|", "|") for cell in re.split(r"(?<!\\)\|", lines[index].strip()[1:-1])]
                    if not all(re.fullmatch(r":?-{3,}:?", cell) for cell in cells):
                        rows.append(cells)
                    index += 1
                if rows:
                    table = document.add_table(rows=len(rows), cols=max(map(len, rows)))
                    table.style = "Table Grid"
                    for row_index, row in enumerate(rows):
                        for cell_index, cell in enumerate(row):
                            _add_inline(table.cell(row_index, cell_index).paragraphs[0], cell)
                continue
            else:
                _add_inline(document.add_paragraph(), line)
            index += 1
        output = BytesIO()
        document.save(output)
        output.seek(0)
        return output
    except Exception as exc:
        raise HTTPException(503, "Không thể xuất giáo án DOCX. Vui lòng kiểm tra nội dung và thử lại.") from exc
