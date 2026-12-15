"""챌린지 칸 저장소 구현 (SQLAlchemy, 같은 UnitOfWork = 같은 트랜잭션).

회원 표는 읽기 전용 좁은 창(`table()`)으로만 만짐 → 회원 칸 모델이 바뀌어도 이 칸은 필요한 칸 이름만 따라감.
"""

from collections.abc import Mapping, Sequence
from datetime import date, datetime

from sqlalchemy import and_, column, func, select, table, text, update
from sqlalchemy.dialects.postgresql import insert

from mealprep.prep.challenge.domain.challenge import (
    Challenge,
    ChallengeParticipation,
    ParticipationStatus,
    PlanStatusView,
)
from mealprep.prep.challenge.gateway.rows import (
    ChallengeParticipationRow,
    ChallengePeriodEndRow,
    ChallengePhotoRow,
    ChallengeRow,
)
from mealprep.prep.challenge.usecase.interfaces import (
    BoardRow,
    CalendarMeal,
    CalendarParticipant,
    ChallengeMember,
    ChallengeMemberDirectory,
    ChallengeReadRepository,
    ChallengeRepository,
    ChallengeSummary,
    ParticipationRepository,
    PeriodEndRepository,
    PeriodEndTarget,
    PhotoListItem,
    PhotoRepository,
    SavedPhoto,
)
from mealprep.prep.challenge.usecase.plan_query import (
    ChallengeBinder,
    ChallengeCompletionRecorder,
    ChallengePlanQuery,
    PhotoRule,
)
from mealprep.prep.plan.gateway.rows import ContainerRow, PlanRow
from mealprep.prep.profile.domain.profile_image import ProfileImage
from mealprep.prep.shared.db import PREP_SCHEMA, SqlAlchemyUnitOfWork

ACCOUNT_MEMBER = "MEMBER"
_MEMBERS = table(
    "members",
    column("member_id"),
    column("sub"),
    column("account_type"),
    column("nickname"),
    schema=PREP_SCHEMA,
)
_ACTIVE_PLAN_STATUSES = ("BEFORE_RECORD", "IN_PROGRESS")


def _challenge(row: ChallengeRow) -> Challenge:
    return Challenge(
        challenge_id=row.challenge_id,
        name=row.name,
        invite_code=row.invite_code,
        start_date=row.start_date,
        end_date=row.end_date,
        days=row.days,
        host_member_id=row.host_member_id,
    )


def _participation(row: ChallengeParticipationRow) -> ChallengeParticipation:
    return ChallengeParticipation(
        participation_id=row.participation_id,
        challenge_id=row.challenge_id,
        member_id=row.member_id,
        status=ParticipationStatus(row.status),
        plan_id=row.plan_id,
        completed=row.completed,
        joined_at=row.joined_at,
        quit_at=row.quit_at,
    )


