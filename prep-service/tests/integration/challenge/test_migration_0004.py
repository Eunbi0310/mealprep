"""0004 프로필 그림·메뉴 그림 마이그레이션 시험 (TC-161, 별도 시험 DB): 자료가 있는 채로 올림 → 내림 → 올림."""

import os
from datetime import date
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.exc import DataError, IntegrityError

pytestmark = pytest.mark.integration
ALEMBIC_INI = Path(__file__).resolve().parents[3] / "alembic.ini"


def columns(engine, table):
    with engine.connect() as connection:
        return {
            row[0]
            for row in connection.execute(
                text(
                    "select column_name from information_schema.columns where table_schema = 'prep' and table_name = :t"
                ),
                {"t": table},
            )
        }


def test_자료가_있는_채로_올림_내림_올림과_있던_줄이_그대로(db_engine, migrated_database_url, seed):
    member = seed.member("old", login_id="id_old", nickname="옛회원")
    plan_id = seed.plan(member, "IN_PROGRESS", [date(2026, 12, 13)], ["UNDECIDED"], menu_names=["옛메뉴"])
    os.environ["DATABASE_URL"] = migrated_database_url
    config = Config(str(ALEMBIC_INI))
    try:
        assert {"profile_avatar_key"} <= columns(db_engine, "members")
        assert {"image_key"} <= columns(db_engine, "my_menus") and {"menu_image_key"} <= columns(
            db_engine, "containers"
        )
        with db_engine.connect() as connection:
            assert connection.execute(text("select to_regclass('prep.profile_photos')")).scalar_one() is not None

        command.downgrade(config, "20261215_0003")
        assert "profile_avatar_key" not in columns(db_engine, "members")
        assert "image_key" not in columns(db_engine, "my_menus") and "menu_image_key" not in columns(
            db_engine, "containers"
        )
        with db_engine.connect() as connection:
            assert connection.execute(text("select to_regclass('prep.profile_photos')")).scalar_one() is None
            assert connection.execute(text("select count(*) from prep.members")).scalar_one() == 1

        command.upgrade(config, "head")
        with db_engine.connect() as connection:
            row = connection.execute(
                text(
                    "select m.profile_avatar_key, mm.image_key, c.menu_image_key, c.menu_name"
                    " from prep.members m, prep.my_menus mm, prep.containers c where c.plan_id = :p and mm.plan_id = :p"
                ),
                {"p": plan_id},
            ).one()
        assert tuple(row) == (None, None, None, "옛메뉴")
    finally:
        os.environ.pop("DATABASE_URL", None)


def test_검사식이_모양_밖_열쇠와_체험판의_그림을_막음(db_engine, seed):
    trial = seed.member("trial")
    member = seed.member("full", login_id="id_full", nickname="회원")
    for sub_member, key in ((member, "../x"), (member, "A"), (member, ""), (member, "a" * 31), (trial, "p-rice")):
        seed.session.rollback()
        with pytest.raises((IntegrityError, DataError)):
            seed.session.execute(
                text("update prep.members set profile_avatar_key = :k where member_id = :m"),
                {"k": key, "m": sub_member},
            )
            seed.session.commit()
    seed.session.rollback()
    seed.session.execute(
        text("update prep.members set profile_avatar_key = 'p-rice' where member_id = :m"), {"m": member}
    )
    seed.session.commit()
