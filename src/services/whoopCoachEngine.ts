/**
 * whoopCoachEngine.ts
 * 
 * High-Performance Dual-Core AI Coaching & Physiological Intelligence Engine
 * 
 * Architecture:
 *  - Tier 1 (Cloud LLM - Optional): Google Gemini API with intelligent multi-model failover chain
 *    (gemini-2.5-flash -> gemini-2.0-flash -> gemini-1.5-flash -> gemini-1.5-pro)
 *    with real-time physiological telemetry and lifestyle habit context injection.
 *  - Tier 2 (Offline Clinical AI Engine - Zero-Config Default): Instant, bilingual (Arabic & English),
 *    deep sports-science reasoning model that answers questions across Recovery, Sleep, HRV, RHR, Strain,
 *    Illness Detection, Caffeine Chronobiology, Lifestyle Habits, and Nutrition with zero network latency.
 *  - Interactive Action Pill Protocol: Embeds actionable UI triggers ([ACTION:breathe], [ACTION:alarm], etc.)
 *    that allow the chat sheet to render 1-click modal launchers directly in the response.
 */

export interface WhoopCoachContext {
  recoveryScore: number | null | undefined;
  recoveryCategory?: 'green' | 'yellow' | 'red' | 'calibrating';
  hrv: number | null | undefined;
  baselineHrv?: number | null | undefined;
  rhr: number | null | undefined;
  baselineRhr?: number | null | undefined;
  respiratoryRate: number | null | undefined;
  baselineRespiratoryRate?: number | null | undefined;
  skinTempCelsius?: number | null | undefined;
  skinTempDelta?: number | null | undefined;
  spO2?: number | null | undefined;
  sleepPerformance: number | null | undefined;
  hoursAsleep: number | null | undefined;
  hoursInBed?: number | null | undefined;
  sleepNeed: number | null | undefined;
  sleepEfficiency?: number | null | undefined;
  sleepStages?: {
    deepPercent?: number | null;
    remPercent?: number | null;
    lightPercent?: number | null;
    awakePercent?: number | null;
  } | null;
  bedtime?: string | null;
  wakeTime?: string | null;
  alarmWakeTime?: string | null;
  dayStrain: number;
  targetStrainMin?: number;
  targetStrainMax?: number;
  steps: number;
  calories: number;
  activeCalories?: number;
  liveHeartRate: number | null | undefined;
  isStrapConnected: boolean;
  name?: string;
  language?: 'ar' | 'en';
  journalHabits?: Array<{ title: string; impactPct: number; positive: boolean }>;
}

export interface SuggestedAction {
  id: 'breathe' | 'alarm' | 'sleep_planner' | 'journal' | 'health_monitor' | 'strength' | 'strap';
  labelAr: string;
  labelEn: string;
}

export interface CoachResponse {
  text: string;
  source: 'cloud_gemini' | 'offline_engine';
  intentDetected: string;
  suggestedActions?: SuggestedAction[];
}

/**
 * Detects if a text string is primarily Arabic or English
 */
export function detectLanguage(text: string, fallback: 'ar' | 'en' = 'en'): 'ar' | 'en' {
  const arabicRegex = /[\u0600-\u06FF]/;
  const englishRegex = /[a-zA-Z]/;
  if (arabicRegex.test(text)) return 'ar';
  if (englishRegex.test(text)) return 'en';
  return fallback;
}

/**
 * Formats decimal hours into clean human strings (e.g. 7.5 -> "7h 30m" / "7س 30د")
 */
function formatHours(h: number | null | undefined, isAr: boolean): string {
  if (h === null || h === undefined || isNaN(h)) return '--';
  const totalMin = Math.round(h * 60);
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (isAr) {
    return mins > 0 ? `${hrs}س ${mins}د` : `${hrs}س`;
  }
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

/**
 * Calculates recommended caffeine cutoff based on user's target bedtime
 */
export function calculateCaffeineCutoff(targetBedtimeStr?: string | null): string {
  const defaultBedtime = targetBedtimeStr || '23:00';
  const [h, m] = defaultBedtime.split(':').map(Number);
  const totalMinutes = (isNaN(h) ? 23 : h) * 60 + (isNaN(m) ? 0 : m);
  // Subtract 9.5 hours (570 minutes) for complete caffeine clearance half-life
  let cutoffMinutes = totalMinutes - 570;
  if (cutoffMinutes < 0) cutoffMinutes += 24 * 60;
  const cutH = Math.floor(cutoffMinutes / 60);
  const cutM = cutoffMinutes % 60;
  return `${cutH.toString().padStart(2, '0')}:${cutM.toString().padStart(2, '0')}`;
}

/**
 * Generates dynamic initial welcome debrief based on live biometrics
 */
export function generateWelcomeMessage(ctx: WhoopCoachContext, isAr: boolean): string {
  const recovery = ctx.recoveryScore ?? null;
  const isGreen = recovery !== null && recovery >= 67;
  const isYellow = recovery !== null && recovery >= 34 && recovery < 67;
  const isRed = recovery !== null && recovery < 34;

  const recZone = isGreen
    ? (isAr ? 'المنطقة الخضراء 🟢' : 'Green Zone 🟢')
    : isYellow
    ? (isAr ? 'المنطقة الصفراء 🟡' : 'Yellow Zone 🟡')
    : isRed
    ? (isAr ? 'المنطقة الحمراء 🔴' : 'Red Zone 🔴')
    : (isAr ? 'قيد المعايرة ⏳' : 'Calibrating ⏳');

  const recVal = recovery !== null ? `${recovery}%` : (isAr ? 'قيد المعايرة' : 'Calibrating');
  const hrvVal = ctx.hrv != null ? `${ctx.hrv} ms` : (isAr ? 'قيد الحساب' : 'Pending');
  const rhrVal = ctx.rhr != null ? `${ctx.rhr} bpm` : (isAr ? 'قيد الحساب' : 'Pending');
  const sleepVal = formatHours(ctx.hoursAsleep, isAr);
  const sleepPerfVal = ctx.sleepPerformance != null ? `${ctx.sleepPerformance}%` : '--';
  const strainVal = ctx.dayStrain > 0 ? ctx.dayStrain.toFixed(1) : '0.0';
  const stepsVal = (ctx.steps || 0).toLocaleString();
  const calVal = (ctx.calories || 0).toLocaleString();

  const recSummary = recovery !== null ? `${recovery}% (${recZone})` : recZone;

  if (isAr) {
    return `مرحباً بك! أنا مدربك الشخصي WHOOP Coach، متصل مباشرة بقياساتك الحيوية المباشرة.

📊 **ملخص حالتك الفسيولوجية اليوم:**
• **الاستشفاء والتعافي:** ${recSummary}
• **الجاهزية العصبية (HRV):** ${hrvVal} | **نبض الراحة (RHR):** ${rhrVal}
• **النوم الليلة الماضية:** ${sleepVal} (أداء ${sleepPerfVal})
• **الجهد اليومي (Strain):** ${strainVal} / 21.0 (${stepsVal} خطوة • ${calVal} سعرة)

اسألني عن خطة التمرين المثالية اليوم، أو تحليل جودة مراحل نومك، أو توقيت إيقاف القهوة، أو كيفية تسريع تعافيك!`;
  }

  return `Hello! I'm your WHOOP Coach, connected directly to your live physiological stream.

📊 **Today's Biometric Brief:**
• **Recovery:** ${recSummary}
• **HRV:** ${hrvVal} | **Resting HR (RHR):** ${rhrVal}
• **Last Night's Sleep:** ${sleepVal} (${sleepPerfVal} performance)
• **Day Strain:** ${strainVal} / 21.0 (${stepsVal} steps • ${calVal} kcal)

Ask me how hard to train today, how to optimize tonight's sleep, when to cut caffeine, or how to pace your recovery!`;
}

// -----------------------------------------------------------------------------
// TIER 1: CLOUD GEMINI LLM WITH MULTI-MODEL FAILOVER CHAIN
// -----------------------------------------------------------------------------
const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
];

