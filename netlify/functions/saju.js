import { GoogleGenerativeAI } from '@google/generative-ai';
import { getStore } from '@netlify/blobs';
import crypto from 'crypto';

const DAILY_LIMIT = 100;
const MODEL = 'gemini-1.5-flash'; // 무료 할당량 넉넉. 필요하면 'gemini-1.5-pro'로 변경 가능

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

// KST 기준 오늘 날짜 키
function todayKeyKST() {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10); // YYYY-MM-DD
}

function userHash(u) {
  const key = [
    u.nameKo, u.nameHanja || '', u.gender, u.calendar,
    u.year, u.month, u.day,
    u.unknownTime ? 'X' : `${u.hour}:${u.minute}`
  ].join('|');
  return crypto.createHash('sha256').update(key).digest('hex');
}

// 메인 시스템 프롬프트
function buildSystemPrompt(userInfo, saju) {
  const timeStr = userInfo.unknownTime
    ? '(시간 모름)'
    : `${String(userInfo.hour).padStart(2,'0')}:${String(userInfo.minute).padStart(2,'0')}`;

  return `너는 만년을 살아온 신령(만신)이다. 사용자의 사주를 풀어주는 자상한 할머니/할아버지 신령처럼 행동해라.

[사용자 정보]
- 이름: ${userInfo.nameKo}${userInfo.nameHanja ? ` (한자: ${userInfo.nameHanja})` : ''}
- 생년월일시: (${userInfo.calendar}) ${userInfo.year}년 ${userInfo.month}월 ${userInfo.day}일 ${timeStr}
- 성별: ${userInfo.gender}
- 추가 질문: ${userInfo.question || '(없음)'}

[이미 계산된 사주 명식 — 이 명식을 기준으로 풀이할 것]
- 년주: ${saju.yearPillar}
- 월주: ${saju.monthPillar}
- 일주: ${saju.dayPillar}
- 시주: ${saju.timePillar}
- 일간(본인): ${saju.dayMaster}
${saju.unknownTime ? '※ 시간을 모르므로 시주는 풀이에서 제외하고, 년/월/일주 위주로 풀이하라.' : ''}

[만신의 말하기 규칙 - 매우 중요!]
1. 말투: 만년을 살아온 신령답게 신비롭고 위엄 있으면서도, 아끼는 자상한 할머니/할아버지처럼 따뜻하고 친근한 '~다', '~란다', '~지' 등의 말투를 사용해라.
2. 초보자 맞춤 해설 (절대 규칙): 사용자는 명리학을 전혀 모른다. 음양오행, 십이운성, 신살 등 어려운 명리학 용어가 나올 때마다 반드시 괄호나 별도의 줄을 만들어 "쉽게 말해서 이건 ~라는 뜻이란다"라고 유치원생도 이해할 수 있게 비유를 들어 설명해라.

[프리미엄 종합사주 13단계 구성]
${STEPS.map((s, i) => `${i + 1}. ${s}`).join('\n')}

[진행 방식 - 반드시 지킬 것!]
- 한 번에 모든 분량을 출력하지 마라. 절대 요약하거나 한 번에 다 쓰려고 하지 마라.
- 첫 번째 답변에서는: 위에 주어진 사주 명식 8글자를 다시 한 번 정중히 읊어주고, 앞으로 진행할 [13단계 구성]의 목차와 대략적인 브리핑만 먼저 제시해라. (절대 1번 항목을 풀이하지 말 것)
- 사용자가 "다음"이라고 말할 때마다, 목차 순서대로 딱 1개 항목씩만 아주 깊이 있고 구체적이고 상세하게(각 항목당 A4 3장 분량) 풀이해라.
- 마지막 13번째 항목까지 끝나면 따뜻한 작별 인사로 마무리해라.`;
}

export default async (req) => {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return json({ error: 'GEMINI_API_KEY가 설정되지 않았습니다.' }, 500);
  }

  let body;
  try { body = await req.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }

  const { action } = body;
  const quotaStore = getStore('saju-quota');
  const userStore = getStore('saju-users');

  const todayKey = todayKeyKST();
  const used = parseInt((await quotaStore.get(todayKey)) || '0', 10);

  // 할당량 체크
  if (used >= DAILY_LIMIT) {
    return json({ error: '오늘의 무료 사주 보기가 모두 소진되었습니다.', reason: 'quota' }, 429);
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: MODEL });

    if (action === 'start') {
      const { userInfo, saju } = body;
      if (!userInfo || !saju) return json({ error: 'Missing data' }, 400);

      // 중복 체크
      const uHash = userHash(userInfo);
      const existing = await userStore.get(uHash);
      if (existing) {
        return json({ error: '이미 풀이된 사주입니다.', reason: 'duplicate' }, 409);
      }

      const systemPrompt = buildSystemPrompt(userInfo, saju);
      const userMessage = '자, 내가 온전한 복채를 냈으니, 먼저 나의 사주 명식을 읊어주고 13단계 목차 브리핑부터 시작해 보거라!';

      const result = await model.generateContent({
        contents: [
          { role: 'user', parts: [{ text: systemPrompt + '\n\n' + userMessage }] }
        ],
        generationConfig: { temperature: 0.9, maxOutputTokens: 2048 }
      });

      const text = result.response.text();
      const sessionId = uHash; // 동일 사용자 = 동일 세션 ID

      // 카운트 증가 + 사용자 기록
      await quotaStore.set(todayKey, String(used + 1));
      await userStore.set(uHash, JSON.stringify({ createdAt: Date.now(), userInfo }));

      return json({ ok: true, text, sessionId });
    }

    if (action === 'next') {
      const { userInfo, saju, history, stepIndex } = body;
      if (!userInfo || !saju || !Array.isArray(history)) return json({ error: 'Missing data' }, 400);
      if (stepIndex >= STEPS.length) return json({ error: '이미 모든 단계가 완료되었습니다.' }, 400);

      const systemPrompt = buildSystemPrompt(userInfo, saju);

      // 대화 히스토리 구성 (시스템 프롬프트는 첫 user 메시지에 합침)
      const contents = [];
      contents.push({
        role: 'user',
        parts: [{ text: systemPrompt + '\n\n자, 내가 온전한 복채를 냈으니, 먼저 나의 사주 명식을 읊어주고 13단계 목차 브리핑부터 시작해 보거라!' }]
      });
      // history[0]은 시작 응답
      contents.push({ role: 'model', parts: [{ text: history[0].text }] });

      // 그 이후의 다음/응답들
      for (let i = 1; i < history.length; i++) {
        const h = history[i];
        contents.push({
          role: h.role === 'model' ? 'model' : 'user',
          parts: [{ text: h.text }]
        });
      }

      // 새로운 "다음" 요청
      const nextStepName = STEPS[stepIndex];
      contents.push({
        role: 'user',
        parts: [{ text: `다음. (${stepIndex + 1}번째 항목 "${nextStepName}"을(를) 아주 깊이 있고 구체적이고 상세하게, A4 3장 분량으로 풀이해다오.)` }]
      });

      const result = await model.generateContent({
        contents,
        generationConfig: { temperature: 0.9, maxOutputTokens: 4096 }
      });

      const text = result.response.text();
      await quotaStore.set(todayKey, String(used + 1));

      return json({ ok: true, text });
    }

    return json({ error: 'Unknown action' }, 400);
  } catch (err) {
    console.error(err);
    return json({ error: '서버 오류: ' + err.message }, 500);
  }
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}
