"""Teacher authentication contracts matching GiaoVien's existing columns."""

from typing import Annotated, Literal, Optional

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    field_validator,
)


def validate_password(password: str) -> str:
    if len(password.encode("utf-8")) > 72 or "\x00" in password:
        raise ValueError("Password must not exceed 72 UTF-8 bytes or contain null bytes.")
    return password


Password = Annotated[
    str, Field(min_length=8, max_length=72, repr=False), AfterValidator(validate_password)
]
NonEmptyString = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class TeacherLoginSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    mat_khau: Password

    @field_validator("email")
    @classmethod
    def normalize_email(cls, email: str) -> str:
        return email.lower()


class TeacherRegisterSchema(TeacherLoginSchema):
    ho_ten: NonEmptyString
    truong: Optional[NonEmptyString] = None
    tinh: Optional[NonEmptyString] = None


class ChangePasswordSchema(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    current_password: Password = Field(alias="currentPassword", repr=False)
    new_password: Password = Field(alias="newPassword", repr=False)


class TeacherResponseSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_gv: str
    email: EmailStr
    ho_ten: str
    truong: Optional[str] = None
    tinh: Optional[str] = None


class UpdateTeacherSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)] = Field(alias="fullName")
    school: Optional[Annotated[str, StringConstraints(max_length=255)]]
    province: Optional[Annotated[str, StringConstraints(max_length=255)]]

    @field_validator("school", "province", mode="before")
    @classmethod
    def normalize_optional(cls, value):
        return value.strip() or None if isinstance(value, str) else value

    @field_validator("full_name", "school", "province")
    @classmethod
    def reject_null_bytes(cls, value):
        if value is not None and "\x00" in value:
            raise ValueError("Thông tin không được chứa ký tự NUL.")
        return value


class TeacherProfileResponseSchema(TeacherResponseSchema):
    id_gv: str = Field(serialization_alias="idGv")
    ho_ten: str = Field(serialization_alias="fullName")
    truong: Optional[str] = Field(default=None, serialization_alias="school")
    tinh: Optional[str] = Field(default=None, serialization_alias="province")


class TokenSchema(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
