const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

export interface SharedMediaItem {
  id: string;
  fileUrl: string;
  fileName: string;
  fileType: string;
  createdAt: string;
  sender: { id: string; name: string };
}

export interface SharedLinkItem {
  id: string;
  url: string;
  preview: string;
  createdAt: string;
  sender: { id: string; name: string };
}

export function extractUrls(text: string): string[] {
  const matches = text.match(URL_REGEX);
  if (!matches) return [];
  return [...new Set(matches)];
}

export function isImageFile(fileType: string | null | undefined, fileName?: string | null) {
  if (fileType?.startsWith("image/")) return true;
  if (!fileName) return false;
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(fileName);
}

export function isDocumentFile(fileType: string | null | undefined, fileName?: string | null) {
  if (!fileName && !fileType) return false;
  if (isImageFile(fileType, fileName)) return false;
  return Boolean(fileType || fileName);
}

export function categorizeMessages(
  messages: {
    id: string;
    content: string;
    fileUrl: string | null;
    fileName: string | null;
    fileType: string | null;
    createdAt: Date | string;
    sender: { id: string; name: string };
  }[]
) {
  const photos: SharedMediaItem[] = [];
  const docs: SharedMediaItem[] = [];
  const links: SharedLinkItem[] = [];
  const seenLinks = new Set<string>();

  for (const msg of messages) {
    const createdAt =
      typeof msg.createdAt === "string" ? msg.createdAt : msg.createdAt.toISOString();

    if (msg.fileUrl) {
      const item: SharedMediaItem = {
        id: msg.id,
        fileUrl: msg.fileUrl,
        fileName: msg.fileName || "File",
        fileType: msg.fileType || "",
        createdAt,
        sender: msg.sender,
      };
      if (isImageFile(msg.fileType, msg.fileName)) {
        photos.push(item);
      } else {
        docs.push(item);
      }
    }

    for (const url of extractUrls(msg.content)) {
      const key = `${msg.id}:${url}`;
      if (seenLinks.has(key)) continue;
      seenLinks.add(key);
      links.push({
        id: `${msg.id}-${links.length}`,
        url,
        preview: msg.content.slice(0, 120),
        createdAt,
        sender: msg.sender,
      });
    }
  }

  return {
    photos: photos.reverse(),
    docs: docs.reverse(),
    links: links.reverse(),
  };
}
