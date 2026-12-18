"""Validate generated and edited slide decks at both trust boundaries."""

from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator
from pydantic.alias_generators import to_camel

from app.schemas.lesson_plan import NonEmptyText

SlideGrade = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^(?:[1-9]|1[0-2])$")]

class SlideSchema(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True, extra="forbid", strict=True)


class SlideGenerateRequestSchema(SlideSchema):
    raw_text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=20)]
    num_slides: Annotated[int, Field(ge=1, le=30)] = 10
    tieu_de: NonEmptyText | None = None
    khoi_lop: SlideGrade | None = None


class SlideItemSchema(SlideSchema):
    slide_number: Annotated[int, Field(ge=1)]
    title: NonEmptyText
    layout_type: Literal["TITLE_ONLY", "TITLE_CONTENT", "TWO_COLUMN", "SUMMARY"]
    bullet_points: Annotated[list[NonEmptyText], Field(min_length=3, max_length=5)]
    speaker_notes: str | None = None
    visual_suggestion: str | None = None


class SlideDeckSchema(SlideSchema):
    title: NonEmptyText
    slides: Annotated[list[SlideItemSchema], Field(min_length=1)]

    @model_validator(mode="after")
    def consecutive_slide_numbers(self):
        if len(self.slides) > 30:
            raise ValueError("Slide count cannot exceed 30.")
        if [slide.slide_number for slide in self.slides] != list(range(1, len(self.slides) + 1)):
            raise ValueError("Slide numbers must be consecutive, starting at 1.")
        return self


class SlideCreateSchema(SlideSchema):
    tieu_de: NonEmptyText
    khoi_lop: SlideGrade | None = None
    cau_truc_json: str

    @field_validator("cau_truc_json")
    @classmethod
    def validate_deck_json(cls, value):
        return SlideDeckSchema.model_validate_json(value).model_dump_json(by_alias=True)


class SlideResponseSchema(SlideSchema):
    id_slide: str
    id_gv: str
    tieu_de: str
    khoi_lop: str | None = None
    tong_so_slide: int
    cau_truc_json: str
    ngay_tao: date
