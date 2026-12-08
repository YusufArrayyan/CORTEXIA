import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {TextEncoder, TextDecoder} from 'util';
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
const {MemoryRouter, Routes, Route} = require('react-router-dom');
const {StudentResultSummary} = require('./StudentResultSummary');
const Results = require('../pages/Results').default;
const {practiceWords, normalizeSession} = require('../lib/assessment');
const {api} = require('../lib/api');

let mockRole = 'student';
jest.mock('./Auth', () => ({useAuth: () => ({user: {role: mockRole}})}));
jest.mock('../lib/api', () => ({api: {get: jest.fn(), patch: jest.fn()}, message: e => e.message, dateLabel: v => v || 'Belum tersedia'}));
jest.mock('sonner', () => ({toast: {success: jest.fn(), error: jest.fn()}}));
// Canvas and ResizeObserver are browser-only; replay behavior is exercised in browser QA.
jest.mock('./GazeReplay', () => ({GazeReplay: () => <div data-testid="replay">Replay</div>}));
let container, root;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  mockRole = 'student'; api.get.mockReset(); api.patch.mockReset();
});
afterEach(async () => {await act(async () => root.unmount()); container.remove();});
const session = () => normalizeSession({id:'test-session', student_alias:'Pembaca Uji', text_title:'Bacaan Uji',
  created_at:'2026-11-29', profile:'Latihan ketepatan kata', quality:'parsial',transcript:'rani pergi ke taman',
  metrics:{accuracy:75, wpm:62, on_text_percent:null, speech_reliable:true,
    annotations:[{index:0,type:'substitute',word:'buku',spoken:'buka'}]}});
async function mount(element) {await act(async () => root.render(<MemoryRouter initialEntries={['/results/test-session']}><Routes><Route path="/results/:id" element={element}/></Routes></MemoryRouter>));}
async function click(id) {await act(async () => container.querySelector(`[data-testid="${id}"]`).click());}

test('summary has four real metrics and bounded progress only; no technical panels', async () => {
  await mount(<StudentResultSummary session={session()} onDetails={()=>{}}/>);
  expect(container.querySelectorAll('.student-metric')).toHaveLength(4);
  expect(container.querySelectorAll('progress')).toHaveLength(1);
  expect(container.querySelector('[data-testid="metric-practice_words"]').textContent).toContain('1');
  expect(container.querySelector('[data-testid="metric-on_text_percent"]').textContent).toContain('Belum tersedia');
  expect(container.querySelector('[data-testid="adaptive-next-practice"]').getAttribute('href')).toBe('/pronunciation');
  expect(container.textContent).not.toContain('WER');
  expect(container.querySelector('[data-testid="result-tab-speech"]')).toBeNull();
});

test('missing data is not turned into zero or a fabricated practice count', async () => {
  await mount(<StudentResultSummary session={normalizeSession({metrics:{}})} onDetails={()=>{}}/>);
  expect(container.querySelectorAll('progress')).toHaveLength(0);
  expect(container.querySelector('[data-testid="metric-practice_words"]').textContent).toContain('Belum tersedia');
  expect(practiceWords({metrics:{speech_reliable:false,annotations:[{type:'delete',word:'buku'}]}})).toEqual([]);
  expect(practiceWords({metrics:{speech_reliable:true,annotations:[{type:'delete',word:'Buku'},{type:'delete',word:'buku'}]}})).toEqual(['Buku']);
});

test('student opens all detail panels and returns without another fetch or rescoring', async () => {
  api.get.mockResolvedValue({data:session()});
  await mount(<Results/>);
  await click('show-analysis');
  expect(container.textContent).toContain('Detail analisis siswa');
  await click('result-tab-speech');
  expect(container.textContent).toContain('WER');
  expect(container.textContent).toContain('VAD');
  expect(container.querySelector('[data-testid="edit-transcript"]')).toBeNull();
  await click('result-tab-gaze');
  expect(container.textContent).toContain('Tatapan belum terekam cukup');
  await click('result-tab-details');
  expect(container.textContent).toContain('ID sesi: test-session');
  await click('back-to-summary');
  expect(container.querySelector('[data-testid="show-analysis"]')).not.toBeNull();
  expect(api.get).toHaveBeenCalledTimes(1);
  expect(api.get).toHaveBeenCalledWith('/sessions/test-session');
  expect(api.patch).not.toHaveBeenCalled();
});

test('teacher gets shared analytics with existing review and PDF controls', async () => {
  mockRole='teacher'; api.get.mockResolvedValue({data:session()});
  api.patch.mockResolvedValue({data:normalizeSession({...session(),transcript:'rani membaca buku',reviewed:true})});
  await mount(<Results/>);
  expect(container.textContent).toContain('Analisis sesi membaca');
  expect(container.querySelector('[data-testid="download-report"]')).not.toBeNull();
  await click('result-tab-speech');
  await click('edit-transcript');
  const transcript=container.querySelector('[data-testid="corrected-transcript"]');
  expect(transcript).not.toBeNull();
  expect(container.textContent).toContain('transkrip otomatis awal tetap tersimpan');
  await act(async () => {
    transcript.value='rani membaca buku';
    container.querySelector('[data-testid="save-review"]').closest('form')
      .dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    await new Promise(resolve=>setTimeout(resolve,0));
  });
  expect(api.patch).toHaveBeenCalledWith('/sessions/test-session/review',{
    transcript:'rani membaca buku',note:''
  });
  expect(container.querySelector('[data-testid="session-transcript"]').textContent).toBe('rani membaca buku');
  expect(api.get).toHaveBeenCalledTimes(1);
});
