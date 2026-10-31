"""Export validated decks as editable widescreen PowerPoint slides."""

from io import BytesIO

from fastapi import HTTPException
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import MSO_AUTO_SIZE
from pptx.util import Inches, Pt

from app.schemas.slide import SlideDeckSchema


def generate_presentation_pptx(slide_deck: dict) -> BytesIO:
    deck = SlideDeckSchema.model_validate(slide_deck)
    try:
        presentation = Presentation()
        presentation.slide_width, presentation.slide_height = Inches(13.333), Inches(7.5)
        presentation.core_properties.title = deck.title
        for item in deck.slides:
            slide = presentation.slides.add_slide(presentation.slide_layouts[6])
            slide.background.fill.solid()
            slide.background.fill.fore_color.rgb = RGBColor.from_string("1B5232")
            title = slide.shapes.add_textbox(Inches(0.6), Inches(0.4), Inches(12.1), Inches(1.1)).text_frame
            title.word_wrap = True
            title.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE
            title.text = item.title
            title.paragraphs[0].font.size = Pt(32)
            title.paragraphs[0].font.bold = True
            title.paragraphs[0].font.color.rgb = RGBColor.from_string("98FB98")
            groups = [item.bullet_points]
            if item.layout_type == "TWO_COLUMN":
                middle = (len(item.bullet_points) + 1) // 2
                groups = [item.bullet_points[:middle], item.bullet_points[middle:]]
            for column, points in enumerate(groups):
                width = 5.7 if len(groups) == 2 else 12.1
                frame = slide.shapes.add_textbox(Inches(0.6 + column * 6.2), Inches(1.8), Inches(width), Inches(5.1)).text_frame
                frame.word_wrap = True
                frame.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE
                for index, point in enumerate(points):
                    paragraph = frame.paragraphs[0] if index == 0 else frame.add_paragraph()
                    paragraph.text = "• " + point
                    paragraph.font.size = Pt(22)
                    paragraph.font.color.rgb = RGBColor(255, 255, 255)
                    paragraph.space_after = Pt(18)
            if item.speaker_notes:
                slide.notes_slide.notes_text_frame.text = item.speaker_notes
        output = BytesIO()
        presentation.save(output)
        output.seek(0)
        return output
    except Exception as exc:
        raise HTTPException(503, "Không thể xuất bài giảng PPTX. Vui lòng kiểm tra nội dung và thử lại.") from exc
