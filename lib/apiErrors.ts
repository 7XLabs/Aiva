import { NextResponse } from "next/server";
import { BrainError } from "./llm";

// Owner-facing AI features explain what's wrong instead of a bare 500.
export function aiErrorResponse(err: unknown, fallback: string): NextResponse {
  if (err instanceof BrainError) {
    const status = err.kind === "needs_key" ? 503 : 502;
    return NextResponse.json({ error: err.message, code: err.kind }, { status });
  }
  console.error(fallback, err);
  return NextResponse.json({ error: fallback }, { status: 500 });
}
