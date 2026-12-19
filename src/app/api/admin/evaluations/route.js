import { NextResponse } from "next/server";

import { getCurrentAdmin } from "@/features/admin/server/auth";
import { createEvaluationJob, getApprovedEvaluationCatalog } from "@/features/admin/server/evaluation-jobs";
import { isSameSiteOrigin } from "@/lib/url/is-same-origin";

export const runtime = "nodejs";

export async function POST(request) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  if (admin.role !== "MASTER_ADMIN") return NextResponse.json({ error: "Master Admin access required." }, { status: 403 });
  if (!isSameSiteOrigin(request.headers.get("origin"))) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  try {
    const job = await createEvaluationJob({ datasetId: body.datasetId, catalog: getApprovedEvaluationCatalog() });
    return NextResponse.json({ job }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Evaluation could not be staged." }, { status: 400 });
  }
}
