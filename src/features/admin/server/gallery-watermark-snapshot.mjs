export async function createGalleryWithWatermarkSnapshot(tx, data) {
  const settings = await tx.studioSettings.findUnique({ where: { id: 1 } });
  return tx.gallery.create({
    data: { ...data, watermarkAssetId: settings?.currentWatermarkId || null },
  });
}
