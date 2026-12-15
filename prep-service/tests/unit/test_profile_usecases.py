"""프로필 유스케이스 시험 (가짜 저장소·가짜 파일 저장, DB 없음, TC-141 ~ TC-146 중 규칙 부분)."""

from datetime import UTC, datetime
from pathlib import Path

import pytest
from pydantic import ValidationError

from mealprep.common.time import FixedClock
from mealprep.prep.challenge.domain.errors import PhotoNotFoundError, PhotoTooLargeError
from mealprep.prep.challenge.usecase.interfaces import CheckedPhoto, PhotoChecker, PhotoStorage
from mealprep.prep.member.domain.errors import MemberNotFoundError
from mealprep.prep.plan.controller.dto import MyMenuCreateRequest
from mealprep.prep.profile.controller.dto import ProfileAvatarRequest
from mealprep.prep.profile.domain.errors import ProfileMemberRequiredError
from mealprep.prep.profile.domain.profile_image import ProfileImage
from mealprep.prep.profile.usecase.interfaces import ProfileMember, ProfileRepository, ReplacedPhoto
from mealprep.prep.profile.usecase.profile_photo_cases import (
    ChooseProfileAvatarUseCase,
    DeleteProfilePhotoUseCase,
    GetProfilePhotoUseCase,
    UploadProfilePhotoUseCase,
)
from mealprep.prep.shared.unit_of_work import UnitOfWork


class FakeUow(UnitOfWork):
    def __init__(self) -> None:
        self.commits = 0
        self.fail_commit = False

    def _begin(self) -> None: ...

    def _close(self) -> None: ...

    def commit(self) -> None:
        if self.fail_commit:
            raise RuntimeError("확정 실패")
        self.commits += 1

    def rollback(self) -> None: ...


class FakeProfiles(ProfileRepository):
    def __init__(self) -> None:
        self.members: dict[str, ProfileMember] = {}
        self.photo_key: dict[int, str] = {}
        self.avatar: dict[int, str | None] = {}
        self.visible: dict[tuple[int, int], str] = {}
        self.next_photo_id = 100

    def add(self, sub: str, member_id: int, *, is_member: bool = True) -> None:
        self.members[sub] = ProfileMember(member_id, is_member, ProfileImage.empty())

    def find_profile(self, member_id: int) -> ProfileImage:
        return ProfileImage(self.avatar.get(member_id), 1 if member_id in self.photo_key else None)

    def find_by_sub(self, sub: str) -> ProfileMember | None:
        return self.members.get(sub)

    def lock_by_sub(self, sub: str) -> ProfileMember | None:
        member = self.members.get(sub)
        if member is None:
            return None
        return ProfileMember(member.member_id, member.is_member, self.find_profile(member.member_id))

    def set_avatar(self, member_id: int, avatar_key: str | None) -> None:
        self.avatar[member_id] = avatar_key

    def delete_photo(self, member_id: int) -> str | None:
        return self.photo_key.pop(member_id, None)

    def replace_photo(self, member_id, storage_key, byte_size, width, height, now) -> ReplacedPhoto:
        old = self.photo_key.get(member_id)
        self.photo_key[member_id] = storage_key
        self.next_photo_id += 1
        return ReplacedPhoto(self.next_photo_id, old)

    def find_visible_photo_key(self, viewer_member_id: int, photo_id: int) -> str | None:
        return self.visible.get((viewer_member_id, photo_id))


class FakeStorage(PhotoStorage):
    def __init__(self) -> None:
        self.files: set[str] = set()
        self.counter = 0

    def new_key(self, sub: str) -> str:
        self.counter += 1
        return f"k{self.counter}"

    def save(self, key: str, data: bytes) -> None:
        self.files.add(key)

    def delete(self, key: str) -> None:
        self.files.discard(key)

    def path_of(self, key: str) -> Path | None:
        return Path(key) if key in self.files else None


class FakeChecker(PhotoChecker):
    def __init__(self, error: Exception | None = None) -> None:
        self.error = error

    def check(self, data: bytes, content_type: str | None) -> CheckedPhoto:
        if self.error is not None:
            raise self.error
        return CheckedPhoto(data=data, width=10, height=10)


@pytest.fixture
def world():
    uow, profiles, storage = FakeUow(), FakeProfiles(), FakeStorage()
    profiles.add("member", 1)
    profiles.add("trial", 2, is_member=False)
    return uow, profiles, storage


def uploader(world, checker=None):
    uow, profiles, storage = world
    clock = FixedClock(datetime(2026, 12, 12, tzinfo=UTC))
    return UploadProfilePhotoUseCase(uow, profiles, checker or FakeChecker(), storage, clock)