class SqlAlchemyChallengeMemberDirectory(ChallengeMemberDirectory):
    """회원 표 읽기 창.

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    def find_by_sub(self, sub: str) -> ChallengeMember | None:
        """sub로 회원을 찾음."""
        row = self._uow.session.execute(
            select(_MEMBERS.c.member_id, _MEMBERS.c.account_type, _MEMBERS.c.nickname).where(_MEMBERS.c.sub == sub)
        ).first()
        if row is None:
            return None
        return ChallengeMember(
            member_id=row.member_id, is_member=row.account_type == ACCOUNT_MEMBER, nickname=row.nickname
        )

    def lock(self, member_id: int) -> None:
        """회원 줄을 잠금."""
        self._uow.session.execute(
            select(_MEMBERS.c.member_id).where(_MEMBERS.c.member_id == member_id).with_for_update()
        )


class SqlAlchemyChallengeRepository(ChallengeRepository):
    """챌린지 저장소.

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    def insert_if_code_free(self, challenge: Challenge, now: datetime) -> Challenge | None:
        """초대 번호가 비어 있을 때만 넣음 (`ON CONFLICT DO NOTHING`)."""
        statement = (
            insert(ChallengeRow)
            .values(
                name=challenge.name,
                invite_code=challenge.invite_code,
                start_date=challenge.start_date,
                end_date=challenge.end_date,
                days=challenge.days,
                host_member_id=challenge.host_member_id,
                created_at=now,
            )
            .on_conflict_do_nothing(index_elements=[ChallengeRow.invite_code])
            .returning(ChallengeRow.challenge_id)
        )
        new_id = self._uow.session.execute(statement).scalar_one_or_none()
        if new_id is None:
            return None
        return Challenge(
            new_id,
            challenge.name,
            challenge.invite_code,
            challenge.start_date,
            challenge.end_date,
            challenge.days,
            challenge.host_member_id,
        )

    def find_by_id(self, challenge_id: int) -> Challenge | None:
        """번호로 찾음."""
        row = self._uow.session.get(ChallengeRow, challenge_id)
        return None if row is None else _challenge(row)

    def find_by_invite_code(self, invite_code: str) -> Challenge | None:
        """초대 번호로 찾음."""
        row = self._uow.session.execute(
            select(ChallengeRow).where(ChallengeRow.invite_code == invite_code)
        ).scalar_one_or_none()
        return None if row is None else _challenge(row)

    def summarize(self, challenge: Challenge, member_id: int) -> ChallengeSummary:
        """안내 값을 채움."""
        session = self._uow.session
        nickname = None
        if challenge.host_member_id is not None:
            nickname = session.execute(
                select(_MEMBERS.c.nickname).where(_MEMBERS.c.member_id == challenge.host_member_id)
            ).scalar_one_or_none()
        count = session.execute(
            select(func.count())
            .select_from(ChallengeParticipationRow)
            .where(
                ChallengeParticipationRow.challenge_id == challenge.id,
                ChallengeParticipationRow.status == ParticipationStatus.JOINED.value,
            )
        ).scalar_one()
        mine = session.execute(
            select(ChallengeParticipationRow.status).where(
                ChallengeParticipationRow.challenge_id == challenge.id,
                ChallengeParticipationRow.member_id == member_id,
            )
        ).scalar_one_or_none()
        return ChallengeSummary(challenge, nickname, count, mine == ParticipationStatus.JOINED.value)

    def list_joined(self, member_id: int, visible_until_not_before: date) -> list[ChallengeSummary]:
        """참여 중인 챌린지 (끝날 ≥ 기준일, 시작일 늦은 차례)."""
        rows = (
            self._uow.session.execute(
                select(ChallengeRow)
                .join(ChallengeParticipationRow, ChallengeParticipationRow.challenge_id == ChallengeRow.challenge_id)
                .where(
                    ChallengeParticipationRow.member_id == member_id,
                    ChallengeParticipationRow.status == ParticipationStatus.JOINED.value,
                    ChallengeRow.end_date >= visible_until_not_before,
                )
                .order_by(ChallengeRow.start_date.desc(), ChallengeRow.challenge_id.desc())
            )
            .scalars()
            .all()
        )
        return [self.summarize(_challenge(row), member_id) for row in rows]


