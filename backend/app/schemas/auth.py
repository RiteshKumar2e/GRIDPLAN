"""Request and response models for authentication."""
from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.security import EMAIL_RE, PASSWORD_MAX, normalise_email, password_problem

Role = Literal["production_manager", "operations_manager", "planner", "other"]


def _email(v: str) -> str:
    v = normalise_email(v)
    if len(v) > 254 or not EMAIL_RE.match(v):
        raise ValueError("Enter a valid email address.")
    return v


class LoginIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=PASSWORD_MAX)
    remember: bool = False

    @field_validator("email")
    @classmethod
    def _norm(cls, v: str) -> str:
        return _email(v)


class RegisterIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(max_length=254)
    company: str = Field(min_length=2, max_length=160)
    role: Role
    password: str = Field(max_length=PASSWORD_MAX)
    accept_terms: bool

    @field_validator("full_name", "company")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("Enter at least 2 characters.")
        return v

    @field_validator("email")
    @classmethod
    def _norm(cls, v: str) -> str:
        return _email(v)

    @field_validator("accept_terms")
    @classmethod
    def _terms(cls, v: bool) -> bool:
        if not v:
            raise ValueError("Accept the Terms of Service and Privacy Policy to continue.")
        return v


class ForgotPasswordIn(BaseModel):
    email: str = Field(max_length=254)

    @field_validator("email")
    @classmethod
    def _norm(cls, v: str) -> str:
        return _email(v)


class ResetPasswordIn(BaseModel):
    token: str = Field(min_length=20, max_length=200)
    password: str = Field(max_length=PASSWORD_MAX)

    @field_validator("password")
    @classmethod
    def _strong(cls, v: str) -> str:
        problem = password_problem(v)
        if problem:
            raise ValueError(problem)
        return v


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str
    company: str
    role: Role
    is_admin: bool = False
    created_at: datetime
    last_login_at: datetime | None


class SessionOut(BaseModel):
    user: UserOut | None


class MessageOut(BaseModel):
    message: str


class ResetCheckOut(BaseModel):
    valid: bool
    email_hint: str | None = None
