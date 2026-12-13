import type { TerminalCallStatus } from "./api-types";
export type Localized = { en: string; ar: string };
export type Field = {
  key: string;
  label: Localized;
  help: Localized;
  type: "string" | "datetime" | "integer" | "json";
  required?: boolean;
  dynamic?: "scenarios" | "calls";
  choices?: string[];
};
export type Operation = {
  key: string;
  kind: "trigger" | "action" | "search";
  label: Localized;
  help: Localized;
  fields: Field[];
  sample: Record<string, unknown>;
  method: "GET" | "POST";
  path: string;
  scopes: string[];
};
export const terminalStatuses: TerminalCallStatus[] = [
  "cancelled",
  "completed",
  "expired",
  "failed",
  "max_duration_reached",
  "timeout",
  "user_rejected",
  "voicemail",
];
export const ambiguousCreateHelp: Localized = {
  en: "Requires calls:write. This can place a billable telephone call. If the result is ambiguous, check recent calls in Sarj by scenario, phone and creation time before retrying. There is no idempotency-key support.",
  ar: "يتطلب calls:write وقد ينشئ مكالمة مدفوعة. إذا كانت النتيجة غير مؤكدة فتحقق من المكالمات الأخيرة في سرج حسب السيناريو والرقم ووقت الإنشاء قبل إعادة المحاولة. لا تدعم الواجهة مفتاح منع التكرار.",
};
const field = (
  key: string,
  en: string,
  ar: string,
  helpEn: string,
  helpAr: string,
  type: Field["type"] = "string",
  extra: Partial<Field> = {},
): Field => ({
  key,
  label: { en, ar },
  help: { en: helpEn, ar: helpAr },
  type,
  ...extra,
});
export const fields = {
  call_id: field(
    "call_id",
    "Call ID",
    "معرّف المكالمة",
    "Select a recent call or enter its UUID.",
    "اختر مكالمة حديثة أو أدخل معرّفها UUID.",
    "string",
    { required: true, dynamic: "calls" },
  ),
  scenario_id: field(
    "scenario_id",
    "Scenario",
    "السيناريو",
    "Choose an active scenario. Dropdown requires scenarios:read and Reads admission; a known UUID can be entered manually.",
    "اختر سيناريو نشطاً. تتطلب القائمة scenarios:read وإتاحة القراءة؛ يمكن إدخال UUID يدوياً.",
    "string",
    { required: true, dynamic: "scenarios" },
  ),
  phone_number: field(
    "phone_number",
    "Phone Number",
    "رقم الهاتف",
    "E.164, for example +966512345678. Use a consenting recipient.",
    "بصيغة E.164 مثل +966512345678، مع موافقة المستلم.",
    "string",
    { required: true },
  ),
  variables: field(
    "variables",
    "Variables",
    "المتغيرات",
    "JSON object of scenario variables.",
    "كائن JSON لمتغيرات السيناريو.",
    "json",
  ),
  language: field(
    "language",
    "Language",
    "اللغة",
    "Initial call language; Arabic is the API default.",
    "لغة بدء المكالمة؛ العربية هي القيمة الافتراضية.",
    "string",
    { choices: ["ar", "en"] },
  ),
  scheduled_at: field(
    "scheduled_at",
    "Scheduled At",
    "الموعد المحدد",
    "Timezone required, 10 minutes to 30 days ahead. Leave blank to dial now. Calling-window rules apply.",
    "يتطلب منطقة زمنية، من 10 دقائق إلى 30 يوماً مستقبلاً. اتركه فارغاً للاتصال الآن مع مراعاة أوقات الاتصال.",
    "datetime",
  ),
  limit: field(
    "limit",
    "Limit",
    "الحد",
    "Between 1 and 100 records per page.",
    "بين سجل واحد و100 سجل لكل صفحة.",
    "integer",
  ),
  cursor: field(
    "cursor",
    "Cursor",
    "مؤشر الصفحة",
    "Use next_cursor from the previous result.",
    "استخدم next_cursor من النتيجة السابقة.",
  ),
  status: field(
    "status",
    "Status",
    "الحالة",
    "Optional call-status filter.",
    "مرشح اختياري لحالة المكالمة.",
    "string",
    {
      choices: [
        "queued",
        "in_progress",
        "transferring",
        "transferred",
        "completed",
        "timeout",
        "user_rejected",
        "max_duration_reached",
        "failed",
        "ringing",
        "voicemail",
        "dialing",
        "cancelled",
        "expired",
        "scheduled",
      ],
    },
  ),
  created_from: field(
    "created_from",
    "Created From",
    "بداية تاريخ الإنشاء",
    "Inclusive ISO 8601 timestamp with timezone.",
    "وقت ISO 8601 شامل مع المنطقة الزمنية.",
    "datetime",
  ),
  created_to: field(
    "created_to",
    "Created To",
    "نهاية تاريخ الإنشاء",
    "Exclusive ISO 8601 timestamp with timezone.",
    "وقت ISO 8601 غير شامل مع المنطقة الزمنية.",
    "datetime",
  ),
};
const id = "00000000-0000-4000-8000-000000000001";
export const samples = {
  call: {
    id,
    created_at: "2026-12-13T10:00:00Z",
    status: "completed",
    duration: 60,
    outcome: null,
    call_url: `https://platform.sarj.ai/calls?callId=${id}`,
  },
  created: {
    id,
    status: "queued",
    phone_number: "+966500000000",
    scenario_id: "00000000-0000-4000-8000-000000000002",
    created_at: "2026-12-13T10:00:00Z",
    scheduled_at: null,
    booking_outcome: null,
  },
  transcript: {
    id,
    call_id: id,
    started_at: "2026-12-13T10:00:00Z",
    turns: [],
  },
  analysis: {
    id,
    call_id: id,
    collected_data: null,
    outcome: null,
    agent_outcome: null,
    caller_experience: null,
    flags: [],
    analysis_state: { flags: null, caller_experience: null },
  },
};
function op(
  key: string,
  kind: Operation["kind"],
  en: string,
  ar: string,
  helpEn: string,
  helpAr: string,
  input: Field[],
  sample: Record<string, unknown>,
  method: Operation["method"],
  path: string,
  scopes: string[],
): Operation {
  return {
    key,
    kind,
    label: { en, ar },
    help: { en: helpEn, ar: helpAr },
    fields: input,
    sample,
    method,
    path,
    scopes,
  };
}
export const operations: Operation[] = [
  op(
    "call_completed",
    "trigger",
    "New Call Completed",
    "اكتمال مكالمة جديدة",
    "Triggers when a call reaches a final status, including failed or cancelled calls. Polls a bounded recent-call window.",
    "يعمل عند وصول المكالمة إلى حالة نهائية، بما فيها الفشل أو الإلغاء. يفحص نافذة محدودة من المكالمات الحديثة.",
    [],
    samples.call,
    "GET",
    "/calls",
    ["calls:read"],
  ),
  op(
    "report_ready",
    "trigger",
    "Call Report Ready",
    "جاهزية تقرير المكالمة",
    "Triggers when a completed call has a generated report. Missing or failed analysis does not trigger. Polls a bounded recent-call window.",
    "يعمل عند توفر تقرير مُنشأ للمكالمة المكتملة. لا يعمل عند غياب التحليل أو فشله. يفحص نافذة محدودة من المكالمات الحديثة.",
    [],
    samples.call,
    "GET",
    "/calls",
    ["calls:read"],
  ),
  op(
    "place_call",
    "action",
    "Place Outbound Call",
    "إجراء مكالمة صادرة",
    ambiguousCreateHelp.en,
    ambiguousCreateHelp.ar,
    [
      fields.scenario_id,
      fields.phone_number,
      fields.variables,
      fields.language,
      fields.scheduled_at,
    ],
    samples.created,
    "POST",
    "/calls",
    ["calls:write"],
  ),
  op(
    "cancel_call",
    "action",
    "Cancel Scheduled Call",
    "إلغاء مكالمة مجدولة",
    "Cancels a pending scheduled call. Requires calls:write.",
    "يلغي مكالمة مجدولة معلقة. يتطلب calls:write.",
    [fields.call_id],
    { ...samples.created, status: "cancelled" },
    "POST",
    "/calls/{call_id}/cancel",
    ["calls:write"],
  ),
  op(
    "reschedule_call",
    "action",
    "Reschedule Call",
    "إعادة جدولة مكالمة",
    "Moves a pending call to a future time, 10 minutes to 30 days ahead. Requires calls:write.",
    "ينقل مكالمة معلقة إلى موعد مستقبلي بين 10 دقائق و30 يوماً. يتطلب calls:write.",
    [fields.call_id, { ...fields.scheduled_at, required: true }],
    {
      ...samples.created,
      status: "scheduled",
      scheduled_at: "2026-12-14T10:00:00Z",
    },
    "POST",
    "/calls/{call_id}/reschedule",
    ["calls:write"],
  ),
  op(
    "get_call",
    "search",
    "Get Call",
    "جلب مكالمة",
    "Gets a call by UUID. Reports can remain unavailable after completion.",
    "يجلب مكالمة بواسطة UUID. قد يبقى التقرير غير متاح بعد اكتمالها.",
    [fields.call_id],
    samples.call,
    "GET",
    "/calls/{call_id}",
    ["calls:read"],
  ),
  op(
    "get_transcript",
    "search",
    "Get Transcript",
    "جلب نص المحادثة",
    "Gets available turns for a call. An empty transcript may still be processing.",
    "يجلب أدوار المحادثة المتاحة. قد يكون النص الفارغ قيد المعالجة.",
    [fields.call_id],
    samples.transcript,
    "GET",
    "/calls/{call_id}/transcript",
    ["calls:read"],
  ),
  op(
    "get_analysis",
    "search",
    "Get Call Analysis",
    "جلب تحليل المكالمة",
    "Gets available analysis. Pending and absent values stay unavailable.",
    "يجلب التحليل المتاح مع الإبقاء على القيم المعلقة أو الغائبة كما هي.",
    [fields.call_id],
    samples.analysis,
    "GET",
    "/calls/{call_id}/analysis",
    ["calls:read"],
  ),
  op(
    "find_calls",
    "search",
    "Find Calls",
    "البحث عن مكالمات",
    "Finds calls with optional filters and a pagination cursor.",
    "يبحث عن المكالمات بمرشحات اختيارية ومؤشر صفحات.",
    [
      { ...fields.scenario_id, required: false },
      fields.status,
      fields.created_from,
      fields.created_to,
      fields.limit,
      fields.cursor,
    ],
    { calls: [samples.call], next_cursor: null },
    "GET",
    "/calls",
    ["calls:read"],
  ),
];
export const errors: Record<string, Localized> = Object.fromEntries(
  Object.entries({
    unauthorized: [
      "Sarj rejected the key. Reconnect with a valid, unexpired key.",
      "رفض سرج المفتاح. أعد الاتصال بمفتاح صالح وغير منتهي.",
    ],
    forbidden: [
      "Access denied. Check the required scope, organization permissions and capability admission.",
      "رُفض الوصول. تحقق من النطاق المطلوب وصلاحيات المؤسسة وإتاحة الميزة.",
    ],
    rate_limited: [
      "Sarj rate limit reached. Try again later.",
      "بلغت حد الطلبات. حاول لاحقاً.",
    ],
    call_limit_exceeded: [
      "The call limit was reached. Review the call policy before another attempt.",
      "بلغت حد المكالمات. راجع سياسة الاتصال قبل محاولة أخرى.",
    ],
    phone_number_blocked: [
      "The destination is blocked by the call policy.",
      "الوجهة محظورة حسب سياسة الاتصال.",
    ],
    scenario_forbidden: [
      "The key cannot access that scenario.",
      "لا يتيح المفتاح الوصول إلى السيناريو.",
    ],
    scenario_not_found: [
      "The scenario was not found.",
      "لم يُعثر على السيناريو.",
    ],
    call_not_found: ["The call was not found.", "لم يُعثر على المكالمة."],
    not_found: [
      "The requested record was not found.",
      "لم يُعثر على السجل المطلوب.",
    ],
    call_not_pending: [
      "Only a pending call can be cancelled or rescheduled.",
      "يمكن إلغاء المكالمة المعلقة أو إعادة جدولتها فقط.",
    ],
    invalid_schedule_time: [
      "Use a timestamp with timezone between 10 minutes and 30 days ahead.",
      "استخدم وقتاً بمنطقة زمنية بين 10 دقائق و30 يوماً مستقبلاً.",
    ],
    validation_error: [
      "Sarj rejected an input. Check the fields against the API documentation.",
      "رفض سرج أحد المدخلات. تحقق من الحقول في توثيق الواجهة.",
    ],
    outbound_call_failed: [
      "Sarj could not initiate the call. Review its state in the dashboard.",
      "تعذر بدء المكالمة. راجع حالتها في لوحة التحكم.",
    ],
    conflict: [
      "The request conflicts with the current call or organization configuration.",
      "يتعارض الطلب مع حالة المكالمة أو إعدادات المؤسسة.",
    ],
    schedule_config_not_found: [
      "The retry configuration was not found.",
      "لم يُعثر على إعداد إعادة المحاولة.",
    ],
    invalid_call_id: [
      "Call or scenario ID must be a UUID.",
      "يجب أن يكون معرّف المكالمة أو السيناريو بصيغة UUID.",
    ],
    invalid_environment: [
      "Reconnect and select a supported Sarj environment.",
      "أعد الاتصال واختر بيئة سرج مدعومة.",
    ],
    invalid_key: [
      "Enter an organization-scoped Sarj API key.",
      "أدخل مفتاح واجهة سرج محدد المؤسسة.",
    ],
    invalid_phone: [
      "Use a valid E.164 phone number without a national trunk zero.",
      "استخدم رقم E.164 صالحاً دون صفر محلي بعد رمز الدولة.",
    ],
    invalid_variables: [
      "Variables must be a JSON object.",
      "يجب أن تكون المتغيرات كائن JSON.",
    ],
    invalid_datetime: [
      "Use an ISO 8601 date and time with a timezone and a valid range.",
      "استخدم تاريخاً ووقتاً بصيغة ISO 8601 مع منطقة زمنية ونطاق صالح.",
    ],
    invalid_limit: [
      "Limit is outside the supported range.",
      "الحد خارج النطاق المدعوم.",
    ],
    invalid_cursor: [
      "The pagination cursor is invalid.",
      "مؤشر الصفحات غير صالح.",
    ],
    invalid_language: [
      "Select Arabic (ar) or English (en).",
      "اختر العربية ar أو الإنجليزية en.",
    ],
    invalid_status: [
      "Select a supported call status.",
      "اختر حالة مكالمة مدعومة.",
    ],
    invalid_response: [
      "Sarj returned an unexpected response.",
      "أعاد سرج استجابة غير متوقعة.",
    ],
    mismatched_call: [
      "Sarj returned data for a different call.",
      "أعاد سرج بيانات مكالمة أخرى.",
    ],
    invalid_webhook: [
      "The webhook event is invalid.",
      "حدث الويب هوك غير صالح.",
    ],
    unsupported_event: [
      "Select call.ended or call.report_generated.",
      "اختر call.ended أو call.report_generated.",
    ],
  }).map(([key, [en, ar]]) => [key, { en: en!, ar: ar! }]),
);
