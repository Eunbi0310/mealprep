"""사진 검사·저장·지우기 시험 (Pillow와 임시 폴더, DB 없음, TC-124 ~ TC-129·TC-134)."""

import io

import pytest
from PIL import Image

from mealprep.prep.challenge.domain.errors import PhotoDimensionsError, PhotoTooLargeError, PhotoTypeNotAllowedError
from mealprep.prep.challenge.gateway.image_check import PillowPhotoChecker
from mealprep.prep.challenge.gateway.photo_storage import LocalPhotoStorage, folder_name

MAX_BYTES = 1_048_576


def jpeg(width: int = 400, height: int = 300, exif: bool = False, orientation: int | None = None) -> bytes:
    image = Image.new("RGB", (width, height), (120, 60, 30))
    info = Image.Exif()
    if exif:
        info[0x010F] = "SomeCamera"
    if orientation:
        info[0x0112] = orientation
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", exif=info)
    return buffer.getvalue()


@pytest.fixture
def checker() -> PillowPhotoChecker:
    return PillowPhotoChecker(max_bytes=MAX_BYTES, max_edge_px=1080, jpeg_quality=85)


def test_정상_JPEG는_통과하고_크기를_돌려줌(checker):
    checked = checker.check(jpeg(640, 480), "image/jpeg")

    assert (checked.width, checked.height) == (640, 480)
    assert Image.open(io.BytesIO(checked.data)).format == "JPEG"


def test_다시_저장하면_EXIF가_없음(checker):
    checked = checker.check(jpeg(exif=True), "image/jpeg")

    assert not Image.open(io.BytesIO(checked.data)).getexif()


def test_회전_정보는_적용해_가로_세로가_바뀜(checker):
    checked = checker.check(jpeg(400, 300, orientation=6), "image/jpeg")

    assert (checked.width, checked.height) == (300, 400)


def test_설정_바이트를_넘으면_413_경계는_통과(checker):
    exact = jpeg() + b"\0" * (MAX_BYTES - len(jpeg()))
    assert len(exact) == MAX_BYTES
    checker.check(exact, "image/jpeg")
    with pytest.raises(PhotoTooLargeError):
        checker.check(exact + b"\0", "image/jpeg")


@pytest.mark.parametrize("label", [None, "image/png", "text/plain", "IMAGE/JPEG "])
def test_형식_표시가_image_jpeg가_아니면_415(checker, label):
    if label == "IMAGE/JPEG ":
        checker.check(jpeg(), label)  # 대소문자·빈칸은 정리해 받음
        return
    with pytest.raises(PhotoTypeNotAllowedError):
        checker.check(jpeg(), label)


def test_표시는_JPEG여도_실제가_PNG이거나_깨졌으면_415(checker):
    buffer = io.BytesIO()
    Image.new("RGB", (10, 10)).save(buffer, format="PNG")

    with pytest.raises(PhotoTypeNotAllowedError):
        checker.check(buffer.getvalue(), "image/jpeg")
    with pytest.raises(PhotoTypeNotAllowedError):
        checker.check(b"\xff\xd8\xff broken", "image/jpeg")
    with pytest.raises(PhotoTypeNotAllowedError):
        checker.check(b"", "image/jpeg")


def test_긴_쪽이_1080을_넘으면_400이고_1080은_통과(checker):
    checker.check(jpeg(1080, 10), "image/jpeg")
    checker.check(jpeg(10, 1080), "image/jpeg")
    for size in ((1081, 10), (10, 1081)):
        with pytest.raises(PhotoDimensionsError) as error:
            checker.check(jpeg(*size), "image/jpeg")
        assert error.value.status_code == 400


# ---------------------------------------------------------------- 저장


def test_키는_해시_폴더_uuid_jpg이고_사용자_번호가_드러나지_않음(tmp_path):
    storage = LocalPhotoStorage(tmp_path)

    key = storage.new_key("kakao_1234")

    folder, name = key.split("/")
    assert folder == folder_name("kakao_1234") and len(folder) == 32
    assert "kakao" not in key and name.endswith(".jpg")
    assert storage.new_key("kakao_1234") != key


def test_저장하면_읽을_수_있고_지우면_없어지며_두번_지워도_괜찮음(tmp_path):
    storage = LocalPhotoStorage(tmp_path)
    key = storage.new_key("sub-a")

    storage.save(key, b"bytes")
    assert storage.path_of(key).read_bytes() == b"bytes"
    assert not list((tmp_path / folder_name("sub-a")).glob("*.tmp*"))
    storage.delete(key)
    storage.delete(key)
    assert storage.path_of(key) is None


@pytest.mark.parametrize("key", ["../evil.jpg", "a/b/c.jpg", "/etc/passwd", "ab/cd.png", "..\\x", ""])
def test_모양이_틀린_키는_경로를_열지_않음(tmp_path, key):
    storage = LocalPhotoStorage(tmp_path)

    assert storage.path_of(key) is None
    storage.delete(key)  # 던지지 않음
    with pytest.raises(ValueError):
        storage.save(key, b"x")


def test_폴더_지우기는_그_사용자_것만_지우고_없는_폴더도_성공(tmp_path):
    storage = LocalPhotoStorage(tmp_path)
    mine, other = storage.new_key("sub-a"), storage.new_key("sub-b")
    storage.save(mine, b"1")
    storage.save(other, b"2")

    assert storage.erase_folder("sub-a") is True
    assert storage.path_of(mine) is None and storage.path_of(other) is not None
    assert storage.erase_folder("sub-a") is True
    assert storage.erase_folder("never-uploaded") is True
