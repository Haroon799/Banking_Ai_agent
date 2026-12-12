/* AuraTrust Bank Multilingual AI Voice Agent Frontend */

const LANG_META = {
  en: { label: "English (en-IN)", locale: "en-IN" },
  ta: { label: "Tamil — தமிழ் (ta-IN)", locale: "ta-IN" },
  hi: { label: "Hindi — हिन्दी (hi-IN)", locale: "hi-IN" },
};

let activeCall = null;
let recognition = null;
let isListening = false;
let isSpeaking = false;
let silenceSeconds = 0;
let silenceInterval = null;
let mediaRecorder = null;
let recordedChunks = [];
let callSeconds = 0;
let callTimerInterval = null;

function showToast(msg) {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function startCallTimer() {
  stopCallTimer();
  callSeconds = 0;
  updateCallTimerLabel();
  callTimerInterval = setInterval(() => { callSeconds += 1; updateCallTimerLabel(); }, 1000);
}
function stopCallTimer() {
  if (callTimerInterval) clearInterval(callTimerInterval);
  callTimerInterval = null;
}
function updateCallTimerLabel() {
  const el = document.getElementById("call-timer-label");
  if (!el) return;
  el.textContent = `${String(Math.floor(callSeconds / 60)).padStart(2, "0")}:${String(callSeconds % 60).padStart(2, "0")}`;
}

// Tab navigation
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    switchTab(btn.dataset.tab);
    document.querySelector(".app-frame")?.classList.remove("nav-expanded");
  });
});

document.getElementById("btn-mobile-nav")?.addEventListener("click", () => {
  document.querySelector(".app-frame")?.classList.toggle("nav-expanded");
});

document.querySelector(".canvas")?.addEventListener("click", () => {
  document.querySelector(".app-frame")?.classList.remove("nav-expanded");
});

