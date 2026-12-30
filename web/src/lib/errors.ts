const DEFAULT_ERROR = "Something went wrong. Please try again.";
const MAX_ERROR_CHARS = 300;

function usableText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && !text.includes("[object Object]") ? text : null;
}

function readMessage(err: unknown, depth = 0): string | null {
  const text = usableText(err);
  if (text) return text;
  if (typeof err !== "object" || err === null || depth > 3) return null;

  const { message, error, cause, code } = err as Record<string, unknown>;
  const nested =
    readMessage(message, depth + 1) ??
    readMessage(error, depth + 1) ??
    readMessage(cause, depth + 1);
  if (nested) return nested;
  return typeof code === "number" || usableText(code) ? `Request failed (code ${code}).` : null;
}

export function formatError(err: unknown, fallback = DEFAULT_ERROR): string {
  const text = readMessage(err) ?? fallback;
  return text.length > MAX_ERROR_CHARS ? `${text.slice(0, MAX_ERROR_CHARS - 1)}…` : text;
}
