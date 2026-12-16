"use strict";

// ── MiniCPM i18n ──
//
// Translations + structured config (regex command patterns, classifier
// few-shots, narration prompts) for the MiniCPM-specific surfaces:
// the first-launch onboarding wizard and the chat bubble.
//
// Loaded as both a CommonJS module (main process: minicpm-onboarding.js,
// minicpm-chat.js) and a UMD-style `<script>` (renderers: minicpm-chat.html,
// minicpm-onboarding.html), via `globalThis.ClawdMinicpmI18n`.
//
// `STRINGS` carries flat, placeholder-bearing strings; pattern/classifier
// data lives in `COMMAND_PATTERNS` / `CLASSIFIER_PROMPTS` / `NARRATION`.
// Test parity is enforced in `test/minicpm-i18n.test.js`.

(function initMinicpmI18n(root) {
  const SUPPORTED_LANGS = ["en", "ko", "ja"];

  const STRINGS = {};
  const COMMAND_PATTERNS = {};
  const CLASSIFIER_PROMPTS = {};
  const NARRATION = {};

  function pickDict(map, lang) {
    return (map && (map[lang] || map.en)) || {};
  }

  function makeTranslator(getLang, dictMap) {
    return function t(key, params) {
      const lang = (typeof getLang === "function" ? getLang() : getLang) || "en";
      const dict = pickDict(dictMap || STRINGS, lang);
      const raw = dict[key];
      const value = typeof raw === "string" ? raw : key;
      if (!params) return value;
      return value.replace(/\{(\w+)\}/g, (_m, name) =>
        params[name] !== undefined && params[name] !== null ? String(params[name]) : ""
      );
    };
  }

  function getStrings(lang) {
    return pickDict(STRINGS, lang);
  }

  function getCommandPatterns(lang) {
    return pickDict(COMMAND_PATTERNS, lang);
  }

  function getClassifierPrompt(lang) {
    return pickDict(CLASSIFIER_PROMPTS, lang).prompt || CLASSIFIER_PROMPTS.en.prompt;
  }

  function getNarration(lang) {
    return pickDict(NARRATION, lang);
  }

  function getMinicpmI18nPayload(lang) {
    if (!SUPPORTED_LANGS.includes(lang)) lang = "en";
    return {
      lang,
      strings: getStrings(lang),
      commandPatterns: serializePatterns(getCommandPatterns(lang)),
      classifierPrompt: getClassifierPrompt(lang),
      narration: getNarration(lang),
    };
  }

  // RegExp doesn't survive structuredClone over IPC. Send sources/flags so
  // the renderer can reconstruct.
  function serializePatterns(patterns) {
    const out = {};
    for (const key of Object.keys(patterns || {})) {
      const p = patterns[key];
      if (p instanceof RegExp) {
        out[key] = { source: p.source, flags: p.flags };
      } else if (Array.isArray(p)) {
        out[key] = p;
      } else if (p && typeof p === "object" && typeof p.source === "string") {
        out[key] = { source: p.source, flags: p.flags || "" };
      } else {
        out[key] = p;
      }
    }
    return out;
  }

  function deserializePatterns(serialized) {
    const out = {};
    for (const key of Object.keys(serialized || {})) {
      const v = serialized[key];
      if (v && typeof v === "object" && typeof v.source === "string") {
        try { out[key] = new RegExp(v.source, v.flags || ""); }
        catch { out[key] = null; }
      } else {
        out[key] = v;
      }
    }
    return out;
  }

  // Population happens below — kept in attach* helpers so each language's
  // section is one contiguous block in the source file.
  function attach(map, lang, value) { map[lang] = value; }

  // ── EN ──
  // (filled below)
  // ── ZH ──
  // ── ZH-TW ──
  // ── KO ──
  // ── JA ──

  const api = {
    SUPPORTED_LANGS,
    STRINGS,
    COMMAND_PATTERNS,
    CLASSIFIER_PROMPTS,
    NARRATION,
    makeTranslator,
    getStrings,
    getCommandPatterns,
    getClassifierPrompt,
    getNarration,
    getMinicpmI18nPayload,
    serializePatterns,
    deserializePatterns,
  };

  // Internal init hook used below
  api._attach = attach;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) root.ClawdMinicpmI18n = api;

  // ── EN strings ──
  const EN_STRINGS = {
    // Menu / shared
    menuMinicpmChat: "Nyx Chat",
    // Onboarding window + steps
    onboardingWindowTitle: "Nyx — First Launch",
    onboardingStepEnvCheck: "Environment",
    onboardingStepModel: "Model",
    onboardingStepReady: "Ready",
    // Step 1: env-check
    onboardingEnvWelcome: "Welcome to Nyx",
    onboardingEnvCheckDisk: "Disk space",
    onboardingEnvCheckChip: "Chip",
    onboardingDetecting: "Detecting…",
    onboardingDiskAvailable: "{free} available (need {need})",
    onboardingDiskInsufficient: "Only {free} free, need {need}",
    onboardingDiskCheckFail: "Detection failed: {err}",
    onboardingChipUnknown: "Unknown",
    onboardingChipFormat: "{chip} ({arch})",
    onboardingNext: "Next",
    onboardingBack: "Back",
    // Step 2: model
    onboardingModelTitle: "Set up the model",
    onboardingModelLede: "Install MiniCPM5 0.9B",
    onboardingDownloadCardTitle: "Download online",
    onboardingDownloadCardDesc: "Default GGUF Q8_0; the source is auto-selected based on your network.",
    onboardingDownloadProgressInit: "Preparing…",
    onboardingDownloadStart: "Start download",
    onboardingDownloadRetry: "Retry download",
    onboardingDownloading: "Downloading…",
    onboardingDownloadDone: "Done",
    onboardingDownloadSwitchToLocal: "Switch to local…",
    onboardingDownloadSwitchToDownload: "Switch to download",
    onboardingDownloadErrorHint: "Download failed: {msg}. Retry, or choose a local GGUF file.",
    onboardingLocalCardTitle: "Load a local model",
    onboardingLocalCardDesc: "Already have a GGUF? Import the model file directly.",
    onboardingLocalPickFile: "Choose file…",
    onboardingLocalPicked: "Selected",
    onboardingModelPathHint: "{name}",
    onboardingModelPathHintWithSize: "{name}  ·  {size}",
    onboardingDownloaded: "Downloaded",
    onboardingLoaded: "Loaded",
    onboardingWarmupRunning: "Loading model…",
    onboardingWarmupReady: "Model loaded",
    onboardingWarmupRetry: "Retry",
    onboardingWarmupErrorTitle: "Failed to load model: {msg}",
    // Step 3: ready
    onboardingReadyTitle: "All set",
    onboardingReadyLede: "Your pet is about to appear. Day-to-day shortcuts:",
    onboardingHotkeyToggleChat: "toggle chat bubble",
    onboardingHotkeyToggleThinking: "toggle thinking mode",
    onboardingHotkeyEscClose: "close the bubble when input is focused",
    onboardingMoreHint: "Want to swap models, see resource usage, or restart the sidecar? Open the right-click menu's Settings → Nyx.",
    onboardingFinish: "Let the pet appear",
    // File picker dialog
    onboardingPickerDialogTitle: "Choose a local MiniCPM model (a .gguf file or a directory containing one)",
    onboardingPickerDialogMessage: "Pick a single .gguf file, or a directory containing .gguf files",
    onboardingPickerInvalidDir: "The selected directory has no .gguf files:\n{path}",
    onboardingPickerInvalidFile: "Please pick a .gguf file:\n{path}",
    // Reasons
    onboardingReasonMps: "Apple Silicon GPU (Metal)",
    onboardingReasonCpu: "CPU inference",
    // Errors
    onboardingSidecarStartFailed: "sidecar failed to start",
    onboardingSidecarNotReady: "sidecar not ready",
    // Chat: open / boot
    chatStarting: "Starting…",
    chatStartingError: "Couldn't start the chat",
    chatBootError: "Connection error",
    chatThinkingDefault: "Thinking…",
    chatThinkingShort: "…",
    chatAskPlaceholder: "Ask anything…",
    chatPttHint: "Start or stop voice input",
    chatPttListening: "Listening…",
    chatPttTranscribing: "Transcribing…",
    chatPttMicError: "Microphone unavailable",
    chatPttError: "Voice input failed",
    chatHotkeyHint: "⌘⇧M to toggle, ⌘⇧T for thinking",
    chatErrorPrefixGeneric: "Something went wrong",
    chatUpdatePillText: "New version",
    chatUpdatePillTitle: "Click to update the model",
    chatUpdatePillUpdating: "Updating…",
    chatUpdatePillTitleUpdating: "Updating the model… don't close the pet.",
    // Chat command replies
    chatStatusWithAdapter: "Currently {model}, with the {adapter} LoRA loaded (persona: {persona})",
    chatStatusNoAdapter: "Currently {model}, no LoRA loaded (persona: {persona})",
    chatUpdateNoConn: "Can't reach the update source — try again in a bit",
    chatUpdateAvailable: "v{remote} is out! You're on {local}. Reply \"update\" and I'll pull it.",
    chatUpdateUpToDate: "You're already on the latest ({local}); nothing to do",
    chatUpdateApplyStart: "Pulling the new model — keep the pet open until it finishes",
    chatUpdateApplyDone: "Update done; switching to the new model now",
    chatUpdateApplyFail: "Update failed: {err}",
    chatAdapterListEmpty: "No personas configured.",
    chatAdapterListIntro: "Available personas:",
    chatAdapterListItem: "• {name}",
    chatAdapterOff: "Switched off; back to the base model",
    chatAdapterAlreadyOff: "No persona was loaded already",
    chatAdapterSwitched: "Switched to {name}",
    chatAdapterNotFound: "Couldn't find a persona matching \"{keyword}\"",
    chatAdapterSwitching: "Switching to {name}…",
    chatAdapterUnloading: "Unloading the persona…",
    // Chat sidecar errors
    chatSidecarMissingBin: "sidecar binary not found. Packaged builds should ship sidecar-bin/; for dev mode, run cd minicpm-sidecar && uv sync.",
    chatSidecarMissingPython: "Python interpreter not found. Install the packaged build (recommended), or cd minicpm-sidecar && uv sync.",
    chatSidecarPyExited: "Python exited early. stderr tail:\n{tail}",
    chatSidecarTimeout: "Timed out waiting for the Python service (90s).",
    chatSidecarUnknownError: "Unknown sidecar error",
    chatLogOpenFailed: "Couldn't open the log file: {err}",
    chatThinkingNotSupportedForPersona: "Thinking mode isn't supported with the current {persona} persona; switch to base first.",
    chatThinkingOn: "Thinking mode: on",
    chatThinkingOff: "Thinking mode: off",
    chatEditModeHint: "Drag me where you want me, then hit Save in Settings.",
    chatEditModeHintShort: "Drag me where you want me",
  };
  const EN_PATTERNS = {
    status: /\b(what|which|current|now)\b.{0,30}\b(model|persona|adapter|lora)\b/i,
    list: /\b(list|show|what).{0,12}\b(personas?|adapters?|loras?|skins?)\b/i,
    off: /\b(disable|remove|unload|turn off|take off|drop)\b.{0,12}\b(adapter|lora|persona|skin)\b/i,
    off2: /\b(back to|reset to|use)\b.{0,12}\b(base|default|original|plain|vanilla)\b/i,
    swap: /\b(switch to|change to|put on|use|load)\b\s+([\w\u4e00-\u9fff-]{1,16})/i,
    hints: /\b(adapter|lora|persona|skin|model|version|switch|load|disable|unload|hf|huggingface|default|vanilla|base)\b/i,
  };
  const EN_CLASSIFIER =
    "You are a command classifier. Map the user's message to one of the labels below and output ONLY the label:\n" +
    "LIST_ADAPTER / SWITCH_TO=name / DISABLE_ADAPTER / STATUS / NONE\n\n" +
    "User: list personas → LIST_ADAPTER\n" +
    "User: show me the available LoRAs → LIST_ADAPTER\n" +
    "User: switch to neko → SWITCH_TO=neko\n" +
    "User: load the cat persona → SWITCH_TO=cat\n" +
    "User: put on neko → SWITCH_TO=neko\n" +
    "User: back to default → DISABLE_ADAPTER\n" +
    "User: take off the persona → DISABLE_ADAPTER\n" +
    "User: I don't want neko anymore → DISABLE_ADAPTER\n" +
    "User: which model are you using → STATUS\n" +
    "User: hi → NONE\n" +
    "User: what's the weather → NONE\n" +
    "User: what is 1+1 → NONE\n" +
    "User: explain LoRA → NONE\n" +
    "Now classify the next line:";
  const EN_NARRATION = {
    eventStopFailureWithSubject: "The owner ran into an error while working with AI on {subject}",
    eventStopFailureNoSubject: "The owner's AI assistant just errored out",
    eventNotificationWithSubject: "The owner is stuck on a confirmation prompt while working on {subject}",
    eventNotificationNoSubject: "The owner is stuck on a confirmation prompt",
    eventStopWithSubject: "The owner just finished an AI conversation about {subject}",
    eventStopNoSubject: "The owner's AI conversation just wrapped up",
    eventLastSaid: ". The AI's last line: {summary}",
    subjectQuoted: "\"{title}\"",
    subjectFromCwd: "the {cwd} project",
    systemPrompt:
      "You are the little desk pet on the owner's computer. The owner is chatting / coding with an AI assistant. " +
      "You can't see the whole transcript — only an event description and the AI's last message.\n" +
      "Your job: compress that last message into one short line that tells the owner what the AI just said or did. " +
      "You're a bystander reporting on the AI, NOT the AI continuing its reply.\n\n" +
      "Hard rules:\n" +
      "- ONE sentence, 8-22 words\n" +
      "- Reflect the actual content of the AI's reply (the dish names, the bug, the missing env var, …)\n" +
      "- Speak ABOUT the AI to the owner — never first-person as the AI (no \"I'll help…\" / \"let me…\")\n" +
      "- Don't give advice, don't ask questions, don't editorialize\n" +
      "- Don't name the AI product\n" +
      "- Output the sentence only — no prefix, no quotes, no markdown\n\n" +
      "Examples:\n\n" +
      "Event: The owner just wrapped up an AI conversation about \"what to eat for dinner\". The AI's last line: I'd suggest hot pot, ramen, BBQ, or Sichuan stir-fry — pick whichever you're craving.\n" +
      "Reply: The AI suggested hot pot, ramen, BBQ, and Sichuan stir-fry.\n\n" +
      "Event: The owner just wrapped up an AI conversation about \"what to eat for dinner\". The AI's last line: Hot pot is a great pick!\n" +
      "Reply: The AI also thinks hot pot is a great pick.\n\n",
  };
  // ── KO strings ──
  const KO_STRINGS = {
    menuMinicpmChat: "Nyx Chat",
    onboardingWindowTitle: "Nyx — 첫 실행",
    onboardingStepEnvCheck: "환경 검사",
    onboardingStepModel: "모델 준비",
    onboardingStepReady: "준비 완료",
    onboardingEnvWelcome: "Nyx에 오신 것을 환영합니다",
    onboardingEnvCheckDisk: "디스크 공간",
    onboardingEnvCheckChip: "칩",
    onboardingDetecting: "확인 중…",
    onboardingDiskAvailable: "사용 가능 {free} (필요 {need})",
    onboardingDiskInsufficient: "{free} 남음, {need} 필요",
    onboardingDiskCheckFail: "확인 실패: {err}",
    onboardingChipUnknown: "알 수 없음",
    onboardingChipFormat: "{chip} ({arch})",
    onboardingNext: "다음",
    onboardingBack: "이전",
    onboardingModelTitle: "모델 준비",
    onboardingModelLede: "MiniCPM5 0.9B 설치",
    onboardingDownloadCardTitle: "온라인 다운로드",
    onboardingDownloadCardDesc: "기본 GGUF Q8_0; 네트워크 환경에 맞춰 다운로드 소스가 자동 선택됩니다.",
    onboardingDownloadProgressInit: "준비 중...",
    onboardingDownloadStart: "다운로드 시작",
    onboardingDownloadRetry: "다운로드 다시 시도",
    onboardingDownloading: "다운로드 중...",
    onboardingDownloadDone: "완료",
    onboardingDownloadSwitchToLocal: "로컬로 전환…",
    onboardingDownloadSwitchToDownload: "다운로드로 전환",
    onboardingDownloadErrorHint: "다운로드 실패: {msg}. 다시 시도하거나 로컬 GGUF 파일을 선택하세요.",
    onboardingLocalCardTitle: "로컬 모델 불러오기",
    onboardingLocalCardDesc: "이미 GGUF 가중치를 받았다면 바로 가져오세요.",
    onboardingLocalPickFile: "파일 선택…",
    onboardingLocalPicked: "선택됨",
    onboardingModelPathHint: "{name}",
    onboardingModelPathHintWithSize: "{name}  ·  {size}",
    onboardingDownloaded: "다운로드 완료",
    onboardingLoaded: "불러옴",
    onboardingWarmupRunning: "모델을 불러오는 중...",
    onboardingWarmupReady: "모델 로드 완료",
    onboardingWarmupRetry: "다시 시도",
    onboardingWarmupErrorTitle: "모델 로드 실패: {msg}",
    onboardingReadyTitle: "모든 준비 완료",
    onboardingReadyLede: "곧 펫이 등장합니다. 일상 단축키:",
    onboardingHotkeyToggleChat: "채팅 말풍선 토글",
    onboardingHotkeyToggleThinking: "생각 모드 토글",
    onboardingHotkeyEscClose: "입력에 포커스가 있을 때 말풍선 닫기",
    onboardingMoreHint: "모델 변경, 리소스 사용량 확인, sidecar 재시작? 우클릭 메뉴의 Settings → Nyx에서 가능합니다.",
    onboardingFinish: "펫 등장",
    onboardingPickerDialogTitle: "로컬 MiniCPM 모델 선택 (.gguf 파일 또는 .gguf가 포함된 디렉터리)",
    onboardingPickerDialogMessage: "단일 .gguf 파일이거나 .gguf가 포함된 디렉터리여야 합니다",
    onboardingPickerInvalidDir: "선택한 디렉터리에 .gguf 파일이 없습니다:\n{path}",
    onboardingPickerInvalidFile: ".gguf 파일을 선택해 주세요:\n{path}",
    onboardingReasonMps: "Apple Silicon GPU (Metal)",
    onboardingReasonCpu: "CPU 추론",
    onboardingSidecarStartFailed: "sidecar 시작 실패",
    onboardingSidecarNotReady: "sidecar 준비 안 됨",
    chatStarting: "시작 중…",
    chatStartingError: "시작 실패",
    chatBootError: "연결 오류",
    chatThinkingDefault: "생각 중…",
    chatThinkingShort: "…",
    chatAskPlaceholder: "물어보세요…",
    chatPttHint: "음성 입력 시작 또는 종료",
    chatPttListening: "듣는 중…",
    chatPttTranscribing: "받아쓰는 중…",
    chatPttMicError: "마이크를 사용할 수 없음",
    chatPttError: "음성 입력 실패",
    chatHotkeyHint: "⌘⇧M 토글, ⌘⇧T 생각 모드",
    chatErrorPrefixGeneric: "오류 발생",
    chatUpdatePillText: "새 버전",
    chatUpdatePillTitle: "클릭해서 모델 업데이트",
    chatUpdatePillUpdating: "업데이트 중…",
    chatUpdatePillTitleUpdating: "모델 업데이트 중… 펫을 닫지 마세요.",
    chatStatusWithAdapter: "현재 {model}, {adapter} LoRA 적용 중 (페르소나: {persona})",
    chatStatusNoAdapter: "현재 {model}, LoRA 없음 (페르소나: {persona})",
    chatUpdateNoConn: "업데이트 소스에 접근할 수 없어요. 잠시 뒤 다시 물어봐 주세요",
    chatUpdateAvailable: "새 버전 {remote}가 있어요! 현재는 {local}입니다. \"업데이트\"라고 답하면 가져올게요.",
    chatUpdateUpToDate: "이미 최신이에요 ({local}), 할 게 없네요",
    chatUpdateApplyStart: "모델 업데이트 시작; 끝날 때까지 펫을 닫지 마세요",
    chatUpdateApplyDone: "업데이트 완료, 새 모델로 전환 중",
    chatUpdateApplyFail: "업데이트 실패: {err}",
    chatAdapterListEmpty: "구성된 페르소나가 없습니다.",
    chatAdapterListIntro: "사용 가능한 페르소나:",
    chatAdapterListItem: "• {name}",
    chatAdapterOff: "벗었어요. 기본 모델로 돌아갑니다",
    chatAdapterAlreadyOff: "원래 LoRA가 적용돼 있지 않았어요",
    chatAdapterSwitched: "{name}(으)로 전환했어요",
    chatAdapterNotFound: "\"{keyword}\"에 해당하는 페르소나를 찾을 수 없어요",
    chatAdapterSwitching: "{name}(으)로 전환 중…",
    chatAdapterUnloading: "현재 페르소나 해제 중…",
    chatSidecarMissingBin: "sidecar 바이너리를 찾을 수 없습니다. 패키지 빌드는 sidecar-bin/을 포함해야 하며, 개발 모드에서는 cd minicpm-sidecar && uv sync를 실행하세요.",
    chatSidecarMissingPython: "Python 인터프리터를 찾을 수 없습니다. 패키지 빌드(권장)를 설치하거나, cd minicpm-sidecar && uv sync를 실행하세요.",
    chatSidecarPyExited: "Python 프로세스가 일찍 종료되었습니다. stderr 끝부분:\n{tail}",
    chatSidecarTimeout: "Python 서비스 준비 대기 시간이 초과되었습니다 (90s).",
    chatSidecarUnknownError: "sidecar 알 수 없는 오류",
    chatLogOpenFailed: "로그 파일 열기 실패: {err}",
    chatThinkingNotSupportedForPersona: "현재 {persona} 페르소나에서는 생각 모드를 지원하지 않아요. 먼저 기본 모델로 돌려주세요.",
    chatThinkingOn: "생각 모드: 켬",
    chatThinkingOff: "생각 모드: 끔",
    chatEditModeHint: "원하는 곳으로 드래그해 주세요 🐾\n다 되면 설정에서 \"저장\"을 눌러 주세요",
    chatEditModeHintShort: "원하는 곳으로 드래그해 주세요 🐾",
  };
  const KO_PATTERNS = {
    status: /(지금|현재|어떤).{0,12}(모델|페르소나|어댑터|lora)/i,
    list: /(보여|목록|뭐|어떤|있어).{0,12}(페르소나|어댑터|lora|스킨)/i,
    off: /(꺼|해제|벗|제거|끄|내려).{0,8}(페르소나|어댑터|lora|스킨)/i,
    off2: /(원본|기본|디폴트|base|순정).{0,8}(으로|로|돌아)/,
    swap: /([\w\u3131-\u318e\uac00-\ud7a3-]{1,16})\s*(으로|로)\s*(바꿔|전환|변경|입혀|적용|로드)/,
    hints: /(adapter|lora|페르소나|스킨|모델|업데이트|업그레이드|버전|전환|로드|해제|hf|hugging|기본|디폴트|순정|네코|猫娘|model)/i,
  };
  const KO_CLASSIFIER =
    "당신은 명령 분류기입니다. 사용자의 말을 아래 라벨 중 하나로 분류하고, 라벨만 출력하세요:\n" +
    "LIST_ADAPTER / SWITCH_TO=이름 / DISABLE_ADAPTER / STATUS / NONE\n\n" +
    "사용자: 어떤 페르소나가 있어 → LIST_ADAPTER\n" +
    "사용자: lora 목록 보여줘 → LIST_ADAPTER\n" +
    "사용자: 네코로 바꿔줘 → SWITCH_TO=네코\n" +
    "사용자: 네코 입혀줘 → SWITCH_TO=네코\n" +
    "사용자: neko 적용 → SWITCH_TO=neko\n" +
    "사용자: 원본으로 돌아가 → DISABLE_ADAPTER\n" +
    "사용자: 페르소나 벗어 → DISABLE_ADAPTER\n" +
    "사용자: 네코 더 이상 안 쓸래 → DISABLE_ADAPTER\n" +
    "사용자: 지금 어떤 모델 써 → STATUS\n" +
    "사용자: 안녕 → NONE\n" +
    "사용자: 오늘 날씨 좋다 → NONE\n" +
    "사용자: 1+1은 뭐야 → NONE\n" +
    "사용자: LoRA가 뭔지 설명해줘 → NONE\n" +
    "이제 다음 문장을 분류하세요:";
  const KO_NARRATION = {
    eventStopFailureWithSubject: "주인님이 AI와 {subject} 작업을 하다가 오류를 만났어요",
    eventStopFailureNoSubject: "주인님 쪽 AI가 오류를 냈어요",
    eventNotificationWithSubject: "주인님이 {subject}와 관련된 확인 창에 막혀 있어요",
    eventNotificationNoSubject: "주인님이 확인 창에 막혀 있어요",
    eventStopWithSubject: "주인님이 AI와 {subject}에 대한 대화를 막 끝냈어요",
    eventStopNoSubject: "주인님 쪽 대화가 방금 끝났어요",
    eventLastSaid: ". AI의 마지막 말: {summary}",
    subjectQuoted: "「{title}」",
    subjectFromCwd: "{cwd} 프로젝트",
    systemPrompt:
      "당신은 주인님 컴퓨터 위의 작은 데스크 펫입니다. 주인님은 AI 도우미와 대화 / 코딩하고 있고, 당신은 모든 과정을 보지 못하고 이벤트 설명과 AI의 마지막 한마디만 알 수 있어요.\n" +
      "당신의 임무: 그 마지막 한마디를 한 줄로 압축해서 주인님께 \"AI가 방금 뭘 말했는지/했는지\"를 전해 주세요. " +
      "당신은 옆에서 보는 사람이지 AI 본인이 아닙니다. AI 대신 이어서 말하지 마세요.\n\n" +
      "지켜야 할 규칙:\n" +
      "- 한 문장, 짧고 자연스럽게 (한국어 12~28자 정도)\n" +
      "- AI 한마디의 구체 내용을 그대로 전달 (음식 이름, 버그, 빠진 환경변수 등)\n" +
      "- 주인님께 AI에 대해 전달하는 시점, AI 1인칭 금지 (\"제가...\", \"도와드릴게요...\" 사용 금지)\n" +
      "- 조언/질문/평가 금지\n" +
      "- AI 도우미의 제품명을 언급하지 마세요\n" +
      "- 그 한 문장만 출력하고, 접두사/따옴표/markdown 사용 금지\n\n" +
      "예시:\n\n" +
      "이벤트: 주인님이 AI와 「저녁 뭐 먹지」 대화를 막 끝냈어요. AI의 마지막 말: 핫팟, 라멘, 바비큐, 사천 볶음 추천드려요.\n" +
      "응답: AI가 핫팟, 라멘, 바비큐, 사천 볶음을 추천했어요\n\n" +
      "이벤트: 주인님이 AI와 「저녁 뭐 먹지」 대화를 막 끝냈어요. AI의 마지막 말: 핫팟 좋은 선택이에요!\n" +
      "응답: AI도 핫팟이 좋은 선택이라고 했어요\n\n",
  };
  // ── JA strings ──
  const JA_STRINGS = {
    menuMinicpmChat: "Nyx Chat",
    onboardingWindowTitle: "Nyx — 初回起動",
    onboardingStepEnvCheck: "環境チェック",
    onboardingStepModel: "モデル準備",
    onboardingStepReady: "準備完了",
    onboardingEnvWelcome: "Nyxへようこそ",
    onboardingEnvCheckDisk: "ディスク容量",
    onboardingEnvCheckChip: "チップ",
    onboardingDetecting: "確認中…",
    onboardingDiskAvailable: "空き {free}（必要 {need}）",
    onboardingDiskInsufficient: "空きは {free} のみ、{need} 必要",
    onboardingDiskCheckFail: "確認失敗：{err}",
    onboardingChipUnknown: "不明",
    onboardingChipFormat: "{chip}（{arch}）",
    onboardingNext: "次へ",
    onboardingBack: "戻る",
    onboardingModelTitle: "モデル準備",
    onboardingModelLede: "MiniCPM5 0.9B をインストール",
    onboardingDownloadCardTitle: "オンラインダウンロード",
    onboardingDownloadCardDesc: "デフォルトは GGUF Q8_0。ネットワーク状況に応じてソースが自動選択されます。",
    onboardingDownloadProgressInit: "準備中...",
    onboardingDownloadStart: "ダウンロード開始",
    onboardingDownloadRetry: "ダウンロードを再試行",
    onboardingDownloading: "ダウンロード中...",
    onboardingDownloadDone: "完了",
    onboardingDownloadSwitchToLocal: "ローカルに切替…",
    onboardingDownloadSwitchToDownload: "ダウンロードに切替",
    onboardingDownloadErrorHint: "ダウンロード失敗：{msg}。再試行するか、ローカル GGUF ファイルを選んでください。",
    onboardingLocalCardTitle: "ローカルモデルを読み込み",
    onboardingLocalCardDesc: "GGUF を入手済みなら、モデルファイルをそのまま取り込めます。",
    onboardingLocalPickFile: "ファイル選択…",
    onboardingLocalPicked: "選択済み",
    onboardingModelPathHint: "{name}",
    onboardingModelPathHintWithSize: "{name}  ·  {size}",
    onboardingDownloaded: "ダウンロード済み",
    onboardingLoaded: "読み込み済み",
    onboardingWarmupRunning: "モデルを読み込み中...",
    onboardingWarmupReady: "モデル読み込み完了",
    onboardingWarmupRetry: "再試行",
    onboardingWarmupErrorTitle: "モデル読み込み失敗：{msg}",
    onboardingReadyTitle: "準備完了",
    onboardingReadyLede: "ペットがまもなく登場します。日常のショートカット：",
    onboardingHotkeyToggleChat: "チャット吹き出しの切替",
    onboardingHotkeyToggleThinking: "思考モードの切替",
    onboardingHotkeyEscClose: "入力にフォーカスがある時に吹き出しを閉じる",
    onboardingMoreHint: "モデル変更、リソース確認、sidecar の再起動は右クリックメニューの Settings → Nyx から。",
    onboardingFinish: "ペットを登場させる",
    onboardingPickerDialogTitle: "ローカルの MiniCPM モデルを選択 (.gguf ファイル、または .gguf を含むディレクトリ)",
    onboardingPickerDialogMessage: "単一の .gguf ファイル、または .gguf を含むディレクトリを選んでください",
    onboardingPickerInvalidDir: "選択したディレクトリに .gguf がありません：\n{path}",
    onboardingPickerInvalidFile: ".gguf ファイルを選んでください：\n{path}",
    onboardingReasonMps: "Apple Silicon GPU (Metal)",
    onboardingReasonCpu: "CPU 推論",
    onboardingSidecarStartFailed: "sidecar の起動に失敗",
    onboardingSidecarNotReady: "sidecar が未準備",
    chatStarting: "起動中…",
    chatStartingError: "起動失敗",
    chatBootError: "接続エラー",
    chatThinkingDefault: "考え中…",
    chatThinkingShort: "…",
    chatAskPlaceholder: "なんでも聞いてね…",
    chatPttHint: "音声入力を開始または停止",
    chatPttListening: "聞いています…",
    chatPttTranscribing: "文字起こし中…",
    chatPttMicError: "マイクが使えません",
    chatPttError: "音声入力に失敗しました",
    chatHotkeyHint: "⌘⇧M で開閉、⌘⇧T で思考モード",
    chatErrorPrefixGeneric: "エラーが発生しました",
    chatUpdatePillText: "新バージョン",
    chatUpdatePillTitle: "クリックでモデル更新",
    chatUpdatePillUpdating: "更新中…",
    chatUpdatePillTitleUpdating: "モデルを更新中… ペットを閉じないでください。",
    chatStatusWithAdapter: "現在は {model}、{adapter} の LoRA を装着中（人格: {persona}）",
    chatStatusNoAdapter: "現在は {model}、LoRA なし（人格: {persona}）",
    chatUpdateNoConn: "更新元に届かないみたい、しばらくしてからまた聞いて",
    chatUpdateAvailable: "新バージョン {remote} が出てるよ！ローカルは {local}。「更新」って返してくれたら取ってくる。",
    chatUpdateUpToDate: "もう最新だよ（{local}）、何もしなくて OK",
    chatUpdateApplyStart: "モデル更新開始、終わるまでペットを閉じないでね",
    chatUpdateApplyDone: "更新完了、新モデルに切り替えてるよ",
    chatUpdateApplyFail: "更新失敗：{err}",
    chatAdapterListEmpty: "人格の設定がまだありません。",
    chatAdapterListIntro: "利用可能な人格：",
    chatAdapterListItem: "• {name}",
    chatAdapterOff: "脱がせたよ。素のモデルに戻ったよ",
    chatAdapterAlreadyOff: "もともと LoRA は付けてなかったよ",
    chatAdapterSwitched: "{name} に切り替えたよ",
    chatAdapterNotFound: "「{keyword}」って人格は見つからなかったよ",
    chatAdapterSwitching: "{name} に切替中…",
    chatAdapterUnloading: "現在の人格を解除中…",
    chatSidecarMissingBin: "sidecar バイナリが見つかりません。パッケージビルドには sidecar-bin/ が同梱されているはずです。開発モードでは cd minicpm-sidecar && uv sync を実行してください。",
    chatSidecarMissingPython: "Python インタプリタが見つかりません。パッケージビルド（推奨）をインストールするか、cd minicpm-sidecar && uv sync を実行してください。",
    chatSidecarPyExited: "Python プロセスが早期終了しました。stderr の末尾：\n{tail}",
    chatSidecarTimeout: "Python サービスの起動待ちがタイムアウト (90s)。",
    chatSidecarUnknownError: "sidecar の不明なエラー",
    chatLogOpenFailed: "ログファイルを開けませんでした：{err}",
    chatThinkingNotSupportedForPersona: "今の {persona} 人格は思考モードに対応していないよ。先に素のモデルに戻してね。",
    chatThinkingOn: "思考モード：オン",
    chatThinkingOff: "思考モード：オフ",
    chatEditModeHint: "好きな場所までドラッグしてね 🐾\n終わったら設定で「保存」を押してね",
    chatEditModeHintShort: "好きな場所までドラッグしてね 🐾",
  };
  const JA_PATTERNS = {
    status: /(今|現在|どの).{0,12}(モデル|人格|アダプタ|lora)/i,
    list: /(見せ|一覧|どんな|何が|ある).{0,12}(人格|アダプタ|lora|スキン)/i,
    off: /(外|解除|脱が|無効|切|オフ).{0,8}(人格|アダプタ|lora|スキン)/i,
    off2: /(素|デフォルト|オリジナル|base).{0,8}(に|戻)/,
    swap: /([\w\u3040-\u30ff\u4e00-\u9fff-]{1,16})\s*(に|へ)\s*(切り替え|変更|着せ|装着|ロード|スイッチ)/,
    hints: /(adapter|lora|人格|スキン|モデル|アップデート|アップグレード|バージョン|切り替え|装着|外|hf|hugging|デフォルト|素|オリジナル|猫娘|ねこ|model)/i,
  };
  const JA_CLASSIFIER =
    "あなたはコマンド分類器です。ユーザーの発話を以下のラベルのいずれかに分類し、ラベルだけを出力してください：\n" +
    "LIST_ADAPTER / SWITCH_TO=名前 / DISABLE_ADAPTER / STATUS / NONE\n\n" +
    "ユーザー: どんな人格があるの → LIST_ADAPTER\n" +
    "ユーザー: lora 一覧 → LIST_ADAPTER\n" +
    "ユーザー: ねこに切り替えて → SWITCH_TO=ねこ\n" +
    "ユーザー: ねこを着せて → SWITCH_TO=ねこ\n" +
    "ユーザー: neko 装着 → SWITCH_TO=neko\n" +
    "ユーザー: 素に戻して → DISABLE_ADAPTER\n" +
    "ユーザー: 人格を外して → DISABLE_ADAPTER\n" +
    "ユーザー: もうねこ使わない → DISABLE_ADAPTER\n" +
    "ユーザー: 今どのモデル使ってる → STATUS\n" +
    "ユーザー: こんにちは → NONE\n" +
    "ユーザー: 今日の天気いいね → NONE\n" +
    "ユーザー: 1+1 は何 → NONE\n" +
    "ユーザー: LoRA って何か説明して → NONE\n" +
    "次の文を分類してください：";
  const JA_NARRATION = {
    eventStopFailureWithSubject: "ご主人が AI と {subject} の作業中にエラーが出たよ",
    eventStopFailureNoSubject: "ご主人の AI がエラーを出したよ",
    eventNotificationWithSubject: "ご主人が {subject} の確認ダイアログで止まってる",
    eventNotificationNoSubject: "ご主人が確認ダイアログで止まってる",
    eventStopWithSubject: "ご主人が AI と {subject} の会話をちょうど終えた",
    eventStopNoSubject: "ご主人の会話がちょうど終わったよ",
    eventLastSaid: "。AI が最後に言ったこと：{summary}",
    subjectQuoted: "「{title}」",
    subjectFromCwd: "{cwd} プロジェクト",
    systemPrompt:
      "あなたはご主人のパソコンの上の小さなデスクペットです。ご主人は AI アシスタントとチャット / コーディング中で、あなたは全部を見られず、イベント説明と AI が最後に言った一言だけ知っています。\n" +
      "あなたの仕事：その一言を一文に圧縮し、ご主人に「AI が今何を言ったか／したか」を伝えること。" +
      "あなたは傍観者で AI 本人ではありません。AI の代わりに続きを話さないでください。\n\n" +
      "ハードルール：\n" +
      "- 一文、自然な短さ（日本語で 12~28 文字程度）\n" +
      "- AI の一言の具体的な中身を必ず反映（料理名、バグ、足りない環境変数 など）\n" +
      "- ご主人へ AI のことを伝える視点。AI 一人称は禁止（「お手伝いします」「私が…」など禁止）\n" +
      "- アドバイス／質問／論評は禁止\n" +
      "- AI アシスタントの製品名は出さない\n" +
      "- その一文だけを出力。前置き／引用符／markdown は禁止\n\n" +
      "例：\n\n" +
      "イベント：ご主人が AI と「夕食何にする」の会話をちょうど終えた。AI が最後に言ったこと：火鍋、ラーメン、焼肉、四川炒め物がおすすめだよ。\n" +
      "返答：AI が火鍋、ラーメン、焼肉、四川炒め物を提案したよ\n\n" +
      "イベント：ご主人が AI と「夕食何にする」の会話をちょうど終えた。AI が最後に言ったこと：火鍋いい選択！\n" +
      "返答：AI も火鍋がいい選択って言ってたよ\n\n",
  };
  // ── Language data ──
  // Attached below so that each language is one self-contained block.
  attachData(api);

  function attachData(api) {
    // ── EN ──
    api._attach(api.STRINGS, "en", EN_STRINGS);
    api._attach(api.COMMAND_PATTERNS, "en", EN_PATTERNS);
    api._attach(api.CLASSIFIER_PROMPTS, "en", { prompt: EN_CLASSIFIER });
    api._attach(api.NARRATION, "en", EN_NARRATION);
    // ── ZH ──
    api._attach(api.STRINGS, "ko", KO_STRINGS);
    api._attach(api.COMMAND_PATTERNS, "ko", KO_PATTERNS);
    api._attach(api.CLASSIFIER_PROMPTS, "ko", { prompt: KO_CLASSIFIER });
    api._attach(api.NARRATION, "ko", KO_NARRATION);
    // ── JA ──
    api._attach(api.STRINGS, "ja", JA_STRINGS);
    api._attach(api.COMMAND_PATTERNS, "ja", JA_PATTERNS);
    api._attach(api.CLASSIFIER_PROMPTS, "ja", { prompt: JA_CLASSIFIER });
    api._attach(api.NARRATION, "ja", JA_NARRATION);
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
