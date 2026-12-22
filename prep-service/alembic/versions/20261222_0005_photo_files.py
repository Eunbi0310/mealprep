"""사진 바이트 표: 디스크가 남지 않는 무료 서버(Render)에서 사진을 DB에 둠 (이슈 11번).

`PHOTO_STORAGE_BACKEND=database`일 때만 씀. 폴더 저장(`local`)을 쓰는 곳에서는 빈 표로 남음.
사진 표(challenge_photos·profile_photos)와 외래 키를 걸지 않음: 파일과 같이 줄보다 먼저 쓰고 나중에 지움.

Revision ID: 20261222_0005
Revises: 20261215_0004
Create Date: 2026-12-22
"""

from collections.abc import Sequence

from alembic import op

revision: str = "20261222_0005"
down_revision: str | None = "20261215_0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UPGRADE_STATEMENTS: tuple[str, ...] = (
    r"""
CREATE TABLE prep.photo_files (
    storage_key  VARCHAR(80)  NOT NULL,
    folder       VARCHAR(32)  NOT NULL,
    data         BYTEA        NOT NULL,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT pk_photo_files PRIMARY KEY (storage_key),
    CONSTRAINT ck_photo_files_storage_key CHECK (
        storage_key ~ '^[0-9a-f]{32}/[0-9a-f-]{36}\.jpg$' AND folder = split_part(storage_key, '/', 1))
);
""",
    "CREATE INDEX ix_photo_files_folder ON prep.photo_files (folder);",
    "COMMENT ON TABLE prep.photo_files IS "
    "'사진 바이트 (디스크 대신 DB에 둘 때만). folder = 사용자 번호 해시, 탈퇴하면 folder로 지움';",
)


def upgrade() -> None:
    """사진 바이트 표를 더함."""
    connection = op.get_bind()
    for statement in UPGRADE_STATEMENTS:
        connection.exec_driver_sql(statement)


def downgrade() -> None:
    """사진 바이트 표를 지움 (DB에 둔 사진이 사라짐)."""
    op.get_bind().exec_driver_sql("DROP TABLE prep.photo_files;")
