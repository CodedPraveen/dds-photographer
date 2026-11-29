from __future__ import annotations

import struct
import zlib
from pathlib import Path

import numpy as np


MAX_IMAGE_BYTES = 25 * 1024 * 1024
MAX_IMAGE_EDGE = 4096
MAX_IMAGE_PIXELS = 4_000_000
_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


class ImageError(ValueError):
    pass


def _check_dimensions(height: int, width: int) -> None:
    if height <= 0 or width <= 0:
        raise ImageError("empty image")
    if max(height, width) > MAX_IMAGE_EDGE or height * width > MAX_IMAGE_PIXELS:
        raise ImageError("image dimensions exceed evaluation limits")


def validate_bgr(image: np.ndarray) -> np.ndarray:
    if not isinstance(image, np.ndarray) or image.ndim != 3 or image.shape[2] != 3 or image.dtype != np.uint8:
        raise ImageError("expected an 8-bit three-channel BGR image")
    _check_dimensions(*image.shape[:2])
    return np.ascontiguousarray(image)


def _check_png_pixels(chunks: list[memoryview], height: int, width: int) -> None:
    stride = width * 3 + 1  # Each scanline starts with a PNG filter byte.
    expected = height * stride
    decoder = zlib.decompressobj()
    try:
        pixels = decoder.decompress(b"".join(chunks), expected + 1)
    except zlib.error:
        raise ImageError("corrupt PNG image data") from None
    if (len(pixels) != expected or not decoder.eof or decoder.unused_data
            or decoder.unconsumed_tail or max(pixels[::stride]) > 4):
        raise ImageError("invalid PNG scanlines")


def _png_dimensions(data: bytes) -> tuple[int, int]:
    if len(data) < 33 or data[:8] != _PNG_SIGNATURE or data[8:16] != b"\x00\x00\x00\rIHDR":
        raise ImageError("expected a PNG image")
    width, height = struct.unpack_from(">II", data, 16)
    _check_dimensions(height, width)
    if data[24:29] != b"\x08\x02\x00\x00\x00":
        raise ImageError("expected an 8-bit, non-interlaced RGB PNG")

    # Accept the minimal PNG layout and reject embedded metadata, animation,
    # transparency and extra data before handing the image to the decoder.
    view = memoryview(data)
    if zlib.crc32(view[12:29]) != struct.unpack_from(">I", data, 29)[0]:
        raise ImageError("invalid PNG header checksum")

    # The header is consumed. Only a consecutive run of IDAT chunks and a
    # single, empty terminal IEND can follow it.
    offset = 33
    chunks = []
    for _ in range(4095):
        if offset + 12 > len(data):
            break
        length, kind = struct.unpack_from(">I4s", data, offset)
        crc_offset = offset + 8 + length
        end = crc_offset + 4
        if end > len(data) or zlib.crc32(view[offset + 4:crc_offset]) != struct.unpack_from(">I", data, crc_offset)[0]:
            break
        if kind == b"IEND":
            if length == 0 and end == len(data) and any(chunks):
                _check_png_pixels(chunks, height, width)
                return height, width
            break
        if kind != b"IDAT":
            break
        chunks.append(view[offset + 8:crc_offset])
        offset = end
    raise ImageError("malformed or unsupported PNG")


def preprocess_image(source: np.ndarray | bytes) -> np.ndarray:
    """Return contiguous uint8 BGR from an already decoded array or supported PNG bytes."""
    if isinstance(source, np.ndarray):
        return validate_bgr(source)
    if not isinstance(source, bytes) or not source or len(source) > MAX_IMAGE_BYTES:
        raise ImageError("unsupported, empty or oversized image input")
    height, width = _png_dimensions(source)
    import cv2

    try:
        image = cv2.imdecode(np.frombuffer(source, dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    except cv2.error:
        raise ImageError("invalid or corrupt PNG") from None
    image = validate_bgr(image)
    if image.shape[:2] != (height, width):
        raise ImageError("PNG dimensions do not match the decoded image")
    return image


def load_png(path: Path) -> np.ndarray:
    """Read only a bounded PNG payload from an authorized evaluation path."""
    try:
        with path.open("rb") as stream:
            data = stream.read(MAX_IMAGE_BYTES + 1)
    except (OSError, ValueError):
        raise ImageError("evaluation image could not be read") from None
    return preprocess_image(data)
