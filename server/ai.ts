import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import { UPLOADS_DIR } from './security.ts';

export type DamageType =
  | 'POTHOLE'
  | 'ALLIGATOR_CRACK'
  | 'LONGITUDINAL_CRACK'
  | 'TRANSVERSE_CRACK'
  | 'EDGE_BREAK'
  | 'SURFACE_EROSION'
  | 'NO_DAMAGE';

export type SeverityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface BoundingBoxPrediction {
  label: DamageType;
  confidence: number;
  severity: SeverityLevel;
  // Normalized percentage coordinates (0 to 100) for overlay rendering
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DetectionResult {
  inferenceMode: 'GEMINI_VISION' | 'DEMO_MODE';
  modelName: string;
  primaryDamageType: DamageType;
  estimatedSeverity: SeverityLevel;
  confidenceScore: number;
  summary: string;
  detections: BoundingBoxPrediction[];
  disclaimer: string | null;
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 10);
}

function loadImageBytes(imageDataOrUrl: string): { mimeType: string; base64: string } {
  const dataMatch = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(imageDataOrUrl.trim());
  if (dataMatch) {
    return {
      mimeType: dataMatch[1] === 'image/jpg' ? 'image/jpeg' : dataMatch[1],
      base64: dataMatch[2],
    };
  }

  if (imageDataOrUrl.startsWith('/uploads/')) {
    const filename = path.basename(imageDataOrUrl);
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
      const buf = fs.readFileSync(resolved);
      const ext = path.extname(filename).toLowerCase();
      const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return { mimeType, base64: buf.toString('base64') };
    }
  }

  if (imageDataOrUrl.startsWith('/src/assets/images/')) {
    const assetsDir = path.resolve(process.cwd(), 'src', 'assets', 'images');
    const filename = path.basename(imageDataOrUrl);
    const resolved = path.resolve(assetsDir, filename);
    if (resolved.startsWith(assetsDir + path.sep) && fs.existsSync(resolved)) {
      const buf = fs.readFileSync(resolved);
      return { mimeType: 'image/jpeg', base64: buf.toString('base64') };
    }
  }

  throw new Error('Unable to read image payload for AI analysis.');
}