function switchTab(tabName) {
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tabName}`));
  if (tabName === "dashboard") loadDashboard();
  if (tabName === "calls") loadCallsTable();
  if (tabName === "scenarios") loadScenarios();
  if (tabName === "rules") loadRulesEditor();
}

let isStaticMode = window.location.hostname.endsWith("github.io") || window.location.protocol === "file:";

async function api(url, opts = {}) {
  if (isStaticMode && window.StaticVoiceEngine) {
    return window.StaticVoiceEngine.request(url, opts);
  }
  try {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  } catch (err) {
    if (window.StaticVoiceEngine && (err instanceof TypeError || url === "/api/health")) {
      isStaticMode = true;
      return window.StaticVoiceEngine.request(url, opts);
    }
    throw err;
  }
}

// Health check & deep link check (/call/CALL-XXXX or ?call=CALL-XXXX)
window.addEventListener("DOMContentLoaded", async () => {
  initWaveform();
  try {
    const health = await api("/api/health");
    if (health?.mode === "github-pages-static" || isStaticMode) {
      document.getElementById("server-health-pill").textContent = "● Live Browser Mode";
    }
  } catch {
    document.getElementById("server-health-pill").textContent = "● Browser Demo Mode";
    isStaticMode = true;
  }
  const pathMatch = window.location.pathname.match(/\/(?:call|report)\/(CALL-[A-Za-z0-9]+)$/);
  const queryCall = new URLSearchParams(window.location.search).get("call");
  const targetCallId = pathMatch?.[1] || queryCall;
  if (targetCallId) {
    switchTab("calls");
    await inspectCall(targetCallId);
  }
  initHeatmapToggle();
  loadDashboard();
  renderDynamicSuggestions();
  loadScenarios();
});

function initWaveform() {
  const strip = document.getElementById("voice-waveform");
  if (!strip) return;
  strip.innerHTML = "";
  for (let i = 0; i < 24; i += 1) {
    const bar = document.createElement("span");
    bar.className = "wave-bar";
    bar.style.animationDelay = `${(i % 7) * 0.08}s`;
    strip.appendChild(bar);
  }
}

function setWaveformState(mode) {
  const strip = document.getElementById("voice-waveform");
  const ring = document.getElementById("agent-avatar-ring");
  if (strip) {
    strip.classList.remove("speaking", "listening");
    if (mode === "speaking" || mode === "listening") strip.classList.add(mode);
  }
  if (ring) {
    ring.classList.remove("speaking", "listening");
    if (mode === "speaking" || mode === "listening") ring.classList.add(mode);
  }
}

// ---------------- VOICE CALL SIMULATOR ----------------
const btnStart = document.getElementById("btn-start-call");
const btnEnd = document.getElementById("btn-end-call");
const btnCopyLink = document.getElementById("btn-copy-link");
const btnMic = document.getElementById("btn-mic-toggle");
const btnInterrupt = document.getElementById("btn-interrupt");
const btnSilence = document.getElementById("btn-silence");
const btnAutoDemo = document.getElementById("btn-auto-demo");
const btnComposerMic = document.getElementById("btn-composer-mic");
const btnMiniLang = document.getElementById("btn-mini-lang");
const btnMiniEnd = document.getElementById("btn-mini-end");
const turnInput = document.getElementById("turn-input");
const btnSendTurn = document.getElementById("btn-send-turn");

btnStart.addEventListener("click", startCall);
btnEnd.addEventListener("click", () => endCurrentCall("completed"));
btnSilence.addEventListener("click", triggerSilenceEvent);
btnInterrupt.addEventListener("click", handleBargeInButton);
btnMic.addEventListener("click", toggleMic);
btnComposerMic.addEventListener("click", toggleMic);
btnMiniLang.addEventListener("click", () => {
  if (!activeCall || activeCall.status !== "active") return;
  const nextMap = {
    en: "Can we please speak in Tamil?",
    ta: "कृपया अब हिन्दी में बात करें।",
    hi: "Please switch to English now.",
  };
  sendCustomerTurn(nextMap[activeCall.active_language] || nextMap.en, isSpeaking);
});
btnMiniEnd.addEventListener("click", () => endCurrentCall("completed"));
btnAutoDemo.addEventListener("click", runAutoDemoWalkthrough);
btnCopyLink.addEventListener("click", () => {
  if (!activeCall) return;
  const base = window.location.href.split("?")[0];
  const link = isStaticMode ? `${base}?call=${activeCall.id}` : `${window.location.origin}/call/${activeCall.id}`;
  navigator.clipboard?.writeText(link);
  showToast(`✓ Shareable call link copied (${activeCall.id})`);
});

document.getElementById("turn-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const txt = turnInput.value.trim();
  if (!txt || !activeCall) return;
  turnInput.value = "";
  const interrupted = isSpeaking;
  if (interrupted) stopTTS();
  await sendCustomerTurn(txt, interrupted);
});

turnInput.addEventListener("input", () => renderDynamicSuggestions());

document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", async () => {
    if (!activeCall || activeCall.status !== "active") {
      showToast("Start a voice call first to trigger QA prompts.");
      return;
    }
    const interrupted = isSpeaking;
    if (interrupted) stopTTS();
    await sendCustomerTurn(chip.dataset.text, interrupted);
  });
});

async function startCall() {
  const direction = document.getElementById("sim-direction").value;
  const language = document.getElementById("sim-language").value;
  const customer_phone = document.getElementById("sim-phone").value.trim() || "+91-9840112233";
  const recording_permitted = document.getElementById("sim-consent").checked;

  activeCall = await api("/api/calls/start", {
    method: "POST",
    body: JSON.stringify({ direction, customer_phone, language, recording_permitted }),
  });

  setCallControlsEnabled(true);
  renderActiveCall();
  startCallTimer();
  resetSilenceTimer();
  startSilenceWatcher();
  showToast(`✓ ${direction === "inbound" ? "Inbound" : "Outbound"} banking call started`);

  if (recording_permitted) {
    startOptionalAudioRecording();
  }

  const lastTurn = activeCall.turns[activeCall.turns.length - 1];
  if (lastTurn && lastTurn.speaker === "agent") {
    speakText(lastTurn.text, lastTurn.language);
  }
}

async function sendCustomerTurn(text, interrupted = false) {
  if (!activeCall || activeCall.status !== "active") return;
  resetSilenceTimer();
  activeCall = await api(`/api/calls/${activeCall.id}/turn`, {
    method: "POST",
    body: JSON.stringify({ text, interrupted }),
  });
  renderActiveCall();

  const lastTurn = activeCall.turns[activeCall.turns.length - 1];
  if (lastTurn && lastTurn.speaker === "agent") {
    speakText(lastTurn.text, lastTurn.language);
  }
  if (activeCall.status !== "active") {
    finalizeLocalCallUI();
  }
}

async function triggerSilenceEvent() {
  if (!activeCall || activeCall.status !== "active") return;
  resetSilenceTimer();
  activeCall = await api(`/api/calls/${activeCall.id}/silence`, {
    method: "POST",
    body: JSON.stringify({ silence_seconds: 8 }),
  });
  renderActiveCall();
  const lastTurn = activeCall.turns[activeCall.turns.length - 1];
  if (lastTurn && lastTurn.speaker === "agent") {
    speakText(lastTurn.text, lastTurn.language);
  }
  if (activeCall.status !== "active") {
    finalizeLocalCallUI();
  }
}

async function endCurrentCall(status = "completed") {
  if (!activeCall) return;
  stopTTS();
  stopMic();
  stopSilenceWatcher();
  if (activeCall.status === "active") {
    activeCall = await api(`/api/calls/${activeCall.id}/end`, {
      method: "POST",
      body: JSON.stringify({ status }),
    });
  }
  await stopAndUploadAudio(activeCall.id);
  renderActiveCall();
  finalizeLocalCallUI();
}

function finalizeLocalCallUI() {
  stopSilenceWatcher();
  stopCallTimer();
  stopMic();
  setCallControlsEnabled(false);
  btnCopyLink.disabled = false;
}

function setCallControlsEnabled(enabled) {
  btnStart.classList.toggle("hidden", enabled);
  btnEnd.classList.toggle("hidden", !enabled);
  btnEnd.disabled = !enabled;
  btnMic.disabled = !enabled;
  btnComposerMic.disabled = !enabled;
  btnMiniLang.disabled = !enabled;
  btnMiniEnd.disabled = !enabled;
  btnInterrupt.disabled = !enabled;
  btnSilence.disabled = !enabled;
  turnInput.disabled = !enabled;
  btnSendTurn.disabled = !enabled;
  btnCopyLink.disabled = !activeCall;
  renderDynamicSuggestions();
}

function renderActiveCall() {
  if (!activeCall) return;
  document.getElementById("active-call-id").textContent = `${activeCall.id} (${activeCall.direction.toUpperCase()})`;
  const badge = document.getElementById("call-status-badge");
  badge.textContent = activeCall.status.toUpperCase();
  badge.className = `badge ${activeCall.status === "failed" ? "badge-fail" : activeCall.status === "completed" ? "badge-hot" : "badge-info"}`;

  const langInfo = LANG_META[activeCall.active_language] || LANG_META.en;
  document.getElementById("active-lang-label").textContent = langInfo.label;

  const log = document.getElementById("live-transcript");
  log.innerHTML = "";
  activeCall.turns.forEach((t) => {
    const div = document.createElement("div");
    div.className = `msg msg-${t.speaker}`;
    const flags = [];
    flags.push(t.speaker.toUpperCase());
    flags.push(`[${t.language.toUpperCase()}]`);
    if (t.event_type && t.event_type !== "normal") flags.push(t.event_type);
    if (t.interrupted) flags.push("BARGE-IN");
    div.innerHTML = `<div class="msg-meta"><span>${flags.join(" • ")}</span></div><div>${escapeHtml(t.text)}</div>`;
    log.appendChild(div);
  });
  log.scrollTop = log.scrollHeight;

  const lead = activeCall.lead || {};
  document.getElementById("slot-name").textContent = lead.customer_name || "—";
  document.getElementById("slot-req").textContent = lead.requirement_label || "—";
  document.getElementById("slot-budget").textContent = lead.budget_raw || "—";
  document.getElementById("slot-interest").textContent = lead.interest_level || "—";
  document.getElementById("slot-callback").textContent = lead.preferred_callback_time || "—";
  const moodMap = { receptive: "Warm & Receptive", curious: "Exploring Options", hesitant: "Clarifying / Gentle Care", declining: "Declining", neutral: "Neutral" };
  document.getElementById("slot-sentiment").textContent = moodMap[activeCall.sentiment] || "Receptive";
  document.getElementById("slot-langs").textContent = (activeCall.languages_used || []).join(" → ");
  document.getElementById("slot-interruptions").textContent = String(activeCall.interruption_count || 0);
  document.getElementById("slot-next-action").textContent = activeCall.next_action || "—";

  const offerCard = document.getElementById("banking-offer-card");
  const est = activeCall.banking_estimate;
  if (est) {
    offerCard.classList.remove("hidden");
    document.getElementById("offer-product").textContent = `${est.product_label} (${est.amount_formatted})`;
    document.getElementById("offer-tier").textContent = est.tier;
    document.getElementById("offer-headline-label").textContent = est.headline_label;
    document.getElementById("offer-headline-val").textContent = est.headline_value;
    document.getElementById("offer-rate").textContent = est.indicative_rate;
    document.getElementById("offer-tenure").textContent = est.tenure_label;
  } else {
    offerCard.classList.add("hidden");
  }

  const score = activeCall.qualification_score || 0;
  document.getElementById("live-score-val").textContent = `${score} / 100`;
  document.getElementById("live-score-bar").style.width = `${score}%`;

  const qBadge = document.getElementById("live-qual-badge");
  qBadge.textContent = activeCall.qualification_status || "Pending";
  qBadge.className = "badge " + (score >= 75 ? "badge-hot" : score >= 45 ? "badge-warm" : activeCall.status === "failed" ? "badge-fail" : "badge-info");

  const revList = document.getElementById("live-revisions");
  const revs = lead.revisions || [];
  revList.innerHTML = revs.length
    ? revs.map((r) => `<li><strong>${escapeHtml(r.field)}</strong>: ${escapeHtml(String(r.old || "none"))} → ${escapeHtml(String(r.new))} (${escapeHtml(r.reason)})</li>`).join("")
    : `<li class="muted">No mid-call revisions yet.</li>`;
  renderDynamicSuggestions();
}

function getStageSuggestions() {
  if (!activeCall) {
    return {
      stage: "✨ Ready to start banking call",
      items: [
        { label: "Start an inbound loan consultation in English", action: () => { document.getElementById("sim-direction").value = "inbound"; document.getElementById("sim-language").value = "en"; startCall(); } },
        { label: "Start an outbound banking call in Tamil (தமிழ்)", action: () => { document.getElementById("sim-direction").value = "outbound"; document.getElementById("sim-language").value = "ta"; startCall(); } },
        { label: "Start a Hindi (हिन्दी) consultation", action: () => { document.getElementById("sim-direction").value = "inbound"; document.getElementById("sim-language").value = "hi"; startCall(); } },
      ],
    };
  }
  if (activeCall.status !== "active") {
    return {
      stage: `✨ Call ${activeCall.status} (${activeCall.qualification_status})`,
      items: [
        { label: "Start a follow-up call (test returning customer memory)", action: () => startCall() },
        { label: "Open Call Logs & inspect this transcript", action: () => { switchTab("calls"); inspectCall(activeCall.id); } },
      ],
    };
  }

  const lang = activeCall.active_language || "en";
  const lead = activeCall.lead || {};
  const pending = activeCall.pending_clarification;

  if (pending?.type === "budget") {
    return {
      stage: "✨ Stage: Clarifying Amount Contradiction",
      items: [
        { label: "Sorry for the confusion, please record ₹45 Lakhs", text: "Sorry for the confusion, please record 45 Lakhs." },
        { label: "Keep ₹60 Lakhs and call me tomorrow at 11 AM", text: "Keep 60 Lakhs and call me tomorrow at 11 AM." },
      ],
    };
  }
  if (pending?.type === "interest") {
    return {
      stage: "✨ Stage: Confirming Callback / Opt-Out",
      items: [
        { label: "Yes, please schedule the callback for Friday evening", text: "Yes, please schedule the callback for Friday evening." },
        { label: "No thanks, please close the request politely", text: "No thanks, please close it." },
      ],
    };
  }
  if (!lead.customer_name) {
    const byLang = {
      en: [
        { label: "My name is Karthik, I need a Home Loan of ₹45 Lakhs", text: "My name is Karthik, I need a Home Loan of 45 Lakhs." },
        { label: "Can we speak in Tamil? (தமிழில் பேசலாம்)", text: "Can we speak in Tamil?" },
      ],
      ta: [
        { label: "என் பெயர் பிரியா, எனக்கு 30 லட்சம் வீட்டுக் கடன் வேண்டும்", text: "என் பெயர் பிரியா, எனக்கு 30 லட்சம் வீட்டுக் கடன் வேண்டும்." },
        { label: "Please switch to English", text: "Please switch to English." },
      ],
      hi: [
        { label: "मेरा नाम राजेश है, मुझे 25 लाख का बिज़नेस लोन चाहिए", text: "मेरा नाम राजेश है, मुझे 25 लाख का बिज़नेस लोन चाहिए।" },
        { label: "Please switch to English", text: "Please switch to English." },
      ],
    };
    return { stage: "✨ Stage 1/4: Greeting & Customer Name", items: byLang[lang] || byLang.en };
  }
  if (!lead.requirement) {
    const byLang = {
      en: [
        { label: "I need a Home Loan of ₹45 Lakhs", text: "I need a Home Loan of 45 Lakhs." },
        { label: "Looking for a Personal Loan of ₹6 Lakhs", text: "I need a Personal Loan of 6 Lakhs." },
        { label: "Tell me about Fixed Deposit interest rates", text: "I want a Fixed Deposit of 12 Lakhs, what are the interest rates?" },
      ],
      ta: [
        { label: "எனக்கு 30 லட்சம் வீட்டுக் கடன் வேண்டும்", text: "எனக்கு 30 லட்சம் வீட்டுக் கடன் வேண்டும்." },
        { label: "12 லட்சம் கார் கடன் விவரம் சொல்லுங்கள்", text: "எனக்கு 12 லட்சம் கார் கடன் வேண்டும்." },
      ],
      hi: [
        { label: "मुझे 25 लाख का बिज़नेस लोन चाहिए", text: "मुझे 25 लाख का बिज़नेस लोन चाहिए।" },
        { label: "होम लोन के ब्याज दर क्या हैं?", text: "मुझे 40 लाख का होम लोन चाहिए, ब्याज दर क्या है?" },
      ],
    };
    return { stage: "✨ Stage 2/4: Banking Product Discovery", items: byLang[lang] || byLang.en };
  }
  if (!lead.budget_raw) {
    return {
      stage: "✨ Stage 3/4: Target Amount & EMI Preview",
      items: [
        { label: "My target amount is ₹45 Lakhs", text: "My target amount is 45 Lakhs." },
        { label: "What is your current interest rate?", text: "What is your current interest rate?" },
      ],
    };
  }
  if (!lead.preferred_callback_time) {
    const byLang = {
      en: [
        { label: "I am very interested—call me tomorrow at 11 AM", text: "I am very interested. Please call me tomorrow at 11 AM." },
        { label: "Actually I changed my mind, I want a Car Loan of ₹14 Lakhs instead", text: "Actually I changed my mind, I want a Car Loan of 14 Lakhs instead." },
      ],
      ta: [
        { label: "நிச்சயமாக விண்ணப்பிக்க விரும்புகிறேன், நாளை காலை 10 மணிக்கு அழைக்கவும்", text: "நிச்சயமாக விண்ணப்பிக்க விரும்புகிறேன். நாளை காலை 10 மணிக்கு அழைக்கவும்." },
        { label: "இல்லை, எனக்கு 14 லட்சம் கார் கடன் வேண்டும்", text: "இல்லை, எனக்கு 14 லட்சம் கார் கடன் வேண்டும்." },
      ],
      hi: [
        { label: "हाँ बिल्कुल, कल शाम 5 बजे कॉलबैक करें", text: "हाँ बिल्कुल, बहुत रुचि है। कल शाम 5 बजे कॉलबैक करें।" },
        { label: "आज क्रिकेट स्कोर क्या है? (Test off-topic)", text: "By the way, what is the cricket score today?" },
      ],
    };
    return { stage: "✨ Stage 4/4: Callback Slot & Qualification", items: byLang[lang] || byLang.en };
  }
  return {
    stage: "✨ Stage: Qualified Wrap-Up Ready",
    items: [
      { label: "Confirm my callback slot and end the call", action: () => endCurrentCall("completed") },
      { label: "Actually switch my request to a Car Loan (₹14 Lakhs)", text: "Actually I changed my mind, I want a Car Loan of 14 Lakhs instead." },
      { label: "What is the cricket score today? (Test off-topic steering)", text: "By the way, what is the cricket score today?" },
    ],
  };
}

const QUESTION_BANK = [
  { label: "What are your current interest rates?", text: "What is your current interest rate?" },
  { label: "What documents and eligibility are needed?", text: "What documents and eligibility are needed?" },
  { label: "What will my monthly EMI and tenure be?", text: "What will my monthly EMI and tenure be?" },
  { label: "Can we switch to Tamil (தமிழ்) mid-call?", text: "Can we please speak in Tamil?" },
  { label: "Can we switch to Hindi (हिन्दी) mid-call?", text: "कृपया हिन्दी में बात करें।" },
  { label: "Actually switch my request to a Car Loan (₹14 Lakhs)", text: "Actually I changed my mind, I want a Car Loan of 14 Lakhs instead." },
  { label: "What is the cricket score today? (Test off-topic steering)", text: "By the way, what is the cricket score today?" },
];

function renderDynamicSuggestions() {
  const tray = document.getElementById("suggestions-tray");
  const stageLabel = document.getElementById("composer-stage-label");
  if (!tray || !stageLabel) return;
  const { stage, items } = getStageSuggestions();
  stageLabel.textContent = stage;
  tray.innerHTML = "";

  const typed = (turnInput?.value || "").trim().toLowerCase();
  let displayItems = items;
  let headingText = activeCall ? "Suggested questions & replies:" : "Suggested ways to begin:";

  if (typed && activeCall && activeCall.status === "active") {
    const matches = QUESTION_BANK.filter((q) => q.label.toLowerCase().includes(typed) || q.text.toLowerCase().includes(typed));
    if (matches.length) {
      displayItems = matches.slice(0, 3);
      headingText = `Suggested questions matching "${typed}":`;
    }
  } else if (activeCall && activeCall.status === "active" && displayItems.length < 3) {
    const extra = QUESTION_BANK.find((q) => !displayItems.some((d) => d.text === q.text));
    if (extra) displayItems = [...displayItems, extra];
  }

  const head = document.createElement("div");
  head.className = "suggestions-heading";
  head.textContent = headingText;
  tray.appendChild(head);

  displayItems.forEach((item) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "suggestion-row";
    btn.innerHTML = `<span class="suggestion-arrow">↳</span><span>${escapeHtml(item.label)}</span>`;
    btn.addEventListener("click", () => {
      turnInput.value = "";
      if (item.action) { item.action(); return; }
      const interrupted = isSpeaking;
      if (interrupted) stopTTS();
      sendCustomerTurn(item.text, interrupted);
    });
    tray.appendChild(btn);
  });
}

// ---------------- BROWSER TTS + STT + BARGE-IN ----------------
function speakText(text, lang) {
  if (!document.getElementById("auto-tts").checked || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  const locale = (LANG_META[lang] || LANG_META.en).locale;
  utter.lang = locale;
  utter.rate = 0.96;
  const voices = window.speechSynthesis.getVoices();
  const match = voices.find((v) => v.lang.toLowerCase().startsWith(lang)) || voices.find((v) => v.lang.includes("IN"));
  if (match) utter.voice = match;
  utter.onstart = () => { isSpeaking = true; setWaveformState("speaking"); };
  utter.onend = () => { isSpeaking = false; setWaveformState("idle"); resetSilenceTimer(); };
  utter.onerror = () => { isSpeaking = false; setWaveformState("idle"); };
  window.speechSynthesis.speak(utter);
}

function stopTTS() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  isSpeaking = false;
  setWaveformState("idle");
}

function handleBargeInButton() {
  stopTTS();
  if (!isListening) toggleMic(true);
}

function toggleMic(forceInterrupt = false) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    showToast("Microphone speech recognition works in Chrome or Microsoft Edge.");
    return;
  }
  if (isListening) {
    stopMic();
    return;
  }
  const interrupted = isSpeaking || forceInterrupt === true;
  if (isSpeaking) stopTTS();

  recognition = new SpeechRec();
  recognition.lang = (LANG_META[activeCall?.active_language || "en"] || LANG_META.en).locale;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  isListening = true;
  setWaveformState("listening");
  btnMic.textContent = "🛑 Stop";

  recognition.onresult = async (event) => {
    const transcript = event.results[0][0].transcript;
    isListening = false;
    setWaveformState("idle");
    btnMic.textContent = "🎙️ Speak";
    if (transcript) await sendCustomerTurn(transcript, interrupted);
  };
  recognition.onerror = () => {
    isListening = false;
    setWaveformState("idle");
    btnMic.textContent = "🎙️ Speak";
  };
  recognition.onend = () => {
    isListening = false;
    setWaveformState("idle");
    btnMic.textContent = "🎙️ Speak";
  };
  recognition.start();
}

function stopMic() {
  if (recognition) {
    try { recognition.stop(); } catch {}
  }
  isListening = false;
  setWaveformState("idle");
  btnMic.textContent = "🎙️ Speak";
}

async function runAutoDemoWalkthrough() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  btnAutoDemo.disabled = true;
  btnAutoDemo.textContent = "⏳ Running Demo...";
  try {
    // Act 1: Successful Multilingual Call (English -> Tamil + Requirement Change)
    switchTab("simulator");
    document.getElementById("sim-direction").value = "inbound";
    document.getElementById("sim-language").value = "en";
    document.getElementById("sim-phone").value = "+91-9840998877";
    await startCall();
    await sleep(1600);
    await sendCustomerTurn("Hello, my name is Karthik. I need a Personal Loan of 6 Lakhs.", false);
    await sleep(1800);
    await sendCustomerTurn("தமிழில் பேசலாம். Actually I changed my mind, எனக்கு 45 லட்சம் வீட்டுக் கடன் வேண்டும்.", true);
    await sleep(1800);
    await sendCustomerTurn("நிச்சயமாக, நாளை காலை 11 மணிக்கு அழைக்கவும்.", false);
    await sleep(1500);
    await endCurrentCall("completed");
    await sleep(1400);

    // Act 2: Failed Outbound Hindi Call (Silence Timeout)
    document.getElementById("sim-direction").value = "outbound";
    document.getElementById("sim-language").value = "hi";
    document.getElementById("sim-phone").value = "+91-9811002233";
    await startCall();
    await sleep(1400);
    await triggerSilenceEvent();
    await sleep(1400);
    await triggerSilenceEvent();
    await sleep(1400);
    await triggerSilenceEvent();
    await sleep(1500);

    // Act 3: Show Call Logs & Inspect Failed Call
    switchTab("calls");
    await loadCallsTable();
    if (activeCall?.id) await inspectCall(activeCall.id);
  } finally {
    btnAutoDemo.disabled = false;
    btnAutoDemo.textContent = "▶ AUTO-PLAY DEMO";
  }
}

function startSilenceWatcher() {
  stopSilenceWatcher();
  silenceInterval = setInterval(() => {
    if (!activeCall || activeCall.status !== "active") return;
    if (!document.getElementById("auto-silence").checked || isSpeaking || isListening) return;
    silenceSeconds += 1;
    document.getElementById("silence-timer-label").textContent = `${silenceSeconds}s / 8s`;
    if (silenceSeconds >= 8) {
      silenceSeconds = 0;
      triggerSilenceEvent();
    }
  }, 1000);
}

function resetSilenceTimer() {
  silenceSeconds = 0;
  document.getElementById("silence-timer-label").textContent = "0s / 8s";
}

function stopSilenceWatcher() {
  if (silenceInterval) clearInterval(silenceInterval);
  silenceInterval = null;
}

async function startOptionalAudioRecording() {
  if (!navigator.mediaDevices?.getUserMedia) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(stream);
    mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) recordedChunks.push(e.data); };
    mediaRecorder.start();
  } catch {
    mediaRecorder = null;
  }
}

async function stopAndUploadAudio(callId) {
  if (!mediaRecorder) return;
  await new Promise((resolve) => {
    mediaRecorder.onstop = resolve;
    mediaRecorder.stop();
  });
  mediaRecorder.stream.getTracks().forEach((t) => t.stop());
  if (recordedChunks.length > 0 && !isStaticMode) {
    const blob = new Blob(recordedChunks, { type: "audio/webm" });
    await fetch(`/api/calls/${callId}/audio`, { method: "POST", body: blob });
  }
  mediaRecorder = null;
  recordedChunks = [];
}

// ---------------- ANALYTICS DASHBOARD ----------------
document.getElementById("btn-refresh-dash").addEventListener("click", loadDashboard);
document.getElementById("btn-export-csv").addEventListener("click", () => {
  if (!isStaticMode) {
    window.location.href = "/api/calls/export.csv";
    return;
  }
  downloadTextFile("auratrust_call_analytics.csv", window.StaticVoiceEngine.exportCsv(), "text/csv");
});
document.getElementById("btn-export-json").addEventListener("click", () => {
  if (!isStaticMode) {
    window.location.href = "/api/calls/export.json";
    return;
  }
  downloadTextFile("auratrust_call_analytics.json", window.StaticVoiceEngine.exportJson(), "application/json");
});
function downloadTextFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
document.getElementById("filter-search").addEventListener("input", loadCallsTable);
document.getElementById("filter-status").addEventListener("change", loadCallsTable);
document.getElementById("filter-direction").addEventListener("change", loadCallsTable);
document.getElementById("btn-close-inspector").addEventListener("click", () => {
  document.getElementById("call-inspector").classList.add("hidden");
});

function initHeatmapToggle() {
  document.querySelectorAll("#heatmap-toggle .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#heatmap-toggle .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      renderHeatmap(btn.dataset.range || "monthly");
    });
  });
  renderHeatmap("monthly");
}

function renderHeatmap(range = "monthly") {
  const grid = document.getElementById("execution-heatmap");
  if (!grid) return;
  const seedOffset = range === "hourly" ? 3 : range === "daily" ? 7 : 11;
  const cells = [];
  for (let i = 0; i < 7 * 33; i += 1) {
    const val = ((i * 17 + seedOffset * 13 + (i % 7) * 5) % 10);
    const lvl = val >= 8 ? "heat-l3" : val >= 5 ? "heat-l2" : val >= 2 ? "heat-l1" : "";
    cells.push(`<span class="heat-cell ${lvl}" title="Execution density"></span>`);
  }
  grid.innerHTML = cells.join("");
}

async function loadDashboard() {
  const analytics = await api("/api/analytics");
  const kpis = [
    ["TOTAL CALLS", `+${analytics.inbound_calls} in / ${analytics.outbound_calls} out`, "mint", analytics.total_calls],
    ["QUALIFICATION RATE", analytics.qualification_rate_pct >= 50 ? "High intent" : "Active funnel", "mint", `${analytics.qualification_rate_pct}%`],
    ["AVG. DURATION", "Fast response", "mint", `${analytics.avg_duration_sec} s`],
    ["ACTIVE / FAILED", `${analytics.failed_calls} failed · ${analytics.total_interruptions} barge-in`, analytics.failed_calls ? "neutral" : "mint", `${Math.max(0, analytics.total_calls - analytics.failed_calls)} / ${analytics.total_calls}`],
  ];
  document.getElementById("kpi-grid").innerHTML = kpis
    .map(([label, badge, cls, val]) => `<div class="kpi-card"><div class="kpi-label">${label}</div><span class="kpi-badge ${cls}">${badge}</span><div class="kpi-value">${val}</div></div>`)
    .join("");

  const langTotal = Math.max(1, (analytics.language_breakdown?.en || 0) + (analytics.language_breakdown?.ta || 0) + (analytics.language_breakdown?.hi || 0));
  const langSummary = document.getElementById("lang-summary-meta");
  if (langSummary) langSummary.textContent = `${analytics.language_breakdown?.multilingual_switched || 0} mid-call switches`;

  renderBarChart("chart-lang", {
    "English (en-IN)": analytics.language_breakdown?.en || 0,
    "Tamil — தமிழ் (ta-IN)": analytics.language_breakdown?.ta || 0,
    "Hindi — हिन्दी (hi-IN)": analytics.language_breakdown?.hi || 0,
  }, "#e69214", langTotal);
  renderRankedCategories("chart-prod", analytics.product_breakdown);
  renderBarChart("chart-qual", analytics.qualification_breakdown, "#e69214");
  renderBarChart("chart-fail", analytics.failure_reasons, "#d93838");
  await loadCallsTable();
}

function renderRankedCategories(containerId, dataMap) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const entries = Object.entries(dataMap || {}).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (!entries.length) { el.innerHTML = `<div class="mono-muted">No product calls yet.</div>`; return; }
  const total = Math.max(1, entries.reduce((acc, [, v]) => acc + v, 0));
  const icons = ["🏠", "💼", "🚗", "💰", "💳"];
  el.innerHTML = entries
    .map(([k, v], idx) => {
      const pct = Math.round((v / total) * 100);
      return `<div class="rank-item"><div class="rank-icon">${icons[idx % icons.length]}</div><div class="bar-row"><div class="bar-head"><span>${escapeHtml(k)}</span><strong>${pct}% (${v})</strong></div><div class="bar-bg"><div class="bar-fill" style="width:${pct}%"></div></div></div></div>`;
    })
    .join("");
}

function renderBarChart(containerId, dataMap, color, customTotal = null) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const entries = Object.entries(dataMap || {});
  if (!entries.length) {
    el.innerHTML = `<div class="mono-muted">None recorded</div>`;
    return;
  }
  const maxVal = customTotal || Math.max(1, ...entries.map(([, v]) => v));
  el.innerHTML = entries
    .map(([k, v]) => {
      const pct = Math.round((v / maxVal) * 100);
      return `<div class="bar-row"><div class="bar-head"><span>${escapeHtml(k)}</span><strong>${v}</strong></div><div class="bar-bg"><div class="bar-fill" style="width:${pct}%;background:${color}"></div></div></div>`;
    })
    .join("");
}

async function loadCallsTable() {
  const params = new URLSearchParams();
  const search = document.getElementById("filter-search").value.trim();
  const status = document.getElementById("filter-status").value;
  const direction = document.getElementById("filter-direction").value;
  if (search) params.set("search", search);
  if (status) params.set("status", status);
  if (direction) params.set("direction", direction);

  const { calls } = await api(`/api/calls?${params.toString()}`);
  const tbody = document.getElementById("calls-tbody");
  if (!calls.length) {
    tbody.innerHTML = `<tr><td colspan="10" class="muted">No calls recorded yet. Start a call or run the 18 test scenarios.</td></tr>`;
    return;
  }
  tbody.innerHTML = calls
    .map((c) => {
      const lead = c.lead || {};
      const statusBadge = c.status === "failed" ? "badge-fail" : c.status === "completed" ? "badge-hot" : "badge-info";
      return `<tr>
        <td><strong>${escapeHtml(c.id)}</strong></td>
        <td>${escapeHtml(c.direction)}</td>
        <td>${escapeHtml(lead.customer_name || "Unknown")}<br><span class="muted">${escapeHtml(c.customer_phone)}</span></td>
        <td>${escapeHtml(lead.requirement_label || "—")}<br><span class="muted">${escapeHtml(lead.budget_raw || "—")}</span></td>
        <td>${escapeHtml((c.languages_used || []).join(" → "))}</td>
        <td>${c.duration_sec}s</td>
        <td><span class="badge ${statusBadge}">${escapeHtml(c.status)}</span></td>
        <td>${escapeHtml(c.qualification_status)} (${c.qualification_score})</td>
        <td>${escapeHtml(c.failure_reason || c.next_action)}</td>
        <td><button class="btn-outline-sm" onclick="inspectCall('${c.id}')">View</button></td>
      </tr>`;
    })
    .join("");
}

async function inspectCall(callId) {
  const call = await api(`/api/calls/${callId}`);
  const box = document.getElementById("call-inspector");
  box.classList.remove("hidden");
  document.getElementById("inspector-title").textContent = `${call.id} — ${call.qualification_status}`;
  document.getElementById("btn-inspector-share").onclick = () => {
    const base = window.location.href.split("?")[0];
    const url = isStaticMode ? `${base}?call=${call.id}` : `${window.location.origin}/call/${call.id}`;
    navigator.clipboard?.writeText(url);
    showToast(`✓ Direct link copied (${call.id})`);
  };
  const audioHtml = call.audio_filename
    ? `<p><strong>Permitted Audio Recording:</strong><br><audio controls src="/api/calls/${call.id}/audio"></audio></p>`
    : `<p class="muted">Audio recording: ${call.recording_permitted ? "Permitted (text simulation)" : "Not permitted"}</p>`;
  const turnsHtml = (call.turns || [])
    .map((t) => `<div class="msg msg-${t.speaker}"><div class="msg-meta"><span>${t.speaker.toUpperCase()} • ${t.language.toUpperCase()} • ${t.event_type}${t.interrupted ? " • BARGE-IN" : ""}</span></div><div>${escapeHtml(t.text)}</div></div>`)
    .join("");
  document.getElementById("inspector-body").innerHTML = `
    <p><strong>Summary:</strong> ${escapeHtml(call.summary || "")}</p>
    ${audioHtml}
    <div class="transcript-log" style="max-height:360px">${turnsHtml}</div>
  `;
  box.scrollIntoView({ behavior: "smooth" });
}
window.inspectCall = inspectCall;

// ---------------- 18 SCENARIOS LAB ----------------
document.getElementById("btn-run-all-scenarios").addEventListener("click", async () => {
  const banner = document.getElementById("scenario-summary-banner");
  banner.classList.remove("hidden");
  banner.textContent = "Running all 18 banking conversation scenarios...";
  const res = await api("/api/scenarios/run", { method: "POST", body: JSON.stringify({}) });
  banner.textContent = `Executed ${res.total} scenarios: ${res.passed} PASSED, ${res.failed} FAILED.`;
  renderScenarios(res.results);
});

async function loadScenarios() {
  const { scenarios } = await api("/api/scenarios");
  renderScenarios(scenarios.map((s) => ({ ...s, status: "pending" })));
}

function renderScenarios(items) {
  const grid = document.getElementById("scenarios-grid");
  grid.innerHTML = items
    .map((s) => {
      const badgeCls = s.passed === true ? "badge-pass" : s.passed === false ? "badge-fail" : "badge-info";
      const badgeTxt = s.passed === true ? "PASS" : s.passed === false ? "FAIL" : "READY";
      const inspectBtn = s.call_id ? `<button class="btn-outline-sm" onclick="switchTab('calls'); inspectCall('${s.call_id}')">Inspect Call</button>` : "";
      return `<div class="scenario-card">
        <div class="studio-card-head"><strong>${escapeHtml(s.id)}: ${escapeHtml(s.title)}</strong><span class="status-pill ${badgeCls}">${badgeTxt}</span></div>
        <div class="mono-muted">${escapeHtml(s.description)}</div>
        <div class="btn-row-compact">
          <button class="btn-charcoal" onclick="runSingleScenario('${s.id}')">▶ Run</button>
          ${inspectBtn}
        </div>
        ${s.details ? `<div class="mono-muted">${escapeHtml(s.details)}</div>` : ""}
      </div>`;
    })
    .join("");
}

async function runSingleScenario(id) {
  const res = await api("/api/scenarios/run", { method: "POST", body: JSON.stringify({ scenario_id: id }) });
  const banner = document.getElementById("scenario-summary-banner");
  banner.classList.remove("hidden");
  banner.textContent = `${res.id} (${res.title}): ${res.passed ? "PASSED" : "FAILED"} — ${res.details}`;
  if (res.call_id) {
    switchTab("calls");
    await inspectCall(res.call_id);
  }
}
window.runSingleScenario = runSingleScenario;
window.switchTab = switchTab;

// ---------------- RULES EDITOR ----------------
async function loadRulesEditor() {
  const rules = await api("/api/rules");
  document.getElementById("rules-editor").value = JSON.stringify(rules, null, 2);
}

document.getElementById("btn-save-rules").addEventListener("click", async () => {
  const msg = document.getElementById("rules-save-msg");
  try {
    const parsed = JSON.parse(document.getElementById("rules-editor").value);
    await api("/api/rules", { method: "PUT", body: JSON.stringify(parsed) });
    msg.textContent = "Rules saved and existing calls re-scored successfully.";
  } catch (e) {
    msg.textContent = `Invalid JSON: ${e.message}`;
  }
});

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}
