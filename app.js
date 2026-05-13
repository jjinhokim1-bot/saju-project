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

// ============ 운세 종류 정의 ============
const FORTUNE_TYPES = {
  full: {
    name: '종합 사주 (13단계)',
    multiStep: true,
    questionPlaceholder: '예: 올해 이직을 하면 좋을까요? (최대 200자)',
    questionLabel: '꼭 물어보고 싶은 것 (1가지, 선택)'
  },
  summary: {
    name: '한 장 요약 사주',
    multiStep: false,
    questionPlaceholder: '예: 제 인생의 핵심을 알고 싶어요. (최대 200자)',
    questionLabel: '추가로 듣고 싶은 것 (선택)'
  },
  today: {
    name: '오늘의 운세',
    multiStep: false,
    questionPlaceholder: '예: 오늘 중요한 미팅이 있어요. (최대 200자)',
    questionLabel: '오늘 특별히 궁금한 것 (선택)'
  },
  year: {
    name: '올해의 운세 (2026년)',
    multiStep: false,
    questionPlaceholder: '예: 올해 결혼해도 될까요? (최대 200자)',
    questionLabel: '올해 특별히 궁금한 것 (선택)'
  },
  newstart: {
    name: '새로운 시작 운세',
    multiStep: false,
    questionPlaceholder: '꼭 적어주세요! 예: 다음 달에 카페를 창업합니다. (최대 200자)',
    questionLabel: '시작하려는 일 (반드시 적어주세요)'
  }
};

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
let selectedFortuneType = null;
const $ = (id) => document.getElementById(id);

// ============ 화면 전환 ============
function showLanding() {
  $('landingSection').style.display = 'flex';
  $('fortuneTypeSection').classList.remove('active');
  $('mainContainer').classList.remove('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showFortuneType() {
  $('landingSection').style.display = 'none';
  $('fortuneTypeSection').classList.add('active');
  $('mainContainer').classList.remove('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showMainForm() {
  $('landingSection').style.display = 'none';
  $('fortuneTypeSection').classList.remove('active');
  $('mainContainer').classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

$('goToFortuneTypeBtn').addEventListener('click', showFortuneType);
$('backFromTypeBtn').addEventListener('click', showLanding);
$('backToTypeBtn').addEventListener('click', () => {
  selectedFortuneType = null;
  showFortuneType();
});

// 운세 카드 클릭
document.querySelectorAll('.fortune-card').forEach(card => {
  card.addEventListener('click', () => {
    const type = card.getAttribute('data-type');
    selectedFortuneType = type;
    setupFormForType(type);
    showMainForm();
  });
});

function setupFormForType(type) {
  const cfg = FORTUNE_TYPES[type];
  if (!cfg) return;

  $('selectedTypeBanner').innerHTML = `현재 선택: <strong>${cfg.name}</strong>`;
  $('questionLabel').textContent = cfg.questionLabel;
  $('question').placeholder = cfg.questionPlaceholder;

  // 결과/폼 초기화
  $('resultSection').classList.add('hidden');
  $('formSection').classList.remove('hidden');
  $('aiResult').innerHTML = '';
  $('myeongsik').innerHTML = '';
  $('restartBtn').classList.add('hidden');
  $('progress').classList.add('hidden');
  hideMessage();
}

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

  if (!selectedFortuneType) {
    showMessage('운세 종류를 먼저 선택해주세요.', true);
    showFortuneType();
    return;
  }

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

  // 새 시작 운세는 질문 필수
  if (selectedFortuneType === 'newstart' && !question) {
    showMessage('시작하려는 일을 적어주세요. (예: 다음 달에 카페를 창업합니다)', true);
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
    const res = await callSaju({
      action: 'start',
      fortuneType: selectedFortuneType,
      userInfo,
      saju
    });
    if (!res.ok) { handleApiError(res); return; }

    currentSession = {
      fortuneType: selectedFortuneType,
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
      fortuneType: currentSession.fortuneType,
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
  selectedFortuneType = null;
  $('resultSection').classList.add('hidden');
  $('formSection').classList.remove('hidden');
  $('aiResult').innerHTML = '';
  $('myeongsik').innerHTML = '';
  $('restartBtn').classList.add('hidden');
  $('progress').classList.add('hidden');
  showLanding();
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
    const hoursLeft = res.hoursLeft || '얼마간';
    showMessage(`같은 정보로 이미 풀이를 받으셨습니다. 약 ${hoursLeft}시간 뒤에 다시 받아보실 수 있습니다.`, true);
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

  const cfg = FORTUNE_TYPES[currentSession.fortuneType];
  const heading = cfg.multiStep ? '📖 시작 (목차 안내)' : `📖 ${cfg.name}`;
  $('aiResult').innerHTML = `<div class="step-block"><h3>${heading}</h3>${formatText(text)}</div>`;

  // 단일 응답이면 "다음" 안 보이고 바로 처음으로 버튼
  if (!cfg.multiStep) {
    $('progress').classList.add('hidden');
    $('restartBtn').classList.remove('hidden');
    showMessage('🙏 풀이가 끝났단다. 부디 만신의 말이 그대의 길에 등불이 되기를…');
  } else {
    showProgress();
  }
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
