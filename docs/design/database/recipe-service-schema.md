# recipe-service 내용 파일 스키마 (JSON Schema)

> 작성: 아키 / 2026-12-11 / 설계 Phase 2 Step 4 데이터 설계  
> recipe-service는 DB가 없어 SQL 스키마 스크립트(`.psql`) 대신 내용 파일의 JSON Schema(draft 2020-12)를 둠  
> 관련: [recipe-service.md](./recipe-service.md) (칸 설명·검사 규칙), [recipe-service-erd.puml](./recipe-service-erd.puml)

---

## 1. 쓰는 곳과 두 겹 검사

| 검사 | 누가 | 기준 | 어긋나면 |
|------|------|------|----------|
| 1겹: 게시 전 검사 | 내용 저장소 CI (T14) | 이 문서 2장 스키마 + recipe-service.md 5-2장 스키마 밖 규칙 | 올리지 않음, 빠진 칸 알려 줌 |
| 2겹: 읽기 검사 | recipe-service (`ContentFile` Pydantic 모델) | recipe-service.md 5-1장 형식 오류 판정 | 지난 사본으로 계속 (NFR-RCP-020) |

- 이 스키마는 **CI 기준(엄격)**임. 문구 칸(`GuideText`)이 있으면 문구·출처 이름·자료 발행일·확인한 날짜·넣은 사람이  
  모두 있어야 통과. 아직 확인 못 한 칸은 칸 자체를 `null`로 둠 → 화면 "확인 안 됨"  
- 서비스는 더 너그러움: 문구 칸 안이 비어도 파일 전체를 버리지 않고 그 칸만 "확인 안 됨"으로 돌림.  
  모르는 칸(`authored_by` 등)은 읽지 않고 넘김(`extra="ignore"`)  
- `additionalProperties: false`: 칸 이름 오타(예: `fridgee`)가 조용히 무시되어 문구가 "확인 안 됨"으로 바뀌는 사고를 CI에서 막음  
- 스키마로 못 거르는 규칙(번호 겹침, 없는 소스 번호, 협찬만 남는 목록, 금지어, 날짜 순서, 버전 올림)은 CI 스크립트 몫

---

