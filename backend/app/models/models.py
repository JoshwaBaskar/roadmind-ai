from datetime import datetime
from geoalchemy2 import Geography
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, Numeric, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database.session import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="CITIZEN")
    phone: Mapped[str] = mapped_column(String(40), default="")
    department: Mapped[str] = mapped_column(String(150), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class RoadReport(Base):
    __tablename__ = "road_reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    tracking_code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    citizen_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    assigned_inspector_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    damage_type: Mapped[str] = mapped_column(String(64), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="SUBMITTED")
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    location: Mapped[str | None] = mapped_column(Geography(geometry_type="POINT", srid=4326), nullable=True)
    address: Mapped[str] = mapped_column(String(255), default="")
    road_name: Mapped[str] = mapped_column(String(150), default="")
    formatted_address: Mapped[str] = mapped_column(Text, default="")
    street_name: Mapped[str] = mapped_column(String(180), default="")
    locality: Mapped[str] = mapped_column(String(150), default="")
    city: Mapped[str] = mapped_column(String(120), default="")
    taluk: Mapped[str] = mapped_column(String(120), default="")
    district: Mapped[str] = mapped_column(String(120), default="")
    state: Mapped[str] = mapped_column(String(120), default="")
    pin_code: Mapped[str] = mapped_column(String(16), default="")
    country: Mapped[str] = mapped_column(String(64), default="India")
    location_source: Mapped[str] = mapped_column(String(16), default="GPS")
    location_accuracy_meters: Mapped[float | None] = mapped_column(Float, nullable=True)
    horizontal_accuracy_meters: Mapped[float | None] = mapped_column(Float, nullable=True)
    location_timestamp: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    original_gps_latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    original_gps_longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    original_gps_accuracy_meters: Mapped[float | None] = mapped_column(Float, nullable=True)
    original_gps_timestamp: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    location_confirmed: Mapped[bool] = mapped_column(Boolean, default=True)
    image_url: Mapped[str] = mapped_column(Text, nullable=False)
    is_potential_duplicate: Mapped[bool] = mapped_column(Boolean, default=False)
    duplicate_of_report_id: Mapped[int | None] = mapped_column(ForeignKey("road_reports.id"), nullable=True)
    duplicate_score: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    detections = relationship("DamageDetection", back_populates="report", cascade="all, delete-orphan")


class DamageDetection(Base):
    __tablename__ = "damage_detections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("road_reports.id", ondelete="CASCADE"), nullable=False)
    inference_mode: Mapped[str] = mapped_column(String(32), nullable=False)
    primary_damage_type: Mapped[str] = mapped_column(String(64), nullable=False)
    estimated_severity: Mapped[str] = mapped_column(String(16), nullable=False)
    confidence_score: Mapped[float] = mapped_column(Float, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    bboxes_json: Mapped[list] = mapped_column(JSONB, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    report = relationship("RoadReport", back_populates="detections")


class Inspection(Base):
    __tablename__ = "inspections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("road_reports.id", ondelete="CASCADE"), nullable=False)
    inspector_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    verified_damage_type: Mapped[str] = mapped_column(String(64), nullable=False)
    verified_severity: Mapped[str] = mapped_column(String(16), nullable=False)
    status_decision: Mapped[str] = mapped_column(String(32), nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="")
    ai_agreement: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class RepairTask(Base):
    __tablename__ = "repair_tasks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("road_reports.id", ondelete="CASCADE"), nullable=False)
    assigned_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    crew_name: Mapped[str] = mapped_column(String(150), nullable=False)
    priority: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="SCHEDULED")
    estimated_cost: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    actual_cost: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
