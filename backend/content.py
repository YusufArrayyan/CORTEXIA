from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from pymongo import ReturnDocument

from core import (
    Document,
    audit,
    current_user,
    data_owner,
    db,
    now,
    reader_profile_ids,
    teacher,
    uid,
)

router = APIRouter(tags=['content'])

SESSION_SUMMARY_PROJECTION = {
    '_id': 0,
    'gaze_points': 0,
    'segments': 0,
    'layouts': 0,
    'words': 0,
    'reference': 0,
    'metrics.annotations': 0,
    'metrics.word_observations': 0,
    'metrics.gaze.scanpath': 0,
    'metrics.gaze.line_timeline': 0,
    'metrics.gaze.words': 0,
    'metrics.pronunciation.words': 0,
}

PRACTICE_SUMMARY_PROJECTION = {
    '_id': 0,
    'words': 0,
    'assessment.words': 0,
    'assessment.forced_choice.competitors': 0,
}

STUDENT_PUBLIC_PROJECTION = {
    '_id': 0,
    'login_code': 0,
    'login_code_hash': 0,
}


class StudentInput(BaseModel):
    alias: str = Field(min_length=2, max_length=50)
    grade: int = Field(ge=1, le=6)

    @field_validator('alias')
    @classmethod
    def check_alias(cls, value):
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError('Alias minimal 2 karakter')
        return cleaned


