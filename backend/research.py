import asyncio
import io
import json
import logging
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from pymongo.errors import DuplicateKeyError

from core import audit, db, now, teacher
from ml_pipeline import DATA, MODELS, dataset_frame, dataset_quality, train

router = APIRouter(tags=['research'])

MAX_IMPORT_BYTES = 5 * 1024 * 1024
ALLOWED_TASKS = ('T1_Syllables', 'T4_Meaningful_Text', 'T5_Pseudo_Text')


class TrainingInput(BaseModel):
    algorithm: str = 'logistic'


async def get_job(user_id):
    """Status pelatihan disimpan di MongoDB agar tidak hilang saat proses backend restart."""
    job = await db.training_jobs.find_one(
        {'user_id': user_id},
        {'_id': 0, 'user_id': 0},
    )
    return job or {'status': 'idle'}


async def set_job(user_id, **job):
    await db.training_jobs.replace_one(
        {'user_id': user_id},
        {'user_id': user_id, 'updated_at': now(), **job},
        upsert=True,
    )


async def claim_job(user_id):
    """Tandai job berjalan secara atomik; False bila sudah ada job yang berjalan (indeks unik user_id)."""
    try:
        await db.training_jobs.update_one(
            {'user_id': user_id, 'status': {'$ne': 'running'}},
            {
                '$set': {
                    'status': 'running',
                    'message': 'Melatih dan mengevaluasi 5 fold…',
                    'updated_at': now(),
                }
            },
            upsert=True,
        )
        return True
    except DuplicateKeyError:
        return False


async def interrupt_stale_jobs():
    """Job yang masih 'running' saat startup pasti terputus oleh restart sebelumnya."""
    await db.training_jobs.update_many(
        {'status': 'running'},
        {
            '$set': {
                'status': 'failed',
                'message': (
                    'Pelatihan terhenti karena server dimulai ulang. '
                    'Jalankan ulang pelatihan.'
                ),
            }
        },
    )


def reports_for(user):
    paths = list(MODELS.glob('*.json')) + list((MODELS / user['id']).glob('*.json'))
    return sorted(
        [json.loads(path.read_text()) for path in paths],
        key=lambda report: report['created_at'],
        reverse=True,
    )


@router.get('/research')
async def research(user=Depends(teacher)):
    frame = await asyncio.to_thread(dataset_frame)
    reports = reports_for(user)
    turead_path = Path(__file__).with_name('turead_summary.json')
    return {
        'turead': json.loads(turead_path.read_text(encoding='utf-8-sig')),
        'name': 'ETDD70 v2',
        'participants': int(frame.subject_id.nunique()),
        'recordings': len(frame),
        'tasks': frame.task.unique().tolist(),
        'features': len(frame.columns) - 3,
        'dataset_quality': dataset_quality(frame),
        'labels': {'non-dyslexic': 35, 'dyslexic': 35},
        'language': 'Ceko',
        'age': '9–10 tahun',
        'frequency': '250 Hz',
        'source': 'Lampiran ETDD70_v2.zip',
        'citation': 'Dostalova et al. (2024), doi:10.5281/zenodo.13332134',
        'subjects': sorted(frame.subject_id.unique().tolist()),
        'reports': [{k: v for k, v in r.items() if k != 'oof'} for r in reports],
        'job': await get_job(user['id']),
    }


async def run_training(user, algorithm, frame=None):
    try:
        report = await asyncio.to_thread(train, algorithm, frame, MODELS / user['id'])
        await set_job(user['id'], status='complete', model_id=report['id'])
        await audit(user['id'], 'train_model', report['id'])
    except Exception:
        logging.exception('Training error')
        await set_job(
            user['id'],
            status='failed',
            message='Pelatihan gagal. Periksa kelengkapan data dan label.',
        )


