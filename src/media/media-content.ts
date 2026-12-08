import { createHash } from "node:crypto";
import { TextDecoder } from "node:util";
import sharp from "sharp";
import { CommandFailure, objectInput } from "../platform/protected-commands.js";

export const maxMediaBytes = 3 * 1024 * 1024;
const imageKinds = ["image/jpeg", "image/png", "image/webp"] as const;
const documentKinds = [
  "application/pdf",
  "text/csv",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;
type ImageKind = (typeof imageKinds)[number];
type DocumentKind = (typeof documentKinds)[number];
export type MediaKind = ImageKind | DocumentKind;
export interface MediaDeclaration {
  readonly mime: MediaKind;
  readonly bytes: number;
  readonly digest: string;
}
export interface DocumentInspection {
  inspect(
    content: Buffer,
    mime: DocumentKind,
  ): Promise<"clean" | "rejected" | "pending">;
}

export function contentDigest(content: Buffer) {
  return createHash("sha256").update(content).digest("hex");
}

export function parseMediaDeclarations(value: unknown): MediaDeclaration[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 4)
    throw new CommandFailure(422, "INVALID_ATTACHMENTS");
  const declarations = value.map((item) => {
    const data = objectInput(item);
    if (
      Object.keys(data).length !== 3 ||
      typeof data.mime !== "string" ||
      ![...imageKinds, ...documentKinds].some(
        (accepted) => accepted === data.mime,
      ) ||
      !Number.isSafeInteger(data.bytes) ||
      Number(data.bytes) < 1 ||
      Number(data.bytes) > maxMediaBytes ||
      typeof data.digest !== "string" ||
      !/^[a-f0-9]{64}$/.test(data.digest)
    )
      throw new CommandFailure(422, "INVALID_ATTACHMENTS");
    return {
      mime: data.mime as MediaKind,
      bytes: Number(data.bytes),
      digest: data.digest,
    };
  });
  if (
    new Set(declarations.map(({ digest }) => digest)).size !==
    declarations.length
  )
    throw new CommandFailure(422, "INVALID_ATTACHMENTS");
  return declarations;
}

export function hasImageKind(kind: MediaKind): kind is ImageKind {
  return imageKinds.some((image) => image === kind);
}

export async function renderWebp(content: Buffer, mime: ImageKind) {
  const image = sharp(content, {
    limitInputPixels: 20_000_000,
    failOn: "warning",
  });
  const metadata = await image.metadata();
  if (metadata.format !== mime.split("/")[1] || (metadata.pages ?? 1) !== 1)
    throw new Error("Unsupported image content");
  const normal = await image
    .rotate()
    .resize({
      width: 2000,
      height: 2000,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 60 })
    .toBuffer();
  if (normal.length > maxMediaBytes) throw new Error("Image output too large");
  return normal;
}

export function matchesDocument(content: Buffer, mime: DocumentKind) {
  if (mime === "application/pdf")
    return content.subarray(0, 5).toString() === "%PDF-";
  if (mime === "application/vnd.ms-excel")
    return content.subarray(0, 8).toString("hex") === "d0cf11e0a1b11ae1";
  if (mime !== "text/csv")
    return content.subarray(0, 4).toString("hex") === "504b0304";
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(content);
    return (
      text.length > 0 &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)
    );
  } catch {
    return false;
  }
}
