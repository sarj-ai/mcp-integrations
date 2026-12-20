// Generated from packages/connector-core; run make build.
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.errors = exports.operations = exports.samples = exports.fields = exports.ambiguousCreateHelp = exports.terminalStatuses = void 0;
exports.terminalStatuses = [
    "cancelled",
    "completed",
    "expired",
    "failed",
    "max_duration_reached",
    "timeout",
    "user_rejected",
    "voicemail",
];
exports.ambiguousCreateHelp = {
    en: "Requires calls:write. This can place a billable telephone call. If the result is ambiguous, check recent calls in Sarj by scenario, phone and creation time before retrying. There is no idempotency-key support.",
    ar: "يتطلب calls:write وقد ينشئ مكالمة مدفوعة. إذا كانت النتيجة غير مؤكدة فتحقق من المكالمات الأخيرة في سرج حسب السيناريو والرقم ووقت الإنشاء قبل إعادة المحاولة. لا تدعم الواجهة مفتاح منع التكرار.",
};
const field = (key, { label, help, type = "string", ...extra }) => ({ key, label, help, type, ...extra });
exports.fields = {
    "call_id": field("call_id", {
        label: {
            en: "Call ID",
            ar: "معرّف المكالمة",
        },
        help: {
            en: "Select a recent call or enter its UUID.",
            ar: "اختر مكالمة حديثة أو أدخل معرّفها UUID.",
        },
        required: true,
        dynamic: "calls",
    }),
    "scenario_id": field("scenario_id", {
        label: {
            en: "Scenario",
            ar: "السيناريو",
        },
        help: {
            en: "Choose an active scenario. Dropdown requires scenarios:read and Reads admission; a known UUID can be entered manually.",
            ar: "اختر سيناريو نشطاً. تتطلب القائمة scenarios:read وإتاحة القراءة؛ يمكن إدخال UUID يدوياً.",
        },
        required: true,
        dynamic: "scenarios",
    }),
    "phone_number": field("phone_number", {
        label: {
            en: "Phone Number",
            ar: "رقم الهاتف",
        },
        help: {
            en: "E.164, for example +966512345678. Use a consenting recipient.",
            ar: "بصيغة E.164 مثل +966512345678، مع موافقة المستلم.",
        },
        required: true,
    }),
    variables: field("variables", {
        label: { en: "Variables", ar: "المتغيرات" },
        help: {
            en: "JSON object of scenario variables.",
            ar: "كائن JSON لمتغيرات السيناريو.",
        },
        type: "json",
    }),
    language: field("language", {
        label: {
            en: "Language",
            ar: "اللغة",
        },
        help: {
            en: "Initial call language; Arabic is the API default.",
            ar: "لغة بدء المكالمة؛ العربية هي القيمة الافتراضية.",
        },
        choices: ["ar", "en", "ur"],
    }),
    "scheduled_at": field("scheduled_at", {
        label: { en: "Scheduled At", ar: "الموعد المحدد" },
        help: {
            en: "Timezone required, 10 minutes to 30 days ahead. Leave blank to dial now. Calling-window rules apply.",
            ar: "يتطلب منطقة زمنية، من 10 دقائق إلى 30 يوماً مستقبلاً. اتركه فارغاً للاتصال الآن مع مراعاة أوقات الاتصال.",
        },
        type: "datetime",
    }),
    limit: field("limit", {
        label: { en: "Limit", ar: "الحد" },
        help: {
            en: "Between 1 and 100 records per page.",
            ar: "بين سجل واحد و100 سجل لكل صفحة.",
        },
        type: "integer",
    }),
    cursor: field("cursor", {
        label: { en: "Cursor", ar: "مؤشر الصفحة" },
        help: {
            en: "Use next_cursor from the previous result.",
            ar: "استخدم next_cursor من النتيجة السابقة.",
        },
    }),
    status: field("status", {
        label: {
            en: "Status",
            ar: "الحالة",
        },
        help: {
            en: "Optional call-status filter.",
            ar: "مرشح اختياري لحالة المكالمة.",
        },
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
    }),
    "created_from": field("created_from", {
        label: { en: "Created From", ar: "بداية تاريخ الإنشاء" },
        help: {
            en: "Inclusive ISO 8601 timestamp with timezone.",
            ar: "وقت ISO 8601 شامل مع المنطقة الزمنية.",
        },
        type: "datetime",
    }),
    "created_to": field("created_to", {
        label: { en: "Created To", ar: "نهاية تاريخ الإنشاء" },
        help: {
            en: "Exclusive ISO 8601 timestamp with timezone.",
            ar: "وقت ISO 8601 غير شامل مع المنطقة الزمنية.",
        },
        type: "datetime",
    }),
};
const id = "00000000-0000-4000-8000-000000000001";
exports.samples = {
    call: {
        id,
        "created_at": "2026-12-13T10:00:00Z",
        status: "completed",
        duration: 60,
        outcome: null,
        "call_url": `https://platform.sarj.ai/calls?callId=${id}`,
    },
    created: {
        id,
        status: "queued",
        "phone_number": "+966500000000",
        "scenario_id": "00000000-0000-4000-8000-000000000002",
        "created_at": "2026-12-13T10:00:00Z",
        "scheduled_at": null,
        "booking_outcome": null,
    },
    transcript: {
        id,
        "call_id": id,
        "started_at": "2026-12-13T10:00:00Z",
        turns: [],
    },
    analysis: {
        id,
        "call_id": id,
        "collected_data": null,
        outcome: null,
        "agent_outcome": null,
        "caller_experience": null,
        flags: [],
        "analysis_state": { flags: null, "caller_experience": null },
    },
};
exports.operations = [
    {
        key: "call_completed",
        kind: "trigger",
        label: { en: "New Call Completed", ar: "اكتمال مكالمة جديدة" },
        help: {
            en: "Triggers when a call reaches a final status, including failed or cancelled calls. Polls a bounded recent-call window.",
            ar: "يعمل عند وصول المكالمة إلى حالة نهائية، بما فيها الفشل أو الإلغاء. يفحص نافذة محدودة من المكالمات الحديثة.",
        },
        fields: [],
        sample: exports.samples.call,
        method: "GET",
        path: "/calls",
        scopes: ["calls:read"],
    },
    {
        key: "report_ready",
        kind: "trigger",
        label: { en: "Call Report Ready", ar: "جاهزية تقرير المكالمة" },
        help: {
            en: "Triggers when a completed call has a generated report. Missing or failed analysis does not trigger. Polls a bounded recent-call window.",
            ar: "يعمل عند توفر تقرير مُنشأ للمكالمة المكتملة. لا يعمل عند غياب التحليل أو فشله. يفحص نافذة محدودة من المكالمات الحديثة.",
        },
        fields: [],
        sample: exports.samples.call,
        method: "GET",
        path: "/calls",
        scopes: ["calls:read"],
    },
    {
        key: "place_call",
        kind: "action",
        label: { en: "Place Outbound Call", ar: "إجراء مكالمة صادرة" },
        help: { en: exports.ambiguousCreateHelp.en, ar: exports.ambiguousCreateHelp.ar },
        fields: [
            exports.fields["scenario_id"],
            exports.fields["phone_number"],
            exports.fields.variables,
            exports.fields.language,
            exports.fields["scheduled_at"],
        ],
        sample: exports.samples.created,
        method: "POST",
        path: "/calls",
        scopes: ["calls:write"],
    },
    {
        key: "cancel_call",
        kind: "action",
        label: { en: "Cancel Scheduled Call", ar: "إلغاء مكالمة مجدولة" },
        help: {
            en: "Cancels a pending scheduled call. Requires calls:write.",
            ar: "يلغي مكالمة مجدولة معلقة. يتطلب calls:write.",
        },
        fields: [exports.fields["call_id"]],
        sample: { ...exports.samples.created, status: "cancelled" },
        method: "POST",
        path: "/calls/{call_id}/cancel",
        scopes: ["calls:write"],
    },
    {
        key: "reschedule_call",
        kind: "action",
        label: { en: "Reschedule Call", ar: "إعادة جدولة مكالمة" },
        help: {
            en: "Moves a pending call to a future time, 10 minutes to 30 days ahead. Requires calls:write.",
            ar: "ينقل مكالمة معلقة إلى موعد مستقبلي بين 10 دقائق و30 يوماً. يتطلب calls:write.",
        },
        fields: [exports.fields["call_id"], { ...exports.fields["scheduled_at"], required: true }],
        sample: {
            ...exports.samples.created,
            status: "scheduled",
            "scheduled_at": "2026-12-14T10:00:00Z",
        },
        method: "POST",
        path: "/calls/{call_id}/reschedule",
        scopes: ["calls:write"],
    },
    {
        key: "get_call",
        kind: "search",
        label: { en: "Get Call", ar: "جلب مكالمة" },
        help: {
            en: "Gets a call by UUID. Reports can remain unavailable after completion.",
            ar: "يجلب مكالمة بواسطة UUID. قد يبقى التقرير غير متاح بعد اكتمالها.",
        },
        fields: [exports.fields["call_id"]],
        sample: exports.samples.call,
        method: "GET",
        path: "/calls/{call_id}",
        scopes: ["calls:read"],
    },
    {
        key: "get_transcript",
        kind: "search",
        label: { en: "Get Transcript", ar: "جلب نص المحادثة" },
        help: {
            en: "Gets available turns for a call. An empty transcript may still be processing.",
            ar: "يجلب أدوار المحادثة المتاحة. قد يكون النص الفارغ قيد المعالجة.",
        },
        fields: [exports.fields["call_id"]],
        sample: exports.samples.transcript,
        method: "GET",
        path: "/calls/{call_id}/transcript",
        scopes: ["calls:read"],
    },
    {
        key: "get_analysis",
        kind: "search",
        label: { en: "Get Call Analysis", ar: "جلب تحليل المكالمة" },
        help: {
            en: "Gets available analysis. Pending and absent values stay unavailable.",
            ar: "يجلب التحليل المتاح مع الإبقاء على القيم المعلقة أو الغائبة كما هي.",
        },
        fields: [exports.fields["call_id"]],
        sample: exports.samples.analysis,
        method: "GET",
        path: "/calls/{call_id}/analysis",
        scopes: ["calls:read"],
    },
    {
        key: "find_calls",
        kind: "search",
        label: { en: "Find Calls", ar: "البحث عن مكالمات" },
        help: {
            en: "Finds calls with optional filters and a pagination cursor.",
            ar: "يبحث عن المكالمات بمرشحات اختيارية ومؤشر صفحات.",
        },
        fields: [
            { ...exports.fields["scenario_id"], required: false },
            exports.fields.status,
            exports.fields["created_from"],
            exports.fields["created_to"],
            exports.fields.limit,
            exports.fields.cursor,
        ],
        sample: { calls: [exports.samples.call], "next_cursor": null },
        method: "GET",
        path: "/calls",
        scopes: ["calls:read"],
    },
];
exports.errors = Object.fromEntries(Object.entries({
    unauthorized: [
        "Sarj rejected the key. Reconnect with a valid, unexpired key.",
        "رفض سرج المفتاح. أعد الاتصال بمفتاح صالح وغير منتهي.",
    ],
    forbidden: [
        "Access denied. Check the required scope, organization permissions and capability admission.",
        "رُفض الوصول. تحقق من النطاق المطلوب وصلاحيات المؤسسة وإتاحة الميزة.",
    ],
    "rate_limited": [
        "Sarj rate limit reached. Try again later.",
        "بلغت حد الطلبات. حاول لاحقاً.",
    ],
    "call_limit_exceeded": [
        "The call limit was reached. Review the call policy before another attempt.",
        "بلغت حد المكالمات. راجع سياسة الاتصال قبل محاولة أخرى.",
    ],
    "phone_number_blocked": [
        "The destination is blocked by the call policy.",
        "الوجهة محظورة حسب سياسة الاتصال.",
    ],
    "scenario_forbidden": [
        "The key cannot access that scenario.",
        "لا يتيح المفتاح الوصول إلى السيناريو.",
    ],
    "scenario_not_found": [
        "The scenario was not found.",
        "لم يُعثر على السيناريو.",
    ],
    "call_not_found": ["The call was not found.", "لم يُعثر على المكالمة."],
    "not_found": [
        "The requested record was not found.",
        "لم يُعثر على السجل المطلوب.",
    ],
    "call_not_pending": [
        "Only a pending call can be cancelled or rescheduled.",
        "يمكن إلغاء المكالمة المعلقة أو إعادة جدولتها فقط.",
    ],
    "invalid_schedule_time": [
        "Use a timestamp with timezone between 10 minutes and 30 days ahead.",
        "استخدم وقتاً بمنطقة زمنية بين 10 دقائق و30 يوماً مستقبلاً.",
    ],
    "validation_error": [
        "Sarj rejected an input. Check the fields against the API documentation.",
        "رفض سرج أحد المدخلات. تحقق من الحقول في توثيق الواجهة.",
    ],
    "outbound_call_failed": [
        "Sarj could not initiate the call. Review its state in the dashboard.",
        "تعذر بدء المكالمة. راجع حالتها في لوحة التحكم.",
    ],
    conflict: [
        "The request conflicts with the current call or organization configuration.",
        "يتعارض الطلب مع حالة المكالمة أو إعدادات المؤسسة.",
    ],
    "schedule_config_not_found": [
        "The retry configuration was not found.",
        "لم يُعثر على إعداد إعادة المحاولة.",
    ],
    "invalid_call_id": [
        "Call or scenario ID must be a UUID.",
        "يجب أن يكون معرّف المكالمة أو السيناريو بصيغة UUID.",
    ],
    "invalid_environment": [
        "Reconnect and select a supported Sarj environment.",
        "أعد الاتصال واختر بيئة سرج مدعومة.",
    ],
    "invalid_key": [
        "Enter an organization-scoped Sarj API key.",
        "أدخل مفتاح واجهة سرج محدد المؤسسة.",
    ],
    "invalid_phone": [
        "Use a valid E.164 phone number without a national trunk zero.",
        "استخدم رقم E.164 صالحاً دون صفر محلي بعد رمز الدولة.",
    ],
    "invalid_variables": [
        "Variables must be a JSON object.",
        "يجب أن تكون المتغيرات كائن JSON.",
    ],
    "invalid_datetime": [
        "Use an ISO 8601 date and time with a timezone and a valid range.",
        "استخدم تاريخاً ووقتاً بصيغة ISO 8601 مع منطقة زمنية ونطاق صالح.",
    ],
    "invalid_limit": [
        "Limit is outside the supported range.",
        "الحد خارج النطاق المدعوم.",
    ],
    "invalid_cursor": [
        "The pagination cursor is invalid.",
        "مؤشر الصفحات غير صالح.",
    ],
    "invalid_language": [
        "Select Arabic (ar), English (en) or Urdu (ur).",
        "اختر العربية ar أو الإنجليزية en أو الأردية ur.",
    ],
    "invalid_status": [
        "Select a supported call status.",
        "اختر حالة مكالمة مدعومة.",
    ],
    "invalid_response": [
        "Sarj returned an unexpected response.",
        "أعاد سرج استجابة غير متوقعة.",
    ],
    "mismatched_call": [
        "Sarj returned data for a different call.",
        "أعاد سرج بيانات مكالمة أخرى.",
    ],
    "invalid_webhook": [
        "The webhook event is invalid.",
        "حدث الويب هوك غير صالح.",
    ],
    "unsupported_event": [
        "Select call.ended or call.report_generated.",
        "اختر call.ended أو call.report_generated.",
    ],
}).map(([key, [en, ar]]) => [key, { en: en ?? "", ar: ar ?? "" }]));