@router.post('/research/train', status_code=202)
async def start_training(
    data: TrainingInput,
    background: BackgroundTasks,
    user=Depends(teacher),
):
    if data.algorithm not in ['logistic', 'forest']:
        raise HTTPException(422, 'Algoritme tidak tersedia.')
    if not await claim_job(user['id']):
        raise HTTPException(409, 'Pelatihan masih berlangsung.')
    background.add_task(run_training, user, data.algorithm)
    return {'status': 'running'}


def _parse_import_csv(raw):
    frame = pd.read_csv(io.BytesIO(raw))
    required = {'subject_id', 'label'}
    if not required.issubset(frame.columns):
        raise ValueError(
            'CSV wajib memiliki kolom subject_id, label (0/1), dan fitur numerik.'
        )
    if len(frame) > 10000 or len(frame.columns) > 100:
        raise ValueError('Maksimal 10.000 baris dan 100 kolom.')
    if frame.subject_id.isna().any() or frame.label.isna().any():
        raise ValueError('ID peserta dan label tidak boleh kosong.')
    if set(frame.label.unique()) != {0, 1}:
        raise ValueError('Label harus memuat kedua kelas 0 dan 1.')
    if frame.groupby('subject_id').label.nunique().max() > 1:
        raise ValueError('Setiap peserta hanya boleh memiliki satu label.')
    if frame.groupby('label').subject_id.nunique().min() < 5:
        raise ValueError(
            'Butuh minimal 5 peserta berbeda di setiap kelas untuk validasi 5 fold.'
        )
    feature_cols = [
        col for col in frame.columns if col not in ['subject_id', 'label', 'task']
    ]
    if not feature_cols:
        raise ValueError('Tambahkan minimal satu fitur numerik.')
    frame[feature_cols] = frame[feature_cols].astype(float)
    if not np.isfinite(frame[feature_cols]).all().all():
        raise ValueError('Fitur numerik tidak boleh kosong atau tak hingga.')
    return frame


@router.post('/research/import', status_code=202)
async def import_csv(
    background: BackgroundTasks,
    file: UploadFile = File(...),
    user=Depends(teacher),
):
    if (await get_job(user['id'])).get('status') == 'running':
        raise HTTPException(409, 'Pelatihan masih berlangsung.')

    raw = await file.read(MAX_IMPORT_BYTES + 1)
    if len(raw) > MAX_IMPORT_BYTES:
        raise HTTPException(413, 'CSV maksimal 5 MB.')

    try:
        frame = _parse_import_csv(raw)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(422, 'CSV tidak dapat dibaca.') from exc

    if not await claim_job(user['id']):
        raise HTTPException(409, 'Pelatihan masih berlangsung.')
    background.add_task(run_training, user, 'logistic', frame)
    return {'status': 'running', 'rows': len(frame)}


@router.get('/research/subjects/{subject}')
async def subject_detail(
    subject: str,
    task: str = 'T4_Meaningful_Text',
    user=Depends(teacher),
):
    if not subject.isdigit() or task not in ALLOWED_TASKS:
        raise HTTPException(422, 'Peserta atau tugas tidak valid.')

    path = DATA / 'data' / 'data' / f'Subject_{subject}_{task}_fixations.csv'
    if not path.exists():
        raise HTTPException(404, 'Rekaman tidak ditemukan.')

    frame = pd.read_csv(path)
    reports = [r for r in reports_for(user) if r['dataset'] == 'ETDD70 v2']
    prediction = (
        next(
            (
                item
                for item in reports[0]['oof']
                if item['subject_id'] == subject and item['task'] == task
            ),
            None,
        )
        if reports
        else None
    )
    points = [
        {
            'x': float(row.fix_x),
            'y': float(row.fix_y),
            'duration': float(row.duration_ms),
        }
        for row in frame.itertuples()
        if np.isfinite(row.fix_x) and np.isfinite(row.fix_y)
    ]
    return {
        'subject_id': subject,
        'task': task,
        'fixations': points,
        'prediction': prediction,
        'prediction_type': 'Out-of-fold (peserta tidak ada dalam fold pelatihan)',
        'model_id': reports[0]['id'] if reports else None,
    }