class SqlAlchemyParticipationRepository(ParticipationRepository):
    """참가 저장소.

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    def find(self, challenge_id: int, member_id: int) -> ChallengeParticipation | None:
        """이 챌린지의 이 사람 참가."""
        row = self._uow.session.execute(
            select(ChallengeParticipationRow).where(
                ChallengeParticipationRow.challenge_id == challenge_id,
                ChallengeParticipationRow.member_id == member_id,
            )
        ).scalar_one_or_none()
        return None if row is None else _participation(row)

    def find_other_active_challenge_id(
        self, member_id: int, today: date, except_challenge_id: int | None
    ) -> int | None:
        """끝나지 않은 다른 챌린지에 JOINED인지."""
        statement = (
            select(ChallengeParticipationRow.challenge_id)
            .join(ChallengeRow, ChallengeRow.challenge_id == ChallengeParticipationRow.challenge_id)
            .where(
                ChallengeParticipationRow.member_id == member_id,
                ChallengeParticipationRow.status == ParticipationStatus.JOINED.value,
                ChallengeRow.end_date >= today,
            )
            .limit(1)
        )
        if except_challenge_id is not None:
            statement = statement.where(ChallengeParticipationRow.challenge_id != except_challenge_id)
        return self._uow.session.execute(statement).scalar_one_or_none()

    def has_active_plan(self, member_id: int) -> bool:
        """통 기록 전·진행 중 판이 있는지."""
        return (
            self._uow.session.execute(
                select(PlanRow.plan_id)
                .where(PlanRow.member_id == member_id, PlanRow.status.in_(_ACTIVE_PLAN_STATUSES))
                .limit(1)
            ).first()
            is not None
        )

    def link_active_plan(self, participation: ChallengeParticipation, challenge: Challenge) -> bool:
        """겹치는 진행 중 판을 이 참가에 묶음 (그만둔 참가에 묶인 판은 옮김)."""
        session = self._uow.session
        plans = session.execute(
            select(PlanRow.plan_id, PlanRow.meal_dates)
            .where(PlanRow.member_id == participation.member_id, PlanRow.status.in_(_ACTIVE_PLAN_STATUSES))
            .order_by(PlanRow.plan_id.desc())
        ).all()
        plan_id = next((row.plan_id for row in plans if challenge.overlaps(row.meal_dates)), None)
        if plan_id is None:
            return False
        if participation.plan_id is not None:
            return participation.plan_id == plan_id
        holder = session.execute(
            select(ChallengeParticipationRow.participation_id, ChallengeParticipationRow.status).where(
                ChallengeParticipationRow.plan_id == plan_id
            )
        ).first()
        if holder is not None:
            if holder.status != ParticipationStatus.QUIT.value:
                return False
            session.execute(
                update(ChallengeParticipationRow)
                .where(ChallengeParticipationRow.participation_id == holder.participation_id)
                .values(plan_id=None)
            )
        session.execute(
            update(ChallengeParticipationRow)
            .where(ChallengeParticipationRow.participation_id == participation.participation_id)
            .values(plan_id=plan_id)
        )
        return True

    def add(self, participation: ChallengeParticipation) -> ChallengeParticipation:
        """참가를 넣음."""
        new_id = self._uow.session.execute(
            insert(ChallengeParticipationRow)
            .values(
                challenge_id=participation.challenge_id,
                member_id=participation.member_id,
                status=participation.status.value,
                plan_id=participation.plan_id,
                completed=participation.completed,
                joined_at=participation.joined_at,
                quit_at=participation.quit_at,
            )
            .returning(ChallengeParticipationRow.participation_id)
        ).scalar_one()
        return ChallengeParticipation(
            new_id,
            participation.challenge_id,
            participation.member_id,
            participation.status,
            participation.plan_id,
            participation.completed,
            participation.joined_at,
            participation.quit_at,
        )

    def save(self, participation: ChallengeParticipation) -> None:
        """상태·그만둔 때를 맞춤."""
        self._uow.session.execute(
            update(ChallengeParticipationRow)
            .where(ChallengeParticipationRow.participation_id == participation.participation_id)
            .values(status=participation.status.value, quit_at=participation.quit_at)
        )


_BOARD_SQL = text(
    """
    SELECT cp.participation_id, cp.member_id, m.nickname, p.status AS plan_status,
           m.profile_avatar_key, pp.photo_id AS profile_photo_id,
           count(c.container_id) AS made,
           count(c.container_id) FILTER (WHERE c.status = 'EATEN') AS eaten,
           count(c.container_id) FILTER (WHERE c.status = 'UNDECIDED') AS blank,
           count(ph.photo_id) FILTER (WHERE c.status = 'EATEN') AS photos
      FROM challenge_participations cp
      JOIN members m ON m.member_id = cp.member_id
      LEFT JOIN profile_photos pp ON pp.member_id = cp.member_id
      LEFT JOIN plans p ON p.plan_id = cp.plan_id
      LEFT JOIN containers c ON c.plan_id = cp.plan_id
      LEFT JOIN challenge_photos ph ON ph.plan_id = c.plan_id AND ph.container_id = c.container_id
     WHERE cp.challenge_id = :challenge_id AND cp.status = 'JOINED'
     GROUP BY cp.participation_id, cp.member_id, m.nickname, p.status, m.profile_avatar_key, pp.photo_id
     ORDER BY cp.participation_id
    """
)

_PHOTOS_SQL = """
    SELECT ph.photo_id, ph.member_id, cp.participation_id, m.nickname, m.profile_avatar_key,
           pp.photo_id AS profile_photo_id, c.meal_day_order, c.menu_name, c.menu_image_key, ph.uploaded_at
      FROM challenge_participations cp
      JOIN members m ON m.member_id = cp.member_id
      LEFT JOIN profile_photos pp ON pp.member_id = cp.member_id
      JOIN challenge_photos ph ON ph.plan_id = cp.plan_id AND ph.member_id = cp.member_id
      JOIN containers c ON c.plan_id = ph.plan_id AND c.container_id = ph.container_id
     WHERE cp.challenge_id = :challenge_id AND cp.status = 'JOINED' AND c.status = 'EATEN'
