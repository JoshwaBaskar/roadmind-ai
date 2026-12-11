import json
from pathlib import Path
from ultralytics import YOLO


def train_from_feedback_manifest(manifest_path: str, base_weights: str = "yolov8s.pt", epochs: int = 25):
    """Fine-tune YOLOv8 model from inspector-verified feedback dataset snapshot.
    Trained weights are written as a CANDIDATE artifact and NEVER auto-deployed without admin approval.
    """
    manifest = json.loads(Path(manifest_path).read_text())
    print(f"Loaded {len(manifest.get('samples', []))} inspector-verified samples for dataset {manifest.get('versionTag')}")

    model = YOLO(base_weights)
    results = model.train(
        data="roadmind_dataset.yaml",
        epochs=epochs,
        imgsz=640,
        project="runs/candidates",
        name=manifest.get("versionTag", "candidate"),
    )
    return results


if __name__ == "__main__":
    print("RoadMind Self-Learning Trainer ready. Pass a verified dataset manifest path to train.")
