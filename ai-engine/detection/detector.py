from pathlib import Path
from fastapi import FastAPI
from pydantic import BaseModel
from preprocessing.preprocess import preprocess_road_image

app = FastAPI(title="RoadMind AI Inference Engine", version="1.0.0")
WEIGHTS_PATH = Path(__file__).resolve().parent.parent / "models" / "roadmind_yolov8.pt"

DAMAGE_CLASSES = {
    0: "POTHOLE",
    1: "ALLIGATOR_CRACK",
    2: "LONGITUDINAL_CRACK",
    3: "TRANSVERSE_CRACK",
    4: "EDGE_BREAK",
}


class DetectRequest(BaseModel):
    image_path: str


def estimate_severity(area_ratio: float, damage_type: str) -> str:
    if damage_type == "POTHOLE" and area_ratio >= 0.08:
        return "CRITICAL"
    if area_ratio >= 0.05:
        return "HIGH"
    if area_ratio >= 0.02:
        return "MEDIUM"
    return "LOW"


@app.post("/detect")
def detect_damage(req: DetectRequest):
    if not WEIGHTS_PATH.exists():
        # Clearly labeled DEMO MODE when trained YOLO weights are absent
        return {
            "inference_mode": "DEMO_MODE",
            "model_name": "RoadMind Demo Mode (No Trained Weights Found)",
            "primary_damage_type": "POTHOLE",
            "estimated_severity": "HIGH",
            "confidence_score": 0.0,
            "summary": "DEMO MODE: roadmind_yolov8.pt weights not present; returning illustrative placeholder box.",
            "detections": [
                {"label": "POTHOLE", "confidence": 0.0, "severity": "HIGH", "x": 25, "y": 40, "width": 50, "height": 40}
            ],
        }

    from ultralytics import YOLO

    img = preprocess_road_image(req.image_path)
    h, w, _ = img.shape
    model = YOLO(str(WEIGHTS_PATH))
    results = model.predict(img, conf=0.25, verbose=False)

    detections = []
    for box in results[0].boxes:
        cls_id = int(box.cls[0])
        conf = float(box.conf[0])
        x1, y1, x2, y2 = [float(v) for v in box.xyxy[0]]
        label = DAMAGE_CLASSES.get(cls_id, "POTHOLE")
        area_ratio = ((x2 - x1) * (y2 - y1)) / max(w * h, 1)
        sev = estimate_severity(area_ratio, label)
        detections.append(
            {
                "label": label,
                "confidence": round(conf, 3),
                "severity": sev,
                "x": round((x1 / w) * 100, 1),
                "y": round((y1 / h) * 100, 1),
                "width": round(((x2 - x1) / w) * 100, 1),
                "height": round(((y2 - y1) / h) * 100, 1),
            }
        )

    primary = detections[0] if detections else {"label": "NO_DAMAGE", "severity": "LOW", "confidence": 0.0}
    return {
        "inference_mode": "YOLO_PYTORCH",
        "model_name": WEIGHTS_PATH.name,
        "primary_damage_type": primary["label"],
        "estimated_severity": primary["severity"],
        "confidence_score": primary["confidence"],
        "detections": detections,
    }
