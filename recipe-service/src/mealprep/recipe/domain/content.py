"""레시피 내용 파일 모델 (S3 `recipes/content.json` 한 벌, 데이터 설계 recipe-service.md 3장).

- 칸 이름 = 내용 파일 키 (snake_case, 별칭 없음). 모르는 칸(`authored_by` 등)은 읽지 않고 넘김 (`extra="ignore"`)
- 서비스는 CI보다 너그러움: 문구 칸 안 `text`·`source`·출처 세 칸이 빠져도 파일 전체를 버리지 않고
  그 칸만 "확인 안 됨"으로 돌림 (`StorageTextRule`). CI 기준 엄격 검사는 JSON Schema(recipe-service-schema.md) 몫
- 형식 오류(5-1 F1 ~ F7)는 `ContentFile.parse`가 `ContentFormatError`로 알림 → 저장소가 지난 사본으로 버팀
"""

from collections.abc import Sequence
from datetime import date, datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, PrivateAttr, ValidationError, model_validator

from mealprep.recipe.domain.errors import ContentFormatError
from mealprep.recipe.domain.model.enums import SauceMethod

ID_PATTERN = r"^[a-z0-9][a-z0-9-]{0,39}$"
SCHEMA_VERSION = 1
COMMON_STORAGE_LINE_COUNT = 3
MAX_RECIPE_VERSION = 999_999
MAX_SAME_INGREDIENT_MEALS = 5

ContentId = Annotated[str, Field(pattern=ID_PATTERN)]


class ContentModel(BaseModel):
    """내용 파일 모델 바탕: 바꿀 수 없음, 모르는 칸은 무시."""

    model_config = ConfigDict(extra="ignore", frozen=True)


class ContentVersion(ContentModel):
    """내용 파일 버전 (3-2).

    Attributes:
        value: `YYYY.MM.DD-NN` (응답 `contentVersion`)
        schema_version: 파일 형식 번호. 서비스가 아는 번호는 1뿐 (F3)
        published_at: 게시 시각 (UTC)
    """

    value: str = Field(min_length=1)
    schema_version: Literal[1]
    published_at: datetime


class SourceInfo(ContentModel):
    """공식 자료 출처 (3-4). 셋(이름·자료 발행일·확인한 날짜) 중 하나라도 없으면 문구를 내보내지 않음.

    Attributes:
        name: 출처 이름
        url: 출처 주소 (있을 때만)
        published_on: 자료 발행일
        checked_on: 확인한 날짜
    """

    name: str | None = None
    url: str | None = None
    published_on: date | None = None
    checked_on: date | None = None


class GuideText(ContentModel):
    """출처가 붙은 문구 한 칸 (3-4). 서비스는 `text`를 한 글자도 바꾸지 않음.

    Attributes:
        text: 확인된 문구
        source: 출처
    """

    text: str | None = None
    source: SourceInfo | None = None


class RecipeStorage(ContentModel):
    """레시피 보관 방법 세 칸 (3-3).

    Attributes:
        portioning: 나눠 담기
        fridge: 냉장
        freezer: 냉동
    """

    portioning: GuideText | None = None
    fridge: GuideText | None = None
    freezer: GuideText | None = None


class SameIngredientMeal(ContentModel):
    """같은 재료 다른 한 끼 (3-5).

    Attributes:
        guide_id: 안내 번호
        text: 문장
    """

    guide_id: ContentId
    text: str = Field(min_length=1)


class FlavorGuideEntry(ContentModel):
    """맛 바꾸기 안내 한 묶음 (3-5, v1.1).

    Attributes:
        same_ingredient_meals: 0 ~ 5개 (6개 이상은 형식 오류 F7)
        thawing: 녹이기
        reheating: 다시 데우기
        sauce_ids: 오늘 소스 후보 번호
    """

    same_ingredient_meals: list[SameIngredientMeal] = Field(default_factory=list, max_length=MAX_SAME_INGREDIENT_MEALS)
    thawing: GuideText | None = None
    reheating: GuideText | None = None
    sauce_ids: list[str] = Field(default_factory=list)


class Recipe(ContentModel):
    """레시피 하나 (3-3).

    Attributes:
        recipe_id: 레시피 번호 (F4 형식)
        version: 레시피 버전 1 ~ 999999 (F4)
        name: 이름
        sponsored: 협찬 여부
        ingredients: 재료 (1개 이상)
        storage: 보관 방법 세 칸
        flavor: 맛 바꾸기 안내
    """

    recipe_id: ContentId
    version: int = Field(ge=1, le=MAX_RECIPE_VERSION)
    name: str = Field(min_length=1)
    sponsored: bool
    ingredients: list[str] = Field(min_length=1)
    storage: RecipeStorage
    flavor: FlavorGuideEntry | None = None


