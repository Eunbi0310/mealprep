"""사진 파일 저장 (`PHOTO_STORAGE_BACKEND`).

- `local`: 디스크 폴더 `PHOTO_STORAGE_DIR` (D-68). 쓰기는 임시 이름에 쓴 뒤 이름을 바꿈
- `database`: 표 `photo_files`. 디스크가 다시 켜질 때 지워지는 무료 서버(Render)용
- 저장 위치 `{sub SHA-256 앞 32자}/{UUID}.jpg` (사진 표 `ck_challenge_photos_storage_key`와 같은 모양)
- 경로를 만들기 전에 저장 위치 모양을 검사해 `..` 같은 경로 빠져나가기를 막음
"""

import hashlib
import logging
import os
import re
import shutil
import uuid
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import delete, insert, select
from sqlalchemy.exc import SQLAlchemyError

from mealprep.prep.challenge.gateway.rows import PhotoFileRow
from mealprep.prep.challenge.usecase.interfaces import PhotoFolderEraser, PhotoStorage
from mealprep.prep.shared.db import DatabaseSessionFactory

logger = logging.getLogger(__name__)

KEY_PATTERN = re.compile(r"^[0-9a-f]{32}/[0-9a-f-]{36}\.jpg$")
FOLDER_HASH_LENGTH = 32
TEMP_SUFFIX = ".tmp"


def folder_name(sub: str) -> str:
    """sub의 폴더 이름 (SHA-256 앞 32자, 원래 sub는 파일 이름에 드러나지 않음)."""
    return hashlib.sha256(sub.encode("utf-8")).hexdigest()[:FOLDER_HASH_LENGTH]


def new_photo_key(sub: str) -> str:
    """새 저장 위치 `{폴더}/{UUID}.jpg`."""
    return f"{folder_name(sub)}/{uuid.uuid4()}.jpg"


class StoredPhotos(PhotoStorage, PhotoFolderEraser):
    """사진 저장 + 탈퇴 때 지우기 (두 저장 방식의 공통 모양)."""

    def new_key(self, sub: str) -> str:
        """새 저장 위치."""
        return new_photo_key(sub)


class LocalPhotoStorage(StoredPhotos):
    """디스크 폴더에 사진을 둠.

    Args:
        root: 사진 폴더 (`PHOTO_STORAGE_DIR`)
    """

    def __init__(self, root: Path) -> None:
        self._root = root.resolve()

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

    def read(self, key: str) -> bytes | None:
        """파일이 있으면 바이트."""
        path = self._resolve(key)
        if path is None:
            return None
        try:
            return path.read_bytes()
        except FileNotFoundError:
            return None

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


class DatabasePhotoStorage(StoredPhotos):
    """DB 표 `photo_files`에 사진을 둠.

    디스크 저장과 같은 차례(쓰기 → 줄 확정 → 옛 파일 지움)를 지키려고 부른 쪽 트랜잭션과 다른 연결을 씀.

    Args:
        session_factory: 세션 공장
    """

    def __init__(self, session_factory: DatabaseSessionFactory) -> None:
        self._engine = session_factory.engine

    def save(self, key: str, data: bytes) -> None:
        """한 줄을 넣고 바로 확정함.

        Raises:
            ValueError: 저장 위치 모양이 틀림
            SQLAlchemyError: DB 쓰기 실패 (부른 쪽이 기록을 되돌림)
        """
        if not KEY_PATTERN.fullmatch(key):
            raise ValueError("사진 저장 위치 모양이 틀림")
        with self._engine.begin() as connection:
            connection.execute(
                insert(PhotoFileRow).values(
                    storage_key=key, folder=key.split("/")[0], data=data, created_at=datetime.now(UTC)
                )
            )

    def delete(self, key: str) -> None:
        """줄을 지움 (없으면 넘어감, 실패는 로그만: 남은 줄은 탈퇴 때 함께 지워짐)."""
        try:
            with self._engine.begin() as connection:
                connection.execute(delete(PhotoFileRow).where(PhotoFileRow.storage_key == key))
        except SQLAlchemyError:
            logger.warning("사진 파일 지우기 실패", extra={"fields": {"event": "photo_delete_failed"}})

    def read(self, key: str) -> bytes | None:
        """줄이 있으면 바이트."""
        with self._engine.connect() as connection:
            return connection.execute(
                select(PhotoFileRow.data).where(PhotoFileRow.storage_key == key)
            ).scalar_one_or_none()

    def erase_folder(self, sub: str) -> bool:
        """그 사람 사진을 모두 지움 (없으면 성공)."""
        try:
            with self._engine.begin() as connection:
                connection.execute(delete(PhotoFileRow).where(PhotoFileRow.folder == folder_name(sub)))
        except SQLAlchemyError:
            logger.warning("사진 폴더 지우기 실패", extra={"fields": {"event": "photo_folder_erase_failed"}})
            return False
        return True
