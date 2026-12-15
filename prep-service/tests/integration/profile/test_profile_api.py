"""프로필 P35 ~ P38 + 내 계정 P29 profile 시험 (TC-141 ~ TC-147, 별도 시험 DB)."""

import io
from datetime import date

import pytest
from challenge_support import bind, challenge_row, make_jpeg, make_png
from PIL import Image
from sqlalchemy import text

pytestmark = pytest.mark.integration
BASE = "/api/prep"
HEADER = "X-Mealprep-User-Sub"


def avatar(capp, sub, key):
    """P35 부르기."""
    return capp.put(f"{BASE}/members/me/profile-avatar", json={"avatarKey": key}, headers={HEADER: sub})


def put_photo(capp, sub, data, content_type="image/jpeg"):
    """P36 부르기."""
    return capp.put(
        f"{BASE}/members/me/profile-photo", files={"photo": ("me.jpg", data, content_type)}, headers={HEADER: sub}
    )


def delete_photo(capp, sub):
    """P37 부르기."""
    return capp.delete(f"{BASE}/members/me/profile-photo", headers={HEADER: sub})


def get_photo(capp, sub, photo_id):
    """P38 부르기."""
    return capp.get(f"{BASE}/profile-photos/{photo_id}", headers={HEADER: sub})


def account(capp, sub):
    """P29 부르기."""
    return capp.get(f"{BASE}/members/me/profile", headers={HEADER: sub})


def files(photo_dir):
    return sorted(photo_dir.rglob("*.jpg"))


def member(seed, sub, nickname="한솔"):
    return seed.member(sub, login_id=f"id_{sub}", nickname=nickname)


def same_class(seed, *subs):
    """subs를 한 챌린지에 모두 JOINED로 묶음. 챌린지 번호."""
    ids = [member_id(seed, sub) for sub in subs]
    challenge_id = challenge_row(seed, date(2026, 12, 13), date(2026, 12, 19), ids[0])
    for index in ids:
        bind(seed, challenge_id, index)
    return challenge_id


def member_id(seed, sub):
    return seed.scalar("select member_id from prep.members where sub = :s", s=sub)


# ---------------------------------------------------------------- TC-141 ~ TC-143


def test_그림_고르기_사진_올리기_사진_지우기는_그림_사진_처음_고른_그림_차례(capp, seed, photo_dir, prep_api_schema):
    member(seed, "me")

    chosen = avatar(capp, "me", "p-rice")
    uploaded = put_photo(capp, "me", make_jpeg(400, 300))
    after_upload = account(capp, "me").json()
    removed = delete_photo(capp, "me")
    after_remove = account(capp, "me").json()

    assert chosen.status_code == 200 and chosen.json() == {"avatarKey": "p-rice", "photoId": None}
    assert uploaded.status_code == 200
    assert uploaded.json()["avatarKey"] == "p-rice" and isinstance(uploaded.json()["photoId"], int)
    assert prep_api_schema("ProfileImage", uploaded.json()) == []
    assert after_upload["profile"] == uploaded.json()
    assert removed.status_code == 200 and removed.json() == {"avatarKey": "p-rice", "photoId": None}
    assert after_remove["profile"] == {"avatarKey": "p-rice", "photoId": None}
    assert files(photo_dir) == []


def test_사진이_있는_채_기본_그림을_고르면_사진_줄과_파일이_없어지고_null이면_첫_글자(capp, seed, photo_dir):
    member(seed, "me")
    put_photo(capp, "me", make_jpeg(100, 100))
    assert len(files(photo_dir)) == 1

    picked = avatar(capp, "me", "p-egg")
    assert picked.json() == {"avatarKey": "p-egg", "photoId": None}
    assert seed.scalar("select count(*) from prep.profile_photos") == 0 and files(photo_dir) == []

    put_photo(capp, "me", make_jpeg(100, 100))
    cleared = avatar(capp, "me", None)
    assert cleared.json() == {"avatarKey": None, "photoId": None}
    assert seed.scalar("select count(*) from prep.profile_photos") == 0 and files(photo_dir) == []
    assert seed.scalar("select profile_avatar_key from prep.members") is None


def test_사진을_두_번_올리면_번호가_바뀌고_옛_번호는_404_파일은_한_개(capp, seed, photo_dir):
    member(seed, "me")
    first = put_photo(capp, "me", make_jpeg(200, 200, (1, 1, 1))).json()["photoId"]
    second = put_photo(capp, "me", make_jpeg(200, 200, (200, 200, 200))).json()["photoId"]

    assert second != first
    assert get_photo(capp, "me", first).status_code == 404
    assert get_photo(capp, "me", second).status_code == 200
    assert len(files(photo_dir)) == 1 and seed.scalar("select count(*) from prep.profile_photos") == 1


