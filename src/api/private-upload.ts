import {
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from "@nestjs/common";
import type { IncomingMessage } from "node:http";
import { maxMediaBytes } from "../media/media-content.js";
import { CommandFailure } from "../platform/protected-commands.js";

async function readContent(request: IncomingMessage, length: number) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  const timer = setTimeout(() => request.destroy(), 12_000);
  try {
    for await (const chunk of request) {
      if (!Buffer.isBuffer(chunk))
        throw new CommandFailure(422, "MEDIA_CONTENT_CHANGED");
      bytes += chunk.length;
      if (bytes > length) throw new PayloadTooLargeException();
      chunks.push(chunk);
    }
  } finally {
    clearTimeout(timer);
  }
  if (bytes !== length) throw new CommandFailure(422, "MEDIA_CONTENT_CHANGED");
  return Buffer.concat(chunks, bytes);
}

export function privateUpload(request: IncomingMessage) {
  const headers = request.headers;
  if (
    headers["content-type"] !== "application/octet-stream" ||
    (headers["content-encoding"] && headers["content-encoding"] !== "identity")
  )
    throw new UnsupportedMediaTypeException();
  const length = Number(headers["content-length"]);
  if (!Number.isSafeInteger(length) || length < 1)
    throw new CommandFailure(422, "MEDIA_LENGTH_REQUIRED");
  if (length > maxMediaBytes) throw new PayloadTooLargeException();
  return { length, read: () => readContent(request, length) };
}
