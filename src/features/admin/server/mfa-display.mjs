import QRCode from "qrcode";

export async function renderMfaQr(provisioningUri, renderer = QRCode.toString) {
  // qrcode's UTF-8 renderer builds an Array from margin / 2. An odd margin
  // produces a fractional length and throws RangeError in Node on Windows.
  return renderer(provisioningUri, { type: "utf8", margin: 2 });
}
