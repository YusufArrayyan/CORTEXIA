import asyncio
import os
import sys

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "cortexia_unit")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import content  # noqa: E402


class FakeCursor:
    def __init__(self, rows):
        self._rows = list(rows)

    def sort(self, field, direction=1):
        self._rows.sort(
            key=lambda row: row.get(field, ""),
            reverse=direction < 0,
        )
        return self

    async def to_list(self, _limit):
        return [row.copy() for row in self._rows]


class FakeCollection:
    def __init__(self, rows=None):
        self.rows = list(rows or [])

    def find(self, query=None, _projection=None):
        query = query or {}
        matched = [row for row in self.rows if self._matches(row, query)]
        return FakeCursor(matched)

    async def insert_one(self, doc):
        self.rows.append(doc.copy())

    async def update_one(self, query, update, upsert=False):
        row = next(
            (row for row in self.rows if all(row.get(key) == value for key, value in query.items())),
            None,
        )
        if row:
            row.update(update.get("$set", {}))
        elif upsert:
            self.rows.append({**query, **update.get("$set", {})})

    async def count_documents(self, query=None):
        query = query or {}
        return sum(1 for row in self.rows if self._matches(row, query))

    @staticmethod
    def _matches(row, query):
        for key, value in query.items():
            if key == "$or":
                if not any(FakeCollection._matches(row, branch) for branch in value):
                    return False
            elif isinstance(value, dict):
                if "$in" in value and row.get(key) not in value["$in"]:
                    return False
                if "$exists" in value:
                    exists = key in row
                    if exists != bool(value["$exists"]):
                        return False
            elif row.get(key) != value:
                return False
        return True


class FakeDB:
    def __init__(self, users=None, students=None, sessions=None, practices=None, texts=None):
        self.users = FakeCollection(users)
        self.students = FakeCollection(students)
        self.sessions = FakeCollection(sessions)
        self.practices = FakeCollection(practices)
        self.texts = FakeCollection(texts)


def test_initialize_content_updates_existing_story_and_seeds_bird_story(monkeypatch):
    fake_db = FakeDB(
        texts=[
            {
                "id": "rani-taman",
                "title": "Petualangan Rani di Taman Ajaib",
                "content": "Pagi ini, Rani pergi ke taman.",
                "owner_id": "shared",
            }
        ]
    )
    monkeypatch.setattr(content, "db", fake_db)

    asyncio.run(content.initialize_content())

    story = fake_db.texts.rows[0]
    assert story["title"] == "Petualangan Corti di Taman Ajaib"
    assert "Corti" in story["content"] and "Rani" not in story["content"]
    assert story["image"] == "/assets/corti-jungle-ladybug.png"
    assert story["word_count"] == len(story["content"].split())

    bird_story = next(
        row for row in fake_db.texts.rows if row["id"] == "twirli-bird-book"
    )
    assert bird_story["title"] == "Twirli and Corti’s Bird Book Adventure"
    assert bird_story["image"] == "/assets/twirli-bird-book.png"
    assert bird_story["owner_id"] == "shared"
    assert bird_story["word_count"] == len(bird_story["content"].split())

    asyncio.run(content.initialize_content())
    assert len(fake_db.texts.rows) == 2


def test_add_student_for_teacher_stores_profile_without_login_code(monkeypatch):
    fake_db = FakeDB()
    audits = []

    async def fake_audit(*args):
        audits.append(args)

    monkeypatch.setattr(content, "db", fake_db)
    monkeypatch.setattr(content, "audit", fake_audit)

    created = asyncio.run(
        content.add_student(
            content.StudentInput(alias="Budi", grade=3),
            user={"id": "teacher-1", "role": "teacher"},
        )
    )

    assert created["alias"] == "Budi"
    assert created["grade"] == 3
    assert created["owner_id"] == "teacher-1"
    assert created["teacher_id"] == "teacher-1"
    assert "login_code_hash" not in created
    assert audits == [("teacher-1", "create_student", created["id"])]


def test_student_accounts_groups_profiles_per_linked_student(monkeypatch):
    fake_db = FakeDB(
        users=[
            {"id": "stu-b", "name": "Bima", "email": "bima@example.com", "role": "student", "teacher_id": "teacher-1"},
            {"id": "stu-a", "name": "Ani", "email": "ani@example.com", "role": "student", "teacher_id": "teacher-1"},
            {"id": "stu-other", "name": "Lain", "email": "lain@example.com", "role": "student", "teacher_id": "teacher-2"},
        ],
        students=[
            {"id": "p2", "alias": "Zaki", "grade": 2, "owner_id": "teacher-1", "account_id": "stu-a"},
            {"id": "p1", "alias": "Adel", "grade": 1, "owner_id": "teacher-1", "account_id": "stu-a"},
        ],
    )
    monkeypatch.setattr(content, "db", fake_db)

    grouped = asyncio.run(
        content.student_accounts(user={"id": "teacher-1", "role": "teacher"})
    )

    assert [acc["id"] for acc in grouped] == ["stu-a", "stu-b"]
    assert [p["alias"] for p in grouped[0]["profiles"]] == ["Adel", "Zaki"]
    assert grouped[1]["profiles"] == []


def test_dashboard_excludes_unreliable_sessions_from_average_accuracy(monkeypatch):
    fake_db = FakeDB(
        students=[{"id": "p1", "owner_id": "teacher-1"}],
        sessions=[
            {"id": "s1", "owner_id": "teacher-1", "duration": 60, "created_at": "2026-12-01", "metrics": {"accuracy": 90.0, "speech_reliable": True}},
            {"id": "s2", "owner_id": "teacher-1", "duration": 30, "created_at": "2026-12-02", "metrics": {"accuracy": 20.0, "speech_reliable": False}},
        ],
        practices=[],
    )
    monkeypatch.setattr(content, "db", fake_db)

    summary = asyncio.run(
        content.dashboard(user={"id": "teacher-1", "role": "teacher"})
    )

    assert summary["students"] == 1
    assert summary["session_count"] == 2
    assert summary["average_accuracy"] == 90.0
    assert summary["accuracy_sessions"] == 1
    assert summary["accuracy_sessions_excluded"] == 1
    assert summary["reading_minutes"] == 1.5
