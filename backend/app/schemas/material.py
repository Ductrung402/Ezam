"""Teaching material upload response."""

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel
from app.schemas.lesson_plan import LessonPlanSchema, NonEmptyText


class MaterialUploadResponseSchema(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    raw_text: str
    file_name: str
    character_count: int


class LessonPlanExportSchema(LessonPlanSchema):
    title: NonEmptyText
    markdown_content: NonEmptyText
    grade: NonEmptyText | None = None
