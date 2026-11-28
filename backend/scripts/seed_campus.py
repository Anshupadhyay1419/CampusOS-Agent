"""Set up synthetic CampusOS accounts on the local development database."""

from getpass import getpass

from sqlalchemy import make_url, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.modules.auth.schemas import RegisterRequest
from app.modules.campus_operations import knowledge
from app.modules.campus_operations.configuration import publish
from app.modules.campus_operations.models import (
    CampusKnowledgeDocument,
    CampusMembership,
    CampusSite,
)
from app.modules.routing.contracts import RoutingConfiguration
from app.modules.users.models import User
from scripts.campus_demo_data import CATALOG, NORTH, ROUTING, SOUTH

DEMO_ACCOUNTS = (
    ("student", NORTH.id, None, "student"),
    ("facilities", NORTH.id, "facilities", "staff"),
    ("network", NORTH.id, "it", "staff"),
    ("admin", NORTH.id, None, "admin"),
    ("south-student", SOUTH.id, None, "student"),
)


def seed_campus(db: Session, password: str) -> None:
    for campus in (NORTH, SOUTH):
        site = db.get(CampusSite, campus.id)
        if site is None:
            db.add(CampusSite(id=campus.id, name=campus.name, is_demo=True))
        elif not site.is_demo:
            raise ValueError("Demo campus ID is already in use.")
        db.flush()
        publish(
            db,
            campus.id,
            CATALOG,
            RoutingConfiguration(
                version=ROUTING.version,
                departments=tuple(
                    item for item in ROUTING.departments if item.campus_id == campus.id
                ),
                policies=tuple(
                    item for item in ROUTING.policies if item.scope.campus_id == campus.id
                ),
            ),
        )
    db.flush()
    for username, campus_id, slug, role in DEMO_ACCOUNTS:
        email = f"{username}@campusos.example"
        user = db.scalar(select(User).where(User.email == email))
        if user is None:
            data = RegisterRequest(name=f"Demo {username}", email=email, password=password)
            user = User(
                name=data.name, email=data.email, password_hash=hash_password(data.password)
            )
            db.add(user)
            db.flush()
        else:
            if db.get(CampusMembership, (campus_id, user.id)) is None:
                raise ValueError("A demo email is already in use without its demo membership.")
            continue
        department_id = next(
            (
                item.id
                for item in ROUTING.departments
                if item.campus_id == campus_id and item.slug == slug
            ),
            None,
        )
        db.add(
            CampusMembership(
                campus_id=campus_id,
                user_id=user.id,
                department_id=department_id,
                role=role,
                active=True,
            )
        )
    db.commit()

    subject = "Demo guidance for furniture and network issues"
    if (
        db.scalar(
            select(CampusKnowledgeDocument.id)
            .where(
                CampusKnowledgeDocument.campus_id == NORTH.id,
                CampusKnowledgeDocument.title == subject,
            )
            .limit(1)
        )
        is None
    ):
        publisher = db.scalar(select(User).where(User.email == "admin@campusos.example"))
        assert publisher is not None
        knowledge.publish(
            db,
            NORTH.id,
            publisher.id,
            knowledge.DocumentInput(
                title=subject,
                body=(
                    "Synthetic guidance for Demo North Campus only. Broken chairs "
                    "should be inspected by Demo Facilities Management. For Wi-Fi outages, state "
                    "the hostel and which devices are affected for Demo IT and Network Services."
                ),
            ),
        )


def main() -> None:
    settings = get_settings()
    url = make_url(settings.database_url)
    if (
        settings.app_env != "development"
        or not settings.enable_simulation
        or url.host not in {"localhost", "127.0.0.1", "::1"}
    ):
        raise SystemExit("Demo seeding requires simulation-enabled local development.")
    password = getpass("Password for new demo accounts: ")
    with SessionLocal() as db:
        seed_campus(db, password)
    print("CampusOS demo accounts and policies are available. Existing passwords were preserved.")


if __name__ == "__main__":
    main()
