"""ChallengeRouter: P24 초대 번호 찾기, P25 참여, P26 반 화면, P27 그만두기, P30 만들기, P31 내 목록,
P32 먹음 + 사진, P33 사진 목록, P34 사진 한 장, P39 달력 (v1.1)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse
from pydantic import ValidationError

from mealprep.common.errors import BadRequestError, FieldError
from mealprep.common.schema import INT32_MAX, INT64_MAX
from mealprep.common.web import AuthenticatedUser
from mealprep.prep.challenge.controller.dto import (
    ChallengeCalendarResponse,
    ChallengePhotoListResponse,
    ChallengeProgressResponse,
    ChallengeSummaryDto,
    CreateChallengeRequest,
    CreateChallengeResponse,
    EatenPhotoForm,
    EatenPhotoResponse,
    JoinChallengeResponse,
    MyChallengeDto,
    MyChallengeListResponse,
    QuitChallengeResponse,
)
from mealprep.prep.challenge.controller.multipart import parse_multipart
from mealprep.prep.challenge.domain.errors import PhotoTooLargeError
from mealprep.prep.challenge.usecase.check_eaten_with_photo import (
    CheckEatenWithPhotoCommand,
    CheckEatenWithPhotoUseCase,
)
from mealprep.prep.challenge.usecase.create_challenge import CreateChallengeCommand, CreateChallengeUseCase
from mealprep.prep.challenge.usecase.find_by_invite import FindByInviteCommand, FindChallengeByInviteUseCase
from mealprep.prep.challenge.usecase.get_board import GetBoardUseCase
from mealprep.prep.challenge.usecase.get_challenge_calendar import GetChallengeCalendarUseCase
from mealprep.prep.challenge.usecase.get_photo import GetChallengePhotoUseCase
from mealprep.prep.challenge.usecase.join_challenge import JoinChallengeCommand, JoinChallengeUseCase
from mealprep.prep.challenge.usecase.list_my_challenges import ListMyChallengesUseCase
from mealprep.prep.challenge.usecase.list_photos import ListChallengePhotosUseCase, PhotoListCommand
from mealprep.prep.challenge.usecase.quit_challenge import QuitChallengeUseCase
from mealprep.prep.challenge.wiring import ChallengeWiring
from mealprep.prep.plan.controller.params import ContainerIdPath, PlanIdPath
from mealprep.prep.plan.domain.values import ChangeMethod

PREFIX = "/api/prep"
PHOTO_CACHE_CONTROL = "private, max-age=3600"
# 사진 바이트 말고 글 칸·경계가 차지하는 여유 (이보다 큰 본문은 읽기 전에 413)
MULTIPART_OVERHEAD_BYTES = 64 * 1024


def build_challenge_router(wiring: ChallengeWiring) -> APIRouter:
    """챌린지 경로를 만듦.

    Args:
        wiring: 의존 조립

    Returns:
        라우터
    """
    challenge_id_path = Annotated[int, Path(alias="challengeId", ge=1, le=INT64_MAX)]
    photo_id_path = Annotated[int, Path(alias="photoId", ge=1, le=INT64_MAX)]
    router = APIRouter(prefix=PREFIX, tags=["Challenge"])
    user_dep = Annotated[AuthenticatedUser, Depends(wiring.current_user)]
    key_dep = Annotated[str, Depends(wiring.idempotency_key)]

    @router.get(
        "/challenge-invites/{inviteCode}", operation_id="findChallengeByInvite", response_model=ChallengeSummaryDto
    )
    def find_by_invite(
        invite_code: Annotated[str, Path(alias="inviteCode", max_length=40)],
        user: user_dep,
        use_case: Annotated[FindChallengeByInviteUseCase, Depends(wiring.find_by_invite)],
    ) -> ChallengeSummaryDto:
        return ChallengeSummaryDto.of(use_case.execute(FindByInviteCommand(user.sub, invite_code)))

    @router.post(
        "/challenges/{challengeId}/participants",
        operation_id="joinChallenge",
        status_code=201,
        response_model=JoinChallengeResponse,
    )
    def join_challenge(
        challenge_id: challenge_id_path,
        user: user_dep,
        key: key_dep,
        use_case: Annotated[JoinChallengeUseCase, Depends(wiring.join_challenge)],
    ) -> JSONResponse:
        outcome = use_case.execute(JoinChallengeCommand(user.sub, key, challenge_id))
        response = JoinChallengeResponse.of(outcome.value, outcome.already_applied)
        return JSONResponse(response.model_dump(mode="json"), status_code=outcome.status_code)

    @router.get(
        "/challenges/{challengeId}/progress",
        operation_id="getChallengeProgress",
        response_model=ChallengeProgressResponse,
    )
    def get_progress(
        challenge_id: challenge_id_path,
        user: user_dep,
        use_case: Annotated[GetBoardUseCase, Depends(wiring.get_board)],
    ) -> ChallengeProgressResponse:
        return ChallengeProgressResponse.of(use_case.execute(user.sub, challenge_id))

    @router.get(
        "/challenges/{challengeId}/calendar",
        operation_id="getChallengeCalendar",
        response_model=ChallengeCalendarResponse,
    )
    def get_calendar(
        challenge_id: challenge_id_path,
        user: user_dep,
        use_case: Annotated[GetChallengeCalendarUseCase, Depends(wiring.get_challenge_calendar)],
    ) -> ChallengeCalendarResponse:
        return ChallengeCalendarResponse.of(use_case.execute(user.sub, challenge_id))

    @router.delete(
        "/challenges/{challengeId}/participants/me", operation_id="quitChallenge", response_model=QuitChallengeResponse
    )
    def quit_challenge(
        challenge_id: challenge_id_path,
        user: user_dep,
        use_case: Annotated[QuitChallengeUseCase, Depends(wiring.quit_challenge)],
    ) -> QuitChallengeResponse:
        return QuitChallengeResponse.of(use_case.execute(user.sub, challenge_id))

    @router.post("/challenges", operation_id="createChallenge", status_code=201, response_model=CreateChallengeResponse)
    def create_challenge(
        body: CreateChallengeRequest,
        user: user_dep,
        key: key_dep,
        use_case: Annotated[CreateChallengeUseCase, Depends(wiring.create_challenge)],
    ) -> JSONResponse:
        outcome = use_case.execute(CreateChallengeCommand(user.sub, key, body.start_date, body.days, body.name))
        response = CreateChallengeResponse.of(outcome.value, outcome.already_applied)
        return JSONResponse(response.model_dump(mode="json"), status_code=outcome.status_code)

    @router.get("/challenges", operation_id="listMyChallenges", response_model=MyChallengeListResponse)
    def list_my_challenges(
        user: user_dep,
        use_case: Annotated[ListMyChallengesUseCase, Depends(wiring.list_my_challenges)],
    ) -> MyChallengeListResponse:
        return MyChallengeListResponse(challenges=[MyChallengeDto.of_my(item) for item in use_case.execute(user.sub)])

    @router.put(
        "/plans/{planId}/containers/{containerId}/eaten-photo",
        operation_id="checkEatenWithPhoto",
        response_model=EatenPhotoResponse,
    )
    async def check_eaten_with_photo(
        request: Request,
        plan_id: PlanIdPath,
        container_id: ContainerIdPath,
        user: user_dep,
        use_case: Annotated[CheckEatenWithPhotoUseCase, Depends(wiring.check_eaten_with_photo)],
    ) -> EatenPhotoResponse:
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
        try:
            fields = EatenPhotoForm.model_validate(
                {
                    "method": form.fields.get("method"),
                    "pressedAt": form.fields.get("pressedAt"),
                    "screenOpenedAt": form.fields.get("screenOpenedAt") or None,
                }
            )
        except ValidationError as error:
            raise BadRequestError(
                details=[FieldError(field=str(item["loc"][0]), reason="형식이 맞지 않아요") for item in error.errors()]
            ) from error
        command = CheckEatenWithPhotoCommand(
            sub=user.sub,
            plan_id=plan_id,
            container_id=container_id,
            photo=photo[0],
            content_type=photo[1],
            method=ChangeMethod(fields.method),
            pressed_at=fields.pressed_at,
            screen_opened_at=fields.screen_opened_at,
        )
        result = await run_in_threadpool(use_case.execute, command)
        return EatenPhotoResponse.of_photo(result)

    @router.get(
        "/challenges/{challengeId}/photos",
        operation_id="listChallengePhotos",
        response_model=ChallengePhotoListResponse,
    )
    def list_photos(
        challenge_id: challenge_id_path,
        user: user_dep,
        use_case: Annotated[ListChallengePhotosUseCase, Depends(wiring.list_photos)],
        cursor: Annotated[int | None, Query(ge=1, le=INT64_MAX)] = None,
        limit: Annotated[int | None, Query(ge=1, le=INT32_MAX)] = None,
        nickname: Annotated[str | None, Query(max_length=10)] = None,
    ) -> ChallengePhotoListResponse:
        page = use_case.execute(PhotoListCommand(user.sub, challenge_id, cursor, limit, nickname))
        return ChallengePhotoListResponse.of(page)

    @router.get(
        "/challenges/{challengeId}/photos/{photoId}",
        operation_id="getChallengePhoto",
        response_class=FileResponse,
        responses={200: {"content": {"image/jpeg": {}}}},
    )
    def get_photo(
        challenge_id: challenge_id_path,
        photo_id: photo_id_path,
        user: user_dep,
        use_case: Annotated[GetChallengePhotoUseCase, Depends(wiring.get_photo)],
    ) -> FileResponse:
        path = use_case.execute(user.sub, challenge_id, photo_id)
        return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": PHOTO_CACHE_CONTROL})

    return router
