"""A4 presentation of a saved assessment; no inference, database reads or rescoring."""
import io
import math
from datetime import datetime, timezone, timedelta
from pathlib import Path
from xml.sax.saxutils import escape

import reportlab
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.graphics.shapes import Drawing, Rect, Circle, Line, String
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether

INK = colors.HexColor('#182749')
PURPLE = colors.HexColor('#6653a5')
ORANGE = colors.HexColor('#b94d16')
PALE = colors.HexColor('#f1eef8')
MUTED = colors.HexColor('#55576a')
WIDTH = A4[0] - 88
MISSING = 'Belum tersedia'
ROOT = Path(__file__).resolve().parent.parent

# Fonts ship with ReportLab, so export does not depend on OS fonts or network access.
for name, filename in [('Cortexia', 'Vera.ttf'), ('CortexiaBold', 'VeraBd.ttf')]:
    if name not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont(name, str(Path(reportlab.__file__).parent / 'fonts' / filename)))
pdfmetrics.registerFontFamily('Cortexia', normal='Cortexia', bold='CortexiaBold', italic='Cortexia', boldItalic='CortexiaBold')


def finite(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def number(value, unit=''):
    if not finite(value):
        return MISSING
    return f'{value:,.2f}'.rstrip('0').rstrip('.').replace(',', '_').replace('.', ',').replace('_', '.') + (f' {unit}' if unit else '')


def date_label(value):
    if not value:
        return MISSING
    try:
        dt = value if isinstance(value, datetime) else datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone(timedelta(hours=7))).strftime('%d/%m/%Y %H:%M WIB')
    except (TypeError, ValueError):
        return str(value)


def practice_words(session):
    """Same display selection as the student summary; use saved observations only."""
    m = session.get('metrics') or {}
    candidates = list((m.get('multimodal') or {}).get('agreement_words') or [])
    if m.get('speech_reliable') or session.get('reviewed'):
        candidates += [a for a in m.get('annotations') or [] if a.get('type') in ('substitute', 'delete')]
        candidates += (m.get('pronunciation') or {}).get('weak_words') or []
    if m.get('gaze_usable'):
        candidates += (m.get('gaze') or {}).get('longest_dwell') or []
    words = {}
    for item in candidates:
        word = (item.get('word') or '').strip()
        if word:
            words.setdefault(word.lower(), word)
    return list(words.values())


def gaze_figure(session, kind):
    """Binned raw samples or saved fixation path in the recorded text coordinate frame."""
    m = session.get('metrics') or {}
    source = session.get('gaze_points') if kind == 'heatmap' else (m.get('gaze') or {}).get('scanpath')
    source = source or []
    valid = [p for p in source if isinstance(p, dict) and all(finite(p.get(k)) for k in ('x', 'y')) and 0 <= p['x'] <= 1 and 0 <= p['y'] <= 1]
    if kind != 'heatmap':
        valid = [p for p in valid if finite(p.get('t')) and finite(p.get('d')) and p['d'] >= 0]
        valid.sort(key=lambda p: p['t'])
    if not valid:
        return None
    d = Drawing(WIDTH, 215)
    x0, y0, w, h = 28, 32, WIDTH - 56, 172
    d.add(Rect(x0, y0, w, h, fillColor=colors.HexColor('#fcfbfe'), strokeColor=colors.HexColor('#bcb5cc')))
    for frac in (.25, .5, .75):
        d.add(Line(x0+w*frac, y0, x0+w*frac, y0+h, strokeColor=PALE))
        d.add(Line(x0, y0+h*frac, x0+w, y0+h*frac, strokeColor=PALE))
    if kind == 'heatmap':
        bins = {}
        for p in valid:
            cell = (min(31, int(p['x']*32)), min(15, int(p['y']*16)))
            bins[cell] = bins.get(cell, 0) + 1
        maximum = max(bins.values())
        for (x, y), count in bins.items():
            shade = colors.linearlyInterpolatedColor(colors.HexColor('#ffe2c1'), ORANGE, 0, maximum, count)
            d.add(Rect(x0+x*w/32, y0+h-(y+1)*h/16, w/32, h/16, fillColor=shade, strokeColor=None))
        legend = f'Lebih gelap = lebih banyak sampel; maksimum {maximum} titik/sel. {len(valid)} titik dalam area.'
    else:
        prev = None
        for i, p in enumerate(valid):
            x, y = x0+p['x']*w, y0+(1-p['y'])*h
            if prev:
                d.add(Line(prev[0], prev[1], x, y, strokeColor=PURPLE, strokeWidth=.65))
            back = i > 0 and p.get('line') is not None and valid[i-1].get('line') == p['line'] and finite(p.get('word')) and finite(valid[i-1].get('word')) and p['word'] < valid[i-1]['word']
            radius = min(9, 2 + math.sqrt(p['d']) / 9)
            # Keep circles within the plot while preserving their coordinate center.
            radius = min(radius, max(.4, min(x-x0, x0+w-x, y-y0, y0+h-y)))
            d.add(Circle(x, y, radius, fillColor=colors.HexColor('#b8343e') if back else ORANGE, strokeColor=INK, strokeWidth=.3))
            if i in (0, len(valid)-1):
                d.add(String(min(x0+w-50, x+4), min(y0+h-10, y+5), 'Mulai' if i == 0 else 'Akhir', fontName='Cortexia', fontSize=7, fillColor=INK))
            prev = (x, y)
        legend = 'Lingkaran besar = durasi lebih lama; merah = regresi dalam baris; garis = urutan fiksasi.'
    d.add(String(x0, 18, 'Kiri atas (0,0) / koordinat relatif area bacaan / kanan bawah (1,1)', fontName='Cortexia', fontSize=7, fillColor=MUTED))
    d.add(String(x0, 5, legend, fontName='Cortexia', fontSize=7, fillColor=INK))
    return d