"""


# 달력 참여자 (JOINED 모두, 참가 번호 차례)
_CALENDAR_PARTICIPANTS_SQL = text(
    """
    SELECT cp.participation_id, cp.member_id, m.nickname, m.profile_avatar_key, pp.photo_id AS profile_photo_id
      FROM challenge_participations cp
      JOIN members m ON m.member_id = cp.member_id
      LEFT JOIN profile_photos pp ON pp.member_id = cp.member_id
     WHERE cp.challenge_id = :challenge_id AND cp.status = 'JOINED'
     ORDER BY cp.participation_id
    """
)

# 달력 먹은 통 (D-77·D-78·D-81). 참가의 plan_id에서만 시작함 → 챌린지에 묶이지 않은 판은 조인에 들어올 길이 없음.
# 회원 번호와 날짜로 판을 찾는 방식으로 바꾸지 말 것 (묶이지 않은 판의 메뉴 이름이 반에 나가면 안 됨, TC-154)
_CALENDAR_MEALS_SQL = text(
    """
    SELECT cp.participation_id, c.container_id, c.menu_name, c.menu_image_key, ph.photo_id,
           CASE WHEN h.method IN ('AT_THE_TIME', 'CORRECTION')
                THEN (h.pressed_at AT TIME ZONE 'Asia/Seoul')::date
                ELSE p.meal_dates[c.meal_day_order]
           END AS eaten_on
      FROM challenge_participations cp
      JOIN plans p ON p.plan_id = cp.plan_id
      JOIN containers c ON c.plan_id = cp.plan_id AND c.status = 'EATEN'
      LEFT JOIN LATERAL (
           SELECT s.method, s.pressed_at
             FROM container_status_histories s
            WHERE s.plan_id = c.plan_id AND s.container_id = c.container_id AND s.after_status = 'EATEN'
            ORDER BY s.pressed_at DESC, s.history_id DESC
            LIMIT 1) h ON TRUE
      LEFT JOIN challenge_photos ph ON ph.plan_id = c.plan_id AND ph.container_id = c.container_id
     WHERE cp.challenge_id = :challenge_id AND cp.status = 'JOINED'
     ORDER BY eaten_on, cp.participation_id, c.container_id
    """
)


def _profile(avatar_key: str | None, photo_id: int | None) -> ProfileImage:
    return ProfileImage(avatar_key=avatar_key, photo_id=photo_id)


def _plan_status_view(plan_status: str | None, made: int) -> PlanStatusView:
    if plan_status == "ENDED":
        return PlanStatusView.ENDED
    if plan_status == "IN_PROGRESS" and made > 0:
        return PlanStatusView.IN_PROGRESS
    return PlanStatusView.NOT_STARTED


class SqlAlchemyChallengeReadRepository(ChallengeReadRepository):
    """반 화면·사진 읽기 (한 문장 집계).

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    def board_rows(self, challenge_id: int) -> list[BoardRow]:
        """참여 중 참여자 모두의 숫자."""
        rows = self._uow.session.execute(_BOARD_SQL, {"challenge_id": challenge_id}).all()
        return [
            BoardRow(
                participation_id=row.participation_id,
                nickname=row.nickname or "",
                member_id=row.member_id,
                plan_status=_plan_status_view(row.plan_status, row.made),
                made_count=row.made,
                eaten_count=row.eaten,
                blank_count=row.blank,
                photo_count=row.photos,
                profile=_profile(row.profile_avatar_key, row.profile_photo_id),
            )
            for row in rows
        ]

    def plan_numbers(self, plan_id: int) -> tuple[int, int]:
        """판의 (만든 통, 먹은 통)."""
        row = self._uow.session.execute(
            select(func.count(), func.count().filter(ContainerRow.status == "EATEN")).where(
                ContainerRow.plan_id == plan_id
            )
        ).one()
        return int(row[0]), int(row[1])

    def list_photos(
        self, challenge_id: int, nickname: str | None, cursor: int | None, limit: int
    ) -> list[PhotoListItem]:
        """보이는 사진 (올린 시각 늦은 차례)."""
        sql = _PHOTOS_SQL
        params: dict[str, object] = {"challenge_id": challenge_id, "limit": limit}
        if nickname:
            sql += " AND m.nickname = :nickname"
            params["nickname"] = nickname
        if cursor is not None:
            sql += (
                " AND (ph.uploaded_at, ph.photo_id) < "
                "(SELECT uploaded_at, photo_id FROM challenge_photos WHERE photo_id = :cursor)"
            )
            params["cursor"] = cursor
        sql += " ORDER BY ph.uploaded_at DESC, ph.photo_id DESC LIMIT :limit"
        rows = self._uow.session.execute(text(sql), params).all()
        return [
            PhotoListItem(
                photo_id=row.photo_id,
                member_id=row.member_id,
                participation_id=row.participation_id,
                nickname=row.nickname or "",
                profile=_profile(row.profile_avatar_key, row.profile_photo_id),
                meal_day_order=row.meal_day_order,
                menu_name=row.menu_name,
                menu_image_key=row.menu_image_key,
                uploaded_at=row.uploaded_at,
            )
            for row in rows
        ]

    def find_visible_photo_key(self, challenge_id: int, photo_id: int) -> str | None:
        """이 챌린지에서 보이는 사진의 저장 위치."""
        sql = text(
            """
            SELECT ph.storage_key
              FROM challenge_participations cp
              JOIN challenge_photos ph ON ph.plan_id = cp.plan_id AND ph.member_id = cp.member_id
              JOIN containers c ON c.plan_id = ph.plan_id AND c.container_id = ph.container_id
             WHERE cp.challenge_id = :challenge_id AND cp.status = 'JOINED' AND c.status = 'EATEN'
               AND ph.photo_id = :photo_id
            """
        )
        return self._uow.session.execute(sql, {"challenge_id": challenge_id, "photo_id": photo_id}).scalar_one_or_none()

    def calendar_participants(self, challenge_id: int) -> list[CalendarParticipant]:
        """JOINED 참여자 모두 (참가 번호 오름차순)."""
        rows = self._uow.session.execute(_CALENDAR_PARTICIPANTS_SQL, {"challenge_id": challenge_id}).all()
        return [
            CalendarParticipant(
                participation_id=row.participation_id,
                member_id=row.member_id,
                nickname=row.nickname or "",
                profile=_profile(row.profile_avatar_key, row.profile_photo_id),
            )
            for row in rows
        ]

    def calendar_meals(self, challenge_id: int) -> list[CalendarMeal]:
        """참가에 묶인 판의 지금 EATEN인 통 (먹은 날·참가 번호·통 번호 차례)."""
        rows = self._uow.session.execute(_CALENDAR_MEALS_SQL, {"challenge_id": challenge_id}).all()
        return [
            CalendarMeal(
                participation_id=row.participation_id,
                container_id=row.container_id,
                eaten_on=row.eaten_on,
                menu_name=row.menu_name,
                menu_image_key=row.menu_image_key,
                photo_id=row.photo_id,
            )
            for row in rows
        ]


