import { NextResponse } from "next/server";

import { getEvaluationJob, runEvaluationJob } from "@/features/admin/server/evaluation-jobs";

export const runtime = "nodejs";

export async function GET(_request, { params }) {
  try { return NextResponse.json(await getEvaluationJob({ jobId: (await params).jobId })); }
  catch (error) { return NextResponse.json({ error: error.message || "Evaluation job unavailable." }, { status: error.message === "Unauthorized." ? 401 : 404 }); }
}

export async function POST(_request, { params }) {
  try { return NextResponse.json(await runEvaluationJob({ jobId: (await params).jobId })); }
  catch (error) { return NextResponse.json({ error: error.message || "Evaluation runner failed." }, { status: error.message === "Unauthorized." ? 401 : 409 }); }
}
