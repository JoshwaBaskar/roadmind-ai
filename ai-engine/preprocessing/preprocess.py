import cv2
import numpy as np


def preprocess_road_image(image_path: str, target_size: tuple[int, int] = (640, 640)) -> np.ndarray:
    """Load, apply CLAHE contrast normalization on luminance channel, and letterbox resize."""
    bgr = cv2.imread(image_path)
    if bgr is None:
        raise FileNotFoundError(f"Could not read image at {image_path}")

    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    l_chan, a_chan, b_chan = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    cl = clahe.apply(l_chan)
    enhanced_bgr = cv2.cvtColor(cv2.merge((cl, a_chan, b_chan)), cv2.COLOR_LAB2BGR)

    resized = cv2.resize(enhanced_bgr, target_size, interpolation=cv2.INTER_AREA)
    return resized
