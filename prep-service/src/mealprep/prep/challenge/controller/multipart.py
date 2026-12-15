"""multipart/form-data 읽기 (표준 라이브러리 `email`, 외부 묶음 없이).

P32 한 요청에 사진 하나와 글 칸 몇 개만 옴 (nginx가 2MB까지만 통과). 파트 이름으로 나눠
(글 칸 이름 → 값, 파일 칸 이름 → (바이트, 형식 표시))를 돌려줌.
"""

from dataclasses import dataclass, field
from email import policy
from email.parser import BytesParser

from mealprep.common.errors import BadRequestError, FieldError


@dataclass
class MultipartForm:
    """읽은 multipart 본문.

    Attributes:
        fields: 글 칸 이름 → 값
        files: 파일 칸 이름 → (바이트, 형식 표시)
    """

    fields: dict[str, str] = field(default_factory=dict)
    files: dict[str, tuple[bytes, str | None]] = field(default_factory=dict)


def parse_multipart(content_type: str | None, body: bytes) -> MultipartForm:
    """multipart 본문을 읽음.

    Args:
        content_type: 요청의 `Content-Type` 머리글 (경계 문자열 포함)
        body: 요청 본문

    Returns:
        읽은 칸들

    Raises:
        BadRequestError: multipart가 아니거나 모양이 깨짐 (400 `VALIDATION_ERROR`)
    """
    if not content_type or not content_type.lower().startswith("multipart/form-data"):
        raise BadRequestError(details=[FieldError(field="body", reason="multipart/form-data여야 해요")])
    message = BytesParser(policy=policy.HTTP).parsebytes(b"Content-Type: " + content_type.encode() + b"\r\n\r\n" + body)
    if not message.is_multipart():
        raise BadRequestError(details=[FieldError(field="body", reason="multipart 본문이 아니에요")])
    form = MultipartForm()
    for part in message.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if not isinstance(name, str):
            continue
        payload = part.get_payload(decode=True) or b""
        if part.get_filename() is not None:
            form.files[name] = (payload, part.get_content_type() if part["content-type"] else None)
        else:
            form.fields[name] = payload.decode("utf-8", errors="replace")
    return form
