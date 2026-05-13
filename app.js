// ============ 사주 명식 계산 ============
function calcSaju({ calendar, year, month, day, hour, minute, unknownTime }) {
  let solar;
  if (calendar === '음력') {
    const lunar = Lunar.fromYmd(year, month, day);
    solar = lunar.getSolar();
  } else {
    solar = Solar.fromYmd(year, month, day);
  }

  const h = unknownTime ? 12 : hour;
  const m = unknownTime ? 0 : (minute || 0);

  const solarFull = Solar.fromYmdHms(solar.getYear(), solar.getMonth(), solar.getDay(), h, m, 0);
  const lunarFull = solarFull.getLunar();
  const eightChar = lunarFull.getEightChar();

  return {
    solar: `${solar.getYear()}년 ${solar.getMonth()}월 ${solar.getDay()}일`,
    lunar: `${lunarFull.getYearInChinese()}년 ${lunarFull.getMonthInChinese()}월 ${lunarFull.getDayInChinese()}일`,
    yearPillar: eightChar.getYear(),
    monthPillar: eightChar.getMonth(),
    dayPillar: eightChar.getDay(),
    timePillar: unknownTime ? '시주 없음 (시간 미상)' : eightChar.getTime(),
    dayMaster: eightChar.getDayGan(),
    unknownTime
  };
}

const STEPS = [
  '사주팔자 전체적 분석 (나의 타고난 그릇과 운명)',
  '음양오행 (나의 기질과 장단점 파악)',
  '십성 (초년부터 말년까지의 인생 큰 흐름)',
  '십이운성 (인생의 주요 전환점과 타이밍 확인)',
  '살과 귀인 (나를 돕는 귀인과 조심해야 할 장애물/살)',
  '연애 및 결혼운 (인연 풀이)',
  '재물운 (돈 관리 방법과 평생의 재물 흐름)',
  '직업운 (적성과 맞는 직업 방향, 사업운)',
  '건강운 (유의할 점과 건강 관리법)',
  '대운수 (10년 단위의 평생 총운 흐름)',
  '연운 (2026년~2035년까지 향후 10년 연도별 운세)',
  '추가 질문에 대한 사주 명리학적 답변',
  '인생상담 (사주로 본 삶의 방향과 만신의 진심 어린 조언)'
];

let currentSession = null;
const $ = (id) => document.getElementById(id);