class TextInput(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    content: str = Field(min_length=5, max_length=8000)
    level: int = Field(ge=1, le=6)

    @field_validator('title', 'content')
    @classmethod
    def clean(cls, value):
        cleaned = value.strip()
        if not cleaned:
            raise ValueError('Kolom tidak boleh kosong')
        return cleaned


async def initialize_content():
    stories = [
        {
            'id': 'rani-taman',
            'title': 'Petualangan Corti di Taman Ajaib',
            'content': (
                'Pagi ini, Corti pergi ke taman bunga bersama Ibu. Di sana, Corti '
                'melihat kupu-kupu berwarna kuning terbang riang di atas kelopak '
                'mawar. “Lihat Ibu, kupu-kupunya indah sekali!” seru Corti sambil '
                'tersenyum manis.'
            ),
            'level': 2,
            'source': 'Teks dari UI Reading Assessment lampiran pengguna',
            'image': '/assets/corti-jungle-ladybug.png',
            'owner_id': 'shared',
        },
        {
            'id': 'twirli-bird-book',
            'title': 'Twirli and Corti’s Bird Book Adventure',
            'content': (
                'Pagi ini, Twirli dan Corti membaca buku burung. Di taman, '
                'mereka melihat burung biru hinggap di dahan. Burung itu '
                'berkicau dengan suara merdu. Twirli menunjuk sayapnya yang '
                'lebar. Corti tersenyum dan membaca nama burung itu. Mereka '
                'lalu menggambar burung bersama.'
            ),
            'level': 2,
            'source': 'Cerita pengujian transkripsi Bahasa Indonesia',
            'image': '/assets/twirli-bird-book.png',
            'owner_id': 'shared',
        },
    ]
    for story in stories:
        story['word_count'] = len(story['content'].split())
        await db.texts.update_one(
            {'id': story['id']}, {'$set': story}, upsert=True
        )


def _student_profile_filter(user, profile_id):
    if user['role'] == 'teacher':
        return {'id': profile_id, 'owner_id': user['id']}
    if user['role'] == 'student':
        return {
            'id': profile_id,
            'owner_id': data_owner(user),
            'account_id': user['id'],
        }
    return None


@router.get('/texts', response_model=list[Document])
async def texts(user=Depends(current_user)):
    owner = data_owner(user)
    owners = [owner]
    if user['role'] == 'student':
        memberships = await db.class_memberships.find(
            {'user_id': user['id'], 'status': 'joined'},
            {'_id': 0, 'teacher_id': 1},
        ).to_list(100)
        owners.extend(m['teacher_id'] for m in memberships)
    return await db.texts.find(
        {'owner_id': {'$in': ['shared', *owners]}},
        {'_id': 0},
    ).to_list(100)


@router.post('/texts', response_model=Document)
async def add_text(data: TextInput, user=Depends(teacher)):
    doc = {
        **data.model_dump(),
        'id': uid(),
        'owner_id': user['id'],
        'word_count': len(data.content.split()),
        'source': 'Materi guru',
        'created_at': now(),
    }
    await db.texts.insert_one(doc.copy())
    return doc


@router.patch('/texts/{id}', response_model=Document)
async def edit_text(id: str, data: TextInput, user=Depends(teacher)):
    values = {
        **data.model_dump(),
        'word_count': len(data.content.split()),
        'source': 'Materi guru',
    }
    updated = await db.texts.find_one_and_update(
        {'id': id, 'owner_id': user['id']},
        {'$set': values},
        return_document=ReturnDocument.AFTER,
        projection={'_id': 0},
    )
    if not updated:
        raise HTTPException(404, 'Materi tidak ditemukan.')
    await audit(user['id'], 'edit_text', id)
    return updated


@router.delete('/texts/{id}')
async def delete_text(id: str, user=Depends(teacher)):
    result = await db.texts.delete_one({'id': id, 'owner_id': user['id']})
    if not result.deleted_count:
        raise HTTPException(404, 'Materi tidak ditemukan atau merupakan materi bersama.')
    return {'ok': True}


@router.get('/students', response_model=list[Document])
async def students(user=Depends(current_user)):
    owner = data_owner(user)
    if user['role'] == 'student':
        profile_ids = await reader_profile_ids(user)
        return await db.students.find(
            {
                '$or': [
                    {'user_id': user['id'], 'status': 'joined'},
                    {'owner_id': owner, 'id': {'$in': profile_ids}},
                ]
            },
            STUDENT_PUBLIC_PROJECTION,
        ).to_list(500)
    return await db.students.find(
        {'owner_id': owner},
        STUDENT_PUBLIC_PROJECTION,
    ).to_list(500)


@router.get('/students/accounts')
async def student_accounts(user=Depends(teacher)):
    accounts = await db.users.find(
        {'role': 'student', 'teacher_id': user['id']},
        {'_id': 0, 'id': 1, 'name': 1, 'email': 1},
    ).sort('name', 1).to_list(500)
    if not accounts:
        return []

    account_ids = [account['id'] for account in accounts]
    profiles = await db.students.find(
        {'owner_id': user['id'], 'account_id': {'$in': account_ids}},
        STUDENT_PUBLIC_PROJECTION,
    ).sort('alias', 1).to_list(1000)

    profiles_by_account = {account_id: [] for account_id in account_ids}
    for profile in profiles:
        profiles_by_account[profile['account_id']].append(profile)

    return [
        {**account, 'profiles': profiles_by_account[account['id']]}
        for account in accounts
    ]


@router.post('/students', response_model=Document)
async def add_student(data: StudentInput, user=Depends(current_user)):
    if user['role'] not in ['teacher', 'student']:
        raise HTTPException(403, 'Akun ini tidak dapat menambahkan profil pembaca.')

    values = data.model_dump()
    owner = data_owner(user)
    doc = {**values, 'id': uid(), 'owner_id': owner, 'created_at': now()}
    if user['role'] == 'teacher':
        doc['teacher_id'] = user['id']
    else:
        doc['account_id'] = user['id']
        if user.get('teacher_id'):
            doc['teacher_id'] = user['teacher_id']

    await db.students.insert_one(doc.copy())
    await audit(user['id'], 'create_student', doc['id'])
    return doc


@router.patch('/students/{id}', response_model=Document)
async def edit_student(id: str, data: StudentInput, user=Depends(current_user)):
    query = _student_profile_filter(user, id)
    if query is None:
        raise HTTPException(403, 'Akun ini tidak dapat mengubah profil pembaca.')

    updated = await db.students.find_one_and_update(
        query,
        {'$set': {'alias': data.alias, 'grade': data.grade}},
        return_document=ReturnDocument.AFTER,
        projection=STUDENT_PUBLIC_PROJECTION,
    )
    if not updated:
        raise HTTPException(404, 'Profil pembaca tidak ditemukan.')
    await audit(user['id'], 'edit_student', id)
    return updated


@router.delete('/students/{id}')
async def delete_student(id: str, user=Depends(current_user)):
    query = _student_profile_filter(user, id)
    if query is None:
        raise HTTPException(403, 'Akun ini tidak dapat menghapus profil pembaca.')

    result = await db.students.delete_one(query)
    if not result.deleted_count:
        raise HTTPException(404, 'Siswa tidak ditemukan.')

    owner = data_owner(user)
    await db.sessions.delete_many({'student_id': id, 'owner_id': owner})
    await db.practices.delete_many({'student_id': id, 'owner_id': owner})
    await db.games.delete_many({'student_id': id, 'owner_id': owner})
    if user['role'] == 'teacher':
        await db.users.delete_many({'student_id': id, 'teacher_id': user['id']})
    await audit(user['id'], 'delete_student_and_sessions', id)
    return {'ok': True}


@router.get('/dashboard')
async def dashboard(user=Depends(current_user)):
    owner = data_owner(user)
    query = {'owner_id': owner}
    member_ids = []
    profile_ids = []

    if user['role'] == 'student':
        memberships = await db.students.find(
            {'user_id': user['id'], 'status': 'joined'},
            {'_id': 0, 'id': 1, 'owner_id': 1},
        ).to_list(100)
        member_ids = [m['id'] for m in memberships]
        profile_ids = await reader_profile_ids(user)
        if user.get('student_id'):
            member_ids.append(user['student_id'])
        owners = list({owner, *(m['owner_id'] for m in memberships)})
        session_query = {
            'owner_id': {'$in': owners},
            'student_id': {'$in': member_ids},
        }
        if profile_ids:
            session_query = {
                '$or': [
                    session_query,
                    {'owner_id': owner, 'student_id': {'$in': profile_ids}},
                ]
            }
        query = session_query

    rows = await db.sessions.find(
        query,
        SESSION_SUMMARY_PROJECTION,
    ).sort('created_at', -1).to_list(300)

    with_accuracy = [
        row for row in rows if row.get('metrics', {}).get('accuracy') is not None
    ]
    valid = [
        row for row in with_accuracy if row['metrics'].get('speech_reliable', True)
    ]

    if user['role'] == 'student':
        practice_query = {'$or': [query, {'owner_id': user['id']}]}
        student_count = len(set(member_ids + profile_ids))
    else:
        student_count = await db.students.count_documents({'owner_id': owner})
        accounts = await db.students.find(
            {
                'owner_id': owner,
                '$or': [
                    {'user_id': {'$exists': True}},
                    {'account_id': {'$exists': True}},
                ],
            },
            {'_id': 0, 'user_id': 1},
        ).to_list(500)
        account_ids = [s['user_id'] for s in accounts if s.get('user_id')]
        linked = await db.students.find(
            {'owner_id': owner, 'account_id': {'$exists': True}},
            {'_id': 0, 'account_id': 1},
        ).to_list(500)
        account_ids.extend(s['account_id'] for s in linked)
        practice_query = {'owner_id': {'$in': [owner, *account_ids]}}

    practices = await db.practices.find(
        practice_query,
        PRACTICE_SUMMARY_PROJECTION,
    ).sort('created_at', -1).to_list(100)

    average_accuracy = (
        round(sum(row['metrics']['accuracy'] for row in valid) / len(valid), 1)
        if valid
        else None
    )

    return {
        'students': student_count,
        'session_count': len(rows),
        'average_accuracy': average_accuracy,
        'accuracy_sessions': len(valid),
        'accuracy_sessions_excluded': len(with_accuracy) - len(valid),
        'reading_minutes': round(sum(row.get('duration', 0) for row in rows) / 60, 1),
        'sessions': rows,
        'practice_count': await db.practices.count_documents(practice_query),
        'practices': practices,
    }


@router.get('/audit', response_model=list[Document])
async def audit_log(user=Depends(teacher)):
    return await db.audit.find(
        {'user_id': user['id']},
        {'_id': 0},
    ).sort('created_at', -1).to_list(100)
