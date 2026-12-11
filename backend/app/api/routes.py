from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession
import httpx
from app.core.config import settings
from app.core.security import create_access_token, decode_access_token, hash_password, verify_password
from app.database.session import get_db
from app.models.models import Inspection, RoadReport, User
from app.schemas.schemas import InspectionCreate, LoginRequest, ReportCreate, UserCreate

router = APIRouter(prefix="/api")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    try:
        payload = decode_access_token(token)
        user_id = int(payload.get("sub"))
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
    res = await db.execute(select(User).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Inactive or missing user")
    return user


@router.get("/health")
async def health_check():
    return {"status": "ok", "service": "RoadMind FastAPI"}


@router.post("/auth/register", status_code=201)
async def register_citizen(payload: UserCreate, db: AsyncSession = Depends(get_db)):
    existing = await db.execute(select(User).where(User.email == payload.email.lower()))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email already registered")
    user = User(
        email=payload.email.lower(),
        name=payload.name.strip(),
        password_hash=hash_password(payload.password),
        role="CITIZEN",
        phone=payload.phone,
        department="Public Reporter",
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    token = create_access_token({"sub": str(user.id), "role": user.role})
    return {"token": token, "user": {"id": user.id, "email": user.email, "name": user.name, "role": user.role}}


@router.post("/auth/login")
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(User).where(User.email == payload.email.lower()))
    user = res.scalar_one_or_none()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_access_token({"sub": str(user.id), "role": user.role})
    return {"token": token, "user": {"id": user.id, "email": user.email, "name": user.name, "role": user.role}}


@router.post("/reports/check-duplicates")
async def check_spatial_duplicates(
    latitude: float,
    longitude: float,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    query = text(
        """
        SELECT id, tracking_code, title, status,
               ST_Distance(location, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography) AS distance_meters
        FROM road_reports
        WHERE ST_DWithin(location, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, :radius)
          AND created_at >= NOW() - (:hours * INTERVAL '1 hour')
          AND status NOT IN ('REJECTED', 'DUPLICATE', 'CLOSED')
        ORDER BY distance_meters ASC
        """
    )
    rows = (
        await db.execute(
            query,
            {
                "lat": latitude,
                "lng": longitude,
                "radius": settings.DUPLICATE_RADIUS_METERS,
                "hours": settings.DUPLICATE_WINDOW_HOURS,
            },
        )
    ).mappings().all()
    return {"duplicates": [dict(r) for r in rows]}


@router.get("/reports")
async def list_reports(db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    res = await db.execute(select(RoadReport).order_by(RoadReport.created_at.desc()))
    return {"reports": res.scalars().all()}


@router.post("/reports", status_code=201)
async def create_report(
    payload: ReportCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = RoadReport(
        tracking_code=f"RM-PG-{int(payload.latitude * 1000) % 1000}",
        citizen_id=current_user.id,
        title=payload.title,
        description=payload.description,
        damage_type=payload.damage_type,
        severity=payload.severity,
        latitude=payload.latitude,
        longitude=payload.longitude,
        address=payload.formatted_address or payload.address,
        road_name=payload.street_name or payload.road_name,
        formatted_address=payload.formatted_address or payload.address,
        street_name=payload.street_name or payload.road_name,
        locality=payload.locality,
        city=payload.city,
        taluk=payload.taluk,
        district=payload.district,
        state=payload.state,
        pin_code=payload.pin_code,
        country=payload.country or "India",
        location_source=payload.location_source,
        location_accuracy_meters=payload.horizontal_accuracy_meters if payload.horizontal_accuracy_meters is not None else payload.location_accuracy_meters,
        horizontal_accuracy_meters=payload.horizontal_accuracy_meters if payload.horizontal_accuracy_meters is not None else payload.location_accuracy_meters,
        original_gps_latitude=payload.original_gps_latitude,
        original_gps_longitude=payload.original_gps_longitude,
        original_gps_accuracy_meters=payload.original_gps_accuracy_meters,
        location_confirmed=payload.location_confirmed,
        image_url=payload.image_url,
    )
    db.add(report)
    await db.commit()
    await db.refresh(report)
    return {"report": report}


@router.post("/reports/{report_id}/inspections", status_code=201)
async def create_inspection(
    report_id: int,
    payload: InspectionCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in ("INSPECTOR", "ADMIN"):
        raise HTTPException(status_code=403, detail="Inspector or Admin role required")

    res = await db.execute(select(RoadReport).where(RoadReport.id == report_id))
    report = res.scalar_one_or_none()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")

    ai_agreed = report.damage_type == payload.verified_damage_type and report.severity == payload.verified_severity
    inspection = Inspection(
        report_id=report.id,
        inspector_id=current_user.id,
        verified_damage_type=payload.verified_damage_type,
        verified_severity=payload.verified_severity,
        status_decision=payload.status_decision,
        notes=payload.notes,
        ai_agreement=ai_agreed,
    )
    report.damage_type = payload.verified_damage_type
    report.severity = payload.verified_severity
    report.status = payload.status_decision
    db.add(inspection)
    await db.commit()
    return {"success": True, "ai_agreed": ai_agreed}


@router.post("/ai/detect")
async def proxy_ai_detection(image_url: str, _: User = Depends(get_current_user)):
    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(f"{settings.AI_ENGINE_URL}/detect", json={"image_url": image_url})
        if resp.status_code != 200:
            raise HTTPException(status_code=502, detail="AI engine error")
        return resp.json()