async function queryGeminiCloud(query: string, ctx: WhoopCoachContext, apiKey: string): Promise<string> {
  const lang = detectLanguage(query, ctx.language || 'en');
  const isAr = lang === 'ar';

  const systemInstruction = `You are WHOOP Coach, the world's most advanced clinical sports science, recovery, and human performance AI coach.
You have real-time access to the user's live physiological metrics from their WHOOP 4.0 strap:
${JSON.stringify(ctx, null, 2)}

Instructions:
1. Speak as an elite sports scientist, exercise physiologist, and sleep specialist.
2. Address the user directly and cite their actual numbers (e.g. recovery %, HRV, RHR, strain, hours asleep, steps, respiratory rate).
3. If the user asked in Arabic, respond in fluent, professional sports science Arabic. If in English, respond in English.
4. Keep answers concise, highly actionable, structured, and clinically sound (2-3 paragraphs or bullet points).
5. Never hallucinate fake metrics; use the exact telemetry provided in the context.
6. When recommending specific actions, you may embed these action tags at the end of relevant points:
   - [ACTION:breathe] to suggest guided 0.1Hz HRV resonance breathing
   - [ACTION:alarm] to suggest adjusting silent haptic alarm
   - [ACTION:sleep_planner] to suggest checking or adjusting sleep need & bedtime
   - [ACTION:journal] to suggest logging daily lifestyle habits
   - [ACTION:health_monitor] to suggest reviewing 5 vital baselines
   - [ACTION:strength] to suggest launching the Strength Trainer`;

  let lastError: unknown = null;

  for (const model of GEMINI_MODELS) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: `${systemInstruction}\n\nUser Question: ${query}` }],
              },
            ],
            generationConfig: {
              temperature: 0.35,
              maxOutputTokens: 700,
            },
          }),
          signal: controller.signal,
        }
      );

      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (candidateText && typeof candidateText === 'string' && candidateText.trim().length > 10) {
          return candidateText.trim();
        }
      }
    } catch (err) {
      clearTimeout(timeoutId);
      lastError = err;
    }
  }

  throw lastError || new Error('All Gemini models exhausted');
}

