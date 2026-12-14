"""내용 파일 시험: 저장소의 로컬 내용 파일이 CI JSON Schema를 통과하는지, 서비스 형식 오류 판정(F1 ~ F7)."""

import json
import re
from pathlib import Path
from typing import Any

import pytest
from jsonschema import Draft202012Validator, FormatChecker

from mealprep.recipe.domain.content import COMMON_STORAGE_LINE_COUNT, ContentFile
from mealprep.recipe.domain.errors import ContentFormatError

DESIGN_SCHEMA_DOC = Path(__file__).resolve().parents[3] / "docs" / "design" / "database" / "recipe-service-schema.md"
FORBIDDEN_WORDS = ("괜찮아요", "안전해요", "먹어도 돼요")
DAYS_UNTIL = re.compile(r"\d+\s*일까지")


def _load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _validator(kit: Any) -> Draft202012Validator:
    return Draft202012Validator(_load_json(kit.CONTENT_SCHEMA_FILE), format_checker=FormatChecker())


def test_스키마_파일은_설계서_2장_JSON_Schema와_같음(kit: Any):
    # given: 설계서(recipe-service-schema.md) 2장 첫 json 코드 블록
    blocks = re.findall(r"```json\n(.*?)```", DESIGN_SCHEMA_DOC.read_text(encoding="utf-8"), re.DOTALL)

    # when
    design_schema = json.loads(blocks[0])

    # then: 서비스 폴더의 스키마 사본이 설계서와 어긋나지 않음
    assert _load_json(kit.CONTENT_SCHEMA_FILE) == design_schema
    Draft202012Validator.check_schema(design_schema)


def test_로컬_내용_파일은_CI_스키마를_통과(kit: Any):
    errors = sorted(_validator(kit).iter_errors(_load_json(kit.LOCAL_CONTENT_FILE)), key=lambda e: e.path)

    assert [f"{list(e.path)}: {e.message}" for e in errors] == []


def test_로컬_내용_파일_공통_3줄은_출처_세_칸이_모두_있음(kit: Any):
    content = ContentFile.parse(kit.LOCAL_CONTENT_FILE.read_bytes())

    for line_no in range(1, COMMON_STORAGE_LINE_COUNT + 1):
        line = content.common_line(line_no)
        assert line is not None
        assert line.guide.text
        assert line.guide.source is not None
        assert line.guide.source.name
        assert line.guide.source.published_on is not None
        assert line.guide.source.checked_on is not None
        assert line.guide.source.published_on <= line.guide.source.checked_on


def test_로컬_내용_파일에_금지어_없음(kit: Any):
    texts = [line["guide"]["text"] for line in _load_json(kit.LOCAL_CONTENT_FILE)["common_storage_lines"]]

    for text in texts:
        assert not any(word in text for word in FORBIDDEN_WORDS)
        assert DAYS_UNTIL.search(text) is None


def test_스키마는_출처_날짜가_빠진_문구를_거름(kit: Any):
    content = kit.content_dict()
    del content["common_storage_lines"][0]["guide"]["source"]["checked_on"]

    assert not _validator(kit).is_valid(content)


def test_시험용_내용_파일도_스키마를_통과(kit: Any):
    assert _validator(kit).is_valid(kit.content_dict())


def test_정상_파일을_읽으면_버전과_줄_색인을_만듦(kit: Any):
    content = ContentFile.parse(kit.encode(kit.content_dict()))

    assert content.content_version == kit.CONTENT_VERSION_OLD
    line = content.common_line(2)
    assert line is not None
    assert line.guide.text == "(시험) 공통 보관 안내 2번"
    assert content.common_line(4) is None


def test_모르는_칸과_넣은_사람_칸은_무시함(kit: Any):
    content = kit.content_dict()
    content["unknown_top"] = {"anything": 1}

    parsed = ContentFile.parse(kit.encode(content))

    assert parsed.content_version == kit.CONTENT_VERSION_OLD


def test_문구_칸_안이_비어도_파일은_버리지_않음(kit: Any):
    content = kit.content_dict()
    content["common_storage_lines"][0]["guide"] = {"text": "(시험) 출처 없는 문구"}

    parsed = ContentFile.parse(kit.encode(content))

    line = parsed.common_line(1)
    assert line is not None
    assert line.guide.source is None


def _broken(kit: Any, change: str) -> dict[str, Any]:
    content = kit.content_dict()
    recipe = {
        "recipe_id": "jeyuk-bokkeum",
        "version": 1,
        "name": "(시험) 레시피",
        "sponsored": False,
        "ingredients": ["(시험) 재료"],
        "storage": {"portioning": None, "fridge": None, "freezer": None},
    }
    match change:
        case "schema_version":
            content["version"]["schema_version"] = 2
        case "missing_recipes":
            del content["recipes"]
        case "bad_recipe_id":
            content["recipes"] = [{**recipe, "recipe_id": "Jeyuk"}]
        case "zero_version":
            content["recipes"] = [{**recipe, "version": 0}]
        case "duplicate_recipe":
            content["recipes"] = [recipe, recipe]
        case "duplicate_sauce":
            sauce = {"sauce_id": "sauce-a", "name": "(시험) 소스", "sponsored": False, "storage": None}
            content["sauces"] = [sauce, sauce]
        case "line_no_4":
            content["common_storage_lines"][0]["line_no"] = 4
        case "duplicate_line_no":
            content["common_storage_lines"][1]["line_no"] = 1
        case "method_c":
            content["sauce_guides"] = [{"method": "c", "how_to": [], "sauce_ids": []}]
        case "six_meals":
            meals = [{"guide_id": f"meal-{n}", "text": "(시험) 한 끼"} for n in range(6)]
            content["general_flavor"] = {
                "same_ingredient_meals": meals,
                "thawing": None,
                "reheating": None,
                "sauce_ids": [],
            }
    return content


@pytest.mark.parametrize(
    "change",
    [
        "schema_version",  # F3
        "missing_recipes",  # F2
        "bad_recipe_id",  # F4
        "zero_version",  # F4
        "duplicate_recipe",  # F5
        "duplicate_sauce",  # F5
        "line_no_4",  # F6
        "duplicate_line_no",  # F6
        "method_c",  # F7
        "six_meals",  # F7
    ],
)
def test_형식_오류는_ContentFormatError(kit: Any, change: str):
    with pytest.raises(ContentFormatError):
        ContentFile.parse(kit.encode(_broken(kit, change)))


@pytest.mark.parametrize("raw", [b"not json", b"[1, 2]", "{}".encode("utf-16"), b"\xff\xfe\x00"])
def test_JSON_객체가_아니면_형식_오류(raw: bytes):
    with pytest.raises(ContentFormatError):
        ContentFile.parse(raw)


def test_형식_오류는_칸_경로만_담고_문구는_담지_않음(kit: Any):
    content = _broken(kit, "line_no_4")

    with pytest.raises(ContentFormatError) as caught:
        ContentFile.parse(kit.encode(content))

    assert caught.value.paths == ("common_storage_lines[0].line_no",)
    assert "공통 보관 안내" not in str(caught.value)
