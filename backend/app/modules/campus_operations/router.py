from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, UploadFile

from app.core.config import get_settings
from app.core.database import DbSession
from app.core.rate_limit import RateLimit
from app.integrations.storage.base import StorageService
from app.integrations.storage.factory import get_storage
from app.modules.auth.dependencies import CurrentUser
from app.modules.campus_operations import evidence, service
from app.modules.campus_operations.configuration import read_catalog
from app.modules.campus_operations.schemas import (
    CampusAccess,
    CatalogRead,
    EventRead,
    EvidenceRead,
    IncidentRead,
    NoticeRead,
    Role,
    SubmitIncident,
    TransitionCommand,
)

router = APIRouter(prefix="/campus", tags=["campus operations"])
Storage = Annotated[StorageService, Depends(get_storage)]


@router.get("", response_model=list[CampusAccess])
def workspaces(user: CurrentUser, db: DbSession):
    return service.memberships(db, user.id)


@router.get("/{campus_id}/notifications", response_model=list[NoticeRead])
def notices(campus_id: UUID, user: CurrentUser, db: DbSession):
    member = service.require_membership(db, campus_id, user.id)
    if (user.notification_preferences or {}).get("status_changes", True) is False:
        return []
    return service.list_notices(db, member)


@router.post("/{campus_id}/notifications/mark-read", status_code=204)
def mark_notices_read(
    campus_id: UUID, user: CurrentUser, db: DbSession, event_id: UUID | None = None
):
    member = service.require_membership(db, campus_id, user.id)
    service.mark_notices_read(db, member, event_id)


@router.get("/{campus_id}/catalog", response_model=CatalogRead)
def catalog(campus_id: UUID, user: CurrentUser, db: DbSession):
    member = service.require_membership(db, campus_id, user.id)
    return read_catalog(db, campus_id, include_departments=member.role == Role.ADMIN)


@router.get("/{campus_id}/incidents", response_model=list[IncidentRead])
def incidents(campus_id: UUID, user: CurrentUser, db: DbSession, offset: int = Query(0, ge=0)):
    member = service.require_membership(db, campus_id, user.id)
    return service.list_incidents(db, member, offset)


@router.post(
    "/{campus_id}/incidents",
    response_model=IncidentRead,
    status_code=201,
    dependencies=[Depends(RateLimit("campus-submission", times=20, seconds=60))],
)
def submit(campus_id: UUID, data: SubmitIncident, user: CurrentUser, db: DbSession):
    return service.submit(db, campus_id, user.id, data)


@router.get("/{campus_id}/incidents/{incident_id}", response_model=IncidentRead)
def incident(campus_id: UUID, incident_id: UUID, user: CurrentUser, db: DbSession):
    member = service.require_membership(db, campus_id, user.id)
    return service.get_incident(db, member, incident_id)


@router.get("/{campus_id}/incidents/{incident_id}/events", response_model=list[EventRead])
def events(campus_id: UUID, incident_id: UUID, user: CurrentUser, db: DbSession):
    member = service.require_membership(db, campus_id, user.id)
    return service.list_events(db, member, incident_id)


@router.get("/{campus_id}/incidents/{incident_id}/evidence", response_model=list[EvidenceRead])
def list_evidence(campus_id: UUID, incident_id: UUID, user: CurrentUser, db: DbSession):
    member = service.require_membership(db, campus_id, user.id)
    return evidence.list_files(db, member, incident_id)


@router.post(
    "/{campus_id}/incidents/{incident_id}/evidence",
    response_model=EvidenceRead,
    status_code=201,
    dependencies=[Depends(RateLimit("campus-evidence", times=20, seconds=60))],
)
def upload_evidence(
    campus_id: UUID,
    incident_id: UUID,
    file: UploadFile,
    user: CurrentUser,
    db: DbSession,
    storage: Storage,
):
    member = service.require_membership(db, campus_id, user.id, lock=True)
    return evidence.upload(
        db, storage, member, incident_id, file.file.read(get_settings().max_upload_bytes + 1)
    )


@router.get("/{campus_id}/incidents/{incident_id}/evidence/{evidence_id}")
def download_evidence(
    campus_id: UUID,
    incident_id: UUID,
    evidence_id: UUID,
    user: CurrentUser,
    db: DbSession,
    storage: Storage,
):
    member = service.require_membership(db, campus_id, user.id)
    content, mime = evidence.get_file(db, storage, member, incident_id, evidence_id)
    return Response(content, media_type=mime, headers={"Cache-Control": "no-store"})


@router.post(
    "/{campus_id}/incidents/{incident_id}/transitions",
    response_model=IncidentRead,
    dependencies=[Depends(RateLimit("campus-transition", times=60, seconds=60))],
)
def transition(
    campus_id: UUID,
    incident_id: UUID,
    command: TransitionCommand,
    user: CurrentUser,
    db: DbSession,
):
    return service.transition(db, campus_id, user.id, incident_id, command)
