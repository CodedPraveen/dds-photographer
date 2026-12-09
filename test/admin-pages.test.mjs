import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const routes = ["media", "visitors", "analytics", "storage", "settings"];

for (const route of routes) {
  test(`${route} route checks admin access before reading data`, async () => {
    const source = await readFile(
      new URL(`../src/app/admin/${route}/page.js`, import.meta.url),
      "utf8",
    );
    assert.match(source, /await requireAdmin\(\)/);
    const authPosition = source.indexOf("await requireAdmin()");
    const queryPosition = source.search(/await prisma\.|await Promise\.all\(/);
    if (queryPosition >= 0) assert.ok(authPosition < queryPosition);
  });
}

test("visitor query selects gallery and registration time without contact fields", async () => {
  const source = await readFile(
    new URL("../src/app/admin/visitors/page.js", import.meta.url),
    "utf8",
  );
  const selection = source.match(
    /select: \{ id: true, createdAt: true, gallery: \{ select: \{ id: true, title: true \} \} \}/,
  );
  assert.ok(selection);
  assert.doesNotMatch(source, /visitor\.(name|mobile|email)/);
});

test("media preview uses the existing authorized route and excludes unavailable records", async () => {
  const source = await readFile(
    new URL("../src/app/admin/media/page.js", import.meta.url),
    "utf8",
  );
  assert.match(source, /item\.storageStatus === "READY" && !item\.trash/);
  assert.match(
    source,
    /\/api\/admin\/galleries\/\$\{encodeURIComponent\(item\.galleryId\)\}\/media\/\$\{encodeURIComponent\(item\.id\)\}/,
  );
  assert.doesNotMatch(source, /storageKey|secret|credential/i);
});

test("analytics counts only existing galleries, media and registrations", async () => {
  const source = await readFile(
    new URL("../src/app/admin/analytics/page.js", import.meta.url),
    "utf8",
  );
  assert.match(source, /prisma\.gallery\.count\(\)/);
  assert.match(source, /prisma\.galleryMedia\.count\(\)/);
  assert.match(source, /prisma\.galleryVisitor\.count\(\)/);
  assert.match(source, /Lifetime totals/);
});

test("gallery detail keeps the required section order and existing components", async () => {
  const source = await readFile(
    new URL("../src/app/admin/galleries/[id]/page.js", import.meta.url),
    "utf8",
  );
  const settings = source.indexOf("<h2>Gallery settings</h2>");
  const links = source.indexOf("<h2>Private Gallery Links</h2>");
  const media = source.indexOf(
    "<GalleryMediaManager galleryId={gallery.id} media={gallery.media} />",
  );
  const deletion = source.indexOf("<h2>Delete gallery</h2>");
  assert.ok(settings >= 0 && settings < links);
  assert.ok(links < media && media < deletion);
  assert.match(
    source,
    /<GalleryQrCode\s+galleryUrl=\{galleryUrl\}\s+qrDataUrl=\{qrDataUrl\}\s+posterUrl=/,
  );
  assert.match(source, /action=\{deleteGallery\.bind\(null, id\)\}/);
});

test("gallery media manager keeps the upload and uploaded photos sections", async () => {
  const source = await readFile(
    new URL(
      "../src/features/admin/components/GalleryMediaManager.jsx",
      import.meta.url,
    ),
    "utf8",
  );
  const upload = source.indexOf("<h2>Upload Photos</h2>");
  const uploaded = source.indexOf("Uploaded Photos");
  assert.ok(upload >= 0 && upload < uploaded);
  assert.doesNotMatch(source, />\s*Replace photo\s*<\/button>/);
  assert.match(source, /Delete photo/);
  assert.match(source, /Gallery photos/);
  assert.match(source, /mergeGalleryMedia/);
  assert.match(source, /const \[mediaItems, setMediaItems\]/);
  assert.match(source, /key=\{item\.id\}/);
});
