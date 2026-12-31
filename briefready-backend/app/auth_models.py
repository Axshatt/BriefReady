from __future__ import annotations
from datetime import datetime
from typing import Literal
from uuid import UUID
from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, field_validator


class SignupInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    email: EmailStr
    display_name: str = Field(min_length=1,max_length=100)
    password: SecretStr

    @field_validator('email')
    @classmethod
    def normalize_email(cls,value):
        return value.lower()

    @field_validator('display_name')
    @classmethod
    def clean_name(cls,value):
        value=value.strip()
        if not value:
            raise ValueError('Display name is required.')
        return value

    @field_validator('password')
    @classmethod
    def password_policy(cls,value:SecretStr):
        raw=value.get_secret_value()
        if len(raw)<12 or len(raw.encode('utf-8'))>72 or '\x00' in raw:
            raise ValueError('Use at least 12 characters and no more than 72 UTF-8 bytes; NUL characters are not permitted.')
        return value


class LoginInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    email: EmailStr
    password: SecretStr

    @field_validator('email')
    @classmethod
    def normalize_email(cls,value):
        return value.lower()

    @field_validator('password')
    @classmethod
    def bcrypt_input_bound(cls,value:SecretStr):
        raw=value.get_secret_value()
        if not raw or len(raw.encode('utf-8'))>72 or '\x00' in raw:
            raise ValueError('Invalid password.')
        return value


class RefreshInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    refresh_token: SecretStr

    @field_validator('refresh_token')
    @classmethod
    def bounded_token(cls,value):
        if not 32<=len(value.get_secret_value())<=256:
            raise ValueError('Invalid refresh token.')
        return value


class UserPublic(BaseModel):
    id: UUID
    email: EmailStr
    display_name: str
    created_at: datetime


class AuthUser(UserPublic):
    password_hash: SecretStr
    is_active: bool

    def public(self)->UserPublic:
        return UserPublic(id=self.id,email=self.email,display_name=self.display_name,created_at=self.created_at)


class Session(BaseModel):
    id: UUID
    user_id: UUID
    refresh_hash: SecretStr
    created_at: datetime
    expires_at: datetime
    revoked_at: datetime | None = None


class AuthenticatedSession(BaseModel):
    user: UserPublic
    session_id: UUID


class AuthTokens(BaseModel):
    user: UserPublic
    access_token: str
    refresh_token: str
    token_type: Literal['bearer']='bearer'
    expires_in: int
