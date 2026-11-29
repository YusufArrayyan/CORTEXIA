"""PDF fixtures are synthetic test inputs, never production session data."""
import copy
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from assessment_report import build_assessment_report, gaze_figure, number


def session_fixture():
    return {
        'id': 'unit-report-session', 'student_alias': 'Peserta Uji <b>& aman',
        'text_title': 'Bacaan uji', 'reference': 'Saya membaca buku.',
        'transcript': 'Saya baca buku.', 'asr_transcript': 'Saya baca buku.',
        'created_at': '2026-11-28T12:06:00+00:00', 'duration': 12,
        'profile': 'Latihan ketepatan kata', 'profile_reason': 'Dasar uji tersimpan',
        'profile_method': 'Aturan observasional v1', 'quality': 'parsial',
        'recommendations': ['Latih kata membaca.'], 'limitations': ['Bukan norma usia.'],
        'metrics': {'accuracy': 66.67, 'wer': 33.33, 'wpm': 15, 'on_text_percent': None,
                    'annotations': [{'index': 1, 'word': 'membaca', 'spoken': 'baca', 'type': 'substitute'}],
                    'fluency': {'wpm': 20, 'qc_flags': ['FIXTURE_ONLY']}},
    }


def read_pdf(buffer):
    pymupdf = pytest.importorskip('pymupdf')
    return pymupdf.open(stream=buffer.getvalue(), filetype='pdf')


def test_saved_values_summary_sections_and_no_mutation():
    session = session_fixture()
    before = copy.deepcopy(session)
    pdf = read_pdf(build_assessment_report(session))
    assert session == before
    first = pdf[0].get_text()
    assert 'Ringkasan hasil membaca' in first
    assert 'Peserta Uji <b>& aman' in first
    assert '66,67' in first and '15' in first
    assert 'Belum ditinjau pendamping' in first
    assert '19:06 WIB' in first
    assert 'Analisis suara' in pdf[1].get_text()
    text = ''.join(page.get_text() for page in pdf)
    for title in ['Analisis suara','Lima metrik fluency','Deteksi aktivitas suara','Analisis tatapan','Analisis multimodal','Rekomendasi & pendampingan','Kualitas data & metodologi','Catatan pendamping']:
        assert title in text
    assert 'bukan diagnosis klinis' in text
    assert 'kesalahan ASR' in text
    assert 'membaca' in text and 'baca' in text
    for i, page in enumerate(pdf):
        assert f'Halaman {i+1}' in page.get_text()
        assert abs(page.rect.width-595.28) < 1 and abs(page.rect.height-841.89) < 1


@pytest.mark.parametrize('session', [{}, {'metrics': None}, {'metrics': {'accuracy': 0, 'wer': 150, 'wpm': float('nan')}}])
def test_missing_data_and_extreme_values_export_without_fabricated_plots(session):
    result = build_assessment_report(session)
    assert result.read(4) == b'%PDF'
    assert gaze_figure(session, 'heatmap') is None
    assert gaze_figure(session, 'path') is None
    assert number(None) == 'Belum tersedia'
    assert number(float('nan')) == 'Belum tersedia'
    assert number(0, '%') == '0 %'


def test_plots_require_recorded_points_and_fixed_valid_coordinates():
    session = {'gaze_points': [{'x': .2, 'y': .4}, {'x': float('nan'), 'y': .2}, {'x': 2, 'y': 1}],
               'metrics': {'gaze': {'scanpath': [{'x': .3, 'y': .5, 't': 0, 'd': 180}]}}}
    assert gaze_figure(session,'heatmap') is not None
    assert gaze_figure(session,'path') is not None
    assert build_assessment_report(session).read(4) == b'%PDF'


def test_long_text_tables_repeat_headers_and_remain_within_page():
    session = session_fixture()
    session['reference'] = ('Bacaan panjang & tanda <contoh>. ' * 300)
    session['reviews'] = [{'created_at': session['created_at'], 'note': 'Catatan uji. '*700}]
    session['metrics']['annotations'] *= 100
    session['metrics']['gaze'] = {'words': [{'word': 'kata panjang '*25,'ms': 120,'visits': 1}] * 50}
    pdf = read_pdf(build_assessment_report(session))
    assert len(pdf) > 8
    for page in pdf:
        text = page.get_text()
        assert len(text) > 140  # no empty overflow pages with only header/footer
        for x0,y0,x1,y1,*_ in page.get_text('blocks'):
            assert x0 >= 40 and y0 >= 20 and x1 <= page.rect.width-40 and y1 <= page.rect.height-20


def test_report_endpoint_retains_auth_and_calls_owned_before_generator(monkeypatch):
    from fastapi import FastAPI, HTTPException
    from fastapi.testclient import TestClient
    import sessions
    app = FastAPI()
    app.include_router(sessions.router)
    client = TestClient(app)
    assert client.get('/sessions/unit-report-session/report').status_code in (401,403)
    app.dependency_overrides[sessions.current_user] = lambda: {'id':'teacher-test','role':'teacher'}
    seen = []
    async def owned(id, user):
        seen.append((id,user['id']))
        if id != 'unit-report-session':
            raise HTTPException(404, 'Sesi tidak ditemukan.')
        return session_fixture()
    async def audit(*args):
        seen.append(args)
    monkeypatch.setattr(sessions,'owned',owned)
    monkeypatch.setattr(sessions,'audit',audit)
    assert client.get('/sessions/forbidden/report').status_code == 404
    response = client.get('/sessions/unit-report-session/report')
    assert response.status_code == 200 and response.content.startswith(b'%PDF')
    assert response.headers['content-type'] == 'application/pdf'
    assert 'attachment;' in response.headers['content-disposition']
    assert response.headers['cache-control'] == 'private, no-store'
    assert ('unit-report-session','teacher-test') in seen
    assert ('teacher-test','export_report','unit-report-session') in seen
