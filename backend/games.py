import secrets

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from pymongo import ReturnDocument

from core import current_user, data_owner, db, now, uid

router = APIRouter(tags=['games'])

WORDS = [
    'apel',
    'bunga',
    'mawar',
    'kuning',
    'taman',
    'pagi',
    'buku',
    'mata',
    'ibu',
    'kupu-kupu',
]

GAZE_LEVELS = [
    {
        'level': 1,
        'title': 'Kata pendek',
        'sentences': [
            'Kucing kecil bermain di taman bunga.',
            'Ibu membeli apel merah.',
            'Rani suka membaca buku.',
        ],
    },
    {
        'level': 2,
        'title': 'Kalimat panjang',
        'sentences': [
            'Kupu-kupu kuning terbang di atas bunga mawar.',
            'Pagi ini matahari bersinar sangat cerah.',
            'Adik menyiram tanaman di halaman rumah.',
        ],
    },
    {
        'level': 3,
        'title': 'Dua baris',
        'sentences': [
            'Budi punya bola merah. Ia bermain di halaman rumah bersama kawan-kawan.',
            'Rani berjalan ke taman. Di sana ada kelopak bunga berwarna merah muda.',
            'Burung kecil bernyanyi di pohon. Suaranya merdu sekali di pagi hari.',
        ],
    },
]


class Answer(BaseModel):
    choice: str = Field(min_length=1, max_length=100)


class GazeWord(BaseModel):
    word: str = Field(max_length=60)
    hit: bool
    dwell_ms: float = Field(ge=0, le=60000)
    time_ms: float = Field(ge=0, le=120000)


class GazeResult(BaseModel):
    level: int = Field(ge=1, le=3)
    score: int = Field(ge=0, le=10000)
    words: list[GazeWord] = Field(default_factory=list, max_length=500)
    calibration_error: float | None = Field(default=None, ge=0, le=10)
    duration: float = Field(ge=0, le=3600)


def public_game(game):
    complete = game['index'] >= len(game['questions'])
    current_question = None
    if not complete:
        question = game['questions'][game['index']]
        current_question = {
            'sound': question['answer'],
            'options': question['options'],
        }
    return {
        'id': game['id'],
        'index': game['index'],
        'total': len(game['questions']),
        'score': game['score'],
        'stars': game['score'] * 5,
        'complete': complete,
        'question': current_question,
    }


@router.post('/games/start')
async def start(user=Depends(current_user)):
    rng = secrets.SystemRandom()
    questions = []
    for word in rng.sample(WORDS, 5):
        distractors = [candidate for candidate in WORDS if candidate != word]
        options = rng.sample(distractors, 3) + [word]
        rng.shuffle(options)
        questions.append({'answer': word, 'options': options})

    game = {
        'id': uid(),
        'owner_id': data_owner(user),
        'student_id': user.get('student_id'),
        'questions': questions,
        'index': 0,
        'score': 0,
        'created_at': now(),
    }
    await db.games.insert_one(game.copy())
    return public_game(game)


@router.post('/games/{id}/answer')
async def answer(id: str, data: Answer, user=Depends(current_user)):
    owner = data_owner(user)
    game = await db.games.find_one({'id': id, 'owner_id': owner}, {'_id': 0})
    if not game:
        raise HTTPException(404, 'Permainan tidak ditemukan.')
    if game['index'] >= len(game['questions']):
        raise HTTPException(409, 'Permainan sudah selesai.')

    question = game['questions'][game['index']]
    if data.choice not in question['options']:
        raise HTTPException(422, 'Pilihan tidak valid.')

    correct = data.choice == question['answer']
    result = await db.games.find_one_and_update(
        {'id': id, 'owner_id': owner, 'index': game['index']},
        {'$inc': {'index': 1, 'score': int(correct)}},
        return_document=ReturnDocument.AFTER,
        projection={'_id': 0},
    )
    if not result:
        raise HTTPException(409, 'Jawaban sudah diproses.')

    if result['index'] == 5:
        await db.practices.insert_one({
            'id': uid(),
            'owner_id': owner,
            'student_id': user.get('student_id'),
            'kind': 'sound_game',
            'score': result['score'],
            'stars': result['score'] * 5,
            'created_at': now(),
        })

    return {
        'correct': correct,
        'choice': data.choice,
        'correct_answer': question['answer'],
        'game': public_game(result),
    }


@router.get('/games/gaze/levels')
async def gaze_levels():
    return GAZE_LEVELS


@router.post('/games/gaze/finish')
async def gaze_finish(data: GazeResult, user=Depends(current_user)):
    hits = sum(1 for item in data.words if item.hit)
    mean_time_ms = (
        round(sum(item.time_ms for item in data.words if item.hit) / hits, 1)
        if hits
        else None
    )
    doc = {
        'id': uid(),
        'owner_id': data_owner(user),
        'student_id': user.get('student_id'),
        'kind': 'gaze_game',
        'level': data.level,
        'score': data.score,
        'stars': hits,
        'words_total': len(data.words),
        'words_hit': hits,
        'mean_time_ms': mean_time_ms,
        'calibration_error': data.calibration_error,
        'duration': data.duration,
        'words': [item.model_dump() for item in data.words],
        'created_at': now(),
    }
    await db.practices.insert_one(doc.copy())
    doc.pop('_id', None)
    return doc
