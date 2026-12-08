export type ImageFormat = 'JPEG' | 'PNG' | 'WEBP' | 'HEIC' | 'UNKNOWN';

export type AiCategory =
  | 'C2PA / Content Credentials'
  | 'IPTC DigitalSourceType'
  | 'XMP AI / Generative Tag'
  | 'AI Prompt / Workflow'
  | 'AI Software Signature'
  | 'IPTC AI Credit / Caption';

export type RiskLevel = 'HIGH' | 'MEDIUM' | 'LOW' | 'CLEAN';

export interface AiFinding {
  id: string;
  category: AiCategory;
  segment: string; // e.g., "APP11 · JUMBF", "APP1 · XMP", "caBX", "tEXt", "EXIF · 0x0131"
  tag: string; // e.g., "iptcExt:DigitalSourceType", "c2pa.manifest"
  value: string;
  reason: string;
  byteImpact: number;
  risk: 'HIGH' | 'MEDIUM';
  optionKey: keyof ScrubOptions;
  removed?: boolean;
}

export interface PreservedField {
  id: string;
  group: 'Camera & Lens' | 'Exposure' | 'Color & Pixels' | 'Attribution & Date' | 'Location';
  tag: string;
  value: string;
  segment: string;
  isGps?: boolean;
}

export interface BinarySegmentInfo {
  id: string;
  name: string; // e.g., "APP1 (EXIF)", "APP11 (JUMBF/C2PA)", "IHDR", "caBX"
  marker: string; // e.g., "FF E1", "FF EB", "caBX", "XMP "
  offset: number;
  length: number;
  action: 'KEEP' | 'SURGICAL_EDIT' | 'STRIP';
  note: string;
}

export interface RawMetadataEntry {
  id: string;
  segment: string;
  marker: string;
  offset: number;
  length: number;
  rawText: string;
  isBinary: boolean;
}

export interface ScrubOptions {
  stripC2pa: boolean;
  stripIptcXmpAi: boolean;
  stripAiSoftwareAndPrompts: boolean;
  stripGps: boolean;
}

export interface ImageAnalysisResult {
  format: ImageFormat;
  mimeType: string;
  width: number;
  height: number;
  originalSize: number;
  aiFindings: AiFinding[];
  preservedFields: PreservedField[];
  segments: BinarySegmentInfo[];
  riskLevel: RiskLevel;
  riskSummary: string;
  hasGps: boolean;
}

export interface ScrubbedResult {
  cleanedBytes: Uint8Array;
  cleanedBlob: Blob;
  cleanedUrl: string;
  cleanedSize: number;
  bytesRemoved: number;
  removedCount: number;
  verification: ImageAnalysisResult;
  cleanedSha256?: string;
}

export interface ManagedImage {
  id: string;
  fileName: string;
  originalFile: File;
  originalBytes: Uint8Array;
  previewUrl: string;
  analysis: ImageAnalysisResult;
  scrubbed: ScrubbedResult | null;
  status: 'analyzed' | 'cleaned' | 'already_clean';
  sha256?: string;
  isEdited?: boolean;
  isSample?: boolean;
  sampleLabel?: string;
}
