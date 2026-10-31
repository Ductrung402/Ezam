"""Lesson plan requests and camelCase responses."""

from datetime import date
from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints
from pydantic.alias_generators import to_camel

NonEmptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class LessonPlanSchema(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True, extra="forbid", strict=True)


class LessonPlanGenerateRequestSchema(LessonPlanSchema):
    raw_text: NonEmptyText
    tieu_de: NonEmptyText | None = None
    khoi_lop: NonEmptyText | None = None


class LessonPlanCreateSchema(LessonPlanSchema):
    tieu_de: NonEmptyText
    khoi_lop: NonEmptyText | None = None
    noi_dung_markdown: NonEmptyText


class LessonPlanPreviewSchema(LessonPlanSchema):
    noi_dung_markdown: str


class LessonPlanResponseSchema(LessonPlanCreateSchema):
    id_giao_an: str
    id_gv: str
    ngay_tao: date