def test_사진을_올릴_때마다_새_번호이고_옛_파일은_확정_뒤_지워짐(world):
    _, profiles, storage = world
    upload = uploader(world)

    first = upload.execute("member", b"a", "image/jpeg")
    second = upload.execute("member", b"b", "image/jpeg")

    assert second.photo_id != first.photo_id
    assert storage.files == {"k2"} and profiles.photo_key == {1: "k2"}


def test_사진을_올려도_골라_둔_기본_그림은_그대로(world):
    _, profiles, _ = world
    ChooseProfileAvatarUseCase(world[0], profiles, world[2]).execute("member", "p-rice")

    result = uploader(world).execute("member", b"a", "image/jpeg")

    assert result.avatar_key == "p-rice" and result.photo_id is not None


def test_기본_그림을_고르면_사진_줄과_파일이_함께_없어짐(world):
    uow, profiles, storage = world
    uploader(world).execute("member", b"a", "image/jpeg")

    result = ChooseProfileAvatarUseCase(uow, profiles, storage).execute("member", "p-egg")

    assert result == ProfileImage("p-egg", None)
    assert profiles.photo_key == {} and storage.files == set()


def test_체험판은_그림_고르기와_사진_올리기가_403_지우기는_통과(world):
    uow, profiles, storage = world

    with pytest.raises(ProfileMemberRequiredError):
        ChooseProfileAvatarUseCase(uow, profiles, storage).execute("trial", "p-rice")
    with pytest.raises(ProfileMemberRequiredError):
        uploader(world).execute("trial", b"a", "image/jpeg")
    assert DeleteProfilePhotoUseCase(uow, profiles, storage).execute("trial") == ProfileImage.empty()


def test_없는_회원은_MemberNotFound(world):
    uow, profiles, storage = world

    with pytest.raises(MemberNotFoundError):
        ChooseProfileAvatarUseCase(uow, profiles, storage).execute("ghost", None)
    with pytest.raises(MemberNotFoundError):
        DeleteProfilePhotoUseCase(uow, profiles, storage).execute("ghost")
    with pytest.raises(MemberNotFoundError):
        GetProfilePhotoUseCase(uow, profiles, storage).execute("ghost", 1)


def test_검사에_걸리면_파일도_줄도_안_남음(world):
    _, profiles, storage = world

    with pytest.raises(PhotoTooLargeError):
        uploader(world, FakeChecker(PhotoTooLargeError())).execute("member", b"a", "image/jpeg")

    assert storage.files == set() and profiles.photo_key == {}


def test_확정이_실패하면_새_파일을_지우고_옛_파일은_남김(world):
    uow, _, storage = world
    uploader(world).execute("member", b"a", "image/jpeg")
    uow.fail_commit = True

    with pytest.raises(RuntimeError):
        uploader(world).execute("member", b"b", "image/jpeg")

    assert storage.files == {"k1"}


def test_사진_지우기는_사진이_없어도_같은_결과(world):
    uow, profiles, storage = world
    delete = DeleteProfilePhotoUseCase(uow, profiles, storage)

    assert delete.execute("member") == ProfileImage.empty()
    uploader(world).execute("member", b"a", "image/jpeg")
    assert delete.execute("member") == ProfileImage.empty() and storage.files == set()


def test_사진_보기는_볼_수_있는_번호의_파일만_아니면_모두_PhotoNotFound(world):
    uow, profiles, storage = world
    storage.files.add("seen")
    profiles.visible[(1, 7)] = "seen"
    profiles.visible[(1, 8)] = "missing-file"
    view = GetProfilePhotoUseCase(uow, profiles, storage)

    assert view.execute("member", 7) == Path("seen")
    for photo_id in (8, 9):  # 파일이 없음, 볼 수 없음
        with pytest.raises(PhotoNotFoundError):
            view.execute("member", photo_id)


@pytest.mark.parametrize("key", ["../x", "P-X", "", "a" * 31, "1a", "a b"])
def test_열쇠_모양이_틀리면_요청_모델이_거절(key):
    with pytest.raises(ValidationError):
        ProfileAvatarRequest.model_validate({"avatarKey": key})
    with pytest.raises(ValidationError):
        MyMenuCreateRequest.model_validate({"name": "제육", "imageKey": key})


def test_열쇠_모양이_맞으면_받고_null과_빠짐은_메뉴만_허용():
    assert ProfileAvatarRequest.model_validate({"avatarKey": "p-rice"}).avatar_key == "p-rice"
    assert ProfileAvatarRequest.model_validate({"avatarKey": None}).avatar_key is None
    with pytest.raises(ValidationError):
        ProfileAvatarRequest.model_validate({})
    assert MyMenuCreateRequest.model_validate({"name": "제육"}).image_key is None
    assert MyMenuCreateRequest.model_validate({"name": "제육", "imageKey": None}).image_key is None
    assert MyMenuCreateRequest.model_validate({"name": "제육", "imageKey": "a" * 30}).image_key == "a" * 30
