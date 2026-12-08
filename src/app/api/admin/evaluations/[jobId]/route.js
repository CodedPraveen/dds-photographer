import { NextResponse } from "next/server";

import { getEvaluationJob } from "@/features/admin/server/evaluation-jobs";

export const runtime = "nodejs";

export async function GET(_request, { params }) {
  try { return NextResponse.json(await getEvaluationJob({ jobId: (await params).jobId })); }
  catch (error) { return NextResponse.json({ error: error.message || "Evaluation job unavailable." }, { status: error.message === "Unauthorized." ? 401 : 404 }); }
}
