"""ProfileRouter: P35 기본 그림 고르기, P36 사진 올리기·바꾸기, P37 사진 지우기, P38 사진 한 장 (v1.1 G-2)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse

from mealprep.common.errors import BadRequestError, FieldError
from mealprep.common.schema import INT64_MAX
from mealprep.common.web import AuthenticatedUser
from mealprep.prep.challenge.controller.multipart import parse_multipart
from mealprep.prep.challenge.domain.errors import PhotoTooLargeError
from mealprep.prep.profile.controller.dto import ProfileAvatarRequest, ProfileImageDto
from mealprep.prep.profile.usecase.profile_photo_cases import (
    ChooseProfileAvatarUseCase,
    DeleteProfilePhotoUseCase,
    GetProfilePhotoUseCase,
    UploadProfilePhotoUseCase,
)
from mealprep.prep.profile.wiring import ProfileWiring

PREFIX = "/api/prep"
PHOTO_CACHE_CONTROL = "private, max-age=3600"
# 사진 바이트 말고 글 칸·경계가 차지하는 여유 (이보다 큰 본문은 읽기 전에 413)
MULTIPART_OVERHEAD_BYTES = 64 * 1024


def build_profile_router(wiring: ProfileWiring) -> APIRouter:
    """프로필 경로를 만듦.

    Args:
        wiring: 의존 조립

    Returns:
        라우터
    """
    photo_id_path = Annotated[int, Path(alias="profilePhotoId", ge=1, le=INT64_MAX)]
    router = APIRouter(prefix=PREFIX, tags=["Account"])
    user_dep = Annotated[AuthenticatedUser, Depends(wiring.current_user)]

    @router.put("/members/me/profile-avatar", operation_id="chooseProfileAvatar", response_model=ProfileImageDto)
    def choose_avatar(
        body: ProfileAvatarRequest,
        user: user_dep,
        use_case: Annotated[ChooseProfileAvatarUseCase, Depends(wiring.choose_avatar)],
    ) -> ProfileImageDto:
        return ProfileImageDto.of(use_case.execute(user.sub, body.avatar_key))

    @router.put("/members/me/profile-photo", operation_id="uploadProfilePhoto", response_model=ProfileImageDto)
    async def upload_photo(
        request: Request,
        user: user_dep,
        use_case: Annotated[UploadProfilePhotoUseCase, Depends(wiring.upload_photo)],
    ) -> ProfileImageDto:
        declared = request.headers.get("content-length")
        if (
            declared is not None
            and declared.isdigit()
            and int(declared) > wiring.max_photo_bytes + MULTIPART_OVERHEAD_BYTES
        ):
            raise PhotoTooLargeError()
        form = parse_multipart(request.headers.get("content-type"), await request.body())
        photo = form.files.get("photo")
        if photo is None:
            raise BadRequestError(details=[FieldError(field="photo", reason="꼭 넣어야 하는 값이에요")])
        return ProfileImageDto.of(await run_in_threadpool(use_case.execute, user.sub, photo[0], photo[1]))

    @router.delete("/members/me/profile-photo", operation_id="deleteProfilePhoto", response_model=ProfileImageDto)
    def delete_photo(
        user: user_dep, use_case: Annotated[DeleteProfilePhotoUseCase, Depends(wiring.delete_photo)]
    ) -> ProfileImageDto:
        return ProfileImageDto.of(use_case.execute(user.sub))

    @router.get(
        "/profile-photos/{profilePhotoId}",
        operation_id="getProfilePhoto",
        response_class=FileResponse,
        responses={200: {"content": {"image/jpeg": {}}}},
    )
    def get_photo(
        photo_id: photo_id_path,
        user: user_dep,
        use_case: Annotated[GetProfilePhotoUseCase, Depends(wiring.get_photo)],
    ) -> FileResponse:
        path = use_case.execute(user.sub, photo_id)
        return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": PHOTO_CACHE_CONTROL})

    return router
