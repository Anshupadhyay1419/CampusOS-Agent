"""Student-owned report state and validated private evidence."""

from datetime import datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID, uuid4

from pydantic import Field
from sqlalchemy import DateTime, delete, select, update
from sqlalchemy.orm import Session, defer
from sqlalchemy.orm.attributes import flag_modified

from app.common.time import utc_now
from app.core.config import get_settings
from app.core.errors import AIUnavailableError, BusinessRuleError, ConflictError, NotFoundError
from app.integrations.ai_providers.base import AIProvider
from app.modules.campus.contracts import DomainContract
from app.modules.campus_operations import perception
from app.modules.campus_operations.models import CampusReportDraft
from app.modules.campus_operations.schemas import Role
from app.modules.campus_operations.service import require_membership
from app.modules.evidence.image_validation import validate_and_clean_image

LIFETIME = timedelta(days=7)


class DraftInput(DomainContract):
    description: str = Field(default="", max_length=5000)
    category: str = Field(default="", max_length=64)
    location: UUID | None = None
    subject: str = Field(default="", max_length=200)
    body: str = Field(default="", max_length=10000)


class DraftPhoto(DomainContract):
    mime_type: str
    checksum: str


class AnalysisJob(DomainContract):
    id: UUID
    status: Literal["queued", "running", "retrying", "completed", "failed", "cancelled"]
    attempts: int = 0
    available_at: datetime
    message: str | None = None


class DraftRead(DomainContract):
    id: UUID
    updated_at: datetime
    expires_at: datetime
    fields: DraftInput
    photos: Annotated[list[DraftPhoto], Field(max_length=5)]
    analysis: perception.PerceptionRead | None = None
    job: AnalysisJob | None = None


def _owned(campus_id: UUID, user_id: UUID):
    return select(CampusReportDraft).where(
        CampusReportDraft.campus_id == campus_id,
        CampusReportDraft.reporter_id == user_id,
    )


def _read(draft: CampusReportDraft) -> DraftRead:
    return DraftRead(
        id=draft.id,
        updated_at=draft.updated_at,
        expires_at=draft.updated_at + LIFETIME,
        **draft.state,
    )


def get(db: Session, campus_id: UUID, user_id: UUID) -> DraftRead | None:
    require_membership(db, campus_id, user_id, Role.STUDENT)
    draft = db.scalar(
        _owned(campus_id, user_id)
        .options(defer(CampusReportDraft.images))
        .where(CampusReportDraft.updated_at > utc_now() - LIFETIME)
    )
    return _read(draft) if draft else None


def save(
    db: Session,
    campus_id: UUID,
    user_id: UUID,
    fields: DraftInput,
    photos: tuple[bytes, ...],
) -> DraftRead:
    require_membership(db, campus_id, user_id, Role.STUDENT, lock=True)
    if len(photos) > 5 or sum(map(len, photos)) > get_settings().max_upload_bytes:
        raise BusinessRuleError("Attach up to five photos within the combined upload limit.")
    images = [
        validate_and_clean_image(photo, max_bytes=get_settings().max_upload_bytes)
        for photo in photos
    ]
    draft = db.scalar(
        _owned(campus_id, user_id).options(defer(CampusReportDraft.images)).with_for_update()
    )
    if draft is None:
        draft = CampusReportDraft(campus_id=campus_id, reporter_id=user_id)
        db.add(draft)
    previous = draft.state or {}
    photo_metadata = [
        {"mime_type": image.mime_type, "checksum": image.checksum} for image in images
    ]
    unchanged = (
        previous.get("fields", {}).get("description") == fields.description
        and previous.get("photos") == photo_metadata
    )
    draft.state = {
        "fields": fields.model_dump(mode="json"),
        "photos": photo_metadata,
        "analysis": previous.get("analysis") if unchanged else None,
        "job": previous.get("job") if unchanged else None,
    }
    draft.images = [image.data for image in images]
    draft.updated_at = utc_now()
    db.commit()
    return _read(draft)


def photo(
    db: Session, campus_id: UUID, user_id: UUID, draft_id: UUID, index: int
) -> tuple[bytes, str]:
    require_membership(db, campus_id, user_id, Role.STUDENT)
    draft = db.scalar(
        _owned(campus_id, user_id).where(
            CampusReportDraft.id == draft_id,
            CampusReportDraft.updated_at > utc_now() - LIFETIME,
        )
    )
    if draft is None or not 0 <= index < len(draft.images):
        raise NotFoundError("Draft evidence not found.")
    return draft.images[index], draft.state["photos"][index]["mime_type"]


def remove(
    db: Session, campus_id: UUID, user_id: UUID, draft_id: UUID, updated_at: datetime
) -> None:
    require_membership(db, campus_id, user_id, Role.STUDENT, lock=True)
    draft = db.scalar(_owned(campus_id, user_id).where(CampusReportDraft.id == draft_id))
    if draft is None:
        raise NotFoundError("Report draft not found.")
    if draft.updated_at != updated_at:
        raise ConflictError(
            "This draft was changed in another session. Reload it before removing it."
        )
    db.delete(draft)
    db.commit()


