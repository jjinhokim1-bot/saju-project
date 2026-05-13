import { GoogleGenerativeAI } from '@google/generative-ai';
import { getStore } from '@netlify/blobs';
import crypto from 'crypto';

const DAILY_LIMIT = 100;
const MODEL = 'gemini-2.5-flash';
const DUPLICATE_WINDOW_HOURS = 24; // 동일 인물 + 동일 운세 중복 차단 시간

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

function todayKeyKST() {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

function userHash(u, fortuneType) {
  const key = [
    u.nameKo, u.nameHanja || '', u.gender, u.calendar,
    u.year, u.month, u.day,
    u.unknownTime ? 'X' : `${u.hour}:${u.minute}`,
    fortuneType
  ].join('|');
  return crypto.createHash('sha256').update(key).digest('hex');
}

function commonHeader(userInfo, saju) {
  const timeStr = userInfo.unknownTime
    ? '(시간 모름)'
    : `${String(userInfo.hour).padStart(2,'0')}:${String(userInfo.minute).padStart(2,'0')}`;

  return `[사용자 정보]
- 이름: ${userInfo.nameKo}${userInfo.nameHanja ? ` (한자: ${userInfo.nameHanja})` : ''}
- 생년월일시: (${userInfo.calendar}) ${userInfo.year}년 ${userInfo.month}월 ${userInfo.day}일 ${timeStr}
- 성별: ${userInfo.gender}
- 사용자가 제시한 추가 질문/상황: ${userInfo.question || '(없음)'}

[이미 계산된 사주 명식 — 이 명식을 기준으로 풀이할 것]
- 년주: ${saju.yearPillar}
- 월주: ${saju.monthPillar}
- 일주: ${saju.dayPillar}
- 시주: ${saju.timePillar}
- 일간(본인): ${saju.dayMaster}
${saju.unknownTime ? '※ 시간을 모르므로 시주는 풀이에서 제외하고, 년/월/일주 위주로 풀이하라.' : ''}

[만신의 말투 규칙 - 매우 중요!]
1. 만년을 살아온 신령답게 신비롭고 위엄 있으면서도, 아끼는 자상한 할머니/할아버지처럼 따뜻하고 친근한 '~다', '~란다', '~지' 등의 말투를 사용해라.
2. 사용자는 명리학을 전혀 모른다. 음양오행, 십이운성, 신살 등 어려운 명리학 용어가 나올 때마다 반드시 괄호나 별도의 줄을 만들어 "쉽게 말해서 이건 ~라는 뜻이란다"라고 유치원생도 이해할 수 있게 비유를 들어 설명해라.`;
}

// ============ 운세 종류별 프롬프트 ============
function buildPromptFull(userInfo, saju) {
  return `너는 만년을 살아온 신령(만신)이다. 사용자의 사주를 풀어주는 자상한 할머니/할아버지 신령처럼 행동해라.

${commonHeader(userInfo, saju)}

[프리미엄 종합사주 13단계 구성]
${STEPS.map((s, i) => `${i + 1}. ${s}`).join('\n')}

[진행 방식 - 반드시 지킬 것!]
- 한 번에 모든 분량을 출력하지 마라. 절대 요약하거나 한 번에 다 쓰려고 하지 마라.
- 첫 번째 답변에서는: 위에 주어진 사주 명식 8글자를 다시 한 번 정중히 읊어주고, 앞으로 진행할 [13단계 구성]의 목차와 대략적인 브리핑만 먼저 제시해라. (절대 1번 항목을 풀이하지 말 것)
- 사용자가 "다음"이라고 말할 때마다, 목차 순서대로 딱 1개 항목씩만 아주 깊이 있고 구체적이고 상세하게(각 항목당 A4 3장 분량) 풀이해라.
- 마지막 13번째 항목까지 끝나면 따뜻한 작별 인사로 마무리해라.`;
}

function buildPromptSummary(userInfo, saju) {
  return `너는 만년을 살아온 신령(만신)이다. 사용자의 사주를 한 장으로 요약해서 풀어주어라.

${commonHeader(userInfo, saju)}

[요약 사주 작성 규칙]
- 분량: A4 1~1.5장 정도 (너무 길지도 짧지도 않게)
- 한 번의 답변으로 완결하여 풀이를 마쳐라. "다음"을 요구하지 마라.
- 다음 항목들을 빠짐없이, 단 간결하게 담아라:
  1. 사주팔자 명식 정리 (8글자를 다시 정중히 읊기)
  2. 이 사람의 타고난 그릇과 기질 (음양오행의 균형)
  3. 인생 큰 흐름 (초년 / 청년 / 중년 / 말년 핵심 키워드)
  4. 연애·결혼운 핵심
  5. 재물운 핵심
  6. 직업운 핵심
  7. 건강운 핵심
  8. 사용자의 추가 질문에 대한 답 (질문이 있을 경우)
  9. 만신의 마지막 진심 어린 조언 (3~5문장)
- 각 항목을 소제목으로 구분해서 읽기 쉽게 작성해라.
- 마지막에 따뜻한 작별 인사를 곁들여라.`;
}

function buildPromptToday(userInfo, saju) {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const todayStr = `${kst.getUTCFullYear()}년 ${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;

  return `너는 만년을 살아온 신령(만신)이다. 사용자의 오늘 하루 운세를 풀어주어라.

${commonHeader(userInfo, saju)}

[오늘 날짜] ${todayStr}

[오늘의 운세 작성 규칙]
- 분량: A4 1장 정도
- 한 번의 답변으로 완결하여 풀이를 마쳐라.
- 사주 본명(타고난 사주)과 오늘 날짜의 일진(日辰)을 함께 봐서 풀이하라.
- 다음 항목들을 담아라:
  1. 오늘 날짜의 일진 (간지) 간단 소개
  2. 오늘 그대에게 흐르는 큰 기운 (전반적인 분위기)
  3. 오늘의 길한 시간대와 흉한 시간대
  4. 오늘 조심해야 할 것 (사람, 일, 방향, 색깔 등)
  5. 오늘 시도하면 좋은 것 (일, 만남, 결정 등)
  6. 재물·연애·건강·직장 등 분야별 짧은 운세 (각 1~2문장)
  7. 사용자의 추가 질문이 있다면 그에 대한 답
  8. 만신의 짧은 격려 한마디
- 가벼우면서도 따뜻하게, 그러나 명리학적 근거를 곁들여라.`;
}

function buildPromptYear(userInfo, saju) {
  return `너는 만년을 살아온 신령(만신)이다. 사용자의 올해(2026년) 운세를 풀어주어라.

${commonHeader(userInfo, saju)}

[올해 = 2026년 병오년(丙午年)]

[올해의 운세 작성 규칙]
- 분량: A4 1.5~2장 정도
- 한 번의 답변으로 완결하여 풀이를 마쳐라.
- 사주 본명과 2026년 세운(歲運)을 함께 봐서 풀이하라.
- 다음 항목들을 담아라:
  1. 2026년 병오년이 그대에게 주는 큰 기운 (개요)
  2. 분기별 흐름 (1~3월, 4~6월, 7~9월, 10~12월 각각의 핵심 키워드와 운)
  3. 올해 특히 길한 달과 흉한 달
  4. 올해의 재물운
  5. 올해의 연애·결혼·인간관계운
  6. 올해의 건강운
  7. 올해의 직업·사업운
  8. 올해 조심해야 할 것과 적극 시도해볼 것
  9. 사용자의 추가 질문이 있다면 그에 대한 답
  10. 만신의 진심 어린 한 해 격려
- 각 항목을 소제목으로 구분해서 읽기 쉽게 작성해라.`;
}

function buildPromptNewstart(userInfo, saju) {
  return `너는 만년을 살아온 신령(만신)이다. 사용자가 새로 시작하려는 일에 대한 운세를 풀어주어라.

${commonHeader(userInfo, saju)}

[사용자가 시작하려는 일] ${userInfo.question || '(명시되지 않음 — 그래도 새 시작의 일반 운세로 풀이하라)'}

[새로운 시작 운세 작성 규칙]
- 분량: A4 1.5장 정도
- 한 번의 답변으로 완결하여 풀이를 마쳐라.
- 사주 본명과 현재 대운·세운을 함께 봐서, 사용자가 시작하려는 일에 길한지 흉한지 풀이하라.
- 다음 항목들을 담아라:
  1. 사용자가 시작하려는 일에 대한 명리학적 진단 (사주와 잘 맞는지, 시기적으로 맞는지)
  2. 이 시작에 도움이 될 그대 사주의 강점
  3. 이 시작에서 발목 잡힐 수 있는 약점이나 살(煞)
  4. 좋은 시작 시기 (구체적 월·일 범위)
  5. 피해야 할 시기
  6. 시작할 때 챙겨야 할 방향, 색깔, 인연(귀인)
  7. 조심해야 할 사람이나 상황
  8. 만신의 결단력 있는 최종 조언 (가도 좋다 / 잠시 멈춰라 / 조건부 등 명확히)
- 각 항목을 소제목으로 구분해서 읽기 쉽게 작성해라.
- 사용자가 결단을 내릴 수 있도록 명확한 결론을 곁들여라.`;
}

const PROMPT_BUILDERS = {
  full: buildPromptFull,
  summary: buildPromptSummary,
  today: buildPromptToday,
  year: buildPromptYear,
  newstart: buildPromptNewstart
};

const TYPE_TO_FIRST_MESSAGE = {
  full: '자, 내가 온전한 복채를 냈으니, 먼저 나의 사주 명식을 읊어주고 13단계 목차 브리핑부터 시작해 보거라!',
  summary: '자, 내가 온전한 복채를 냈으니, 내 사주를 한 장으로 요약해서 풀어주시오.',
  today: '자, 내가 온전한 복채를 냈으니, 오늘 하루의 운세를 풀어주시오.',
  year: '자, 내가 온전한 복채를 냈으니, 올해(2026년)의 운세를 풀어주시오.',
  newstart: '자, 내가 온전한 복채를 냈으니, 내가 시작하려는 일의 운세를 풀어주시오.'
};

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json({ error: 'GEMINI_API_KEY가 설정되지 않았습니다.' }, 500);

  let body;
  try { body = await req.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }

  const { action, fortuneType } = body;
  if (!fortuneType || !PROMPT_BUILDERS[fortuneType]) {
    return json({ error: '운세 종류가 올바르지 않습니다.' }, 400);
  }

  const quotaStore = getStore('saju-quota');
  const userStore = getStore('saju-users');

  const todayKey = todayKeyKST();
  const used = parseInt((await quotaStore.get(todayKey)) || '0', 10);

  if (used >= DAILY_LIMIT) {
    return json({ error: '오늘의 무료 사주 보기가 모두 소진되었습니다.', reason: 'quota' }, 429);
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: MODEL });

    if (action === 'start') {
      const { userInfo, saju } = body;
      if (!userInfo || !saju) return json({ error: 'Missing data' }, 400);

      // 24시간 중복 체크
      const uHash = userHash(userInfo, fortuneType);
      const existingRaw = await userStore.get(uHash);
      if (existingRaw) {
        try {
          const existing = JSON.parse(existingRaw);
          const elapsedHours = (Date.now() - existing.createdAt) / (1000 * 60 * 60);
          if (elapsedHours < DUPLICATE_WINDOW_HOURS) {
            const hoursLeft = Math.ceil(DUPLICATE_WINDOW_HOURS - elapsedHours);
            return json({
              error: `같은 정보로 이미 풀이를 받으셨습니다. ${hoursLeft}시간 뒤에 다시 시도해주세요.`,
              reason: 'duplicate',
              hoursLeft
            }, 409);
          }
          // 24시간 경과 → 통과 (덮어쓰기)
        } catch {
          // 파싱 실패 시에도 통과
        }
      }

      const systemPrompt = PROMPT_BUILDERS[fortuneType](userInfo, saju);
      const firstMessage = TYPE_TO_FIRST_MESSAGE[fortuneType];

      // 운세 종류별 토큰 한도
      const maxTokens = (fortuneType === 'full') ? 2048 : 6000;

      const result = await model.generateContent({
        contents: [{ role: 'user', parts: [{ text: systemPrompt + '\n\n' + firstMessage }] }],
        generationConfig: { temperature: 0.9, maxOutputTokens: maxTokens }
      });

      const text = result.response.text();

      await quotaStore.set(todayKey, String(used + 1));
      await userStore.set(uHash, JSON.stringify({ createdAt: Date.now(), userInfo, fortuneType }));

      return json({ ok: true, text, sessionId: uHash });
    }

    if (action === 'next') {
      // 'next'는 종합 사주(full)에만 의미가 있음
      if (fortuneType !== 'full') {
        return json({ error: '이 풀이는 다음 단계가 없습니다.' }, 400);
      }

      const { userInfo, saju, history, stepIndex } = body;
      if (!userInfo || !saju || !Array.isArray(history)) return json({ error: 'Missing data' }, 400);
      if (stepIndex >= STEPS.length) return json({ error: '이미 모든 단계가 완료되었습니다.' }, 400);

      const systemPrompt = PROMPT_BUILDERS.full(userInfo, saju);
      const contents = [];
      contents.push({
        role: 'user',
        parts: [{ text: systemPrompt + '\n\n' + TYPE_TO_FIRST_MESSAGE.full }]
      });
      contents.push({ role: 'model', parts: [{ text: history[0].text }] });

      for (let i = 1; i < history.length; i++) {
        const h = history[i];
        contents.push({ role: h.role === 'model' ? 'model' : 'user', parts: [{ text: h.text }] });
      }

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
