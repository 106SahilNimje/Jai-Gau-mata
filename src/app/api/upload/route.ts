import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { getSession } from "@/lib/auth";
import { isFileTypeSupported } from "@/lib/file-validation";
import { prisma } from "@/lib/prisma";
import { getSocketIO } from "@/lib/io";
import { logActivity } from "@/lib/audit-logger";

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) return NextResponse.json({ error: "No file" }, { status: 400 });

    // Implement file size limit (10MB)
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "File too large (max 10MB)" }, { status: 400 });
    }

    // Validate file type (extensions and MIME types)
    if (!isFileTypeSupported(file.type || "application/octet-stream", file.name)) {
      return NextResponse.json({ error: "Unsupported file type" }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    
    const id = crypto.randomUUID();
    const safeName = `${id}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const uploadDir = path.join(process.cwd(), "uploads");

    await mkdir(uploadDir, { recursive: true });
    await writeFile(path.join(uploadDir, safeName), buffer);

    const fileUrl = `/api/files/${id}`;

    // Create file record in the database
    const uploadedFile = await prisma.uploadedFile.create({
      data: {
        id,
        url: fileUrl,
        name: file.name,
        type: file.type || "application/octet-stream",
        size: file.size,
        filePath: safeName,
        uploadedById: session.id,
      }
    });

    await logActivity({
      userId: session.id,
      userName: session.name,
      userRole: session.role,
      actionType: "FILE_UPLOAD",
      moduleName: "FILE",
      description: `Uploaded file "${uploadedFile.name}" (${(uploadedFile.size / 1024).toFixed(1)} KB)`,
      req: request,
    });

    const io = getSocketIO();
    if (io) {
      io.emit("file:uploaded", {
        id: uploadedFile.id,
        url: uploadedFile.url,
        name: uploadedFile.name,
        type: uploadedFile.type,
        size: uploadedFile.size,
        uploadedById: uploadedFile.uploadedById,
        createdAt: uploadedFile.createdAt,
      });
    }

    return NextResponse.json({
      id: uploadedFile.id,
      fileUrl: uploadedFile.url,
      fileName: uploadedFile.name,
      fileType: uploadedFile.type,
      size: uploadedFile.size,
    });
  } catch (err) {
    console.error("Upload failed", err);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
