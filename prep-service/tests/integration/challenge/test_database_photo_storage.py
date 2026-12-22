"""사진을 DB 표에 두는 방식 시험 (`PHOTO_STORAGE_BACKEND=database`, 이슈 11번)."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from mealprep.prep.challenge.gateway.photo_storage import DatabasePhotoStorage
from mealprep.prep.main import create_app
from mealprep.prep.shared.db import DatabaseSessionFactory

pytestmark = pytest.mark.integration


@pytest.fixture
def storage(db_engine):
    with db_engine.begin() as connection:
        connection.execute(text("truncate prep.photo_files"))
    yield DatabasePhotoStorage(DatabaseSessionFactory(db_engine))
    with db_engine.begin() as connection:
        connection.execute(text("truncate prep.photo_files"))


def test_저장하면_읽을_수_있고_지우면_없어지며_두번_지워도_괜찮음(storage):
    key = storage.new_key("sub-a")
    storage.save(key, b"\xff\xd8bytes\x00")
    assert storage.read(key) == b"\xff\xd8bytes\x00"
    storage.delete(key)
    storage.delete(key)
    assert storage.read(key) is None


@pytest.mark.parametrize("key", ["../evil.jpg", "a/b/c.jpg", ""])
def test_모양이_틀린_키는_저장하지_않음(storage, key):
    with pytest.raises(ValueError):
        storage.save(key, b"x")
    assert storage.read(key) is None


def test_폴더_지우기는_그_사용자_것만_지움(storage):
    mine, other = storage.new_key("sub-a"), storage.new_key("sub-b")
    storage.save(mine, b"1")
    storage.save(other, b"2")
    assert storage.erase_folder("sub-a") is True
    assert storage.read(mine) is None and storage.read(other) == b"2"
    assert storage.erase_folder("never-uploaded") is True


def test_프로필_사진을_올리고_보고_탈퇴하면_DB에서도_없어짐(
    storage, make_prep_settings, migrated_database_url, clock, seed, photo_dir
):
    import io

    from PIL import Image

    settings = make_prep_settings(
        database_url=migrated_database_url, photo_storage_dir=photo_dir, photo_storage_backend="database"
    )
    seed.member("db-photo", login_id="id_photo", nickname="사진")
    image = io.BytesIO()
    Image.new("RGB", (40, 40), "green").save(image, "JPEG")
    headers = {"X-Mealprep-User-Sub": "db-photo"}
    with TestClient(create_app(settings, clock=clock)) as client:
        saved = client.put(
            "/api/prep/members/me/profile-photo",
            files={"photo": ("me.jpg", image.getvalue(), "image/jpeg")},
            headers=headers,
        )
        assert saved.status_code == 200, saved.text
        got = client.get(f"/api/prep/profile-photos/{saved.json()['photoId']}", headers=headers)
        assert got.status_code == 200 and got.headers["content-type"] == "image/jpeg"
        assert got.content[:2] == b"\xff\xd8"
        assert not list(photo_dir.rglob("*.jpg"))
        assert client.delete("/api/prep/members/me", headers=headers).status_code == 204
    assert seed.scalar("select count(*) from prep.photo_files") == 0