// ============ 화면 전환 ============
function showMainContainer() {
  $('landingSection').style.display = 'none';
  $('mainContainer').classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showLandingSection() {
  $('mainContainer').classList.remove('active');
  $('landingSection').style.display = 'flex';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

$('goToFormBtn').addEventListener('click', showMainContainer);
$('backToLandingBtn').addEventListener('click', showLandingSection);

// ============ 잔여 횟수 ============
async function loadQuota() {
  try {
    const res = await fetch('/.netlify/functions/status');
    const data = await res.json();
    $('remaining').textContent = data.remaining;
    $('remainingLanding').textContent = data.remaining;
    if (data.remaining <= 0) {
      $('submitBtn').disabled = true;
      $('submitBtn').textContent = '오늘의 무료 풀이가 모두 소진되었습니다';
    }
  } catch (e) {
    $('remaining').textContent = '?';
    $('remainingLanding').textContent = '?';
  }
}
loadQuota();

// ============ 시간 모름 ============
$('unknownTime').addEventListener('change', (e) => {
  const disabled = e.target.checked;
  $('hour').disabled = disabled;
  $('minute').disabled = disabled;
  if (disabled) { $('hour').value = ''; $('minute').value = ''; }
});

// ============ 폼 제출 ============
$('sajuForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideMessage();

  const nameKo = $('nameKo').value.trim();
  const nameHanja = $('nameHanja').value.trim();
  const gender = document.querySelector('input[name="gender"]:checked')?.value;
  const calendar = document.querySelector('input[name="calendar"]:checked')?.value;
  const year = parseInt($('year').value);
  const month = parseInt($('month').value);
  const day = parseInt($('day').value);
  const unknownTime = $('unknownTime').checked;
  const hour = unknownTime ? null : parseInt($('hour').value || 0);
  const minute = unknownTime ? null : parseInt($('minute').value || 0);
  const question = $('question').value.trim();

  if (!nameKo || !gender || !calendar || !year || !month || !day) {
    showMessage('필수 항목을 모두 입력해주세요.', true);
    return;
  }

  let saju;
  try {
    saju = calcSaju({ calendar, year, month, day, hour, minute, unknownTime });
  } catch (err) {
    showMessage('생년월일이 올바르지 않습니다. 다시 확인해주세요.', true);
    return;
  }

  const userInfo = { nameKo, nameHanja, gender, calendar, year, month, day, hour, minute, unknownTime, question };

  showLoading(true);
  try {
    const res = await callSaju({ action: 'start', userInfo, saju });
    if (!res.ok) { handleApiError(res); return; }

    currentSession = {
      userInfo, saju,
      sessionId: res.sessionId,
      history: [{ role: 'model', text: res.text }],
      stepIndex: 0
    };

    renderStart(saju, res.text);
    loadQuota();
  } catch (err) {
    showMessage('오류가 발생했습니다: ' + err.message, true);
  } finally {
    showLoading(false);
  }
});

// ============ 다음 ============
$('nextBtn').addEventListener('click', async () => {
  if (!currentSession) return;
  hideMessage();
  showLoading(true);

  try {
    const res = await callSaju({
      action: 'next',
      sessionId: currentSession.sessionId,
      stepIndex: currentSession.stepIndex,
      userInfo: currentSession.userInfo,
      saju: currentSession.saju,
      history: currentSession.history
    });
    if (!res.ok) { handleApiError(res); return; }

    currentSession.history.push({ role: 'user', text: '다음' });
    currentSession.history.push({ role: 'model', text: res.text });
    currentSession.stepIndex += 1;

    appendStep(res.text, currentSession.stepIndex);
    loadQuota();
  } catch (err) {
    showMessage('오류가 발생했습니다: ' + err.message, true);
  } finally {
    showLoading(false);
  }
});

// ============ 재시작 ============
$('restartBtn').addEventListener('click', () => {
  currentSession = null;
  $('resultSection').classList.add('hidden');
  $('formSection').classList.remove('hidden');
  $('aiResult').innerHTML = '';
  $('myeongsik').innerHTML = '';
  $('restartBtn').classList.add('hidden');
  $('progress').classList.add('hidden');
  showLandingSection();
});

// ============ 백엔드 호출 ============
async function callSaju(payload) {
  const res = await fetch('/.netlify/functions/saju', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  return { ok: res.ok, status: res.status, ...data };
}

function handleApiError(res) {
  if (res.status === 429 && res.reason === 'quota') {
    showMessage('오늘의 무료 사주 보기가 모두 소진되었습니다. 내일 자정 이후 다시 찾아주세요.', true);
    $('submitBtn').disabled = true;
  } else if (res.status === 409 && res.reason === 'duplicate') {
    showMessage('이미 동일한 정보로 사주 풀이가 진행된 적이 있습니다. 한 사람당 1회만 풀이 가능합니다.', true);
  } else {
    showMessage(res.error || '알 수 없는 오류가 발생했습니다.', true);
  }
}

// ============ 렌더링 ============
function renderStart(saju, text) {
  $('formSection').classList.add('hidden');
  $('resultSection').classList.remove('hidden');

  $('myeongsik').innerHTML = `
    <strong>📜 사주 명식</strong><br/>
    양력: ${saju.solar}<br/>
    음력: ${saju.lunar}<br/><br/>
    <strong>사주팔자</strong><br/>
    년주: ${saju.yearPillar} · 월주: ${saju.monthPillar} · 일주: ${saju.dayPillar} · 시주: ${saju.timePillar}<br/>
    일간(나): <strong>${saju.dayMaster}</strong>
  `;

  $('aiResult').innerHTML = `<div class="step-block"><h3>📖 시작</h3>${formatText(text)}</div>`;
  showProgress();
}

function appendStep(text, idx) {
  const stepName = STEPS[idx - 1] || `${idx}단계`;
  $('aiResult').insertAdjacentHTML('beforeend',
    `<div class="step-block"><h3>📖 ${idx}. ${stepName}</h3>${formatText(text)}</div>`);
  showProgress();

  setTimeout(() => {
    const blocks = document.querySelectorAll('.step-block');
    blocks[blocks.length - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 100);
}

function showProgress() {
  const idx = currentSession.stepIndex;
  if (idx >= STEPS.length) {
    $('progress').classList.add('hidden');
    $('restartBtn').classList.remove('hidden');
    showMessage('🙏 모든 풀이가 끝났단다. 부디 만신의 말이 그대의 길에 등불이 되기를…');
    return;
  }
  $('progress').classList.remove('hidden');
  $('progressText').textContent = `다음: ${idx + 1}. ${STEPS[idx]}  (${idx + 1}/${STEPS.length})`;
}

function formatText(text) {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<div>${escaped.replace(/\n/g, '<br/>')}</div>`;
}

function showLoading(on) { $('loading').classList.toggle('hidden', !on); }
function showMessage(text, isError = false) {
  $('message').textContent = text;
  $('message').classList.remove('hidden');
  $('message').classList.toggle('error', isError);
}
function hideMessage() { $('message').classList.add('hidden'); }
