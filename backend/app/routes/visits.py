import json
import sqlite3
from datetime import datetime, timezone
from typing import Annotated

import hmac

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import ValidationError

from app import config
from app.db import connect, serialize_list
from app.models import Visit, VisitBatch

def require_token(request: Request) -> None:
    """Reject the request unless it carries the configured API token (if one is set)."""
    expected = config.API_TOKEN
    if not expected:
        return
    header = request.headers.get("authorization", "")
    scheme, _, supplied = header.partition(" ")
    if scheme.lower() != "bearer" or not hmac.compare_digest(supplied.strip(), expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid access token.",
            headers={"WWW-Authenticate": "Bearer"},
        )


router = APIRouter(prefix="/api")
protected = APIRouter(prefix="/api", dependencies=[Depends(require_token)])


def _validate_visit(payload: object) -> Visit:
    if not isinstance(payload, dict):
        raise ValueError("Visit must be a JSON object.")
    visit = Visit.model_validate(payload)
    return visit.validate_bp_pair()


def _validation_reason(error: ValidationError | ValueError) -> str:
    if isinstance(error, ValidationError):
        return "; ".join(
            f"{'.'.join(str(part) for part in item['loc'])}: {item['msg']}"
            for item in error.errors(include_url=False)
        )
    return str(error)


def _visit_values(visit: Visit, received_at: str) -> tuple[object, ...]:
    confirmed_at = visit.confirmed_at
    created_at = visit.created_at
    if confirmed_at.tzinfo is None:
        confirmed_at = confirmed_at.replace(tzinfo=timezone.utc)
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    return (
        visit.id,
        visit.visit_type,
        visit.patient_name,
        visit.patient_id,
        visit.pregnancy_month,
        visit.bp_systolic,
        visit.bp_diastolic,
        serialize_list(visit.medicines),
        visit.next_visit.isoformat() if visit.next_visit else None,
        serialize_list(visit.flags),
        visit.raw_transcript,
        serialize_list(visit.transcripts),
        visit.parse_source,
        confirmed_at.astimezone(timezone.utc).isoformat(),
        created_at.astimezone(timezone.utc).isoformat(),
        received_at,
    )


def _insert_visit(connection: sqlite3.Connection, visit: Visit) -> bool:
    cursor = connection.execute(
        """
        INSERT OR IGNORE INTO visits (
            id, visit_type, patient_name, patient_id, pregnancy_month, bp_systolic,
            bp_diastolic, medicines, next_visit, flags, raw_transcript,
            transcripts, parse_source, confirmed_at, created_at, received_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        _visit_values(visit, datetime.now(timezone.utc).isoformat()),
    )
    return cursor.rowcount == 1


def _row_to_visit(row: sqlite3.Row) -> dict[str, object]:
    return {
        "id": row["id"],
        "visitType": row["visit_type"],
        "patientName": row["patient_name"],
        "patientId": row["patient_id"],
        "pregnancyMonth": row["pregnancy_month"],
        "bpSystolic": row["bp_systolic"],
        "bpDiastolic": row["bp_diastolic"],
        "medicines": json.loads(row["medicines"]),
        "nextVisit": row["next_visit"],
        "flags": json.loads(row["flags"]),
        "rawTranscript": row["raw_transcript"],
        "transcripts": json.loads(row["transcripts"]),
        "parseSource": row["parse_source"],
        "confirmedAt": row["confirmed_at"],
        "createdAt": row["created_at"],
        "receivedAt": row["received_at"],
        "synced": True,
    }


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@protected.post("/visits/batch")
def receive_batch(batch: VisitBatch, request: Request) -> dict[str, list[object]]:
    accepted: list[str] = []
    rejected: list[dict[str, str | None]] = []
    with connect(request.app.state.db_path) as connection:
        for payload in batch.visits:
            candidate_id = payload.get("id") if isinstance(payload, dict) else None
            try:
                visit = _validate_visit(payload)
                _insert_visit(connection, visit)
                accepted.append(visit.id)
            except (ValidationError, ValueError) as error:
                rejected.append(
                    {
                        "id": candidate_id if isinstance(candidate_id, str) else None,
                        "reason": _validation_reason(error),
                    }
                )
    return {"accepted": accepted, "rejected": rejected}


@protected.post("/visits", status_code=status.HTTP_201_CREATED)
def receive_visit(visit: Visit, request: Request, response: Response) -> dict[str, object]:
    try:
        valid_visit = visit.validate_bp_pair()
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    with connect(request.app.state.db_path) as connection:
        inserted = _insert_visit(connection, valid_visit)
        stored = connection.execute(
            "SELECT * FROM visits WHERE id = ?", (valid_visit.id,)
        ).fetchone()
    if not inserted:
        response.status_code = status.HTTP_200_OK
    if stored is None:
        raise HTTPException(status_code=500, detail="Could not read the stored visit.")
    return _row_to_visit(stored)


@protected.get("/visits")
def list_visits(
    request: Request,
    limit: Annotated[int, Query(ge=1, le=1000)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[dict[str, object]]:
    with connect(request.app.state.db_path) as connection:
        rows = connection.execute(
            """
            SELECT * FROM visits
            ORDER BY confirmed_at DESC, received_at DESC, id ASC
            LIMIT ? OFFSET ?
            """,
            (limit, offset),
        ).fetchall()
    return [_row_to_visit(row) for row in rows]


@protected.delete("/visits/{visit_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_visit(visit_id: str, request: Request) -> Response:
    with connect(request.app.state.db_path) as connection:
        cursor = connection.execute("DELETE FROM visits WHERE id = ?", (visit_id,))
    if cursor.rowcount == 0:
        raise HTTPException(status_code=404, detail="Visit not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
