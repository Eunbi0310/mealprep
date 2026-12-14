"""recipe HTTP 입구 (API 명세 x-controller `RecipeRouter`).

v1.0 경로는 R04 하나 (dev-plan D-03). 모든 경로가 로그인 없이 쓰는 GET (`security: []`).
오류: 내용 없음은 `ContentUnavailableError` → 공통 처리기가 503 `CONTENT_UNAVAILABLE`로 바꿈.
"""

from fastapi import APIRouter, status

from mealprep.common.errors import ErrorResponse
from mealprep.recipe.controller.dto import CommonStorageGuideResponse
from mealprep.recipe.service.storage_guide_service import StorageGuideService

COMMON_STORAGE_GUIDE_PATH = "/api/recipes/storage-guides/common"


class RecipeRouter:
    """recipe API 라우터를 만듦.

    Args:
        storage_guide_service: 보관 안내 서비스
    """

    def __init__(self, storage_guide_service: StorageGuideService) -> None:
        self._storage_guide_service = storage_guide_service
        self.router = APIRouter()
        self.router.add_api_route(
            COMMON_STORAGE_GUIDE_PATH,
            self.get_common_storage_guide,
            methods=["GET"],
            response_model=CommonStorageGuideResponse,
            operation_id="getCommonStorageGuide",
            summary="공통 보관 안내 3줄 조회 (R04)",
            tags=["StorageGuides"],
            responses={status.HTTP_503_SERVICE_UNAVAILABLE: {"model": ErrorResponse}},
        )

    def get_common_storage_guide(self) -> CommonStorageGuideResponse:
        """공통 보관 안내 3줄 (R04 `getCommonStorageGuide`, UFR-PREP-155).

        만든 통 기록(08)·보관 안내 다시 보기(14) 화면이 씀. 줄마다 출처·자료 발행일·확인한 날짜가 모두 있을 때만
        문구를 돌려주고, 빠진 줄은 UNVERIFIED(문구·출처 null)로 돌려줌 (자리 수 3 유지).

        Returns:
            200 공통 보관 안내

        Raises:
            ContentUnavailableError: 내용 파일을 읽을 수 없고 사본도 없을 때 (503 `CONTENT_UNAVAILABLE`)
        """
        return CommonStorageGuideResponse.of(self._storage_guide_service.get_common_storage_guide())
