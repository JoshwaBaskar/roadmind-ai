from pydantic import BaseModel, EmailStr, Field


class UserCreate(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(min_length=8)
    phone: str = ""


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class ReportCreate(BaseModel):
    title: str = Field(min_length=4, max_length=255)
    description: str = Field(min_length=6)
    damage_type: str = "POTHOLE"
    severity: str = "MEDIUM"
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    address: str = ""
    road_name: str = ""
    formatted_address: str = ""
    street_name: str = ""
    locality: str = ""
    city: str = ""
    taluk: str = ""
    district: str = ""
    state: str = ""
    pin_code: str = ""
    country: str = "India"
    location_source: str = Field(default="GPS", pattern="^(GPS|MANUAL)$")
    location_accuracy_meters: float | None = Field(default=None, ge=0)
    horizontal_accuracy_meters: float | None = Field(default=None, ge=0)
    location_timestamp: str | None = None
    original_gps_latitude: float | None = Field(default=None, ge=-90, le=90)
    original_gps_longitude: float | None = Field(default=None, ge=-180, le=180)
    original_gps_accuracy_meters: float | None = Field(default=None, ge=0)
    original_gps_timestamp: str | None = None
    location_confirmed: bool = True
    image_url: str


class InspectionCreate(BaseModel):
    verified_damage_type: str
    verified_severity: str
    status_decision: str = "VERIFIED"
    notes: str = ""
