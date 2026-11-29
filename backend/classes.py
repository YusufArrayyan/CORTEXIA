import secrets

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from core import audit, current_user, db, now, teacher, uid

router = APIRouter(tags=["classes"])
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


class ClassInput(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    grade: int | None = Field(default=None, ge=1, le=12)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value):
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Nama kelas minimal 2 karakter.")
        return value


class JoinClassInput(BaseModel):
    invite_code: str = Field(min_length=6, max_length=12)

    @field_validator("invite_code")
    @classmethod
    def normalize_code(cls, value):
        return value.strip().upper()


def new_invite_code():
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))


@router.get("/classes")
async def list_classes(user=Depends(current_user)):
    if user["role"] == "teacher":
        rows = await db.classes.find(
            {"teacher_id": user["id"], "status": "active"}, {"_id": 0}
        ).sort("created_at", -1).to_list(100)
        for row in rows:
            memberships = await db.class_memberships.find(
                {"class_id": row["id"], "status": "joined"}, {"_id": 0}
            ).to_list(500)
            members = []
            for membership in memberships:
                student = await db.users.find_one(
                    {"id": membership["user_id"]},
                    {"_id": 0, "name": 1},
                )
                members.append(
                    {
                        "id": membership["id"],
                        "user_id": membership["user_id"],
                        "name": student["name"] if student else "Akun tidak ditemukan",
                        "joined_at": membership["joined_at"],
                        "status": membership["status"],
                        "activity_count": await db.sessions.count_documents(
                            {
                                "owner_id": user["id"],
                                "student_id": membership["id"],
                            }
                        ),
                    }
                )
            row["members"] = members
            row["student_count"] = len(members)
        return rows

    memberships = await db.class_memberships.find(
        {"user_id": user["id"], "status": "joined"}, {"_id": 0}
    ).sort("joined_at", -1).to_list(100)
    rows = []
    for membership in memberships:
        classroom = await db.classes.find_one(
            {"id": membership["class_id"], "status": "active"},
            {"_id": 0, "name": 1, "grade": 1},
        )
        if not classroom:
            continue
        teacher_user = await db.users.find_one(
            {"id": membership["teacher_id"]}, {"_id": 0, "name": 1}
        )
        rows.append(
            {
                **membership,
                "class_name": classroom["name"],
                "grade": classroom.get("grade"),
                "teacher_name": teacher_user["name"] if teacher_user else "Guru",
            }
        )
    return rows


@router.post("/classes")
async def create_class(data: ClassInput, user=Depends(teacher)):
    invite_code = new_invite_code()
    while await db.classes.find_one({"invite_code": invite_code}, {"_id": 1}):
        invite_code = new_invite_code()
    classroom = {
        "id": uid(),
        "teacher_id": user["id"],
        "name": data.name,
        "grade": data.grade,
        "invite_code": invite_code,
        "status": "active",
        "created_at": now(),
    }
    await db.classes.insert_one(classroom.copy())
    await audit(user["id"], "create_class", classroom["id"])
    return {**classroom, "members": [], "student_count": 0}


@router.post("/classes/join")
async def join_class(data: JoinClassInput, user=Depends(current_user)):
    if user["role"] != "student":
        raise HTTPException(403, "Hanya akun siswa yang dapat bergabung ke kelas.")
    classroom = await db.classes.find_one(
        {"invite_code": data.invite_code, "status": "active"}, {"_id": 0}
    )
    if not classroom:
        raise HTTPException(404, "Kode undangan tidak ditemukan atau kelas tidak aktif.")

    membership = await db.class_memberships.find_one(
        {"class_id": classroom["id"], "user_id": user["id"]}, {"_id": 0}
    )
    if membership and membership["status"] == "joined":
        teacher_user = await db.users.find_one(
            {"id": membership["teacher_id"]}, {"_id": 0, "name": 1}
        )
        return {
            **membership,
            "class_name": classroom["name"],
            "grade": classroom.get("grade"),
            "teacher_name": teacher_user["name"] if teacher_user else "Guru",
        }

    joined_at = now()
    membership = {
        "id": uid(),
        "class_id": classroom["id"],
        "class_name": classroom["name"],
        "teacher_id": classroom["teacher_id"],
        "user_id": user["id"],
        "status": "joined",
        "joined_at": joined_at,
    }
    await db.class_memberships.insert_one(membership.copy())
    await db.students.insert_one(
        {
            "id": membership["id"],
            "alias": user["name"],
            "grade": classroom.get("grade") or 1,
            "owner_id": classroom["teacher_id"],
            "user_id": user["id"],
            "class_id": classroom["id"],
            "membership_id": membership["id"],
            "status": "joined",
            "created_at": joined_at,
        }
    )
    await audit(user["id"], "join_class", classroom["id"])
    return {
        **membership,
        "class_name": classroom["name"],
        "grade": classroom.get("grade"),
    }


@router.post("/classes/{class_id}/invite")
async def rotate_invite_code(class_id: str, user=Depends(teacher)):
    classroom = await db.classes.find_one(
        {"id": class_id, "teacher_id": user["id"], "status": "active"},
        {"_id": 0},
    )
    if not classroom:
        raise HTTPException(404, "Kelas tidak ditemukan.")
    invite_code = new_invite_code()
    while await db.classes.find_one({"invite_code": invite_code}, {"_id": 1}):
        invite_code = new_invite_code()
    await db.classes.update_one(
        {"id": class_id, "teacher_id": user["id"]},
        {"$set": {"invite_code": invite_code}},
    )
    await audit(user["id"], "rotate_class_invite", class_id)
    return {"invite_code": invite_code}


@router.delete("/classes/{class_id}/members/{membership_id}")
async def remove_class_member(class_id: str, membership_id: str, user=Depends(teacher)):
    result = await db.class_memberships.delete_one(
        {
            "id": membership_id,
            "class_id": class_id,
            "teacher_id": user["id"],
            "status": "joined",
        }
    )
    if not result.deleted_count:
        raise HTTPException(404, "Keanggotaan kelas tidak ditemukan.")
    await db.students.delete_one(
        {
            "id": membership_id,
            "owner_id": user["id"],
            "membership_id": membership_id,
        }
    )
    await audit(user["id"], "remove_class_member", membership_id)
    return {"ok": True}
