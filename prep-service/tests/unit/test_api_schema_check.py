"""명세 검사 도구 자체 시험: 맞는 본문은 통과, 빠진 칸·틀린 모양·없는 칸은 어긋남으로 잡힘 (D-41)."""

import pytest

VALID_RESULT = {
    "planId": 1042,
    "noContainerRecord": False,
    "mealDates": ["2026-12-09", "2026-12-10"],
    "menus": [{"kind": "MY_MENU", "recipeId": None, "recipeVersion": None, "name": "닭가슴살 카레", "myMenuId": 7}],
    "numbers": {
        "madeCount": 2,
        "eatenCount": 1,
        "notEatenCount": 1,
        "safeDiscardCount": 0,
        "blankCount": 0,
        "completionRate": 0.5,
    },
    "cheerMessageType": "EATEN_FIRST",
    "eatOutCostWon": 9500,
    "lunchPriceWon": 9500,
    "personalStandard": None,
    "nextSchedule": {"defaultDays": 7, "minDays": 1, "scheduledDate": None, "firstDays": None},
    "challengeCompleted": None,
}


def test_명세와_맞는_판_결과는_통과(prep_api_schema):
    assert prep_api_schema("PlanResultResponse", VALID_RESULT) == []


@pytest.mark.parametrize(
    ("change", "where"),
    [
        ({"mealDates": None}, "mealDates"),
        ({"mealDates": []}, "mealDates"),
        ({"mealDates": ["12월 9일"]}, "mealDates/0"),
        ({"menus": None}, "menus"),
        ({"menus": [{"kind": "SAUCE", "name": "카레"}]}, "menus/0/kind"),
        ({"menus": [{"kind": "MY_MENU"}]}, "menus/0"),
        ({"startDate": "2026-12-09"}, "startDate"),
    ],
    ids=[
        "기간 null",
        "기간 빈 목록",
        "날짜 모양 틀림",
        "메뉴 null",
        "없는 메뉴 종류",
        "메뉴 이름 빠짐",
        "명세에 없는 칸",
    ],
)
def test_명세와_어긋난_판_결과는_잡힘(prep_api_schema, change, where):
    errors = prep_api_schema("PlanResultResponse", {**VALID_RESULT, **change})

    assert any(error.startswith(f"{where}:") for error in errors), errors


@pytest.mark.parametrize("name", ["mealDates", "menus"])
def test_판_기간과_메뉴는_빠지면_잡힘(prep_api_schema, name):
    body = {key: value for key, value in VALID_RESULT.items() if key != name}

    assert any(f"'{name}' is a required property" in error for error in prep_api_schema("PlanResultResponse", body))