class CommonStorageLine(ContentModel):
    """공통 보관 안내 한 줄 (3-5).

    Attributes:
        line_no: 줄 번호 1 ~ 3 (F6)
        guide: 문구
    """

    line_no: int = Field(ge=1, le=COMMON_STORAGE_LINE_COUNT)
    guide: GuideText


class SauceMethodGuide(ContentModel):
    """소스 변주 방식 안내 (3-5).

    Attributes:
        method: 방식 a·b (F7)
        how_to: 변주 방법 문장
        sauce_ids: 쓰는 소스 번호
    """

    method: SauceMethod
    how_to: list[str]
    sauce_ids: list[str]


class Sauce(ContentModel):
    """소스 하나 (3-5).

    Attributes:
        sauce_id: 소스 번호 (F4 형식)
        name: 이름
        sponsored: 협찬 여부
        storage: 소스 보관 문구
    """

    sauce_id: ContentId
    name: str
    sponsored: bool
    storage: GuideText | None = None


class ContentFile(ContentModel):
    """내용 파일 한 벌 (3-1).

    Attributes:
        version: 내용 파일 버전
        recipes: 레시피 목록 (`recipe_id` 겹침 금지, F5)
        common_storage_lines: 공통 보관 안내 0 ~ 3줄 (`line_no` 겹침 금지, F6)
        sauce_guides: 소스 변주 방식 안내
        sauces: 소스 목록 (`sauce_id` 겹침 금지, F5)
        safety_first_line: 맛 바꾸기 안내 첫 줄 공식 문구
        general_flavor: 메뉴와 상관없는 맛 바꾸기 안내

    Example:
        >>> content = ContentFile.parse(raw_bytes)
        >>> content.common_line(1)
    """

    version: ContentVersion
    recipes: list[Recipe]
    common_storage_lines: list[CommonStorageLine]
    sauce_guides: list[SauceMethodGuide]
    sauces: list[Sauce]
    safety_first_line: GuideText | None = None
    general_flavor: FlavorGuideEntry | None = None

    _common_line_index: dict[int, CommonStorageLine] = PrivateAttr(default_factory=dict)

    @model_validator(mode="after")
    def _build_index(self) -> Self:
        _ensure_unique("recipe_id", [recipe.recipe_id for recipe in self.recipes])
        _ensure_unique("sauce_id", [sauce.sauce_id for sauce in self.sauces])
        _ensure_unique("line_no", [line.line_no for line in self.common_storage_lines])
        self._common_line_index = {line.line_no: line for line in self.common_storage_lines}
        return self

    @classmethod
    def parse(cls, raw: bytes) -> ContentFile:
        """내용 파일 바이트를 읽어 모델로 만듦.

        Args:
            raw: UTF-8 JSON 바이트

        Returns:
            내용 파일 모델

        Raises:
            ContentFormatError: 형식 오류(F1 ~ F7). 오류 칸 경로만 담음 (문구·입력 값은 담지 않음)
        """
        try:
            return cls.model_validate_json(raw)
        except ValidationError as error:
            raise ContentFormatError(_error_paths(error)) from None

    @property
    def content_version(self) -> str:
        """응답 `contentVersion` 값 (`version.value`)."""
        return self.version.value

    def common_line(self, line_no: int) -> CommonStorageLine | None:
        """줄 번호로 공통 보관 안내 한 줄을 찾음.

        Args:
            line_no: 1 ~ 3

        Returns:
            그 줄. 내용 파일에서 빠진 줄이면 None (서비스가 "확인 안 됨"으로 채움)
        """
        return self._common_line_index.get(line_no)


def _ensure_unique(field_name: str, values: Sequence[object]) -> None:
    if len(set(values)) != len(values):
        raise ValueError(f"{field_name} 겹침")


def _error_paths(error: ValidationError) -> list[str]:
    paths: list[str] = []
    for item in error.errors(include_input=False, include_url=False):
        path = ""
        for part in item["loc"]:
            if isinstance(part, int):
                path += f"[{part}]"
            else:
                path += f".{part}" if path else str(part)
        paths.append(path or "(맨 위)")
    return list(dict.fromkeys(paths))