## 2. JSON Schema (schema_version 1)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "urn:mealprep:recipe-content:schema-1",
  "title": "mealprep recipe-service 내용 파일 (schema_version 1)",
  "description": "S3 recipes/content.json 한 벌. 키는 snake_case. CI 게시 전 검사 기준",
  "type": "object",
  "additionalProperties": false,
  "required": ["version", "recipes", "common_storage_lines", "sauce_guides", "sauces",
               "safety_first_line", "general_flavor"],
  "properties": {
    "version": { "$ref": "#/$defs/ContentVersion" },
    "recipes": {
      "type": "array",
      "items": { "$ref": "#/$defs/Recipe" }
    },
    "common_storage_lines": {
      "type": "array",
      "maxItems": 3,
      "items": { "$ref": "#/$defs/CommonStorageLine" }
    },
    "sauce_guides": {
      "type": "array",
      "maxItems": 2,
      "items": { "$ref": "#/$defs/SauceMethodGuide" }
    },
    "sauces": {
      "type": "array",
      "items": { "$ref": "#/$defs/Sauce" }
    },
    "safety_first_line": { "$ref": "#/$defs/NullableGuideText" },
    "general_flavor": {
      "anyOf": [ { "type": "null" }, { "$ref": "#/$defs/FlavorGuideEntry" } ]
    }
  },
  "$defs": {
    "Id": {
      "description": "레시피·소스·안내 번호. prep-service 판 복사 값과 같은 형식",
      "type": "string",
      "pattern": "^[a-z0-9][a-z0-9-]{0,39}$"
    },
    "ContentVersion": {
      "type": "object",
      "additionalProperties": false,
      "required": ["value", "schema_version", "published_at"],
      "properties": {
        "value": {
          "description": "내용 파일 버전. YYYY.MM.DD-NN (같은 날 NN은 01부터)",
          "type": "string",
          "pattern": "^[0-9]{4}\\.[0-9]{2}\\.[0-9]{2}-[0-9]{2}$"
        },
        "schema_version": {
          "description": "파일 형식 번호. 서비스가 아는 번호는 1뿐",
          "const": 1
        },
        "published_at": {
          "description": "게시 시각 (UTC, ISO 8601)",
          "type": "string",
          "format": "date-time",
          "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]+)?Z$"
        }
      }
    },
    "SourceInfo": {
      "description": "공식 자료 출처. 이름·자료 발행일·확인한 날짜 셋 다 필수, 주소는 선택",
      "type": "object",
      "additionalProperties": false,
      "required": ["name", "published_on", "checked_on"],
      "properties": {
        "name": { "type": "string", "minLength": 1 },
        "url": {
          "anyOf": [ { "type": "null" }, { "type": "string", "format": "uri", "pattern": "^https?://" } ]
        },
        "published_on": { "type": "string", "format": "date" },
        "checked_on": { "type": "string", "format": "date" }
      }
    },
    "AuthoredBy": {
      "description": "누가 넣은 글인지 (ai-service-design 1.4 준비 3). 서비스는 읽지 않음",
      "type": "object",
      "additionalProperties": false,
      "required": ["kind", "name"],
      "properties": {
        "kind": { "enum": ["person", "tool"] },
        "name": { "description": "팀 닉네임 또는 도구 이름 (실명 금지)", "type": "string", "minLength": 1 }
      }
    },
    "GuideText": {
      "description": "출처가 붙은 문구 한 칸. 있으면 모든 칸 필수 (CI 기준)",
      "type": "object",
      "additionalProperties": false,
      "required": ["text", "source", "authored_by"],
      "properties": {
        "text": { "type": "string", "minLength": 1 },
        "source": { "$ref": "#/$defs/SourceInfo" },
        "authored_by": { "$ref": "#/$defs/AuthoredBy" }
      }
    },
    "NullableGuideText": {
      "description": "null = 아직 확인된 문구 없음 → 화면 '확인 안 됨'",
      "anyOf": [ { "type": "null" }, { "$ref": "#/$defs/GuideText" } ]
    },
    "RecipeStorage": {
      "description": "나눠 담기·냉장·냉동. 세 키 모두 적고, 없는 것은 null (빠뜨림과 '아직 없음'을 가름)",
      "type": "object",
      "additionalProperties": false,
      "required": ["portioning", "fridge", "freezer"],
      "properties": {
        "portioning": { "$ref": "#/$defs/NullableGuideText" },
        "fridge": { "$ref": "#/$defs/NullableGuideText" },
        "freezer": { "$ref": "#/$defs/NullableGuideText" }
      }
    },
    "SameIngredientMeal": {
      "type": "object",
      "additionalProperties": false,
      "required": ["guide_id", "text", "authored_by"],
      "properties": {
        "guide_id": { "$ref": "#/$defs/Id" },
        "text": { "type": "string", "minLength": 1 },
        "authored_by": { "$ref": "#/$defs/AuthoredBy" }
      }
    },
    "FlavorGuideEntry": {
      "description": "맛 바꾸기 세 칸 안내 한 묶음 (v1.1)",
      "type": "object",
      "additionalProperties": false,
      "required": ["same_ingredient_meals", "thawing", "reheating", "sauce_ids"],
      "properties": {
        "same_ingredient_meals": {
          "type": "array",
          "maxItems": 5,
          "items": { "$ref": "#/$defs/SameIngredientMeal" }
        },
        "thawing": { "$ref": "#/$defs/NullableGuideText" },
        "reheating": { "$ref": "#/$defs/NullableGuideText" },
        "sauce_ids": {
          "type": "array",
          "uniqueItems": true,
          "items": { "$ref": "#/$defs/Id" }
        }
      }
    },
    "Recipe": {
      "type": "object",
      "additionalProperties": false,
      "required": ["recipe_id", "version", "name", "sponsored", "ingredients", "storage"],
      "properties": {
        "recipe_id": { "$ref": "#/$defs/Id" },
        "version": {
          "description": "레시피 버전. 고칠 때마다 +1 (NFR-RCP-010). API refs 형식과 맞춰 최대 6자리",
          "type": "integer",
          "minimum": 1,
          "maximum": 999999
        },
        "name": { "type": "string", "minLength": 1 },
        "sponsored": { "type": "boolean" },
        "ingredients": {
          "description": "재료 단추 값과 글자 그대로 맞춤. 한 값 20자 이하 (API ingredients 검사와 같음)",
          "type": "array",
          "minItems": 1,
          "uniqueItems": true,
          "items": { "type": "string", "minLength": 1, "maxLength": 20 }
        },
        "storage": { "$ref": "#/$defs/RecipeStorage" },
        "flavor": {
          "anyOf": [ { "type": "null" }, { "$ref": "#/$defs/FlavorGuideEntry" } ]
        }
      }
    },
    "CommonStorageLine": {
      "description": "공통 보관 안내 한 줄. 확인된 문구가 없으면 줄을 빼 둠 (서비스가 그 자리를 '확인 안 됨'으로 채움)",
      "type": "object",
      "additionalProperties": false,
      "required": ["line_no", "guide"],
      "properties": {
        "line_no": { "type": "integer", "minimum": 1, "maximum": 3 },
        "guide": { "$ref": "#/$defs/GuideText" }
      }
    },
    "SauceMethodGuide": {
      "type": "object",
      "additionalProperties": false,
      "required": ["method", "how_to", "sauce_ids"],
      "properties": {
        "method": { "enum": ["a", "b"] },
        "how_to": {
          "type": "array",
          "items": { "type": "string", "minLength": 1 }
        },
        "sauce_ids": {
          "type": "array",
          "uniqueItems": true,
          "items": { "$ref": "#/$defs/Id" }
        }
      }
    },
    "Sauce": {
      "type": "object",
      "additionalProperties": false,
      "required": ["sauce_id", "name", "sponsored", "storage"],
      "properties": {
        "sauce_id": { "$ref": "#/$defs/Id" },
        "name": { "type": "string", "minLength": 1 },
        "sponsored": { "type": "boolean" },
        "storage": { "$ref": "#/$defs/NullableGuideText" }
      }
    }
  }
}
```

---

## 3. 최소 예시 (형식 확인용)

- **모든 문구·출처·날짜는 '(예시)' 자리표시 글임. 실제 보관 문구·출처가 아님. 이 예시를 그대로 올리지 않음**  
- 번호 `jeyuk-bokkeum`·이름 `제육볶음`·재료 3개는 API 예시(recipe-service-api.yaml)와 같은 값  
- 두 번째 레시피는 냉동 칸이 `null`인 경우(화면 "확인 안 됨", `storageVerified=false`)를 보여 줌

```json
{
  "version": {
    "value": "2026.12.11-01",
    "schema_version": 1,
    "published_at": "2026-12-11T01:00:00Z"
  },
  "recipes": [
    {
      "recipe_id": "jeyuk-bokkeum",
      "version": 3,
      "name": "제육볶음",
      "sponsored": false,
      "ingredients": ["돼지고기", "양파", "고추장"],
      "storage": {
        "portioning": {
          "text": "(예시) 나눠 담기 문구 자리",
          "source": { "name": "(예시) 공식 자료 이름", "url": "https://example.com/source-a",
                      "published_on": "2025-01-01", "checked_on": "2026-12-01" },
          "authored_by": { "kind": "person", "name": "인사이트" }
        },
        "fridge": {
          "text": "(예시) 냉장 보관 문구 자리",
          "source": { "name": "(예시) 공식 자료 이름", "url": null,
                      "published_on": "2025-01-01", "checked_on": "2026-12-01" },
          "authored_by": { "kind": "person", "name": "인사이트" }
        },
        "freezer": {
          "text": "(예시) 냉동 보관 문구 자리",
          "source": { "name": "(예시) 공식 자료 이름", "url": null,
                      "published_on": "2025-01-01", "checked_on": "2026-12-01" },
          "authored_by": { "kind": "person", "name": "인사이트" }
        }
      },
      "flavor": {
        "same_ingredient_meals": [
          { "guide_id": "jeyuk-rice-bowl", "text": "(예시) 같은 재료 다른 한 끼 자리 1",
            "authored_by": { "kind": "person", "name": "인사이트" } }
        ],
        "thawing": null,
        "reheating": null,
        "sauce_ids": ["sauce-a1"]
      }
    },
    {
      "recipe_id": "gyeran-jangjorim",
      "version": 1,
      "name": "(예시) 레시피 이름 2",
      "sponsored": false,
      "ingredients": ["(예시) 재료"],
      "storage": { "portioning": null, "fridge": null, "freezer": null }
    }
  ],
  "common_storage_lines": [
    {
      "line_no": 1,
      "guide": {
        "text": "(예시) 공통 보관 안내 1번 자리",
        "source": { "name": "(예시) 공식 자료 이름", "url": null,
                    "published_on": "2025-01-01", "checked_on": "2026-12-01" },
        "authored_by": { "kind": "person", "name": "인사이트" }
      }
    }
  ],
  "sauce_guides": [
    { "method": "a", "how_to": ["(예시) 변주 방법 자리"], "sauce_ids": ["sauce-a1"] }
  ],
  "sauces": [
    { "sauce_id": "sauce-a1", "name": "(예시) 소스 이름", "sponsored": false, "storage": null }
  ],
  "safety_first_line": null,
  "general_flavor": null
}
```

---

## 4. 예시 검사 결과

- 검사 방법: 위 2장·3장 코드 블록을 이 문서에서 그대로 꺼내 Python `jsonschema` 4.25.1  
  `Draft202012Validator`(+ `FormatChecker`)로 검사. 스키마 자체 검사(`check_schema`)도 함께 실행  
- 실행일: 2026-12-11, 실행자: 아키, 검사 스크립트는 작업 임시 폴더(저장소 밖)에 둠

| 항목 | 결과 |
|------|------|
| 스키마 자체 검사 (`check_schema`) | OK |
| 3장 예시 | **오류 0건 (PASS)** |
| 음성 시험 (일부러 틀린 예시 15종) | 15 / 15 거름 |
| 레시피 번호 겹침 | 스키마 통과 (예상대로) → CI 스크립트·서비스 검사로 거름 (recipe-service.md 5장) |
| 실제 검사된 `format` | `date`만. `date-time`·`uri`는 이 환경에 검사 패키지가 없어 `format`으로는 안 걸림 |

- `format` 대신 `pattern`으로 보탬: 게시 시각은 `...Z`(UTC) 꼴, 출처 주소는 `http(s)://` 시작. 두 음성 시험 모두 거름  
- 거른 음성 시험 15종: schema_version 2, 확인한 날짜 빠짐, 빈 문구, 넣은 사람 빠짐, 번호 대문자, 칸 이름 오타,  
  냉동 키 빠뜨림, 레시피 버전 0, 공통 줄 번호 4, 다른 한 끼 6개, 소스 방식 c, 재료 21자, 게시 시각 +09:00,  
  주소 ftp, 발행일 2025-13-01  
- CI 구현 때: `jsonschema[format]`(또는 `rfc3339-validator`·`rfc3987`)을 같이 깔아 `date-time`·`uri`도 검사함

