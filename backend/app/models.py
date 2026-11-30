from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from pydantic.alias_generators import to_camel

ShortString = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]


class Visit(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="ignore",
    )

    id: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    visit_type: Literal["anc"]
    patient_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
    ]
    patient_id: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
    ] | None = None
    pregnancy_month: int | None = Field(default=None, ge=1, le=9)
    bp_systolic: int | None = Field(default=None, ge=60, le=250)
    bp_diastolic: int | None = Field(default=None, ge=40, le=150)
    medicines: list[ShortString] = Field(default_factory=list, max_length=50)
    next_visit: date | None = None
    flags: list[ShortString] = Field(default_factory=list, max_length=50)
    raw_transcript: Annotated[str, StringConstraints(max_length=10_000)]
    transcripts: list[ShortString] = Field(default_factory=list, max_length=100)
    parse_source: Literal["rules", "llm"]
    confirmed_at: datetime
    created_at: datetime

    def validate_bp_pair(self) -> "Visit":
        if (self.bp_systolic is None) != (self.bp_diastolic is None):
            raise ValueError("bpSystolic and bpDiastolic must both be provided or both be null.")
        return self


class VisitBatch(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    visits: list[object] = Field(max_length=100)
