"""사진 파일 저장 (VM 디스크 볼륨 `PHOTO_STORAGE_DIR`, D-68).

- 저장 위치 `{sub SHA-256 앞 32자}/{UUID}.jpg` (사진 표 `ck_challenge_photos_storage_key`와 같은 모양)
- 쓰기는 같은 폴더의 임시 이름에 쓴 뒤 이름을 바꿈 (읽는 쪽이 반쯤 쓴 파일을 보지 않게)
- 경로를 만들기 전에 저장 위치 모양을 검사해 `..` 같은 경로 빠져나가기를 막음
"""

import hashlib
import logging
import os
import re
import shutil
import uuid
from pathlib import Path

from mealprep.prep.challenge.usecase.interfaces import PhotoFolderEraser, PhotoStorage

logger = logging.getLogger(__name__)

KEY_PATTERN = re.compile(r"^[0-9a-f]{32}/[0-9a-f-]{36}\.jpg$")
FOLDER_HASH_LENGTH = 32
TEMP_SUFFIX = ".tmp"


def folder_name(sub: str) -> str:
    """sub의 폴더 이름 (SHA-256 앞 32자, 원래 sub는 파일 이름에 드러나지 않음)."""
    return hashlib.sha256(sub.encode("utf-8")).hexdigest()[:FOLDER_HASH_LENGTH]


class LocalPhotoStorage(PhotoStorage, PhotoFolderEraser):
    """디스크 폴더에 사진을 둠.

    Args:
        root: 사진 폴더 (`PHOTO_STORAGE_DIR`)
    """

    def __init__(self, root: Path) -> None:
        self._root = root.resolve()

    def new_key(self, sub: str) -> str:
        """새 저장 위치."""
        return f"{folder_name(sub)}/{uuid.uuid4()}.jpg"

    def _resolve(self, key: str) -> Path | None:
        if not KEY_PATTERN.fullmatch(key):
            return None
        return self._root / key

    def save(self, key: str, data: bytes) -> None:
        """임시 이름으로 쓴 뒤 바꿈.

        Raises:
            ValueError: 저장 위치 모양이 틀림
            OSError: 디스크 쓰기 실패 (부른 쪽이 기록을 되돌림)
        """
        path = self._resolve(key)
        if path is None:
            raise ValueError("사진 저장 위치 모양이 틀림")
        path.parent.mkdir(parents=True, exist_ok=True)
        temp = path.with_name(path.name + TEMP_SUFFIX)
        temp.write_bytes(data)
        os.replace(temp, path)

    def delete(self, key: str) -> None:
        """파일을 지움 (없으면 넘어감, 실패는 로그만: 고아 파일은 탈퇴 때 폴더째 지워짐)."""
        path = self._resolve(key)
        if path is None:
            return
        try:
            path.unlink(missing_ok=True)
        except OSError:
            logger.warning("사진 파일 지우기 실패", extra={"fields": {"event": "photo_delete_failed"}})

    def path_of(self, key: str) -> Path | None:
        """파일이 있으면 경로."""
        path = self._resolve(key)
        if path is None or not path.is_file():
            return None
        return path

    def erase_folder(self, sub: str) -> bool:
        """그 사람 폴더를 지움 (없으면 성공)."""
        folder = self._root / folder_name(sub)
        try:
            shutil.rmtree(folder, ignore_errors=False)
        except FileNotFoundError:
            return True
        except OSError:
            logger.warning("사진 폴더 지우기 실패", extra={"fields": {"event": "photo_folder_erase_failed"}})
            return False
        return True
