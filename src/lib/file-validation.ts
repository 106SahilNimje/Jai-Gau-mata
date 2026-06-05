import path from "path";

// List of supported file extensions (lowercase, including the dot)
export const SUPPORTED_EXTENSIONS = [
  // Images
  ".jpg", ".jpeg", ".png", ".gif", ".webp",
  // Documents
  ".pdf", ".doc", ".docx", ".xlsx", ".pptx",
  // Archives
  ".zip", ".rar",
  // Videos
  ".mp4", ".mov", ".avi"
];

// Map of extensions to common MIME types
export const EXTENSION_MIME_MAP: Record<string, string[]> = {
  ".jpg": ["image/jpeg", "image/pjpeg"],
  ".jpeg": ["image/jpeg", "image/pjpeg"],
  ".png": ["image/png"],
  ".gif": ["image/gif"],
  ".webp": ["image/webp"],
  ".pdf": ["application/pdf"],
  ".doc": ["application/msword"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ".xlsx": ["application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ".pptx": ["application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  ".zip": ["application/zip", "application/x-zip-compressed", "multipart/x-zip"],
  ".rar": ["application/vnd.rar", "application/x-rar-compressed", "application/octet-stream"],
  ".mp4": ["video/mp4"],
  ".mov": ["video/quicktime"],
  ".avi": ["video/x-msvideo", "video/avi", "video/msvideo", "application/x-troff-msvideo"]
};

/**
 * Validates whether a file extension or MIME type is supported.
 */
export function isFileTypeSupported(mimeType: string, fileName: string): boolean {
  const cleanName = fileName.toLowerCase();
  
  // Find extension
  const dotIndex = cleanName.lastIndexOf(".");
  if (dotIndex === -1) return false;
  const ext = cleanName.slice(dotIndex);
  
  // Check if extension is in the supported list
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    return false;
  }

  // Validate MIME type
  const cleanMime = mimeType.toLowerCase();
  
  // Audio files (voice messages) are also supported natively in chat
  if (cleanMime.startsWith("audio/") || ext === ".webm" || ext === ".m4a" || ext === ".wav" || ext === ".mp3") {
    return true;
  }

  const expectedMimes = EXTENSION_MIME_MAP[ext];
  if (expectedMimes) {
    if (expectedMimes.includes(cleanMime)) return true;
    // Fallback: if MIME is octet-stream, we accept it based on extension
    if (cleanMime === "application/octet-stream") return true;
  }

  return false;
}

/**
 * Classifies a file into a category.
 */
export function getFileCategory(mimeType: string, fileName: string): "image" | "video" | "audio" | "document" | "archive" | "other" {
  const cleanMime = mimeType.toLowerCase();
  const cleanName = fileName.toLowerCase();
  const ext = cleanName.slice(cleanName.lastIndexOf("."));

  if (cleanMime.startsWith("image/") || [".jpg", ".jpeg", ".png", ".gif", ".webp"].includes(ext)) {
    return "image";
  }
  if (cleanMime.startsWith("video/") || [".mp4", ".mov", ".avi"].includes(ext)) {
    return "video";
  }
  if (cleanMime.startsWith("audio/") || [".webm", ".m4a", ".mp3", ".wav"].includes(ext)) {
    return "audio";
  }
  if ([".pdf", ".doc", ".docx", ".xlsx", ".pptx"].includes(ext)) {
    return "document";
  }
  if ([".zip", ".rar"].includes(ext)) {
    return "archive";
  }
  return "other";
}

/**
 * Formats a file size in bytes to a human-readable string.
 */
export function getFileSizeString(bytes: number): string {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}