def build_assessment_report(session):
    """Return seeked BytesIO using exactly the metrics exposed by GET /sessions/{id}."""
    buffer = io.BytesIO()
    m = session.get('metrics') or {}
    g, pron, f, fusion = (m.get(k) or {} for k in ('gaze', 'pronunciation', 'fluency', 'multimodal'))
    calibration = session.get('calibration') or {}
    styles = {
        'body': ParagraphStyle('body', fontName='Cortexia', fontSize=9, leading=14, textColor=INK, spaceAfter=7, splitLongWords=True),
        'small': ParagraphStyle('small', fontName='Cortexia', fontSize=8, leading=12, textColor=MUTED, spaceAfter=5),
        'cell': ParagraphStyle('cell', fontName='Cortexia', fontSize=9, leading=12, textColor=INK, spaceAfter=0, splitLongWords=True),
        'cellHeading': ParagraphStyle('cellHeading', fontName='CortexiaBold', fontSize=9, leading=12, textColor=INK, spaceAfter=0),
        'title': ParagraphStyle('title', fontName='CortexiaBold', fontSize=24, leading=30, textColor=INK, spaceAfter=14),
        'h1': ParagraphStyle('h1', fontName='CortexiaBold', fontSize=17, leading=23, textColor=INK, spaceBefore=12, spaceAfter=12, keepWithNext=True),
        'h2': ParagraphStyle('h2', fontName='CortexiaBold', fontSize=11, leading=16, textColor=PURPLE, spaceBefore=12, spaceAfter=7, keepWithNext=True),
        'value': ParagraphStyle('value', fontName='CortexiaBold', fontSize=24, leading=31, textColor=INK, spaceAfter=4),
    }
    def p(text, style='body'):
        # All participant-provided text is escaped, including ReportLab XML tags.
        value = MISSING if text is None or text == '' else str(text)
        value = ''.join(ch for ch in value if ord(ch) >= 32 or ch in '\n\t')
        return Paragraph(escape(value).replace('\n', '<br/>'), styles[style])

    flow = []
    def heading(text):
        flow.append(p(text, 'h1'))

    def table(headers, rows, widths=None):
        rows = list(rows)
        if not rows:
            flow.append(p(MISSING))
            return
        cells = [[p(v, 'cellHeading') for v in headers]] + [[p(v, 'cell') for v in row] for row in rows]
        t = Table(cells, colWidths=widths or [WIDTH/len(headers)]*len(headers), repeatRows=1, hAlign='LEFT', splitByRow=1, splitInRow=1)
        t.setStyle(TableStyle([
            ('BACKGROUND', (0,0), (-1,0), PALE), ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor('#faf9fc')]),
            ('VALIGN', (0,0), (-1,-1), 'TOP'), ('LEFTPADDING', (0,0), (-1,-1), 9), ('RIGHTPADDING', (0,0), (-1,-1), 9),
            ('TOPPADDING', (0,0), (-1,-1), 5), ('BOTTOMPADDING', (0,0), (-1,-1), 5),
            ('LINEBELOW', (0,0), (-1,0), .7, PURPLE), ('LINEBELOW', (0,1), (-1,-1), .3, colors.HexColor('#e0dcea')),
        ]))
        flow.extend([t, Spacer(1, 10)])

    def metric_table(source, definitions):
        table(['Metrik', 'Hasil'], [(label, number(source.get(key), unit)) for key, label, unit in definitions], [WIDTH*.62, WIDTH*.38])

    def page(canvas, doc):
        canvas.saveState()
        logo = ROOT / 'frontend/public/assets/logo.png'
        if logo.exists():
            canvas.drawImage(str(logo), 44, A4[1]-49, width=109, height=25, preserveAspectRatio=True, anchor='sw', mask='auto')
        else:
            canvas.setFont('CortexiaBold', 13); canvas.setFillColor(INK); canvas.drawString(44, A4[1]-39, 'CORTEXIA')
        canvas.setFont('Cortexia', 8); canvas.setFillColor(MUTED)
        canvas.drawRightString(A4[0]-44, A4[1]-38, 'LAPORAN PENGAMATAN MEMBACA')
        canvas.setStrokeColor(PURPLE); canvas.setLineWidth(.7); canvas.line(44, A4[1]-58, A4[0]-44, A4[1]-58)
        canvas.setStrokeColor(colors.HexColor('#d5cfdf')); canvas.line(44, 43, A4[0]-44, 43)
        canvas.setFont('Cortexia', 7)
        canvas.drawString(44, 30, f"Privat • Sesi {str(session.get('id') or MISSING)[:40]}")
        canvas.drawRightString(A4[0]-44, 30, f'Halaman {doc.page}')
        canvas.restoreState()

    # The first page is an intentionally compact, nontechnical executive summary.
    flow.append(p('Ringkasan hasil membaca', 'title'))
    flow.append(p('Pengamatan awal untuk pendampingan, bukan diagnosis klinis.', 'body'))
    table(['Identitas asesmen', 'Keterangan'], [
        ('Peserta / nama panggilan', session.get('student_alias')),
        ('Usia', number(session.get('student_age', session.get('age')), 'tahun')),
        ('Tanggal sesi', date_label(session.get('created_at'))),
        ('Judul bacaan', session.get('text_title')),
        ('ID sesi', session.get('id')),
    ], [WIDTH*.32, WIDTH*.68])
    cards = []
    for key, label, unit in [('accuracy','Ketepatan kata','%'), ('wpm','Kecepatan membaca','kata/menit'), ('on_text_percent','Tatapan pada teks','%')]:
        v = m.get(key)
        cards.append([p(label, 'small'), p(number(v) if finite(v) else '—', 'value'), p(unit if finite(v) else MISSING, 'small')])
    tiles = Table([cards], colWidths=[WIDTH/3]*3)
    tiles.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),PALE),('VALIGN',(0,0),(-1,-1),'TOP'),('BOX',(0,0),(-1,-1),.5,colors.HexColor('#d5cde7')),('TOPPADDING',(0,0),(-1,-1),14),('BOTTOMPADDING',(0,0),(-1,-1),10),('LEFTPADDING',(0,0),(-1,-1),12)]))
    flow.extend([tiles, Spacer(1,12)])
    flow.append(p('Temuan utama & langkah berikutnya', 'h2'))
    flow.append(p(session.get('profile')))
    recommendations = session.get('recommendations') or []
    summary = recommendations[0] if recommendations else 'Tinjau ketersediaan dan kualitas data bersama pendamping.'
    flow.append(p(summary[:280] + ('… Rincian pada bagian rekomendasi.' if len(summary)>280 else '')))
    quality = {'layak':'Layak', 'parsial':'Parsial', 'tidak_cukup':'Belum cukup'}.get(session.get('quality'), MISSING)
    verification = 'Sudah ditinjau pendamping' if session.get('reviewed') else 'Belum ditinjau pendamping'
    flow.append(p(f'Kualitas data: {quality}. Verifikasi transkripsi: {verification}.', 'small'))
    flow.append(p('Ketepatan kata membandingkan transkrip dengan bacaan, bukan kejelasan pelafalan. Sebelum verifikasi, WER dapat mencakup kesalahan ASR (mesin transkripsi). Kecepatan bukan norma usia; tatapan pada teks bukan skor perhatian klinis.', 'small'))

    flow.append(PageBreak()); heading('Analisis suara')
    flow.append(p(f'Verifikasi: {verification}. Sumber WER: {m.get("wer_source") or MISSING}.'))
    if session.get('speech_error'):
        flow.append(p('Suara tidak dianalisis: '+str(session['speech_error'])))
    metric_table(m, [('wer','WER','%'), ('accuracy','Ketepatan kata','%'), ('substitutions','Kata tertukar','kata'), ('deletions','Kata terlewat','kata'), ('insertions','Kata tambahan','kata'), ('reading_error_rate','Galat membaca setelah tinjauan','%'), ('asr_wer','Galat mesin dibanding transkrip tinjauan','%'), ('asr_confidence','Keyakinan transkripsi otomatis','%')])
    flow.append(p('WER = (substitusi + penghapusan + penyisipan) / jumlah kata referensi × 100%. WER dapat melampaui 100%. Ketepatan kata adalah metrik alignment tersimpan, bukan penilaian fonem atau keyakinan mesin.'))
    for label, value in [('Teks bacaan asli',session.get('reference')), ('Transkripsi hasil tinjauan' if session.get('reviewed') else 'Transkripsi otomatis',session.get('transcript')), ('Transkripsi otomatis asli',session.get('asr_transcript'))]:
        flow.extend([p(label,'h2'), p(value)])
    flow.append(p('Perbandingan kata', 'h2'))
    kinds = {'substitute':'Tertukar','delete':'Terlewat','insert':'Tambahan'}
    errors = [a for a in m.get('annotations') or [] if a.get('type') != 'equal']
    table(['Posisi','Teks asli','Terdengar','Pengamatan'], [(number(a['index']+1) if finite(a.get('index')) else MISSING, a.get('word'), a.get('spoken') or '—', kinds.get(a.get('type'),a.get('type'))) for a in errors], [48,160,160,WIDTH-368])
    if not errors:
        flow.append(p('Tidak ada kesalahan kata tersimpan.' if m.get('wer') is not None else 'Kata belum dapat dibandingkan tanpa transkripsi.'))
    flow.append(p('Pelafalan dan kepercayaan model', 'h2'))
    metric_table(pron, [('mean_confidence','Kepercayaan akustik pada kata yang cocok','%'), ('coverage_percent','Cakupan kata yang cocok','%'), ('words_matched','Kata cocok yang dinilai','kata'), ('words_total','Jumlah kata referensi','kata')])
    flow.append(p(f'Model: {pron.get("model") or MISSING}. Nilai ini merupakan proksi kejelasan pelafalan dari model; berbeda dari ketepatan kata dan keyakinan transkripsi, bukan penilaian klinis.', 'small'))
    flow.append(p('Transkrip model pelafalan: '+str(pron.get('transcript') or MISSING), 'small'))
    table(['Kata untuk ditinjau','Kepercayaan model'], [(w.get('word'),number(w['conf']*100 if finite(w.get('conf')) else None,'%')) for w in pron.get('weak_words') or []])
    if m.get('asr_uncertain_words'):
        flow.append(p('Kata yang kurang yakin ditranskripsi: '+', '.join(m['asr_uncertain_words'])))
    flow.append(p('Lima metrik fluency', 'h2'))
    metric_table(f, [('wpm','Kecepatan ujaran','kata/menit'), ('articulation_rate_syllables_per_sec','Laju artikulasi','suku kata/detik'), ('mlr_syllables_per_run','Panjang rata-rata rangkaian ujaran','suku kata/rangkaian'), ('pause_frequency_per_min','Frekuensi jeda','jeda/menit'), ('mean_pause_duration_sec','Durasi rata-rata jeda','detik')])
    flow.append(p('Deteksi aktivitas suara (VAD)', 'h2'))
    metric_table(f, [('utterance_duration_sec','Rentang ujaran tanpa hening awal/akhir','detik'), ('articulation_duration_sec','Durasi suara aktif','detik'), ('run_count','Jumlah rangkaian ujaran',''), ('long_pause_count','Jeda VAD ≥0,5 detik','')])
    flow.append(p(f'Metode: {f.get("method_version") or MISSING}; sumber: {f.get("transcript_source") or MISSING}. Kecepatan ujaran berbeda dari WPM ringkasan yang menggunakan durasi rekaman. Suku kata diperkirakan dari ejaan. Segmen/waveform VAD tidak disimpan; grafik suara tidak direkonstruksi.', 'small'))
    flow.append(p('Catatan kualitas fluency: '+(', '.join(f.get('qc_flags') or []) or ('Tidak ada flag tersimpan' if f else MISSING)), 'small'))

    flow.append(PageBreak()); heading('Analisis tatapan')
    flow.append(p('Tatapan memenuhi syarat analisis.' if m.get('gaze_usable') else 'Kalibrasi atau cakupan belum memadai / tidak tersedia. Visualisasi, jika tersedia, hanya pengamatan awal.'))
    for kind, title in [('heatmap','Heatmap sampel tatapan'), ('path','Gaze plot / urutan fiksasi')]:
        figure = gaze_figure(session, kind)
        flow.append(KeepTogether([p(title,'h2'), figure if figure is not None else p('Data koordinat tidak tersedia untuk visualisasi ini.')]))
    flow.append(p('Heatmap menunjukkan jumlah sampel, bukan durasi atau skor perhatian. Plot memakai koordinat relatif area teks; perubahan tata letak/scroll selama sesi dapat memengaruhi interpretasi. Titik di luar area tidak digambar. Tidak ada titik buatan.', 'small'))
    metric_table(m, [('fixations','Jumlah fiksasi',''), ('mean_fixation_ms','Rata-rata durasi fiksasi','ms'), ('on_text_percent','Tatapan dalam area teks','%'), ('gaze_samples','Jumlah sampel tatapan',''), ('gaze_rate_hz','Frekuensi sampel','Hz'), ('regressions','Regresi total','')])
    metric_table(g, [('regressions_within_line','Regresi dalam baris',''), ('regressions_between_line','Regresi antarbaris',''), ('regression_rate','Proporsi transisi mundur','%'), ('words_fixated_percent','Kata tertatap','%'), ('skipped_words_percent','Kata tidak tertatap','%'), ('reading_order_percent','Keteraturan alur baca','%')])
    flow.append(p('Fiksasi adalah pandangan yang relatif menetap; regresi adalah perpindahan kembali ke kata/baris sebelumnya. Tatapan lama atau berulang perlu ditinjau dalam konteks bacaan, bukan langsung dianggap gangguan.', 'small'))
    flow.append(p('Durasi tatapan per kata', 'h2'))
    table(['Kata','Total (ms)','Kunjungan','Fiksasi pertama (ms)'], [(w.get('word'),number(w.get('ms')),number(w.get('visits')),number(w.get('first_fixation_ms'))) for w in g.get('words') or g.get('longest_dwell') or []], [WIDTH*.4,WIDTH*.2,WIDTH*.18,WIDTH*.22])
    flow.append(p('Pengamatan tatapan dan suara pada kata yang cocok', 'h2'))
    table(['Kata','Fiksasi pertama / kunjungan pertama (ms)','Fiksasi kunjungan pertama','Total tatapan / ucapan (ms)'], [(w.get('word'),f"{number(w.get('first_fixation_ms'))} / {number(w.get('first_visit_ms'))}",number(w.get('first_visit_fixations')),f"{number(w.get('total_fixation_ms'))} / {number(w.get('asr_word_duration_ms'))}") for w in m.get('word_observations') or []], [WIDTH*.25]*4)

    flow.append(PageBreak()); heading('Analisis multimodal')
    flow.append(p('Kontribusi modalitas', 'h2'))
    table(['Sumber','Status pada sesi'], [('Suara','Memenuhi syarat' if m.get('speech_reliable') else 'Belum memenuhi syarat / belum tersedia'), ('Tatapan','Memenuhi syarat' if m.get('gaze_usable') else 'Belum memenuhi syarat / belum tersedia'), ('Dasar fusi',fusion.get('basis')), ('Pengecualian suara',fusion.get('speech_excluded_reason') or 'Tidak ada alasan pengecualian tersimpan')])
    flow.append(p('Kontribusi dinyatakan sebagai sumber bukti, bukan bobot persentase. Sistem tidak menyimpan bobot atau probabilitas diagnosis.', 'small'))
    flow.extend([p(fusion.get('pattern') or 'Temuan gabungan', 'h2'),p(fusion.get('explanation'))])
    metric_table(fusion, [('concordance','Kesesuaian suara–tatapan','%'), ('speech_error_words','Kata salah menurut suara yang memenuhi syarat','kata'), ('gaze_difficult_words','Kata dengan hambatan tatapan','kata')])
    table(['Kata prioritas','Dasar temuan'], [(w.get('word'),'Ditandai pada suara dan tatapan') for w in fusion.get('agreement_words') or []])
    table(['Kata pelafalan & tatapan','Kepercayaan model pelafalan'], [(w.get('word'),number(w['conf']*100 if finite(w.get('conf')) else None,'%')) for w in fusion.get('pronunciation_gaze_words') or []])
    flow.append(p('Dasar rekomendasi', 'h2')); flow.append(p(session.get('profile_reason')))
    flow.append(p('Aturan pengamatan memakai irisan kata tertukar/terlewat dengan tatapan ≥1,5× median atau kunjungan ulang. Kesesuaian adalah proporsi kata salah menurut suara yang juga ditandai oleh tatapan. Ini aturan observasional, bukan norma usia atau norma klinis.', 'small'))
    heading('Rekomendasi & pendampingan')
    selected_words = practice_words(session)
    flow.append(p('Pilihan kata latihan (sama dengan ringkasan siswa)', 'h2'))
    flow.append(p(', '.join(selected_words) if selected_words else 'Belum ada kata latihan yang ditandai dari data yang memenuhi syarat.'))
    for i, recommendation in enumerate(recommendations):
        flow.append(p(f'{i+1}. {recommendation}'))
    if not recommendations:
        flow.append(p('Rekomendasi sesi belum tersedia.'))
    flow.append(p('Panduan pendampingan', 'h2'))
    flow.append(p('Pilih beberapa kata yang ditandai, beri contoh pengucapan, lalu baca ulang kalimat dengan nyaman. Gunakan modul Pelafalan, Membaca, atau permainan CORTI sesuai rekomendasi. Catat bantuan yang diberikan dan respons peserta.'))
    flow.append(p('Untuk konsultasi lanjutan', 'h2'))
    flow.append(p('Tinjau kesesuaian transkripsi, tingkat kesulitan bacaan, bahasa yang digunakan, kondisi perekaman, dan pengamatan di kelas/rumah bersama guru atau profesional terkait. Laporan ini tidak menetapkan gangguan atau kebutuhan diagnosis.'))

    flow.append(PageBreak()); heading('Kualitas data & metodologi')
    table(['Pemeriksaan','Hasil'], [('Kualitas sesi',quality), ('Verifikasi transkripsi',verification), ('Kalibrasi valid', 'Ya' if m.get('calibration_valid') is True else 'Tidak' if m.get('calibration_valid') is False else MISSING), ('Galat median kalibrasi',number(calibration['median_error']*100 if finite(calibration.get('median_error')) else None,'% layar')), ('Sampel validasi',number(calibration.get('validation_samples'))), ('Cakupan tatapan',number(m.get('gaze_coverage'),'%')), ('Keyakinan transkripsi',number(m.get('asr_confidence'),'%')), ('Durasi sesi',number(session.get('duration'),'detik')), ('Modalitas',session.get('mode')), ('Model suara',session.get('speech_model')), ('Metode profil',session.get('profile_method'))])
    for line in (session.get('quality_reasons') or []) + (session.get('analysis_warnings') or []):
        flow.append(p(line))
    sampling = m.get('gaze_sampling') or {}
    if sampling:
        flow.append(p('Kualitas sampling tatapan', 'h2'))
        metric_table(sampling, [('effective_rate_hz','Frekuensi efektif','Hz'), ('expected_hz','Target frekuensi','Hz'), ('interval_median_ms','Interval median','ms'), ('interval_p95_ms','Interval p95','ms'), ('large_gaps','Celah >0,5 detik',''), ('duplicates','Duplikat dibuang',''), ('out_of_range','Di luar durasi',''), ('invalid','Sampel tidak valid','')])
    flow.append(p('Definisi dan metode', 'h2'))
    table(['Metrik / metode','Makna dan batas'], [
        ('Ketepatan kata','Nilai alignment terhadap bacaan yang tersimpan. Nilai otomatis masih dapat terpengaruh salah dengar mesin.'),
        ('Kecepatan membaca','Jumlah kata transkripsi dibagi durasi rekaman, dalam kata/menit. Bukan norma usia.'),
        ('Tatapan pada teks','Porsi sampel dalam area bacaan. Tidak setara dengan pemahaman atau perhatian klinis.'),
        ('Fiksasi I-DT','Dispersi 80 px, minimal 120 ms; dipetakan ke baris/kata terdekat. Webcam berbeda dari eye-tracker laboratorium.'),
        ('VAD & fluency','WebRTC VAD mode 2, frame 20 ms, penggabungan celah ≤100 ms, segmen minimal 60 ms, jeda ≥250 ms. Suku kata dari ejaan; metrik menggunakan transkrip otomatis asli.'),
        ('Keyakinan profil','Tidak dihitung. Aturan observasional tidak memiliki probabilitas klinis tervalidasi.'),
    ], [WIDTH*.3,WIDTH*.7])
    flow.append(p('Keterbatasan interpretasi', 'h2'))
    for line in session.get('limitations') or ['Keterbatasan khusus sesi belum tersedia.']:
        flow.append(p(line))
    flow.append(p('Sebelum verifikasi pendamping, WER dapat mencakup kesalahan ASR. Angka yang tidak tersedia tidak dianggap nol. Laporan hanya pengamatan awal, bukan diagnosis klinis.'))
    flow.append(p(f'Privasi: nama panggilan mengikuti sesi; audio/video mentah tidak disimpan. Retensi sesi: {number(session.get("retention_days"), "hari")}. Bagikan salinan laporan hanya kepada pihak yang berwenang.', 'small'))

    flow.append(PageBreak()); heading('Catatan pendamping')
    flow.append(p('Riwayat tinjauan tersimpan', 'h2'))
    reviews = session.get('reviews') or []
    table(['Tanggal tinjauan','Catatan'], [(date_label(r.get('created_at')),r.get('note') or 'Transkripsi diperbarui') for r in reviews], [WIDTH*.3,WIDTH*.7])
    flow.append(p('Ruang catatan konsultasi', 'h2'))
    flow.append(p('Nama / peran pendamping: _______________________________________'))
    flow.append(p('Tanggal: ____________________  Tindak lanjut: _______________________'))
    flow.append(p('Catat konteks membaca, bantuan yang diberikan, dan hal yang akan ditinjau kembali.'))
    notes = Drawing(WIDTH,200)
    for y in range(20,201,30):
        notes.add(Line(0,y,WIDTH,y,strokeColor=colors.HexColor('#c3becd'),strokeWidth=.5))
    flow.append(notes)
    flow.append(p('Catatan tulisan tangan tidak mengubah status verifikasi transkripsi di aplikasi. Koreksi transkripsi dilakukan oleh pendamping yang berwenang melalui detail sesi.', 'small'))
    doc = SimpleDocTemplate(buffer, pagesize=A4, rightMargin=44, leftMargin=44, topMargin=76, bottomMargin=59,
                            title='CORTEXIA | Laporan Pengamatan Membaca', author='CORTEXIA', pageCompression=1)
    doc.build(flow, onFirstPage=page, onLaterPages=page)
    buffer.seek(0)
    return buffer
