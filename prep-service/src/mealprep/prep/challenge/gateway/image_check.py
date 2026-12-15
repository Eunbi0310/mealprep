"""사진 검사·다시 저장 (Pillow, D-68).

순서: 크기(설정 바이트 초과 413) → 올라온 형식 표시가 `image/jpeg`가 아니면 415 →
실제로 열어 JPEG가 아니거나 못 읽으면 415 → 긴 쪽이 설정 픽셀을 넘으면 400 →
회전 정보를 적용해 RGB로 바꿔 JPEG로 다시 저장 (찍은 곳·기기 정보 EXIF는 저장하지 않음).
열 때 크기만 먼저 보고 큰 그림은 풀지 않음 (압축 폭탄 방지).
"""

import io

from PIL import Image, ImageOps, UnidentifiedImageError

from mealprep.prep.challenge.domain.errors import PhotoDimensionsError, PhotoTooLargeError, PhotoTypeNotAllowedError
from mealprep.prep.challenge.usecase.interfaces import CheckedPhoto, PhotoChecker

JPEG_CONTENT_TYPE = "image/jpeg"
JPEG_FORMAT = "JPEG"


class PillowPhotoChecker(PhotoChecker):
    """Pillow로 사진을 검사하고 다시 저장함.

    Args:
        max_bytes: 한 장 상한 (`PHOTO_MAX_BYTES`)
        max_edge_px: 긴 쪽 상한 (`PHOTO_MAX_EDGE_PX`)
        jpeg_quality: 다시 저장할 JPEG 품질 (`PHOTO_JPEG_QUALITY`)
    """

    def __init__(self, max_bytes: int, max_edge_px: int, jpeg_quality: int) -> None:
        self._max_bytes = max_bytes
        self._max_edge_px = max_edge_px
        self._jpeg_quality = jpeg_quality

    def check(self, data: bytes, content_type: str | None) -> CheckedPhoto:
        """검사하고 다시 저장함."""
        if len(data) > self._max_bytes:
            raise PhotoTooLargeError()
        if (content_type or "").split(";")[0].strip().lower() != JPEG_CONTENT_TYPE:
            raise PhotoTypeNotAllowedError()
        try:
            image = Image.open(io.BytesIO(data))
            if image.format != JPEG_FORMAT:
                raise PhotoTypeNotAllowedError()
            if max(image.size) > self._max_edge_px:
                raise PhotoDimensionsError(self._max_edge_px)
            image.load()
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError, SyntaxError) as error:
            raise PhotoTypeNotAllowedError() from error
        upright = ImageOps.exif_transpose(image).convert("RGB")
        output = io.BytesIO()
        upright.save(output, format=JPEG_FORMAT, quality=self._jpeg_quality)
        return CheckedPhoto(data=output.getvalue(), width=upright.width, height=upright.height)