def test_사진_보기는_image_jpeg와_비공개_캐시_머리글(capp, seed):
    member(seed, "me")
    photo_id = put_photo(capp, "me", make_jpeg(64, 64)).json()["photoId"]

    response = get_photo(capp, "me", photo_id)

    assert response.headers["content-type"] == "image/jpeg"
    assert response.headers["cache-control"] == "private, max-age=3600"
    assert Image.open(io.BytesIO(response.content)).format == "JPEG"


# ---------------------------------------------------------------- TC-144 체험판


def test_체험판은_그림_고르기_사진_올리기가_403_지우기는_200(capp, seed):
    seed.member("trial")

    picked = avatar(capp, "trial", "p-rice")
    uploaded = put_photo(capp, "trial", make_jpeg(100, 100))
    removed = delete_photo(capp, "trial")

    for response in (picked, uploaded):
        assert response.status_code == 403 and response.json()["code"] == "MEMBER_ACCOUNT_REQUIRED"
    assert removed.status_code == 200 and removed.json() == {"avatarKey": None, "photoId": None}
    assert account(capp, "trial").json()["profile"] == {"avatarKey": None, "photoId": None}


# ---------------------------------------------------------------- TC-145 사진 검사


def test_512KB를_넘으면_413_PNG는_415_긴_쪽_513px은_400(capp, seed, photo_dir):
    member(seed, "me")
    big = make_jpeg(512, 512) + b"\0" * (524_288 + 1)

    too_large = put_photo(capp, "me", big)
    png = put_photo(capp, "me", make_png(), "image/png")
    fake_type = put_photo(capp, "me", make_png(), "image/jpeg")
    too_wide = put_photo(capp, "me", make_jpeg(513, 100))
    border = put_photo(capp, "me", make_jpeg(512, 512))

    assert too_large.status_code == 413 and too_large.json()["code"] == "PHOTO_TOO_LARGE"
    assert png.status_code == 415 and png.json()["code"] == "PHOTO_TYPE_NOT_ALLOWED"
    assert fake_type.status_code == 415
    assert too_wide.status_code == 400 and too_wide.json()["code"] == "VALIDATION_ERROR"
    assert border.status_code == 200
    assert len(files(photo_dir)) == 1


def test_찍은_곳_정보가_있는_JPEG를_올리면_저장본에는_정보가_없음(capp, seed, photo_dir):
    member(seed, "me")
    exif = Image.Exif()
    exif[0x010F] = "SomeCamera"
    buffer = io.BytesIO()
    Image.new("RGB", (300, 200), (10, 20, 30)).save(buffer, format="JPEG", exif=exif)

    assert put_photo(capp, "me", buffer.getvalue()).status_code == 200

    saved = Image.open(files(photo_dir)[0])
    assert not saved.getexif()
    folder = files(photo_dir)[0].parent.name
    assert len(folder) == 32 and folder != "me"
    assert seed.scalar("select storage_key from prep.profile_photos") == f"{folder}/{files(photo_dir)[0].name}"


def test_본문이_너무_크면_읽기_전에_413_사진_칸이_없으면_400(capp, seed):
    member(seed, "me")
    huge = make_jpeg() + b"\0" * (2 * 1024 * 1024)

    assert put_photo(capp, "me", huge).status_code == 413
    response = capp.put(
        f"{BASE}/members/me/profile-photo", files={"other": ("x.txt", b"x", "text/plain")}, headers={HEADER: "me"}
    )
    assert response.status_code == 400


@pytest.mark.parametrize(
    "key", ["../x", "P-RICE", "", "a" * 31, "1abc", "p_rice"], ids=["경로", "대문자", "빈", "31자", "숫자시작", "밑줄"]
)
def test_기본_그림_열쇠_모양이_틀리면_400_avatarKey(capp, seed, key):
    member(seed, "me")

    response = avatar(capp, "me", key)

    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"
    assert response.json()["details"][0]["field"] == "avatarKey"


def test_기본_그림_열쇠가_빠지거나_모르는_칸이면_400_모양만_맞으면_모르는_열쇠도_저장(capp, seed):
    member(seed, "me")

    missing = capp.put(f"{BASE}/members/me/profile-avatar", json={}, headers={HEADER: "me"})
    extra = capp.put(f"{BASE}/members/me/profile-avatar", json={"avatarKey": "p-a", "x": 1}, headers={HEADER: "me"})
    number = capp.put(f"{BASE}/members/me/profile-avatar", json={"avatarKey": 3}, headers={HEADER: "me"})
    unknown = avatar(capp, "me", "p-never-heard-of")

    assert missing.status_code == extra.status_code == number.status_code == 400
    assert unknown.status_code == 200 and unknown.json()["avatarKey"] == "p-never-heard-of"
    assert avatar(capp, "me", "a" * 30).status_code == 200


