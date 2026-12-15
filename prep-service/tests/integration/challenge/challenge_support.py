"""챌린지·사진 통합 시험 도구: 사진 만들기, 표에 바로 넣기, P32 부르기 (conftest가 경로를 열어 줌)."""

import io
from datetime import date

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import text

SUB_HEADER = "X-Mealprep-User-Sub"


def make_jpeg(width: int = 800, height: int = 600, color: tuple[int, int, int] = (200, 120, 40)) -> bytes:
    """시험용 JPEG 바이트."""
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), color).save(buffer, format="JPEG")
    return buffer.getvalue()


def make_png() -> bytes:
    """시험용 PNG 바이트."""
    buffer = io.BytesIO()
    Image.new("RGB", (10, 10), (1, 2, 3)).save(buffer, format="PNG")
    return buffer.getvalue()


class Api:
    """사용자 머리글·멱등 키를 붙여 부르는 시험 클라이언트."""

    def __init__(self, client: TestClient) -> None:
        self.client = client

    @staticmethod
    def _headers(sub: str, key: str | None = None) -> dict[str, str]:
        values = {SUB_HEADER: sub}
        if key is not None:
            values["Idempotency-Key"] = key
        return values

    def get(self, path: str, sub: str):
        """GET."""
        return self.client.get(path, headers=self._headers(sub))

    def post(self, path: str, sub: str, key: str | None, payload: object):
        """POST (본문 None이면 본문 없이)."""
        if payload is None:
            return self.client.post(path, headers=self._headers(sub, key))
        return self.client.post(path, json=payload, headers=self._headers(sub, key))

    def delete(self, path: str, sub: str):
        """DELETE."""
        return self.client.delete(path, headers=self._headers(sub))


def upload(
    client: TestClient,
    sub: str,
    plan_id: int,
    container_id: int,
    image: bytes | None,
    *,
    content_type: str = "image/jpeg",
    fields: dict[str, str] | None = None,
):
    """P32 부르기 (multipart, image None이면 사진 칸 없이)."""
    values = {"method": "AT_THE_TIME", "pressedAt": "2026-12-12T09:00:00+09:00"}
    values.update(fields or {})
    files = (
        {"photo": ("meal.jpg", image, content_type)} if image is not None else {"other": ("x.txt", b"x", "text/plain")}
    )
    return client.put(
        f"/api/prep/plans/{plan_id}/containers/{container_id}/eaten-photo",
        data=values,
        files=files,
        headers={SUB_HEADER: sub},
    )


def bind(seed, challenge_id: int, member_id: int, plan_id: int | None = None, status: str = "JOINED") -> int:
    """참가 줄을 바로 넣음 (판 묶기 포함)."""
    seed.session.rollback()
    value = seed.session.execute(
        text(
            "insert into prep.challenge_participations (challenge_id, member_id, status, plan_id, joined_at, quit_at)"
            " values (:c, :m, :s, :p, '2026-12-11 00:00+00',"
            " case when :q then '2026-12-11 01:00+00'::timestamptz end) returning participation_id"
        ),
        {"c": challenge_id, "m": member_id, "s": status, "p": plan_id, "q": status == "QUIT"},
    ).scalar_one()
    seed.session.commit()
    return value


def challenge_row(seed, start: date, end: date, host: int | None, code: str = "ABCD23", name: str = "반") -> int:
    """챌린지 줄을 바로 넣음."""
    seed.session.rollback()
    value = seed.session.execute(
        text(
            "insert into prep.challenges (name, invite_code, start_date, end_date, days, host_member_id)"
            " values (:n, :c, :s, :e, :d, :h) returning challenge_id"
        ),
        {"n": name, "c": code, "s": start, "e": end, "d": (end - start).days + 1, "h": host},
    ).scalar_one()
    seed.session.commit()
    return value
