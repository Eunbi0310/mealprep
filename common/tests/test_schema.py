"""CamelModel 시험: 바깥 camelCase ↔ 안쪽 snake_case."""

from mealprep.common.schema import CamelModel


class SampleDto(CamelModel):
    container_count: int
    menu_name: str | None = None


def test_받을때_camelCase_이름을_snake_case_칸으로_받음():
    # Given
    payload = {"containerCount": 3, "menuName": "닭가슴살 볶음밥"}

    # When
    dto = SampleDto.model_validate(payload)

    # Then
    assert dto.container_count == 3
    assert dto.menu_name == "닭가슴살 볶음밥"


def test_받을때_snake_case_이름도_받음():
    dto = SampleDto.model_validate({"container_count": 1})

    assert dto.container_count == 1


def test_내보낼때_기본값이_camelCase():
    dto = SampleDto(container_count=2)

    assert dto.model_dump() == {"containerCount": 2, "menuName": None}
    assert dto.model_dump_json() == '{"containerCount":2,"menuName":null}'