def analyze(
    db: Session,
    provider: AIProvider,
    campus_id: UUID,
    user_id: UUID,
    draft_id: UUID,
    updated_at: datetime,
) -> perception.PerceptionRead:
    require_membership(db, campus_id, user_id, Role.STUDENT)
    draft = db.scalar(
        _owned(campus_id, user_id).where(
            CampusReportDraft.id == draft_id,
            CampusReportDraft.updated_at > utc_now() - LIFETIME,
        )
    )
    if draft is None:
        raise NotFoundError("Report draft not found.")
    if draft.updated_at != updated_at:
        raise ConflictError("This draft changed. Save your changes again before analysis.")
    result = perception.analyze(
        db,
        provider,
        campus_id,
        user_id,
        draft.state["fields"]["description"],
        draft.images[0] if draft.images else None,
    )
    # An edit may have committed while Ollama was running. Keep that draft intact.
    db.execute(
        update(CampusReportDraft)
        .where(CampusReportDraft.id == draft_id, CampusReportDraft.updated_at == updated_at)
        .values(
            state={**draft.state, "analysis": result.model_dump(mode="json")}, updated_at=updated_at
        )
    )
    db.commit()
    return result


def _job(draft: CampusReportDraft) -> AnalysisJob | None:
    return AnalysisJob.model_validate(draft.state["job"]) if draft.state.get("job") else None


def _set_job(
    draft: CampusReportDraft, job: AnalysisJob, result: perception.PerceptionRead | None = None
) -> None:
    original_updated_at = draft.updated_at
    draft.state = {
        **draft.state,
        "job": job.model_dump(mode="json"),
        **({"analysis": result.model_dump(mode="json")} if result else {}),
    }
    # A workflow checkpoint is independent of the student's edit revision.
    draft.updated_at = original_updated_at
    flag_modified(draft, "updated_at")


def queue_analysis(
    db: Session, campus_id: UUID, user_id: UUID, draft_id: UUID, updated_at: datetime
) -> AnalysisJob:
    require_membership(db, campus_id, user_id, Role.STUDENT, lock=True)
    draft = db.scalar(
        _owned(campus_id, user_id)
        .where(
            CampusReportDraft.id == draft_id, CampusReportDraft.updated_at > utc_now() - LIFETIME
        )
        .options(defer(CampusReportDraft.images))
        .with_for_update()
    )
    if draft is None:
        raise NotFoundError("Report draft not found.")
    if draft.updated_at != updated_at:
        raise ConflictError("This draft changed. Save your changes before analysis.")
    if not draft.state["fields"]["description"].strip() and not draft.state["photos"]:
        raise BusinessRuleError("Attach a photo or describe the issue.")
    existing = _job(draft)
    if existing and existing.status in {"queued", "running", "retrying", "completed"}:
        return existing
    job = AnalysisJob(id=uuid4(), status="queued", available_at=utc_now())
    _set_job(draft, job)
    db.commit()
    return job


def run_next_analysis(db: Session, provider: AIProvider) -> bool:
    now = utc_now()
    job_state = CampusReportDraft.state["job"]
    draft = db.scalar(
        select(CampusReportDraft)
        .where(
            CampusReportDraft.updated_at > now - LIFETIME,
            job_state["status"].astext.in_(("queued", "running", "retrying")),
            job_state["available_at"].astext.cast(DateTime(timezone=True)) <= now,
        )
        .order_by(job_state["available_at"].astext, CampusReportDraft.id)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if draft is None:
        return False
    job = _job(draft)
    assert job is not None
    if job.attempts >= 2:
        _set_job(
            draft,
            job.model_copy(
                update={
                    "status": "failed",
                    "message": "Analysis was interrupted. You can report manually.",
                }
            ),
        )
        db.commit()
        return True
    job = job.model_copy(
        update={
            "status": "running",
            "attempts": job.attempts + 1,
            "available_at": now + timedelta(seconds=get_settings().ai_timeout_seconds + 45),
        }
    )
    draft_id, campus_id, user_id = draft.id, draft.campus_id, draft.reporter_id
    description, images = draft.state["fields"]["description"], draft.images
    _set_job(draft, job)
    db.commit()
    try:
        result = perception.analyze(db, provider, campus_id, user_id, description, tuple(images))
        status, message = "completed", None
    except AIUnavailableError as exc:
        result = None
        status = "retrying" if job.attempts < 2 and not provider.is_mock else "failed"
        message = exc.message
    except (BusinessRuleError, NotFoundError):
        result = None
        status, message = "failed", "The draft or its evidence is no longer available."
    except ConflictError:
        result = None
        status, message = (
            ("retrying" if job.attempts < 2 else "failed"),
            "Analysis is already running for this evidence.",
        )
    current = db.scalar(
        select(CampusReportDraft)
        .where(CampusReportDraft.id == draft_id)
        .options(defer(CampusReportDraft.images))
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if current is not None and _job(current) == job:
        final = job.model_copy(
            update={
                "status": status,
                "message": message,
                "available_at": utc_now() + timedelta(seconds=5),
            }
        )
        _set_job(current, final, result)
        db.commit()
    return True


def cancel_analysis(db: Session, campus_id: UUID, user_id: UUID, draft_id: UUID) -> None:
    require_membership(db, campus_id, user_id, Role.STUDENT, lock=True)
    draft = db.scalar(
        _owned(campus_id, user_id)
        .where(CampusReportDraft.id == draft_id)
        .options(defer(CampusReportDraft.images))
        .with_for_update()
    )
    job = _job(draft) if draft else None
    if draft is None or job is None:
        raise NotFoundError("Analysis job not found.")
    if job.status in {"queued", "running", "retrying"}:
        _set_job(draft, job.model_copy(update={"status": "cancelled"}))
        db.commit()


def purge_expired(db: Session) -> None:
    db.execute(
        delete(CampusReportDraft).where(CampusReportDraft.updated_at <= utc_now() - LIFETIME)
    )
    db.commit()
