from ultralytics import YOLO


def evaluate_candidate(weights_path: str, dataset_yaml: str = "roadmind_dataset.yaml") -> dict:
    """Evaluate candidate YOLO weights and return precision, recall, and mAP@50 for Admin review."""
    model = YOLO(weights_path)
    metrics = model.val(data=dataset_yaml, imgsz=640, verbose=False)
    return {
        "precision": round(float(metrics.box.mp), 4),
        "recall": round(float(metrics.box.mr), 4),
        "map50": round(float(metrics.box.map50), 4),
        "map50_95": round(float(metrics.box.map), 4),
    }