# ---------------------------------------------------------------- TC-146 사진 보기 권한


def test_본인과_같은_반_참여자는_보고_남의_반_사람은_404(capp, seed):
    member(seed, "owner", "주인")
    member(seed, "mate", "짝꿍")
    member(seed, "other", "남남")
    member(seed, "lonely", "혼자")
    class_a = same_class(seed, "owner", "mate")
    photo_id = put_photo(capp, "owner", make_jpeg(80, 80)).json()["photoId"]
    # 다른 반 (other만) + 어느 반에도 없는 사람
    challenge_row(seed, date(2026, 12, 13), date(2026, 12, 19), None, code="OTHER2")
    bind(seed, seed.scalar("select max(challenge_id) from prep.challenges"), member_id(seed, "other"))

    assert get_photo(capp, "owner", photo_id).status_code == 200
    assert get_photo(capp, "mate", photo_id).status_code == 200
    for sub in ("other", "lonely"):
        response = get_photo(capp, sub, photo_id)
        assert response.status_code == 404 and response.json()["code"] == "PHOTO_NOT_FOUND", sub
    assert get_photo(capp, "owner", photo_id + 99).status_code == 404
    assert class_a


@pytest.mark.parametrize("quitter", ["owner", "mate"])
def test_둘_중_한_쪽이라도_그만두면_같은_반이어도_404(capp, seed, quitter):
    member(seed, "owner", "주인")
    member(seed, "mate", "짝꿍")
    challenge_id = same_class(seed, "owner", "mate")
    photo_id = put_photo(capp, "owner", make_jpeg(80, 80)).json()["photoId"]
    seed.session.rollback()
    seed.session.execute(
        text(
            "update prep.challenge_participations set status = 'QUIT', quit_at = now()"
            " where challenge_id = :c and member_id = :m"
        ),
        {"c": challenge_id, "m": member_id(seed, quitter)},
    )
    seed.session.commit()

    viewer = "mate"
    response = get_photo(capp, viewer, photo_id)

    # owner가 그만둔 경우 mate가 못 봄, mate가 그만둔 경우 mate도 못 봄 (양쪽 모두 JOINED여야 함)
    assert response.status_code == 404
    assert get_photo(capp, "owner", photo_id).status_code == 200


def test_기간이_끝난_챌린지의_같은_반도_볼_수_있음(capp, seed):
    member(seed, "owner", "주인")
    member(seed, "mate", "짝꿍")
    same_class(seed, "owner", "mate")
    seed.session.rollback()
    seed.session.execute(text("update prep.challenges set start_date = '2026-11-01', end_date = '2026-11-07'"))
    seed.session.commit()
    photo_id = put_photo(capp, "owner", make_jpeg(80, 80)).json()["photoId"]

    assert get_photo(capp, "mate", photo_id).status_code == 200


# ---------------------------------------------------------------- 같은 반 화면에 프로필이 따라옴 (D-75)


def test_로그인_응답에는_프로필이_없고_내_계정에는_있음(capp, seed):
    member(seed, "me")
    avatar(capp, "me", "p-rice")

    response = account(capp, "me")

    assert response.status_code == 200
    assert response.json()["profile"] == {"avatarKey": "p-rice", "photoId": None}


def test_PUT_P28_체험판에서_회원이_되면_프로필은_두_칸_모두_null(capp, seed):
    seed.member("trial")
    body = {"loginId": "newbie01", "password": "Abcd1234!x", "nickname": "새내기", "privacyPolicyVersion": "2026-12-01"}

    response = capp.post(
        f"{BASE}/members/me/account", json=body, headers={HEADER: "trial", "Idempotency-Key": "key-convert-0001"}
    )

    assert response.status_code == 200, response.text
    assert response.json()["profile"] == {"avatarKey": None, "photoId": None}


# ---------------------------------------------------------------- TC-147 탈퇴


def test_프로필_사진이_있는_회원이_탈퇴하면_줄과_파일이_0개_같은_반에서도_404(capp, seed, photo_dir):
    member(seed, "owner", "주인")
    member(seed, "mate", "짝꿍")
    same_class(seed, "owner", "mate")
    photo_id = put_photo(capp, "owner", make_jpeg(80, 80)).json()["photoId"]
    assert len(files(photo_dir)) == 1

    response = capp.delete(f"{BASE}/members/me", headers={HEADER: "owner"})

    assert response.status_code == 204
    assert seed.scalar("select count(*) from prep.profile_photos") == 0
    assert files(photo_dir) == []
    assert get_photo(capp, "mate", photo_id).status_code == 404
