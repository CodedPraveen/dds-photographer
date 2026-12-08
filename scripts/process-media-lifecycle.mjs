import { processMediaLifecycleEvent } from "../src/features/admin/server/media-lifecycle.js";
import { prisma } from "../src/features/admin/server/prisma.js";

const now = new Date();
const events = await prisma.mediaLifecycleEvent.findMany({
  where: { OR: [
    { status: { in: ["PENDING", "RETRY"] }, availableAt: { lte: now } },
    { status: "PROCESSING", leaseUntil: { lt: now } },
  ] },
  orderBy: { createdAt: "asc" },
  take: 100,
  select: { id: true },
});

try {
  for (const event of events) {
    const result = await processMediaLifecycleEvent(prisma, event.id);
    console.info("Media lifecycle event", event.id, result.status);
  }
} finally {
  await prisma.$disconnect();
}