class SqlAlchemyPhotoRepository(PhotoRepository):
    """사진 줄 저장소.

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    def upsert(
        self,
        *,
        member_id: int,
        plan_id: int,
        container_id: int,
        storage_key: str,
        byte_size: int,
        width: int,
        height: int,
        now: datetime,
    ) -> SavedPhoto:
        """통 하나에 사진 1장 (옛 위치는 돌려줘 확정 뒤 지우게 함)."""
        session = self._uow.session
        old = session.execute(
            select(ChallengePhotoRow.photo_id, ChallengePhotoRow.storage_key)
            .where(ChallengePhotoRow.plan_id == plan_id, ChallengePhotoRow.container_id == container_id)
            .with_for_update()
        ).first()
        if old is None:
            new_id = session.execute(
                insert(ChallengePhotoRow)
                .values(
                    member_id=member_id,
                    plan_id=plan_id,
                    container_id=container_id,
                    storage_key=storage_key,
                    byte_size=byte_size,
                    width=width,
                    height=height,
                    uploaded_at=now,
                )
                .returning(ChallengePhotoRow.photo_id)
            ).scalar_one()
            return SavedPhoto(new_id, None)
        session.execute(
            update(ChallengePhotoRow)
            .where(ChallengePhotoRow.photo_id == old.photo_id)
            .values(storage_key=storage_key, byte_size=byte_size, width=width, height=height, uploaded_at=now)
        )
        return SavedPhoto(old.photo_id, old.storage_key)


class SqlAlchemyChallengePlanGateway(ChallengePlanQuery, ChallengeBinder, ChallengeCompletionRecorder):
    """판 칸이 묻는 약속 구현 (판 사진 규칙·오늘 화면 챌린지·판 묶기·완주 남기기).

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
        keep_days: 끝난 뒤 첫 화면에 남기는 일수
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork, keep_days: int) -> None:
        self._uow = uow
        self._keep_days = keep_days

    def photo_rule(self, plan_id: int) -> PhotoRule:
        """묶인 JOINED 참가가 있으면 사진 필수."""
        session = self._uow.session
        bound = session.execute(
            select(ChallengeParticipationRow.participation_id).where(
                ChallengeParticipationRow.plan_id == plan_id,
                ChallengeParticipationRow.status == ParticipationStatus.JOINED.value,
            )
        ).first()
        if bound is None:
            return PhotoRule.none()
        ids = session.execute(
            select(ChallengePhotoRow.container_id).where(ChallengePhotoRow.plan_id == plan_id)
        ).scalars()
        return PhotoRule(required=True, photo_container_ids=frozenset(ids))

    def photo_ids(self, plan_id: int) -> Mapping[int, int]:
        """묶인 JOINED 참가가 있는 판의 통별 사진 번호."""
        session = self._uow.session
        bound = session.execute(
            select(ChallengeParticipationRow.participation_id).where(
                ChallengeParticipationRow.plan_id == plan_id,
                ChallengeParticipationRow.status == ParticipationStatus.JOINED.value,
            )
        ).first()
        if bound is None:
            return {}
        rows = session.execute(
            select(ChallengePhotoRow.container_id, ChallengePhotoRow.photo_id).where(
                ChallengePhotoRow.plan_id == plan_id
            )
        ).all()
        return {row.container_id: row.photo_id for row in rows}

    def is_bound(self, plan_id: int) -> bool:
        """판이 묶인 참가 줄(JOINED·QUIT 모두)이 있는지."""
        return (
            self._uow.session.execute(
                select(ChallengeParticipationRow.participation_id)
                .where(ChallengeParticipationRow.plan_id == plan_id)
                .limit(1)
            ).first()
            is not None
        )

    def find_active_challenge_id(self, member_id: int, today: date) -> int | None:
        """참여 중 챌린지 (끝난 뒤 설정 일수까지)."""
        return self._uow.session.execute(
            select(ChallengeParticipationRow.challenge_id)
            .join(ChallengeRow, ChallengeRow.challenge_id == ChallengeParticipationRow.challenge_id)
            .where(
                ChallengeParticipationRow.member_id == member_id,
                ChallengeParticipationRow.status == ParticipationStatus.JOINED.value,
                ChallengeRow.end_date + self._keep_days >= today,
            )
            .order_by(ChallengeRow.start_date.desc())
            .limit(1)
        ).scalar_one_or_none()

    def bind_if_joined(self, member_id: int, plan_id: int, first_meal_date: date) -> bool:
        """판이 안 묶인 JOINED 참가 중 첫 먹을 날이 기간 안인 것에 묶음."""
        session = self._uow.session
        target = session.execute(
            select(ChallengeParticipationRow.participation_id)
            .join(ChallengeRow, ChallengeRow.challenge_id == ChallengeParticipationRow.challenge_id)
            .where(
                ChallengeParticipationRow.member_id == member_id,
                ChallengeParticipationRow.status == ParticipationStatus.JOINED.value,
                ChallengeParticipationRow.plan_id.is_(None),
                and_(ChallengeRow.start_date <= first_meal_date, ChallengeRow.end_date >= first_meal_date),
            )
            .order_by(ChallengeRow.start_date)
            .limit(1)
        ).scalar_one_or_none()
        if target is None:
            return False
        session.execute(
            update(ChallengeParticipationRow)
            .where(ChallengeParticipationRow.participation_id == target)
            .values(plan_id=plan_id)
        )
        return True

    def record_completion(self, plan_id: int, completed: bool) -> None:
        """이 판에 묶인 참가에 완주 여부를 남김."""
        self._uow.session.execute(
            update(ChallengeParticipationRow)
            .where(ChallengeParticipationRow.plan_id == plan_id)
            .values(completed=completed)
        )


