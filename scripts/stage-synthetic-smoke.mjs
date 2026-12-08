import path from "node:path";

import { exportSyntheticEvaluation } from "../src/features/private-gallery/server/evaluation-handoff.mjs";

const root = path.resolve(".data/evaluation-handoff/synthetic-smoke/fixtures");
const directory = path.resolve(".data/evaluation-handoff/synthetic-smoke/job");
const galleryId = "synthetic-smoke";
const fixtures = ["dim", "small", "group"].map((id) => ({
  mediaId: `synthetic-${id}`,
  galleryId,
  revision: 1,
  synthetic: true,
  authorization: "authorized",
  approvedRoot: root,
  sourcePath: path.join(root, `${id}.png`),
}));
const query = {
  synthetic: true,
  authorization: "authorized",
  approvedRoot: root,
  sourcePath: path.join(root, "probe.png"),
  threshold: 0.363,
};
await exportSyntheticEvaluation({ galleryId, fixtures, query, directory });