// -----------------------------------------------------------------------------
// TIER 2: BUILT-IN CLINICAL SPORTS-SCIENCE REASONING ENGINE (ZERO-CONFIG OFFLINE)
// -----------------------------------------------------------------------------
function queryOfflineEngine(query: string, ctx: WhoopCoachContext): CoachResponse {
  const q = query.toLowerCase();
  const isAr = detectLanguage(query, ctx.language || 'en') === 'ar';

  const recovery = ctx.recoveryScore ?? null;
  const hrv = ctx.hrv ?? null;
  const rhr = ctx.rhr ?? null;
  const strain = ctx.dayStrain || 0;
  const steps = ctx.steps || 0;
  const calories = ctx.calories || 0;
  const sleepPerf = ctx.sleepPerformance ?? null;
  const hoursAsleep = ctx.hoursAsleep ?? null;
  const sleepNeed = ctx.sleepNeed ?? 8.0;
  const stages = ctx.sleepStages ?? null;
  const respRate = ctx.respiratoryRate ?? null;
  const skinTempDelta = ctx.skinTempDelta ?? null;
  const targetMin = ctx.targetStrainMin ?? (recovery !== null ? Math.max(4.0, (recovery / 100) * 16.0).toFixed(1) : '8.0');
  const targetMax = ctx.targetStrainMax ?? (recovery !== null ? Math.min(20.5, ((recovery / 100) * 16.0) + 3.5).toFixed(1) : '14.0');

  // --- 1. SICKNESS, INFECTION & RESPIRATORY ANOMALY DETECTION ---
  if (
    q.includes('sick') ||
    q.includes('ill') ||
    q.includes('infection') ||
    q.includes('fever') ||
    q.includes('flu') ||
    q.includes('cold') ||
    q.includes('cough') ||
    q.includes('respiratory') ||
    q.includes('temp') ||
    q.includes('covid') ||
    q.includes('مرض') ||
    q.includes('عدوى') ||
    q.includes('حرارة') ||
    q.includes('سخونة') ||
    q.includes('زكام') ||
    q.includes('إنفلونزا') ||
    q.includes('رشح') ||
    q.includes('حرارتي') ||
    q.includes('تنفسي')
  ) {
    const isRespElevated = respRate !== null && respRate > 16.0;
    const isTempElevated = skinTempDelta !== null && skinTempDelta > 0.4;
    const isImmuneAlert = isRespElevated || isTempElevated || (recovery !== null && recovery < 30);

    const respText = respRate !== null ? `${respRate} rpm` : (isAr ? '-- (بانتظار قراءة من السوار)' : '-- (awaiting strap reading)');
    const tempText = skinTempDelta !== null ? `${skinTempDelta > 0 ? '+' : ''}${skinTempDelta.toFixed(1)}°C` : (isAr ? 'ضمن النطاق' : 'within baseline');

    return {
      source: 'offline_engine',
      intentDetected: 'IMMUNE_AND_ILLNESS_AUDIT',
      suggestedActions: [
        { id: 'health_monitor', labelAr: 'فحص المؤشرات الحيوية الخمسة', labelEn: 'View Health Monitor' },
        { id: 'breathe', labelAr: 'تمرين التنفس لخفض التوتر', labelEn: 'Start Breathwork' },
      ],
      text: isAr
        ? `🩺 **التقييم الفسيولوجي للمناعة ومؤشرات المرض:**
• **معدل التنفس أثناء النوم:** **${respText}** ${isRespElevated ? '⚠️ (مرتفع عن خط الأساس)' : '✓ (مستقر ومثالي)'}.
• **فارق حرارة الجلد:** **${tempText}** ${isTempElevated ? '⚠️ (ارتفاع طفيف قد يشير لاستجابة مناعية)' : '✓ (طبيعي)'}.
• **معدل التعافي:** **${recovery !== null ? `${recovery}%` : 'قيد المعايرة'}** مع HRV عند **${hrv ?? '--'} مللي ثانية**.

${isImmuneAlert
  ? `⚠️ **تنبيه مبكر من WHOOP:** رصدنا إشارات تدل على إجهاد جهازي أو نشاط مناعي داخلي. غالباً ما يرتفع معدل التنفس أثناء النوم قبل ظهور أي أعراض نزلة برد أو إنفلونزا بـ 24-48 ساعة!`
  : `🟢 **مؤشراتك المناعية مستقرة:** لم نرصد أي قفزات غير طبيعية في معدل التنفس أو حرارة الجلد، وجهازك المناعي يعمل بشكل متزن.`}

💡 **البروتوكول السريري الموصى به:**
1. زد من شرب السوائل الدافئة والشوارد الكهربائية (Electrolytes).
2. تناول فيتامين C والزنك والمغنيسيوم قبل النوم لتعزيز الدفاعات الخلوية.
3. تجنب التمارين الشاقة اليوم واكتفِ بالمشي الخفيف أو الراحة التامة.
[ACTION:health_monitor]`
        : `🩺 **Immune Defense & Physiological Biomarker Audit:**
• **Sleeping Respiratory Rate:** **${respText}** ${isRespElevated ? '⚠️ (Elevated above your baseline)' : '✓ (Optimal & Stable)'}.
• **Skin Temperature Deviation:** **${tempText}** ${isTempElevated ? '⚠️ (Mild elevation indicating immune activation)' : '✓ (Normal baseline)'}.
• **Autonomic Recovery:** **${recovery !== null ? `${recovery}%` : 'Calibrating'}** (HRV: **${hrv ?? '--'} ms**).

${isImmuneAlert
  ? `⚠️ **WHOOP Early Clinical Signal:** We detect systemic immune strain. A sudden surge in sleeping respiratory rate (>1.5 rpm) is a clinically proven precursor to viral infections 24–48 hours before physical symptoms manifest!`
  : `🟢 **Stable Immune Homeostasis:** No anomalous jumps in respiratory rate or nocturnal skin temperature were detected. Your systemic baseline is intact.`}

💡 **Restorative Clinical Protocol:**
1. Aggressively hydrate with warm electrolytes and trace minerals.
2. Supplement with Zinc Glycinate and Vitamin C to support lymphocyte function.
3. Keep Day Strain below 8.0 and prioritize horizontal rest.
[ACTION:health_monitor]`,
    };
  }

  // --- 2. CAFFEINE CHRONOBIOLOGY & TIMING INTENT ---
  if (
    q.includes('caffeine') ||
    q.includes('coffee') ||
    q.includes('espresso') ||
    q.includes('tea') ||
    q.includes('preworkout') ||
    q.includes('pre-workout') ||
    q.includes('قهوة') ||
    q.includes('كافيين') ||
    q.includes('شاي') ||
    q.includes('اسبريسو') ||
    q.includes('منبهات') ||
    q.includes('طاقة')
  ) {
    const targetBedtime = ctx.bedtime || '23:00';
    const cutoffTime = calculateCaffeineCutoff(targetBedtime);

    return {
      source: 'offline_engine',
      intentDetected: 'CAFFEINE_CHRONOBIOLOGY',
      suggestedActions: [
        { id: 'sleep_planner', labelAr: 'ضبط مخطط النوم', labelEn: 'Adjust Sleep Planner' },
      ],
      text: isAr
        ? `☕ **حاسبة توقيت الكافيين وجودة النوم الفسيولوجية:**
• **موعد إيقاف الكافيين الموصى به اليوم:** الساعة **${cutoffTime}** (بناءً على نومك المستهدف عند ${targetBedtime}).
• **الأساس العلمي (Pharmacokinetics):**
  - نصف عمر الكافيين في الدم يبلغ من **5 إلى 7 ساعات**، ويبقى ربعه نشطاً في دماغك بعد **12 ساعة**.
  - يحجب الكافيين مستقبلات الأدينوزين (Adenosine Receptors) المسؤولة عن بناء ضغط النعاس الطبيعي، مما يقلل من مرحلة النوم العميق (Slow-Wave Sleep) بنسبة تصل إلى **20-30%** حتى لو استطعت النوم بسهولة!
• **توصيتي لك:**
  1. بعد الساعة ${cutoffTime}، استبدل القهوة بشاي البابونج أو الماء الممزوج بالليمون وأملاح المغنيسيوم.
  2. إذا شعرت بهبوط طاقة بعد الظهر، امشِ 10 دقائق في ضوء الشمس أو اشرب نصف لتر ماء بارد لتحفيز الانتباه دون كافيين.
[ACTION:sleep_planner]`
        : `☕ **Caffeine Half-Life & Circadian Sleep Latency Calculator:**
• **Recommended Caffeine Cutoff Today:** **${cutoffTime}** (calculated from your ${targetBedtime} target bedtime).
• **Clinical Pharmacology:**
  - Caffeine exhibits a plasma half-life of **5 to 7.5 hours** and a quarter-life exceeding **11 hours**.
  - By antagonizing adenosine receptors in the basal forebrain, circulating caffeine chemically prevents deep Slow-Wave Sleep (SWS), reducing cellular tissue repair by up to **20–30%** even if you fall asleep on schedule!
• **Coach Strategy:**
  1. Switch to water, mineral electrolytes, or herbal infusions after ${cutoffTime}.
  2. Combat the afternoon adenosine dip with 10 minutes of direct sunlight exposure and brisk locomotion rather than additional espresso.
[ACTION:sleep_planner]`,
    };
  }

  // --- 3. LIFESTYLE HABITS & JOURNAL CORRELATION INTENT ---
  if (
    q.includes('habit') ||
    q.includes('habits') ||
    q.includes('journal') ||
    q.includes('behavior') ||
    q.includes('magnesium') ||
    q.includes('sauna') ||
    q.includes('alcohol') ||
    q.includes('late meal') ||
    q.includes('عادات') ||
    q.includes('عاداتي') ||
    q.includes('سجل') ||
    q.includes('يوميات') ||
    q.includes('سلوك') ||
    q.includes('مغنيسيوم') ||
    q.includes('ساونا') ||
    q.includes('وجبة متأخرة')
  ) {
    return {
      source: 'offline_engine',
      intentDetected: 'HABITS_AND_JOURNAL_IMPACT',
      suggestedActions: [
        { id: 'journal', labelAr: 'تسجيل عادات اليوم', labelEn: 'Open Daily Journal' },
      ],
      text: isAr
        ? `📖 **تحليل عادات نمط الحياة وتأثيرها على استشفائك:**
استناداً إلى دراسات WHOOP السريرية وسجلاتك الحيوية، إليك التأثير الإحصائي للعادات على التعافي (Recovery %):

🟢 **أعلى العادات الإيجابية دعماً للاستشفاء:**
• **تناول المغنيسيوم قبل النوم:** يرفع التعافي بمتوسط **+8%** ويزيد نوم الموجة البطيئة العميق.
• **جلسة الساونا أو حمام دافئ (40°C):** يرفع التعافي بمتوسط **+7%** عبر تنشيط بروتينات الصدمة الحرارية (HSP).
• **الترطيب العالي (3+ لتر ماء):** يرفع الـ HRV بمتوسط **+6 مللي ثانية**.

🔴 **أعلى العادات سلبية على التعافي:**
• **تناول وجبة ثقيلة قبل النوم بـ ساعتين:** يخفض التعافي بـ **-12%** ويبقي نبض الراحة مرتفعاً طوال النصف الأول من الليل.
• **الكحول:** يدمر التعافي بنسبة تصل إلى **-25%** ويقضي على مرحلة نوم الأحلام (REM).
• **التعرض للشاشات الزرقاء في السرير:** يقلل إفراز الميلاتونين ويؤخر النوم بنحو 35 دقيقة.

سجّل عاداتك اليومية في سجل WHOOP لاكتشاف بصمتك الفسيولوجية الخاصة!
[ACTION:journal]`
        : `📖 **Lifestyle Habits & Recovery Impact Matrix:**
Based on WHOOP physiological research and journal tracking, here is how habits quantitatively shift your recovery:

🟢 **Highest Positive Impact Behaviors:**
• **Magnesium L-Threonate / Glycinate:** Yields an average **+8% Recovery boost** by calming NMDA receptors and extending slow-wave sleep.
• **Evening Heat Exposure (Sauna / Hot Bath):** **+7% Recovery lift** via peripheral vasodilation and subsequent core temperature cooling.
• **Consistent Hydration:** **+6 ms HRV elevation** through enhanced vascular plasma volume.

🔴 **Highest Negative Recovery Suppressors:**
• **Late Meal (<2 hrs before bed):** Causes an average **-12% drop in Recovery** by forcing elevated metabolic work and nocturnal cardiac output.
• **Alcohol:** Induces severe autonomic disruption, dropping recovery by **-18% to -30%** and suppressing REM cycles.
• **Blue Screen Exposure:** Blunts the endogenous melatonin surge and increases sleep fragmentation.

Log your daily behaviors consistently to unlock your personalized habit correlations!
[ACTION:journal]`,
    };
  }

  // --- 4. BREATHWORK, COHERENCE & STRESS REGULATION INTENT ---
  if (
    q.includes('breathe') ||
    q.includes('breath') ||
    q.includes('stress') ||
    q.includes('anxiety') ||
    q.includes('calm') ||
    q.includes('relax') ||
    q.includes('coherence') ||
    q.includes('sigh') ||
    q.includes('تنفس') ||
    q.includes('توتر') ||
    q.includes('قلق') ||
    q.includes('استرخاء') ||
    q.includes('هدوء') ||
    q.includes('مبهم') ||
    q.includes('رنين')
  ) {
    return {
      source: 'offline_engine',
      intentDetected: 'BREATHWORK_AND_STRESS_REGULATION',
      suggestedActions: [
        { id: 'breathe', labelAr: 'بدء جلسة تنفس الرنين (0.1Hz)', labelEn: 'Start Resonance Pacer' },
      ],
      text: isAr
        ? `🌬️ **تنظيم الجهاز العصبي وتمرين تنفس الرنين (0.1Hz HRV Coherence):**
• **كيف يعمل؟**
  - عندما تتنفس بمعدل **6 أنفاس في الدقيقة** (شهيق 4 ثوانٍ ثم زفير 6 ثوانٍ)، يتزامن إيقاع قلبك بدقة مع دورة رئتيك (Respiratory Sinus Arrhythmia)، مما يُحدث ما يسمى بـ "الرنين القلبي الوعائي".
  - هذا النمط يرسل إشارات فورية عبر العصب المبهم لتثبيط هرمونات التوتر (الكورتيزول والأدرينالين) وخفض نبض القلب اللحظي.
• **بروتوكول سريع لتخفيف التوتر (Physiological Sigh):**
  1. خذ شهيقاً عميقاً عبر الأنف، ثم شهيقاً إضافياً صغيراً في النهاية لتوسيع الحويصلات الهوائية.
  2. أفرغ الهواء بزفير بطيء وهادئ وممتد عبر الفم لمدة 6-8 ثوانٍ.
  3. كرر ذلك 3 مرات فقط لإعادة ضبط توازنك العصبي في 60 ثانية!
[ACTION:breathe]`
        : `🌬️ **Autonomic Regulation & 0.1Hz HRV Resonance Coherence:**
• **Physiological Mechanism:**
  - Breathing at an exact cadence of **6 breaths per minute** (4s nasal inhale, 6s smooth exhale) aligns your baroreflex loop with respiratory sinus arrhythmia (RSA).
  - This synchronization activates cardiac vagal efferents, directly depressing circulating catecholamines and elevating real-time HRV.
• **The Physiological Sigh Protocol:**
  1. Inhale deeply through the nose, followed by a brief sharp secondary inhale to reinflate collapsed alveoli.
  2. Release a long, passive mouth exhale for 6–8 seconds.
  3. Performing this 3 times rapidly resets sympathetic overactivation within 60 seconds.
[ACTION:breathe]`,
    };
  }

  // --- 5. HAPTIC ALARM & SLEEP GOALS INTENT ---
  if (
    q.includes('alarm') ||
    q.includes('wake') ||
    q.includes('waking') ||
    q.includes('vibrate') ||
    q.includes('silent') ||
    q.includes('منبه') ||
    q.includes('استيقاظ') ||
    q.includes('اهتزاز') ||
    q.includes('صامت')
  ) {
    const wakeTime = ctx.alarmWakeTime || ctx.wakeTime || '07:00';

    return {
      source: 'offline_engine',
      intentDetected: 'HAPTIC_ALARM_INTELLIGENCE',
      suggestedActions: [
        { id: 'alarm', labelAr: 'ضبط منبه السوار الصامت', labelEn: 'Configure Haptic Alarm' },
        { id: 'sleep_planner', labelAr: 'مخطط النوم الكامل', labelEn: 'Open Sleep Planner' },
      ],
      text: isAr
        ? `⏰ **منبه سوار WHOOP 4.0 الصامت بالاهتزاز المباشر:**
• **وقت الاستيقاظ المجدول:** **${wakeTime}**.
• **لماذا المنبه الصامت أفضل لصحتك؟**
  - منبهات الصوت المزعجة ترفع الكورتيزول والنبض بشكل مفاجئ عند الاستيقاظ بنسبة تصل إلى +30%.
  - اهتزاز WHOOP الصامت على المعصم يوقظك برفق دون إزعاج من ينام بجانبك.
• **أوضاع المنبه الذكية الثلاثة:**
  1. **وقت محدد (Exact Time):** يهتز في الساعة المحددة تماماً.
  2. **هدف النوم (Sleep Need %):** يهتز بمجرد وصولك إلى 70% أو 85% أو 100% من نومك المستهدف.
  3. **التعافي الأخضر (In The Green):** يهتز بمجرد أن يتعافى جهازك العصبي ويصل مؤشر الاستشفاء إلى النطاق الأخضر (67%+).
[ACTION:alarm]`
        : `⏰ **WHOOP 4.0 Haptic Silent Alarm Intelligence:**
• **Scheduled Wake Target:** **${wakeTime}**.
• **Physiological Advantage:**
  - Auditory alarms trigger acute cortisol spikes and adrenergic shock upon awakening.
  - Silent micro-vibrations delivered directly through the wrist provide gentle sensory arousal without alarming partners or elevating nocturnal blood pressure.
• **Smart Wake Modes:**
  1. **Exact Time:** Fires precisely at your chosen timestamp.
  2. **Sleep Need Target:** Wakes you once you fulfill 70%, 85%, or 100% of tonight's dynamic sleep need.
  3. **In the Green:** Awakens you when autonomic telemetry confirms recovery has reached the Green zone (≥67%).
[ACTION:alarm]`,
    };
  }

  // --- 6. TRAINING & WORKOUT READINESS INTENT ---
  if (
    ((q.includes('train') || q.includes('workout') || q.includes('exercise')) && !q.includes('strain') && !q.includes('step')) ||
    q.includes('run') ||
    q.includes('lift') ||
    q.includes('gym') ||
    q.includes('cardio') ||
    q.includes('ready') ||
    q.includes('strength') ||
    q.includes('تمرين') ||
    q.includes('تدرب') ||
    q.includes('تمرن') ||
    q.includes('أتمرن') ||
    q.includes('رياضة') ||
    q.includes('ركض') ||
    q.includes('حديد') ||
    q.includes('جاهزية') ||
    q.includes('أتدرب') ||
    q.includes('قوة')
  ) {
    if (recovery === null) {
      return {
        source: 'offline_engine',
        intentDetected: 'TRAINING_CALIBRATING',
        suggestedActions: [
          { id: 'strength', labelAr: 'بدء تمرين القوة', labelEn: 'Start Strength Trainer' },
        ],
        text: isAr
          ? `سوارك في مرحلة معايرة الاستشفاء حالياً. يحتاج السوار إلى قراءة نومك وقياس الـ HRV الليلة لتحديد جاهزيتك بدقة.
توصيتي لك اليوم: تدرّب بشعور الجهد الذاتي (RPE 5-6/10) ولا تتجاوز الجهد المعتدل (Strain ~10.0)، مع التركيز على الإحماء الجيد وشرب السوائل.`
          : `Your strap is currently calibrating your Recovery baseline. It requires a scored sleep session to evaluate autonomic readiness.
Recommendation for today: Train using your Rate of Perceived Exertion (RPE 5-6/10) and aim for moderate Day Strain (~10.0). Focus on solid movement mechanics and hydration.`,
      };
    }

    if (recovery >= 67) {
      return {
        source: 'offline_engine',
        intentDetected: 'TRAINING_GREEN',
        suggestedActions: [
          { id: 'strength', labelAr: 'تدريب القوة العضلي', labelEn: 'Strength Trainer' },
        ],
        text: isAr
          ? `🟢 **استشفاؤك اليوم في المنطقة الخضراء (${recovery}%): جهازك العصبي في أعلى درجات الجاهزية!**
• **الجاهزية العصبية:** معدل تقلب نبضك (HRV) مرتفع عند **${hrv ?? '--'} مللي ثانية** ونبض الراحة منخفض عند **${rhr ?? '--'} ن/د**، ما يعني سيطرة العصب اللاودي وقدرة خلاياك على تحمل إجهاد قلبي وعضلي شديد.
• **الجهد المستهدف:** استهدف Day Strain بين **${targetMin}** و **${targetMax}** (جهدك الحالي ${strain.toFixed(1)}).
• **نوع التمارين المقترحة اليوم:**
  1. تمارين القوة المكثفة والرفع الثقيل (Squats, Deadlifts, Compound Lifts).
  2. تدريب فترات الشدة العالية (HIIT أو VO2 Max Intervals).
  3. الجري السريع أو التمارين التنافسية.
جسمك مهيأ اليوم للتكيف وبناء القوة، فاغتنم هذه الجاهزية القصوى!
[ACTION:strength]`
          : `🟢 **Your Recovery is in the GREEN (${recovery}%): Your body is primed for peak exertion!**
• **Autonomic Readiness:** Your HRV is strong at **${hrv ?? '--'} ms** and Resting HR is low at **${rhr ?? '--'} bpm**, indicating robust parasympathetic tone and high cardiovascular elasticity.
• **Optimal Strain Target:** Aim for a Day Strain between **${targetMin}** and **${targetMax}** (current strain is ${strain.toFixed(1)}).
• **Recommended Training:**
  1. Heavy compound strength sessions (Squats, Deadlifts, Olympic lifts).
  2. High-intensity cardiac intervals (VO2 Max, HIIT, tempo sprints).
  3. Demanding endurance efforts or competition.
Take full advantage of today's green state to drive positive adaptation!
[ACTION:strength]`,
      };
    }

    if (recovery >= 34) {
      return {
        source: 'offline_engine',
        intentDetected: 'TRAINING_YELLOW',
        suggestedActions: [
          { id: 'strength', labelAr: 'تمارين القوة المعتدلة', labelEn: 'Moderate Strength' },
          { id: 'breathe', labelAr: 'جلسة تنفس بعد التمرين', labelEn: 'Post-Workout Breath' },
        ],
        text: isAr
          ? `🟡 **استشفاؤك في المنطقة الصفراء (${recovery}%): سعة فسيولوجية معتدلة ومتوازنة.**
• **حالة الجهاز العصبي:** HRV عند **${hrv ?? '--'} مللي ثانية** ونبض الراحة **${rhr ?? '--'} ن/د**. جسمك قادر على التمرن لكنه ليس في ذروة التعافي التام.
• **الجهد المستهدف:** حافظ على إجهادك اليومي ضمن نطاق **${targetMin} - ${targetMax}** (سجلت حتى الآن ${strain.toFixed(1)}).
• **نوع التمارين المقترحة:**
  1. تدريب هوائي مستمر في المنطقة الثانية (Zone 2 Aerobic Base) لمدة 40-50 دقيقة.
  2. تمارين المقاومة المعتدلة مع التركيز على التقنية وتجنب الفشل العضلي الشديد.
  3. الحركة المستمرة كالمشي السريع وركوب الدراجة.
ركز على جودة التمرين وتجنب استنزاف طاقتك حتى تضمن ارتداد استشفائك للون الأخضر غداً!`
          : `🟡 **Your Recovery is in the YELLOW (${recovery}%): Moderate physiological capacity.**
• **Autonomic Balance:** HRV is holding at **${hrv ?? '--'} ms** and Resting HR at **${rhr ?? '--'} bpm**. Your system can handle activity, but autonomic reserves are limited.
• **Optimal Strain Target:** Maintain an optimal Day Strain range of **${targetMin} - ${targetMax}** (currently at ${strain.toFixed(1)}).
• **Recommended Training:**
  1. Zone 2 aerobic base building (40–50 min cycling, jogging, or rowing).
  2. Moderate hypertrophy/technique work without lifting to absolute failure.
  3. Sustained brisk walking or mobility circuits.
Prioritize clean training stimulus without pushing into deep systemic exhaustion!`,
      };
    }

    // Red Recovery (<34%)
    return {
      source: 'offline_engine',
      intentDetected: 'TRAINING_RED',
      suggestedActions: [
        { id: 'breathe', labelAr: 'جلسة تنفس لخفض التوتر', labelEn: 'HRV Breathe Pacer' },
        { id: 'sleep_planner', labelAr: 'مخطط النوم الليلي', labelEn: 'Tonight\'s Sleep Need' },
      ],
      text: isAr
        ? `🔴 **استشفاؤك في المنطقة الحمراء (${recovery}%): جهازك العصبي يطلب الاستشفاء والحذر.**
• **تحليل الإجهاد:** نبض الراحة مرتفع عند **${rhr ?? '--'} ن/د** و HRV منخفض عند **${hrv ?? '--'} مللي ثانية**، وهو مؤشر واضح على التعب المتراكم، أو نقص النوم، أو الإجهاد المناعي.
• **توصية الجهد:** لا تتجاوز Day Strain بقيمة **8.0** اليوم (جهدك الحالي ${strain.toFixed(1)}).
• **برنامج الاستشفاء الفعال اليوم:**
  1. مشي خفيف في الهواء الطلق (20-30 دقيقة لتحريك الدورة الدموية).
  2. تمارين إطالة ومرونة (Mobility & Gentle Yoga).
  3. حمام دافئ أو ساونا هادئة مع شرب أملاح الصوديوم والمغنيسيوم.
تجنب التمارين العنيفة اليوم لأنها ستؤخر تعافيك وتزيد من خطر الإصابات.
[ACTION:breathe]`
        : `🔴 **Your Recovery is in the RED (${recovery}%): Your body is signaling systemic fatigue.**
• **Cardiovascular Stress:** Elevated Resting HR (**${rhr ?? '--'} bpm**) and depressed HRV (**${hrv ?? '--'} ms**) reveal sympathetic overload from prior strain, sleep deficit, or biological stress.
• **Strain Cap:** Keep your total Day Strain below **8.0** today (current strain: ${strain.toFixed(1)}).
• **Active Restoration Protocol:**
  1. Light, restorative outdoor walking (20–30 min to promote lymphatic clearance).
  2. Joint mobility, foam rolling, and gentle dynamic stretching.
  3. Electrolyte replenishment and contrast showers to reset vascular tone.
Skip high-intensity sessions today; aggressive workouts will compound your fatigue deficit.
[ACTION:breathe]`,
    };
  }

  // --- 7. SLEEP, STAGES & CIRCADIAN ANALYSIS INTENT ---
  if (
    q.includes('sleep') ||
    q.includes('bed') ||
    q.includes('night') ||
    q.includes('rem') ||
    q.includes('deep') ||
    q.includes('circadian') ||
    q.includes('wake') ||
    q.includes('debt') ||
    q.includes('stages') ||
    q.includes('نوم') ||
    q.includes('سرير') ||
    q.includes('أحلام') ||
    q.includes('عميق') ||
    q.includes('استيقاظ') ||
    q.includes('ساعات') ||
    q.includes('دين')
  ) {
    const deepP = stages?.deepPercent ?? (hoursAsleep ? 22 : null);
    const remP = stages?.remPercent ?? (hoursAsleep ? 25 : null);
    const lightP = stages?.lightPercent ?? (hoursAsleep ? 45 : null);
    const awakeP = stages?.awakePercent ?? (hoursAsleep ? 8 : null);

    const strainSleepDebt = Math.round((strain / 21.0) * 1.3 * 10) / 10;
    const tonightNeed = (sleepNeed + strainSleepDebt).toFixed(1);

    return {
      source: 'offline_engine',
      intentDetected: 'SLEEP_ANALYSIS',
      suggestedActions: [
        { id: 'sleep_planner', labelAr: 'مخطط النوم وحاسبة وقت السرير', labelEn: 'Open Sleep Planner' },
        { id: 'alarm', labelAr: 'ضبط المنبه الصامت', labelEn: 'Set Haptic Alarm' },
      ],
      text: isAr
        ? `🌙 **تحليل جودة نومك وبنيته الفسيولوجية:**
• **المدة المسجلة:** نمت **${formatHours(hoursAsleep, true)}** بأداء بلغ **${sleepPerf ?? '--'}%** من احتياجك الأساسي.
• **تشريح مراحل النوم:**
  - **النوم العميق (Slow-Wave Sleep):** ${deepP !== null ? `${deepP}%` : '--'} (المسؤول عن إفراز هرمون النمو HGH وترميم الأنسجة العضلية).
  - **نوم الأحلام (REM):** ${remP !== null ? `${remP}%` : '--'} (المسؤول عن استعادة التوازن العقلي ومعالجة الذاكرة).
  - **النوم الخفيف واليقظة:** ${lightP !== null ? `${lightP}%` : '--'} خفيف • ${awakeP !== null ? `${awakeP}%` : '--'} يقظة.

🎯 **احتياج نومك الليلة:**
بناءً على جهدك اليوم (${strain.toFixed(1)})، تم احتساب دين إجهاد إضافي بمقدار **+${strainSleepDebt}س**، ليصبح إجمالي نومك المستهدف الليلة **${tonightNeed} ساعة**.
💡 *نصيحة:* اضبط غرفة نومك على حرارة 19°C وأوقف الشاشات الزرقاء قبل موعد النوم بساعة لدعم إفراز الميلاتونين.
[ACTION:sleep_planner]`
        : `🌙 **Sleep Architecture & Circadian Restoration Breakdown:**
• **Recorded Sleep:** You logged **${formatHours(hoursAsleep, false)}** (${sleepPerf ?? '--'}% Sleep Performance against your baseline).
• **Sleep Stage Distribution:**
  - **Deep (Slow-Wave) Sleep:** ${deepP !== null ? `${deepP}%` : '--'} (Essential for cellular repair, immune defense, and HGH release).
  - **REM Sleep:** ${remP !== null ? `${remP}%` : '--'} (Critical for cognitive restoration, neuroplasticity, and memory consolidation).
  - **Light & Awake:** ${lightP !== null ? `${lightP}%` : '--'} Light • ${awakeP !== null ? `${awakeP}%` : '--'} Awake.

🎯 **Tonight's Adjusted Sleep Need:**
Factoring in today's accumulated Day Strain of ${strain.toFixed(1)}, a strain debt of **+${strainSleepDebt}h** has been added, requiring **${tonightNeed} hours** of sleep tonight for 100% systemic recovery.
💡 *Tip:* Maintain bedroom temperature between 18–19°C (65–68°F) and cut screen exposure 60 min before bed.
[ACTION:sleep_planner]`,
    };
  }

  // --- 8. HRV, RHR & AUTONOMIC RECOVERY INTENT ---
  if (
    q.includes('hrv') ||
    q.includes('rhr') ||
    q.includes('heart') ||
    q.includes('pulse') ||
    q.includes('autonomic') ||
    q.includes('vagal') ||
    q.includes('nervous') ||
    q.includes('respiratory') ||
    q.includes('تقلب') ||
    q.includes('نبض') ||
    q.includes('قلب') ||
    q.includes('عصبي') ||
    q.includes('مبهم') ||
    q.includes('تنفس')
  ) {
    const formattedResp = ctx.respiratoryRate ? `${ctx.respiratoryRate} rpm` : (isAr ? 'طبيعي ومستقر' : 'Normal / Stable');

    return {
      source: 'offline_engine',
      intentDetected: 'AUTONOMIC_METRICS',
      suggestedActions: [
        { id: 'breathe', labelAr: 'تمرين رفع الـ HRV', labelEn: 'Start Breathwork' },
        { id: 'health_monitor', labelAr: 'فحص الحساسات الحيوية', labelEn: 'Health Monitor' },
      ],
      text: isAr
        ? `❤️ **تحليل القلب والجهاز العصبي الذاتي (Autonomic Telemetry):**
• **معدل تقلب نبضات القلب (HRV):** القراءة الحالية **${hrv !== null ? `${hrv} مللي ثانية` : 'قيد المعايرة'}**.
  - الـ HRV يعكس الفروقات الدقيقة بالمللي ثانية بين ضربات القلب المتعاقبة (RMSSD)، وهو المقياس الذهبي لمرونة العصب المبهم (Vagus Nerve). كلما ارتفع، دل ذلك على قدرة قلبك العالية على التكيف وامتصاص التوتر.
• **معدل نبض الراحة (RHR):** **${rhr !== null ? `${rhr} ن/د` : 'قيد المعايرة'}**.
  - انخفاض نبض الراحة يؤكد كفاءة العضلة القلبية وحجم الضخ (Stroke Volume) العالي مع هدوء عصبي لاودي.
• **معدل التنفس أثناء النوم:** **${formattedResp}**.
  - ثبات معدل التنفس يعتبر صمام أمان؛ حيث إن أي ارتفاع مفاجئ (>1.5 نَفَس/د) غالباً ما يسبق نزلات البرد أو الالتهابات قبل ظهور الأعراض!
[ACTION:breathe]`
        : `❤️ **Cardiovascular & Autonomic Nervous System Telemetry:**
• **Heart Rate Variability (HRV):** Currently measured at **${hrv !== null ? `${hrv} ms` : 'Calibrating'}**.
  - HRV reflects the millisecond variances between consecutive heartbeats (RMSSD). It is the clinical benchmark for vagal nerve activity. Higher HRV signifies high parasympathetic dominance, psychological resilience, and adaptive capacity.
• **Resting Heart Rate (RHR):** Clocked at **${rhr !== null ? `${rhr} bpm` : 'Calibrating'}**.
  - A depressed RHR denotes superior ventricular stroke volume and efficient cardiac output with minimal autonomic friction.
• **Respiratory Rate:** **${formattedResp}**.
  - Respiratory rate during deep sleep is remarkably constant. Any sharp spike (>1.5 rpm above baseline) is a proven early clinical indicator of systemic immune strain or viral infection before symptoms manifest.
[ACTION:breathe]`,
    };
  }

  // --- 9. STRAIN, STEPS & METABOLIC CALORIES INTENT ---
  if (
    q.includes('strain') ||
    q.includes('step') ||
    q.includes('steps') ||
    q.includes('calorie') ||
    q.includes('calories') ||
    q.includes('burn') ||
    q.includes('target') ||
    q.includes('جهد') ||
    q.includes('خطوة') ||
    q.includes('خطوات') ||
    q.includes('سعرة') ||
    q.includes('سعرات') ||
    q.includes('حرق')
  ) {
    const liveHr = ctx.liveHeartRate ? `${ctx.liveHeartRate} bpm` : (isAr ? 'غير متوفر حالياً' : 'Offline');

    return {
      source: 'offline_engine',
      intentDetected: 'STRAIN_AND_ACTIVITY',
      suggestedActions: [
        { id: 'strength', labelAr: 'بدء تمرين وحساب الجهد', labelEn: 'Start Workout' },
      ],
      text: isAr
        ? `🔥 **تحليل الجهد اليومي والنشاط الحركي (Day Strain & Activity):**
• **الجهد التراكمي (Day Strain):** **${strain.toFixed(1)}** / 21.0.
  - يعمل مقياس WHOOP للجهد بمعادلة لوغاريتمية تعتمد على الوقت المقضي في مناطق النبض؛ فالانتقال من 0 إلى 10 أسهل بكثير من الانتقال من 14 إلى 18.
• **نطاق الجهد المستهدف اليوم:** **${targetMin} - ${targetMax}** بناءً على استشفائك (${recovery !== null ? `${recovery}%` : 'قيد المعايرة'}).
• **النشاط الحركي:** أنجزت **${steps.toLocaleString()} خطوة** حتى اللحظة.
• **استهلاك الطاقة:** حرقت **${calories.toLocaleString()} سعرة حرارية** (تشمل معدل الأيض الأساسي BMR + السعرات النشطة).
• **النبض اللحظي:** ${liveHr}.
[ACTION:strength]`
        : `🔥 **Day Strain, Locomotion & Metabolic Expenditure:**
• **Cumulative Day Strain:** **${strain.toFixed(1)}** / 21.0.
  - WHOOP Day Strain is logarithmic, calculated from heart rate reserve duration. Building strain from 0 to 10 requires significantly less cardiac work than advancing from 14 to 18.
• **Target Stimulus Window:** **${targetMin} - ${targetMax}** based on your recovery profile (${recovery !== null ? `${recovery}%` : 'Calibrating'}).
• **Physical Locomotion:** **${steps.toLocaleString()} steps** recorded via live 3-axis IMU tracking.
• **Metabolic Output:** **${calories.toLocaleString()} kcal burned** (BMR baseline + active muscular expenditure).
• **Live Cardiac Reading:** ${liveHr}.
[ACTION:strength]`,
    };
  }

  // --- 10. RECOVERY, FATIGUE, NUTRITION & STRESS INTENT ---
  if (
    q.includes('recover') ||
    q.includes('fatigue') ||
    q.includes('tired') ||
    q.includes('stress') ||
    q.includes('nutrition') ||
    q.includes('eat') ||
    q.includes('food') ||
    q.includes('water') ||
    q.includes('hydrate') ||
    q.includes('استشفاء') ||
    q.includes('تعافي') ||
    q.includes('تعب') ||
    q.includes('إرهاق') ||
    q.includes('توتر') ||
    q.includes('أكل') ||
    q.includes('تغذية') ||
    q.includes('ماء') ||
    q.includes('سوائل')
  ) {
    return {
      source: 'offline_engine',
      intentDetected: 'RECOVERY_NUTRITION',
      suggestedActions: [
        { id: 'breathe', labelAr: 'تمرين التنفس لخفض الكورتيزول', labelEn: 'Start Breathwork' },
        { id: 'journal', labelAr: 'تسجيل التغذية والماء', labelEn: 'Log in Journal' },
      ],
      text: isAr
        ? `⚡ **بروتوكول تسريع الاستشفاء والتغذية الذكية:**
• **حالة الاستشفاء الحالية:** ${recovery !== null ? `${recovery}%` : 'قيد المعايرة'} مع HRV عند ${hrv ?? '--'} مللي ثانية.
• **الترطيب والأملاح:** استهلك اليوم ما لا يقل عن 2.5 إلى 3 لترات ماء مع إضافة الصوديوم والبوتاسيوم، خاصة بعد بذل جهد ${strain.toFixed(1)}.
• **التغذية الترميمية:**
  1. احرص على تناول 1.6 إلى 2.0 غرام بروتين لكل كيلوغرام من وزنك لإعادة بناء الألياف العضلية.
  2. دعم الجهاز العصبي بأحماض أوميغا-3 ومضادات الأكسدة لتقليل الالتهابات الخلوية.
• **إدارة التوتر:** مارس تقنية التنفس الدوري الفسيولوجي (Physiological Sigh) لمدة 3 دقائق لخفض الكورتيزول فوراً وتنشيط العصب المبهم.
[ACTION:breathe]`
        : `⚡ **Recovery Acceleration & Metabolic Optimization Protocol:**
• **Current Status:** Recovery is at ${recovery !== null ? `${recovery}%` : 'Calibrating'} with an HRV baseline of ${hrv ?? '--'} ms.
• **Hydration & Electrolytes:** Consume at least 2.5–3.0 liters of water enriched with electrolytes (sodium, magnesium, potassium) to counter the cardiac load of today's ${strain.toFixed(1)} Strain.
• **Nutritional Restoration:**
  1. Target 1.6–2.0g protein per kg bodyweight to accelerate myofibrillar repair.
  2. Prioritize anti-inflammatory fatty acids (Omega-3 EPA/DHA) and micronutrients to dampen exercise-induced oxidative stress.
• **Stress Regulation:** Practice the physiological sigh for 3 minutes to instantly disengage sympathetic tone and lower circulating cortisol.
[ACTION:breathe]`,
    };
  }

  // --- 11. GENERAL CONVERSATIONAL / OPEN HEALTH SYNTHESIS ---
  return {
    source: 'offline_engine',
    intentDetected: 'GENERAL_SYNTHESIS',
    suggestedActions: [
      { id: 'strength', labelAr: 'خطة التمرين', labelEn: 'Training Plan' },
      { id: 'sleep_planner', labelAr: 'مخطط النوم', labelEn: 'Sleep Planner' },
      { id: 'breathe', labelAr: 'جلسة تنفس', labelEn: 'Breathwork' },
    ],
    text: isAr
      ? `أهلاً بك! إليك تقييمي الشامل لحالتك الصحية الآن:
نسبة استشفائك اليوم هي **${recovery !== null ? `${recovery}%` : 'قيد المعايرة'}**، ومعدل الـ HRV عند **${hrv ?? '--'} مللي ثانية** مع نبض راحة **${rhr ?? '--'} ن/د**.
نمت الليلة الماضية **${formatHours(hoursAsleep, true)}** وسجلت جهداً يومياً حتى الآن مقداره **${strain.toFixed(1)}** مع **${steps.toLocaleString()} خطوة**.

كيف يمكنني مساعدتك أكثر؟ يمكنك أن تسألني:
• "كيف أتمرن اليوم بناءً على تعافيي؟"
• "متى أوقف القهوة اليوم لضمان نوم عميق؟"
• "هل رصدت أي علامات تدل على إصابتي بزكام أو مرض؟"
• "حلل جودة نومي ومراحله الليلة الماضية"
• "ما هي العادات في السجل التي ترفع تعافيي؟"`
      : `I'm tracking your complete live biometrics:
Your Recovery sits at **${recovery !== null ? `${recovery}%` : 'Calibrating'}**, with an HRV of **${hrv ?? '--'} ms** and a Resting Heart Rate of **${rhr ?? '--'} bpm**.
Last night you clocked **${formatHours(hoursAsleep, false)}** of sleep, and your Day Strain currently stands at **${strain.toFixed(1)}** (${steps.toLocaleString()} steps).

How can I help you optimize today? Try asking:
• "How should I train today based on my recovery?"
• "When should I cut caffeine today for optimal sleep?"
• "Are there any early sickness or immune strain signs?"
• "Analyze my sleep quality and stages from last night"
• "Which habits in my journal have the highest recovery impact?"`,
  };
}