export async function analyzeRoadImageWithGemini(imageDataOrUrl: string): Promise<DetectionResult> {
  if (!isGeminiConfigured()) {
    const err = new Error(
      'GEMINI_API_KEY is not configured in server secrets. You can set GEMINI_API_KEY or run the clearly labeled Demo Mode.'
    ) as Error & { code?: string; statusCode?: number };
    err.code = 'GEMINI_KEY_MISSING';
    err.statusCode = 503;
    throw err;
  }

  const { mimeType, base64 } = loadImageBytes(imageDataOrUrl);

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const prompt = `You are a civil road infrastructure inspection vision system.
Analyze the provided road/pavement photograph carefully.
Identify all visible road surface damage regions (potholes, alligator cracks, longitudinal cracks, transverse cracks, edge breaks, or surface erosion).
Return bounding box coordinates as percentages of image width and height (x, y, width, height each from 0 to 100, where x,y is the top-left corner).
Estimate overall damage severity (CRITICAL, HIGH, MEDIUM, or LOW) and your confidence (0.0 to 1.0) based strictly on visual evidence in the photo.
If the pavement appears newly repaired or undamaged, classify primaryDamageType as NO_DAMAGE with LOW severity and empty detections.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          primaryDamageType: {
            type: Type.STRING,
            description:
              'One of: POTHOLE, ALLIGATOR_CRACK, LONGITUDINAL_CRACK, TRANSVERSE_CRACK, EDGE_BREAK, SURFACE_EROSION, NO_DAMAGE',
          },
          estimatedSeverity: {
            type: Type.STRING,
            description: 'One of: CRITICAL, HIGH, MEDIUM, LOW',
          },
          confidenceScore: {
            type: Type.NUMBER,
            description: 'Confidence score from 0.0 to 1.0',
          },
          summary: {
            type: Type.STRING,
            description: 'Concise civil engineering observation of the pavement condition.',
          },
          detections: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
                severity: { type: Type.STRING },
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
                width: { type: Type.NUMBER },
                height: { type: Type.NUMBER },
              },
            },
          },
        },
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as {
    primaryDamageType?: string;
    estimatedSeverity?: string;
    confidenceScore?: number;
    summary?: string;
    detections?: Array<{
      label?: string;
      confidence?: number;
      severity?: string;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
    }>;
  };

  const validTypes: DamageType[] = [
    'POTHOLE',
    'ALLIGATOR_CRACK',
    'LONGITUDINAL_CRACK',
    'TRANSVERSE_CRACK',
    'EDGE_BREAK',
    'SURFACE_EROSION',
    'NO_DAMAGE',
  ];
  const validSeverities: SeverityLevel[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

  const normalizeType = (val?: string): DamageType =>
    validTypes.includes(val as DamageType) ? (val as DamageType) : 'POTHOLE';
  const normalizeSeverity = (val?: string): SeverityLevel =>
    validSeverities.includes(val as SeverityLevel) ? (val as SeverityLevel) : 'MEDIUM';

  const detections: BoundingBoxPrediction[] = (parsed.detections ?? []).map((d) => ({
    label: normalizeType(d.label),
    confidence: Math.min(1, Math.max(0, Number(d.confidence ?? 0.75))),
    severity: normalizeSeverity(d.severity),
    x: Math.min(95, Math.max(0, Number(d.x ?? 20))),
    y: Math.min(95, Math.max(0, Number(d.y ?? 20))),
    width: Math.min(100, Math.max(5, Number(d.width ?? 30))),
    height: Math.min(100, Math.max(5, Number(d.height ?? 30))),
  }));

  return {
    inferenceMode: 'GEMINI_VISION',
    modelName: 'gemini-4-hydrogen (Vision)',
    primaryDamageType: normalizeType(parsed.primaryDamageType),
    estimatedSeverity: normalizeSeverity(parsed.estimatedSeverity),
    confidenceScore: Math.min(1, Math.max(0, Number(parsed.confidenceScore ?? 0.8))),
    summary:
      parsed.summary?.trim() ||
      'Road surface evaluated by Gemini Vision multimodal pavement analyzer.',
    detections,
    disclaimer: null,
  };
}

export function runDemoModeDetection(hintText = ''): DetectionResult {
  const lower = hintText.toLowerCase();
  const isCrack = lower.includes('crack') || lower.includes('alligator') || lower.includes('fissure');
  const isEdge = lower.includes('edge') || lower.includes('curb') || lower.includes('shoulder');

  if (isCrack) {
    return {
      inferenceMode: 'DEMO_MODE',
      modelName: 'RoadMind Demo Detector (No Trained Weights)',
      primaryDamageType: 'ALLIGATOR_CRACK',
      estimatedSeverity: 'HIGH',
      confidenceScore: 0.0,
      summary:
        'DEMO MODE: Simulated alligator fatigue crack bounding box generated because trained YOLO weights or live vision inference were bypassed.',
      detections: [
        {
          label: 'ALLIGATOR_CRACK',
          confidence: 0.0,
          severity: 'HIGH',
          x: 18,
          y: 26,
          width: 58,
          height: 52,
        },
      ],
      disclaimer:
        'DEMO MODE ACTIVE: No trained PyTorch/YOLO model weights are loaded in this preview. Values are illustrative placeholders—requires inspector verification.',
    };
  }

  if (isEdge) {
    return {
      inferenceMode: 'DEMO_MODE',
      modelName: 'RoadMind Demo Detector (No Trained Weights)',
      primaryDamageType: 'EDGE_BREAK',
      estimatedSeverity: 'MEDIUM',
      confidenceScore: 0.0,
      summary:
        'DEMO MODE: Simulated shoulder edge break region generated for workflow preview. Requires field inspector verification.',
      detections: [
        {
          label: 'EDGE_BREAK',
          confidence: 0.0,
          severity: 'MEDIUM',
          x: 12,
          y: 48,
          width: 44,
          height: 36,
        },
      ],
      disclaimer:
        'DEMO MODE ACTIVE: No trained PyTorch/YOLO model weights are loaded in this preview. Values are illustrative placeholders—requires inspector verification.',
    };
  }

  return {
    inferenceMode: 'DEMO_MODE',
    modelName: 'RoadMind Demo Detector (No Trained Weights)',
    primaryDamageType: 'POTHOLE',
    estimatedSeverity: 'CRITICAL',
    confidenceScore: 0.0,
    summary:
      'DEMO MODE: Simulated pothole detection region generated for workflow preview. Confidence is marked 0.00 because no trained weights were executed.',
    detections: [
      {
        label: 'POTHOLE',
        confidence: 0.0,
        severity: 'CRITICAL',
        x: 24,
        y: 38,
        width: 54,
        height: 42,
      },
    ],
    disclaimer:
      'DEMO MODE ACTIVE: No trained PyTorch/YOLO model weights are loaded in this preview. Values are illustrative placeholders—requires inspector verification.',
  };
}