class SqlAlchemyPeriodEndRepository(PeriodEndRepository):
    """챌린지 기간 끝남 기록 저장소.

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    def list_unrecorded(self, today: date) -> Sequence[PeriodEndTarget]:
        """끝남 기록이 없는 기간 끝난 JOINED 참가."""
        rows = self._uow.session.execute(
            select(
                ChallengeParticipationRow.participation_id,
                ChallengeParticipationRow.plan_id,
                PlanRow.status,
                ChallengeRow.end_date,
            )
            .join(ChallengeRow, ChallengeRow.challenge_id == ChallengeParticipationRow.challenge_id)
            .outerjoin(PlanRow, PlanRow.plan_id == ChallengeParticipationRow.plan_id)
            .outerjoin(
                ChallengePeriodEndRow,
                ChallengePeriodEndRow.participation_id == ChallengeParticipationRow.participation_id,
            )
            .where(
                ChallengeParticipationRow.status == ParticipationStatus.JOINED.value,
                ChallengeRow.end_date < today,
                ChallengePeriodEndRow.participation_id.is_(None),
            )
            .order_by(ChallengeParticipationRow.participation_id)
        ).all()
        return [
            PeriodEndTarget(
                participation_id=row.participation_id,
                plan_id=row.plan_id,
                plan_ended=row.status == "ENDED",
                challenge_end_date=row.end_date,
            )
            for row in rows
        ]

    def record(self, participation_id: int, outcome: str, ended_on: date) -> bool:
        """끝남 기록을 넣음 (이미 있으면 넣지 않음)."""
        return (
            self._uow.session.execute(
                insert(ChallengePeriodEndRow)
                .values(participation_id=participation_id, outcome=outcome, ended_on=ended_on)
                .on_conflict_do_nothing(index_elements=[ChallengePeriodEndRow.participation_id])
                .returning(ChallengePeriodEndRow.participation_id)
            ).first()
            is not None
        )