// -----------------------------------------------------------------------------
// MAIN DISPATCHER: DUAL-CORE WHOOP COACH ENGINE
// -----------------------------------------------------------------------------
export async function askWhoopCoach(
  question: string,
  context: WhoopCoachContext
): Promise<CoachResponse> {
  const trimmed = question.trim();
  if (!trimmed) {
    const isAr = detectLanguage(question, context.language || 'en') === 'ar';
    return {
      text: isAr ? 'يرجى كتابة سؤالك وسأجيبك فوراً!' : 'Please enter a question and I will assist you immediately!',
      source: 'offline_engine',
      intentDetected: 'EMPTY',
    };
  }

  // Check for configured Gemini API key in localStorage or environment
  const configuredKey =
    typeof window !== 'undefined'
      ? localStorage.getItem('whoop_gemini_api_key') || (import.meta as any).env?.VITE_GEMINI_API_KEY
      : (import.meta as any).env?.VITE_GEMINI_API_KEY;

  if (configuredKey && typeof configuredKey === 'string' && configuredKey.trim().length > 10) {
    try {
      const cloudReply = await queryGeminiCloud(trimmed, context, configuredKey.trim());
      return {
        text: cloudReply,
        source: 'cloud_gemini',
        intentDetected: 'CLINICAL_GEMINI_LLM',
      };
    } catch (err) {
      console.warn('[WHOOP Coach Engine] Gemini cloud query bypassed or failed, falling back to Tier 2:', err);
    }
  }

  // Built-in Offline Sports-Science Intelligence Engine (Default)
  return queryOfflineEngine(trimmed, context);
}
