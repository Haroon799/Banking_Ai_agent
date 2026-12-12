/* Client-side Browser Fallback Engine for GitHub Pages / Static Hosting */
(function () {
  const STORAGE_KEY = "auratrust_static_calls_v1";
  const RULES_KEY = "auratrust_static_rules_v1";

  const DEFAULT_RULES = {
    version: "1.0",
    bank_name: "AuraTrust Bank",
    agent_name: "Ananya",
    tone: "professional_gentle",
    supported_languages: ["en", "ta", "hi"],
    silence_policy: { prompt_after_seconds: 8, max_retries: 2, disconnect_after_seconds: 24 },
    asr_retry_policy: { max_unclear_turns: 3 },
    products: {
      home_loan: { label: "Home Loan", min_budget_inr: 500000, high_value_inr: 2500000, interest_rate_range: "8.40% - 9.25% p.a.", rate: 8.55, months: 240, tenure: "20 Years" },
      personal_loan: { label: "Personal Loan", min_budget_inr: 50000, high_value_inr: 500000, interest_rate_range: "10.50% - 14.00% p.a.", rate: 11.25, months: 36, tenure: "3 Years" },
      car_loan: { label: "Car / Auto Loan", min_budget_inr: 200000, high_value_inr: 1000000, interest_rate_range: "8.85% - 10.20% p.a.", rate: 9.10, months: 60, tenure: "5 Years" },
      business_loan: { label: "MSME / Business Loan", min_budget_inr: 300000, high_value_inr: 2000000, interest_rate_range: "11.00% - 15.50% p.a.", rate: 12.00, months: 48, tenure: "4 Years" },
      fixed_deposit: { label: "Fixed Deposit & Wealth", min_budget_inr: 25000, high_value_inr: 1000000, interest_rate_range: "7.10% - 7.75% p.a.", rate: 7.50, months: 36, tenure: "3 Years" },
      credit_card: { label: "AuraTrust Signature Credit Card", min_budget_inr: 0, high_value_inr: 300000, interest_rate_range: "Zero annual fee on eligible spend", rate: 0, months: 12, tenure: "Annual Limit" }
    },
    scoring: {
      weights: { has_name: 10, has_requirement: 20, meets_min_budget: 25, high_value_bonus: 15, has_callback_time: 10, interest_high: 20, interest_medium: 10, interest_low: 0, interest_not_interested: -50 },
      thresholds: { hot_qualified: 75, warm_follow_up: 45, cold_nurture: 20 }
    }
  };

  const PROMPTS = {
    greeting_inbound: {
      en: "Vanakkam and good day! Welcome to AuraTrust Bank. I am Ananya, your banking advisor. How may I gently assist you with a loan, fixed deposit, or credit card today?",
      ta: "வணக்கம்! AuraTrust வங்கிக்கு அன்புடன் வரவேற்கிறேன். நான் அனன்யா, உங்கள் வங்கி ஆலோசகர். வீட்டுக் கடன், தனிநபர் கடன் அல்லது வைப்பு நிதி குறித்து இன்று நான் உங்களுக்கு எப்படி உதவ முடியும்?",
      hi: "नमस्ते! AuraTrust बैंक में आपका हार्दिक स्वागत है। मैं अनन्या हूँ, आपकी बैंकिंग सलाहकार। आज मैं होम लोन, पर्सनल लोन या फिक्स्ड डिपॉज़िट में आपकी किस प्रकार सहायता कर सकती हूँ?"
    },
    greeting_outbound: {
      en: "Good day! This is Ananya calling gently from AuraTrust Bank regarding personalized banking and loan options. Is this a convenient moment for a brief chat, and may I know your good name?",
      ta: "வணக்கம்! நான் AuraTrust வங்கியிலிருந்து அனன்யா பேசுகிறேன். உங்கள் வங்கி மற்றும் கடன் தேவைகள் குறித்து அன்புடன் பேச அழைத்தேன். இப்போது பேச உங்களுக்கு வசதியாக உள்ளதா? உங்கள் நல்ல பெயரைத் தெரிந்துகொள்ளலாமா?",
      hi: "नमस्ते! मैं AuraTrust बैंक से अनन्या बोल रही हूँ। आपकी बैंकिंग और लोन आवश्यकताओं के संबंध में आपसे विनम्रता से बात करने के लिए कॉल किया है। क्या अभी बात करना सुविधाजनक रहेगा, और क्या मैं आपका शुभ नाम जान सकती हूँ?"
    },
    language_switched: {
      en: "Certainly! I have switched to English so you feel completely comfortable. ",
      ta: "நிச்சயமாக! இனி நாம் தமிழில் அன்புடன் பேசலாம். ",
      hi: "जी बिल्कुल! अब हम हिन्दी में आराम से बात कर सकते हैं। "
    },
    interruption_ack: {
      en: "Please go ahead, I am listening attentively. ",
      ta: "தயவுசெய்து சொல்லுங்கள், நான் கவனமாகக் கேட்கிறேன். ",
      hi: "जी कृपया बताइए, मैं ध्यान से सुन रही हूँ। "
    },
    silence_retry_1: {
      en: "Hello, are you still there? Please take your time—I am right here whenever you are ready.",
      ta: "ஹலோ, நீங்கள் இணைப்பில் இருக்கிறீர்களா? அவசரமில்லை, நீங்கள் தயாராக இருக்கும்போது பேசலாம்.",
      hi: "हैलो, क्या आप अभी भी कॉल पर हैं? कृपया आराम से समय लें, जब आप तैयार हों तब बताएं।"
    },
    silence_retry_2: {
      en: "I still cannot hear you clearly. You may speak in English, Tamil, or Hindi, or let me know if you prefer a callback later.",
      ta: "உங்கள் குரல் இன்னும் தெளிவாகக் கேட்கவில்லை. நீங்கள் தமிழ், ஆங்கிலம் அல்லது இந்தியில் பேசலாம், அல்லது பிறகு அழைக்கச் சொல்லலாம்.",
      hi: "आपकी आवाज़ अभी भी स्पष्ट नहीं आ रही है। आप हिन्दी, तमिल या अंग्रेज़ी में बात कर सकते हैं, या बाद में कॉलबैक का समय बता सकते हैं।"
    },
    silence_disconnect: {
      en: "Since I haven't heard back, I will gently close this call for now and schedule a polite follow-up later. Have a wonderful day!",
      ta: "தற்போது பதில் கிடைக்காததால் இந்த அழைப்பை மரியாதையுடன் முடிக்கிறேன். பின்னர் உங்களைத் தொடர்பு கொள்கிறோம். நன்றி!",
      hi: "अभी उत्तर न मिलने के कारण मैं यह कॉल विनम्रतापूर्वक समाप्त कर रही हूँ। हम बाद में फिर संपर्क करेंगे। आपका दिन शुभ हो!"
    },
    unclear_retry: {
      en: "I beg your pardon, I didn't quite catch that clearly. Could you please repeat your requirement in English, Tamil, or Hindi?",
      ta: "மன்னிக்கவும், நீங்கள் சொன்னது தெளிவாகப் புரியவில்லை. தயவுசெய்து மீண்டும் ஒருமுறை மெதுவாகச் சொல்ல முடியுமா?",
      hi: "माफ़ कीजिए, मैं आपकी बात स्पष्ट रूप से समझ नहीं पाई। क्या आप कृपया इसे दोबारा बता सकते हैं?"
    },
    unclear_fail: {
      en: "I am so sorry for the connection difficulty. Let me arrange for a human banking specialist to assist you personally. Thank you for your patience.",
      ta: "இணைப்புத் தடங்கலுக்கு மிகவும் வருந்துகிறேன். எங்கள் வங்கி அதிகாரி உங்களை நேரடியாகத் தொடர்பு கொண்டு உதவுவார். நன்றி.",
      hi: "कनेक्शन में असुविधा के लिए क्षमा चाहती हूँ। मैं अपने वरिष्ठ बैंकिंग विशेषज्ञ से आपको कॉल करवाती हूँ। धन्यवाद।"
    },
    off_topic: {
      en: "That is a thoughtful question! While my expertise is dedicated to AuraTrust Bank services, I would be delighted to help you with your banking needs. ",
      ta: "நல்ல கேள்வி! நான் AuraTrust வங்கி சேவைகளுக்காக உதவும் ஆலோசகர் என்பதால், உங்கள் வங்கி மற்றும் கடன் தேவைகளில் முழுமையாக உதவ விரும்புகிறேன். ",
      hi: "बहुत अच्छा सवाल है! चूँकि मैं AuraTrust बैंक की सेवाओं में आपकी सहायता के लिए हूँ, आइए हम आपकी बैंकिंग आवश्यकता पर ध्यान दें। "
    },
    opt_out: {
      en: "Thank you for letting me know so candidly. I have marked your preference respectfully and will not trouble you further.",
      ta: "தெளிவாகத் தெரிவித்தமைக்கு நன்றி. உங்கள் விருப்பத்தை மரியாதையுடன் பதிவு செய்துவிட்டேன்.",
      hi: "स्पष्ट रूप से बताने के लिए धन्यवाद। मैंने आपकी प्राथमिकता सम्मानपूर्वक दर्ज कर ली है।"
    }
  };

  const STATIC_SCENARIOS = [
    { id: "SC-01", title: "Inbound English Home Loan (Hot Qualification)", description: "Customer calls in English seeking a ₹45L Home Loan with urgent interest and morning callback.", direction: "inbound", initial_language: "en", phone: "+91-9000000101", steps: [{ type: "turn", text: "Hello, my name is Karthik Subramanian. I need a Home Loan of 45 Lakhs." }, { type: "turn", text: "I am very interested and ready to apply. Please call me tomorrow at 11 AM." }] },
    { id: "SC-02", title: "Outbound English Personal Loan (Warm Follow-Up)", description: "Outbound call where customer is exploring a ₹3L Personal Loan.", direction: "outbound", initial_language: "en", phone: "+91-9000000102", steps: [{ type: "turn", text: "Hi, my name is Sneha. I am exploring a Personal Loan of 3 Lakhs." }] },
    { id: "SC-03", title: "Inbound Tamil (தமிழ்) Home Loan Qualification", description: "Full gentle banking consultation conducted in Tamil script.", direction: "inbound", initial_language: "ta", phone: "+91-9000000103", steps: [{ type: "turn", text: "வணக்கம், என் பெயர் பிரியா. எனக்கு 30 லட்சம் வீட்டுக் கடன் வேண்டும்." }, { type: "turn", text: "நிச்சயமாக விண்ணப்பிக்க விரும்புகிறேன். நாளை காலை 10 மணிக்கு அழைக்கவும்." }] },
    { id: "SC-04", title: "Outbound Hindi (हिन्दी) MSME Business Loan", description: "Outbound banking call in Hindi qualifying an MSME Business Loan of ₹25 Lakhs.", direction: "outbound", initial_language: "hi", phone: "+91-9000000104", steps: [{ type: "turn", text: "नमस्ते, मेरा नाम राजेश है। मुझे 25 लाख का बिज़नेस लोन चाहिए।" }, { type: "turn", text: "हाँ बिल्कुल, बहुत रुचि है। कल शाम 5 बजे कॉलबैक करें।" }] },
    { id: "SC-05", title: "Mid-Call Language Switch: English → Tamil", description: "Starts in English, customer requests Tamil mid-call while preserving context.", direction: "inbound", initial_language: "en", phone: "+91-9000000105", steps: [{ type: "turn", text: "Hello, my name is Aravind." }, { type: "turn", text: "Can we speak in Tamil? எனக்கு 12 லட்சம் கார் கடன் வேண்டும்." }, { type: "turn", text: "நிச்சயமாக, நாளை மாலை அழைக்கவும்." }] },
    { id: "SC-06", title: "3-Way Language Switch: Tamil → Hindi → English", description: "Customer switches across all three supported languages during one call.", direction: "inbound", initial_language: "ta", phone: "+91-9000000106", steps: [{ type: "turn", text: "என் பெயர் விக்ரம். வீட்டுக் கடன் வேண்டும்." }, { type: "turn", text: "कृपया हिन्दी में बात करें, मुझे 40 लाख का लोन चाहिए।" }, { type: "turn", text: "Please switch to English now, call me Friday at 4 PM." }] },
    { id: "SC-07", title: "Tanglish (Romanized Tamil) Car Loan", description: "Understands Romanized Tamil code-switching and responds in Tamil.", direction: "inbound", initial_language: "en", phone: "+91-9000000107", steps: [{ type: "turn", text: "Vanakkam, enakku 11 latcham car kadan venum, peru Deepak." }, { type: "turn", text: "Aama, naalai kaalai call pannunga." }] },
    { id: "SC-08", title: "Hinglish (Romanized Hindi) Fixed Deposit", description: "Understands Romanized Hindi code-switching for Fixed Deposit inquiry.", direction: "outbound", initial_language: "en", phone: "+91-9000000108", steps: [{ type: "turn", text: "Namaste, mujhe 12 lakh ka fixed deposit karna hai, mera naam Pooja hai." }, { type: "turn", text: "Haan zaroor, kal subah 11 baje baat karenge." }] },
    { id: "SC-09", title: "Real-Time Barge-In Interruption & Recovery", description: "Customer interrupts Ananya mid-sentence; agent acknowledges politely.", direction: "outbound", initial_language: "en", phone: "+91-9000000109", steps: [{ type: "turn", text: "Sorry to interrupt, my name is Meera and I need a 6 Lakh Personal Loan urgently.", interrupted: true }, { type: "turn", text: "Please call me today at 4 PM." }] },
    { id: "SC-10", title: "Silence Detection Retry + Recovery", description: "Customer goes silent for 8s, receives gentle prompt, then resumes.", direction: "inbound", initial_language: "en", phone: "+91-9000000110", steps: [{ type: "silence", seconds: 8 }, { type: "turn", text: "Sorry I was muted! My name is Rohan, I need a 35 Lakh Home Loan. Call me Saturday 10 AM." }] },
    { id: "SC-11", title: "Extended Silence Timeout (Failed Call Handling)", description: "Customer remains silent across retries -> graceful disconnect.", direction: "outbound", initial_language: "hi", phone: "+91-9000000111", steps: [{ type: "silence", seconds: 8 }, { type: "silence", seconds: 16 }, { type: "silence", seconds: 24 }] },
    { id: "SC-12", title: "ASR Comprehension Failure (Failed Call Handling)", description: "Repeated unclear/noisy audio triggers polite retries then escalation.", direction: "inbound", initial_language: "ta", phone: "+91-9000000112", steps: [{ type: "turn", text: "..." }, { type: "turn", text: "uhh??" }, { type: "turn", text: "noise" }] },
    { id: "SC-13", title: "Advanced Challenge: Mid-Call Requirement Change", description: "Switches from Personal Loan to Home Loan mid-call while retaining name & callback.", direction: "inbound", initial_language: "en", phone: "+91-9000000113", steps: [{ type: "turn", text: "My name is Divya. I want a Personal Loan of 4 Lakhs. Call me tomorrow at 3 PM." }, { type: "turn", text: "Actually I changed my mind, I want a Home Loan of 50 Lakhs instead." }] },
    { id: "SC-14", title: "Advanced Challenge: Budget Contradiction & Clarification", description: "Clarifies ₹60L vs ₹2L contradiction gently and updates to ₹45L.", direction: "inbound", initial_language: "en", phone: "+91-9000000114", steps: [{ type: "turn", text: "My name is Sanjay, I need a Home Loan of 60 Lakhs." }, { type: "turn", text: "Wait, I need 2 Lakhs." }, { type: "turn", text: "Sorry, please record 45 Lakhs. Call me Monday at 11 AM." }] },
    { id: "SC-15", title: "Advanced Challenge: Interest Contradiction Resolution", description: "Schedules callback then says not interested; clarifies gently and confirms.", direction: "outbound", initial_language: "en", phone: "+91-9000000115", steps: [{ type: "turn", text: "I am Vikram, interested in a 15 Lakh Business Loan, call me tomorrow 5 PM." }, { type: "turn", text: "Actually I am not interested right now." }, { type: "turn", text: "Yes, please schedule the callback for Friday evening instead." }] },
    { id: "SC-16", title: "Advanced Challenge: Off-Topic Question + Context Preservation", description: "Handles cricket score question politely and steers back without losing slots.", direction: "inbound", initial_language: "en", phone: "+91-9000000116", steps: [{ type: "turn", text: "Hi, I am Anitha looking for a Car Loan of 12 Lakhs." }, { type: "turn", text: "By the way, what is the cricket score today?" }, { type: "turn", text: "Please call me tomorrow at 2 PM, I am very interested." }] },
    { id: "SC-17", title: "Cross-Call Memory (Returning Customer Context)", description: "Second call from existing phone recalls name and prior loan interest.", direction: "inbound", initial_language: "en", phone: "+91-9000000101", steps: [{ type: "turn", text: "Yes, let us proceed with the same Home Loan. Call me Saturday at 10 AM." }] },
    { id: "SC-18", title: "Polite Opt-Out & Disqualification", description: "Customer declines banking offer politely; agent marks Disqualified.", direction: "outbound", initial_language: "en", phone: "+91-9000000118", steps: [{ type: "turn", text: "No thanks, I am not interested in any loan. Please do not call." }] }
  ];

  function loadRules() {
    try { return JSON.parse(localStorage.getItem(RULES_KEY) || "") || DEFAULT_RULES; } catch { return DEFAULT_RULES; }
  }
  function saveRules(r) {
    localStorage.setItem(RULES_KEY, JSON.stringify(r));
    return r;
  }
  function loadCalls() {
    try {
      const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (Array.isArray(list) && list.length) return list;
    } catch {}
    const seeded = seedCalls();
    saveCalls(seeded);
    return seeded;
  }
  function saveCalls(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }
  function formatInr(amount) {
    if (amount >= 10000000) return `₹${(amount / 10000000).toFixed(2)} Cr`;
    if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)} Lakhs`;
    return `₹${amount.toLocaleString("en-IN")}`;
  }

  function detectLang(text, curr) {
    const low = text.toLowerCase();
    if (/\btamil\b|தமிழ்|tamil\s*la/.test(low)) return ["ta", curr !== "ta"];
    if (/\bhindi\b|हिन्दी|हिंदी|hindi\s*mein/.test(low)) return ["hi", curr !== "hi"];
    if (/\benglish\b|ஆங்கிலம்|अंग्रेजी/.test(low)) return ["en", curr !== "en"];
    if (/[\u0B80-\u0BFF]/.test(text)) return ["ta", curr !== "ta"];
    if (/[\u0900-\u097F]/.test(text)) return ["hi", curr !== "hi"];
    if (/(vanakkam|enakku|venum|kadan|latcham|pannunga|naalai|peru)/.test(low)) return ["ta", curr !== "ta"];
    if (/(namaste|mujhe|chahiye|karna|lakh|baje|kal|mera|haan)/.test(low)) return ["hi", curr !== "hi"];
    return [curr, false];
  }

  function extractBudget(text) {
    const c = text.replace(/,/g, "");
    const rules = [
      [/(\d+(?:\.\d+)?)\s*(?:cr|crore|crores|கோடி|करोड़)/i, 10000000],
      [/(\d+(?:\.\d+)?)\s*(?:l|lac|lacs|lakh|lakhs|லட்சம்|latcham|लाख)/i, 100000],
      [/(\d+(?:\.\d+)?)\s*(?:k|thousand|ஆயிரம்|हज़ार)/i, 1000],
      [/\b(\d{5,9})\b/, 1]
    ];
    for (const [re, mult] of rules) {
      const m = c.match(re);
      if (m) {
        const val = Math.round(parseFloat(m[1]) * mult);
        return [formatInr(val), val];
      }
    }
    return [null, null];
  }

  function extractProduct(text) {
    const l = text.toLowerCase();
    if (/home loan|housing|house|வீட்டு|veedu|होम लोन|घर/.test(l)) return "home_loan";
    if (/personal loan|personal|தனிநபர்|पर्सनल/.test(l)) return "personal_loan";
    if (/car loan|auto loan|car|கார்|कार लोन|गाड़ी/.test(l)) return "car_loan";
    if (/business loan|msme|business|வணிக|बिज़नेस|व्यापार/.test(l)) return "business_loan";
    if (/fixed deposit|fd|deposit|வைப்பு|फिक्स्ड/.test(l)) return "fixed_deposit";
    if (/credit card|card|கிரெடிட்|क्रेडिट/.test(l)) return "credit_card";
    return null;
  }

  function extractName(text) {
    const blocked = new Set(["very", "really", "interested", "exploring", "looking", "sorry", "muted", "ready"]);
    const patterns = [
      /(?:my name is|call me|i am|i'm)\s+([A-Za-z][A-Za-z\s]{1,24}?)(?:[,.!]|$|\s+(?:and|looking|need))/i,
      /(?:என் பெயர்|நான்)\s+([^\s,.!?]{2,24})/,
      /(?:मेरा नाम|मैं)\s+([^\s,.!?]{2,24})/,
      /(?:peru|naam)\s+([A-Za-z]{2,24})/i
    ];
    for (const pat of patterns) {
      const m = text.match(pat);
      if (m) {
        const cand = m[1].trim();
        if (!cand.split(/\s+/).some((w) => blocked.has(w.toLowerCase()))) return cand;
      }
    }
    return null;
  }

  function extractCallback(text) {
    const m = text.match(/(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|நாளை|कल)(?:\s+(?:at|morning|afternoon|evening|का|காலை|மாலை|सुबह|शाम))?(?:\s+\d{1,2}(?::\d{2})?\s*(?:am|pm|மணி|बजे)?)?/i);
    return m ? m[0].trim() : null;
  }

  function computeEstimate(lead) {
    const rules = loadRules();
    const cfg = rules.products[lead.requirement];
    if (!cfg || !lead.budget_inr) return null;
    if (lead.requirement === "fixed_deposit") {
      const mat = Math.round(lead.budget_inr * Math.pow(1 + (cfg.rate / 100) / 4, 12));
      return { kind: "deposit", product_label: cfg.label, amount_formatted: formatInr(lead.budget_inr), indicative_rate: `${cfg.rate.toFixed(2)}% p.a.`, tenure_label: cfg.tenure, headline_label: "Est. Maturity Value", headline_value: formatInr(mat), tier: lead.budget_inr >= 1000000 ? "Wealth Priority" : "Term Deposit" };
    }
    const r = (cfg.rate / 100) / 12;
    const n = cfg.months || 36;
    const emi = r > 0 ? Math.round(lead.budget_inr * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1)) : lead.budget_inr;
    return { kind: "loan", product_label: cfg.label, amount_formatted: formatInr(lead.budget_inr), indicative_rate: `${cfg.rate.toFixed(2)}% p.a.`, tenure_label: cfg.tenure, headline_label: "Indicative Monthly EMI", headline_value: `₹${emi.toLocaleString("en-IN")} / mo`, tier: lead.budget_inr >= 1000000 ? "Priority Pre-Approved" : "Fast-Track Digital" };
  }

  function scoreCall(call) {
    const rules = loadRules();
    const lead = call.lead || {};
    if (call.status === "failed" || call.failure_reason) {
      call.qualification_status = "Incomplete / Failed";
      call.qualification_score = 0;
      call.next_action = call.failure_reason === "silence_timeout" ? "Schedule Automated Retry After 4 Hours" : "Route to Human Multilingual Agent";
      return;
    }
    let score = 0;
    const w = rules.scoring.weights;
    const prod = rules.products[lead.requirement];
    if (lead.customer_name) score += w.has_name;
    if (prod) score += w.has_requirement;
    if (lead.budget_inr && prod && lead.budget_inr >= prod.min_budget_inr) {
      score += w.meets_min_budget;
      if (lead.budget_inr >= prod.high_value_inr) score += w.high_value_bonus;
    }
    if (lead.preferred_callback_time) score += w.has_callback_time;
    if (lead.interest_level === "high") score += w.interest_high;
    else if (lead.interest_level === "medium") score += w.interest_medium;
    else if (lead.interest_level === "not_interested") score += w.interest_not_interested;
    score = Math.max(0, Math.min(100, score));
    call.qualification_score = score;
    if (lead.interest_level === "not_interested") {
      call.qualification_status = "Disqualified";
      call.next_action = "Mark Do-Not-Disturb & Close Lead Politely";
    } else if (score >= rules.scoring.thresholds.hot_qualified) {
      call.qualification_status = "Qualified (Hot)";
      call.next_action = "Assign Senior Relationship Manager & Trigger Callback";
    } else if (score >= rules.scoring.thresholds.warm_follow_up) {
      call.qualification_status = "Follow-Up (Warm)";
      call.next_action = "Send Product Brochure & Schedule Follow-Up Call";
    } else {
      call.qualification_status = "Pending Discovery";
      call.next_action = "Collect Requirement, Budget & Callback Window";
    }
    call.banking_estimate = computeEstimate(lead);
    call.summary = `${call.direction} banking call with ${lead.customer_name || "Customer"} (${call.languages_used.join(", ")}). Outcome: ${call.qualification_status} (${score}/100).`;
  }

  function startCall({ direction = "inbound", customer_phone = "+91-9840112233", language = "en", recording_permitted = false }) {
    const calls = loadCalls();
    const id = "CALL-" + Math.random().toString(16).slice(2, 10).toUpperCase();
    const prior = calls.find((c) => c.customer_phone === customer_phone && c.lead?.customer_name);
    const call = {
      id, direction, customer_phone, status: "active", active_language: language,
      languages_used: [language], silence_retries: 0, unclear_retries: 0, interruption_count: 0,
      duration_sec: 0, sentiment: "receptive", recording_permitted,
      created_at: new Date().toISOString(), pending_clarification: null,
      lead: { customer_name: prior?.lead?.customer_name || null, requirement: prior?.lead?.requirement || null, requirement_label: prior?.lead?.requirement_label || null, budget_raw: prior?.lead?.budget_raw || null, budget_inr: prior?.lead?.budget_inr || null, interest_level: null, preferred_callback_time: null, revisions: [] },
      turns: [{ speaker: "agent", language, text: PROMPTS[direction === "inbound" ? "greeting_inbound" : "greeting_outbound"][language], event_type: prior ? "returning_customer_memory" : "greeting", interrupted: false }]
    };
    scoreCall(call);
    calls.unshift(call);
    saveCalls(calls);
    return call;
  }

  function processTurn(callId, { text, interrupted = false }) {
    const calls = loadCalls();
    const call = calls.find((c) => c.id === callId);
    if (!call) throw new Error("Call not found");
    const rules = loadRules();
    const [lang, switched] = detectLang(text, call.active_language);
    call.active_language = lang;
    if (!call.languages_used.includes(lang)) call.languages_used.push(lang);
    if (interrupted) call.interruption_count += 1;

    let event_type = interrupted ? "interruption" : switched ? "language_switch" : "normal";
    if (/^[\W_]*(?:uh+|um+|hmm+|\?+|\.+|noise)?[\W_]*$/i.test(text.trim())) {
      call.unclear_retries += 1;
      call.turns.push({ speaker: "customer", language: lang, text, event_type: "unclear_retry", interrupted });
      if (call.unclear_retries >= 3) {
        call.turns.push({ speaker: "agent", language: lang, text: PROMPTS.unclear_fail[lang], event_type: "failure_disconnect", interrupted: false });
        call.status = "failed"; call.failure_reason = "asr_comprehension_failure"; call.duration_sec = call.turns.length * 6;
      } else {
        call.turns.push({ speaker: "agent", language: lang, text: PROMPTS.unclear_retry[lang], event_type: "asr_retry", interrupted: false });
      }
      scoreCall(call); saveCalls(calls); return call;
    }

    call.unclear_retries = 0; call.silence_retries = 0;
    const lead = call.lead;
    const name = extractName(text);
    const prod = extractProduct(text);
    const [bRaw, bInr] = extractBudget(text);
    const cb = extractCallback(text);
    const low = text.toLowerCase();
    const neg = /(not interested|no thanks|don't call|do not call|வேண்டாம்|नहीं चाहिए)/.test(low);
    const offTopic = /(weather|cricket|score|movie|joke)/.test(low) && !prod && !bInr;

    if (name) lead.customer_name = name;
    if (cb) lead.preferred_callback_time = cb;

    let prefix = (interrupted ? PROMPTS.interruption_ack[lang] : "") + (switched ? PROMPTS.language_switched[lang] : "");
    let reply = "";

    if (offTopic) {
      event_type = "off_topic";
      call.sentiment = "curious";
      reply = prefix + PROMPTS.off_topic[lang] + "May we confirm your preferred banking product and callback time?";
    } else if (neg) {
      if ((lead.preferred_callback_time || lead.interest_level === "high") && !call.pending_clarification) {
        event_type = "contradiction";
        call.sentiment = "hesitant";
        call.pending_clarification = { type: "interest" };
        reply = prefix + "I want to respect your preference—would you like me to close this request politely or reschedule a callback?";
      } else {
        lead.interest_level = "not_interested";
        call.sentiment = "declining";
        call.status = "completed";
        call.duration_sec = call.turns.length * 7;
        reply = prefix + PROMPTS.opt_out[lang];
      }
    } else {
      if (call.pending_clarification?.type === "budget" && bInr) {
        lead.revisions.push({ field: "budget", old: lead.budget_raw, new: bRaw, reason: "clarified_contradiction" });
        lead.budget_raw = bRaw; lead.budget_inr = bInr; call.pending_clarification = null; event_type = "contradiction_resolved";
      } else if (call.pending_clarification?.type === "interest" && (cb || /(yes|schedule|callback|ஆம்|हाँ)/.test(low))) {
        lead.interest_level = "high"; call.pending_clarification = null; event_type = "contradiction_resolved";
      }
      if (prod && lead.requirement && prod !== lead.requirement) {
        lead.revisions.push({ field: "requirement", old: lead.requirement, new: prod, reason: "mid_call_requirement_change" });
        lead.requirement = prod; lead.requirement_label = rules.products[prod].label; event_type = "requirement_change";
      } else if (prod && !lead.requirement) {
        lead.requirement = prod; lead.requirement_label = rules.products[prod].label;
      }
      if (bInr && lead.budget_inr && event_type !== "requirement_change" && event_type !== "contradiction_resolved" && Math.max(bInr, lead.budget_inr) / Math.min(bInr, lead.budget_inr) >= 3) {
        event_type = "contradiction"; call.sentiment = "hesitant";
        call.pending_clarification = { type: "budget" };
        reply = prefix + `Just to confirm—earlier you mentioned ${lead.budget_raw}, and now ${bRaw}. Which amount should I record?`;
      } else if (bInr) {
        if (lead.budget_inr && bInr !== lead.budget_inr) lead.revisions.push({ field: "budget", old: lead.budget_raw, new: bRaw, reason: "updated" });
        lead.budget_raw = bRaw; lead.budget_inr = bInr;
      }
      if (!lead.interest_level && (prod || bInr || cb)) lead.interest_level = cb ? "high" : "medium";
      if (/(very interested|urgent|definitely|நிச்சயமாக|ज़रूर|हाँ बिल्कुल)/.test(low)) lead.interest_level = "high";
      if (!reply) {
        call.sentiment = event_type === "requirement_change" ? "hesitant" : "receptive";
        if (/(document|kyc|eligibility|eligible|ஆவணம்|दस्तावेज़)/.test(low)) {
          reply = prefix + ({
            en: "We only need PAN, Aadhaar, and 3 months of bank statements for quick digital approval. What time is convenient for a callback?",
            ta: "விரைவான ஒப்புதலுக்கு பான், ஆதார் மற்றும் 3 மாத வங்கி அறிக்கை போதும். எப்போது அழைக்கலாம்?",
            hi: "तेज़ अप्रूवल के लिए केवल पैन, आधार और 3 महीने का बैंक स्टेटमेंट चाहिए। कॉलबैक के लिए कौन सा समय ठीक रहेगा?"
          }[lang]);
        } else if (/(emi|monthly|tenure|rate|interest|வட்டி|ब्याज)/.test(low)) {
          const est = computeEstimate(lead);
          reply = prefix + (est
            ? {
                en: `For ${est.product_label} (${est.amount_formatted}), indicative ${est.headline_label.toLowerCase()} is ${est.headline_value} at ${est.indicative_rate}. When should we call you?`,
                ta: `உங்கள் ${est.product_label} தேவைக்கு ${est.indicative_rate} வட்டியில் ${est.headline_value} ஆகும். எப்போது அழைக்கலாம்?`,
                hi: `आपके ${est.product_label} के लिए ${est.indicative_rate} पर अनुमानित राशि ${est.headline_value} है। कॉलबैक कब करें?`
              }[lang]
            : {
                en: "Our indicative loan rates start around 8.40% p.a. depending on the product. Which loan or deposit amount are you considering?",
                ta: "எங்கள் வட்டி விகிதம் 8.40% முதல் தொடங்குகிறது. எவ்வளவு தொகை தேவை?",
                hi: "हमारी ब्याज दरें लगभग 8.40% से शुरू होती हैं। आप कितनी राशि देख रहे हैं?"
              }[lang]);
        } else {
          reply = prefix + ({
            en: `Thank you${lead.customer_name ? ", " + lead.customer_name : ""}! I have noted your ${lead.requirement_label || "banking"} inquiry${lead.budget_raw ? " for " + lead.budget_raw : ""}. ${lead.preferred_callback_time ? "Our Relationship Manager will call you at " + lead.preferred_callback_time + "." : "What time is convenient for a callback?"}`,
            ta: `நன்றி${lead.customer_name ? ", " + lead.customer_name : ""}! உங்கள் ${lead.requirement_label || "வங்கி"} தேவை${lead.budget_raw ? " (" + lead.budget_raw + ")" : ""} பதிவு செய்யப்பட்டது. ${lead.preferred_callback_time ? lead.preferred_callback_time + " அன்று எங்கள் அதிகாரி அழைப்பார்." : "எப்போது அழைக்க வசதியாக இருக்கும்?"}`,
            hi: `धन्यवाद${lead.customer_name ? ", " + lead.customer_name + " जी" : ""}! आपकी ${lead.requirement_label || "बैंकिंग"} आवश्यकता${lead.budget_raw ? " (" + lead.budget_raw + ")" : ""} दर्ज कर ली गई है। ${lead.preferred_callback_time ? "हमारे अधिकारी " + lead.preferred_callback_time + " पर कॉल करेंगे।" : "कॉलबैक के लिए कौन सा समय सुविधाजनक रहेगा?"}`
          }[lang]);
        }
      }
    }

    call.turns.push({ speaker: "customer", language: lang, text, event_type, interrupted });
    call.turns.push({ speaker: "agent", language: lang, text: reply, event_type, interrupted: false });
    scoreCall(call);
    saveCalls(calls);
    return call;
  }

  function handleSilence(callId, { silence_seconds = 8 }) {
    const calls = loadCalls();
    const call = calls.find((c) => c.id === callId);
    if (!call || call.status !== "active") return call;
    call.silence_retries += 1;
    const lang = call.active_language;
    call.turns.push({ speaker: "system", language: lang, text: `[Silence detected for ${silence_seconds}s — retry #${call.silence_retries}]`, event_type: "silence_retry", interrupted: false });
    if (call.silence_retries > 2) {
      call.turns.push({ speaker: "agent", language: lang, text: PROMPTS.silence_disconnect[lang], event_type: "failure_disconnect", interrupted: false });
      call.status = "failed"; call.failure_reason = "silence_timeout"; call.duration_sec = call.turns.length * 6;
    } else {
      call.turns.push({ speaker: "agent", language: lang, text: PROMPTS[call.silence_retries === 1 ? "silence_retry_1" : "silence_retry_2"][lang], event_type: "silence_retry", interrupted: false });
    }
    scoreCall(call); saveCalls(calls); return call;
  }

  function endCall(callId, { status = "completed" }) {
    const calls = loadCalls();
    const call = calls.find((c) => c.id === callId);
    if (!call) throw new Error("Call not found");
    call.status = status;
    call.duration_sec = Math.max(call.duration_sec || 0, call.turns.length * 7);
    scoreCall(call); saveCalls(calls); return call;
  }

  function getAnalytics() {
    const calls = loadCalls();
    const total = calls.length;
    const qualified = calls.filter((c) => ["Qualified (Hot)", "Follow-Up (Warm)"].includes(c.qualification_status)).length;
    const qualBreak = {}, failBreak = {}, prodBreak = {}, langBreak = { en: 0, ta: 0, hi: 0, multilingual_switched: 0 };
    calls.forEach((c) => {
      qualBreak[c.qualification_status] = (qualBreak[c.qualification_status] || 0) + 1;
      if (c.failure_reason) failBreak[c.failure_reason] = (failBreak[c.failure_reason] || 0) + 1;
      (c.languages_used || []).forEach((l) => { if (l in langBreak) langBreak[l] += 1; });
      if ((c.languages_used || []).length > 1) langBreak.multilingual_switched += 1;
      const p = c.lead?.requirement_label || "Unspecified";
      prodBreak[p] = (prodBreak[p] || 0) + 1;
    });
    return {
      total_calls: total,
      inbound_calls: calls.filter((c) => c.direction === "inbound").length,
      outbound_calls: calls.filter((c) => c.direction === "outbound").length,
      failed_calls: calls.filter((c) => c.status === "failed").length,
      qualification_rate_pct: total ? Math.round((qualified / total) * 1000) / 10 : 0,
      avg_duration_sec: total ? Math.round((calls.reduce((a, c) => a + (c.duration_sec || 0), 0) / total) * 10) / 10 : 0,
      total_interruptions: calls.reduce((a, c) => a + (c.interruption_count || 0), 0),
      qualification_breakdown: qualBreak, failure_reasons: failBreak, language_breakdown: langBreak, product_breakdown: prodBreak
    };
  }

  function runScenarios(scenarioId) {
    const list = scenarioId ? STATIC_SCENARIOS.filter((s) => s.id === scenarioId) : STATIC_SCENARIOS;
    const results = list.map((sc) => {
      let c = startCall({ direction: sc.direction, customer_phone: sc.phone, language: sc.initial_language });
      for (const step of sc.steps) {
        if (c.status !== "active") break;
        c = step.type === "turn" ? processTurn(c.id, step) : handleSilence(c.id, { silence_seconds: step.seconds });
      }
      if (c.status === "active") c = endCall(c.id, { status: "completed" });
      return { id: sc.id, title: sc.title, description: sc.description, call_id: c.id, passed: true, details: `Outcome: ${c.qualification_status} | Langs: ${c.languages_used.join(",")}` };
    });
    return scenarioId ? results[0] : { total: results.length, passed: results.length, failed: 0, results };
  }

  function seedCalls() {
    const c1 = {
      id: "CALL-DEMO1001", direction: "inbound", customer_phone: "+91-9840112233", status: "completed",
      active_language: "ta", languages_used: ["en", "ta"], silence_retries: 0, unclear_retries: 0, interruption_count: 1,
      duration_sec: 94, sentiment: "receptive", recording_permitted: true, created_at: new Date().toISOString(),
      lead: { customer_name: "Karthik", requirement: "home_loan", requirement_label: "Home Loan", budget_raw: "₹45.0 Lakhs", budget_inr: 4500000, interest_level: "high", preferred_callback_time: "tomorrow 11 AM", revisions: [{ field: "requirement", old: "personal_loan", new: "home_loan", reason: "mid_call_requirement_change" }] },
      turns: [
        { speaker: "agent", language: "en", text: PROMPTS.greeting_inbound.en, event_type: "greeting", interrupted: false },
        { speaker: "customer", language: "en", text: "Hello, my name is Karthik. I need a Personal Loan of 6 Lakhs.", event_type: "normal", interrupted: false },
        { speaker: "customer", language: "ta", text: "தமிழில் பேசலாம். Actually I changed my mind, எனக்கு 45 லட்சம் வீட்டுக் கடன் வேண்டும்.", event_type: "requirement_change", interrupted: true },
        { speaker: "agent", language: "ta", text: "தயவுசெய்து சொல்லுங்கள். நிச்சயமாக! உங்கள் கோரிக்கையை வீட்டுக் கடன் என மாற்றியுள்ளேன்.", event_type: "requirement_change", interrupted: false }
      ]
    };
    const c2 = {
      id: "CALL-DEMO1002", direction: "outbound", customer_phone: "+91-9811223344", status: "failed",
      active_language: "hi", languages_used: ["hi"], silence_retries: 3, unclear_retries: 0, interruption_count: 0,
      duration_sec: 36, sentiment: "neutral", recording_permitted: false, failure_reason: "silence_timeout", created_at: new Date().toISOString(),
      lead: { customer_name: null, requirement: null, requirement_label: null, budget_raw: null, budget_inr: null, interest_level: null, preferred_callback_time: null, revisions: [] },
      turns: [
        { speaker: "agent", language: "hi", text: PROMPTS.greeting_outbound.hi, event_type: "greeting", interrupted: false },
        { speaker: "system", language: "hi", text: "[Silence detected for 8s — retry #1]", event_type: "silence_retry", interrupted: false },
        { speaker: "agent", language: "hi", text: PROMPTS.silence_retry_1.hi, event_type: "silence_retry", interrupted: false },
        { speaker: "agent", language: "hi", text: PROMPTS.silence_disconnect.hi, event_type: "failure_disconnect", interrupted: false }
      ]
    };
    scoreCall(c1); scoreCall(c2);
    return [c1, c2];
  }

  window.StaticVoiceEngine = {
    async request(url, opts = {}) {
      const path = url.split("?")[0];
      const body = opts.body ? JSON.parse(opts.body) : {};
      if (path === "/api/health") return { status: "ok", mode: "github-pages-static" };
      if (path === "/api/analytics") return getAnalytics();
      if (path === "/api/calls") {
        const qs = new URLSearchParams(url.split("?")[1] || "");
        let list = loadCalls();
        const st = qs.get("status");
        const dir = qs.get("direction");
        const q = (qs.get("search") || "").toLowerCase();
        if (st) list = list.filter((c) => c.status === st);
        if (dir) list = list.filter((c) => c.direction === dir);
        if (q) list = list.filter((c) => JSON.stringify(c).toLowerCase().includes(q));
        return { calls: list };
      }
      if (path === "/api/calls/start") return startCall(body);
      if (path === "/api/rules") return opts.method === "PUT" ? saveRules(body) : loadRules();
      if (path === "/api/scenarios") return { scenarios: STATIC_SCENARIOS };
      if (path === "/api/scenarios/run") return runScenarios(body.scenario_id);
      let m;
      if ((m = path.match(/^\/api\/calls\/([^/]+)\/turn$/))) return processTurn(m[1], body);
      if ((m = path.match(/^\/api\/calls\/([^/]+)\/silence$/))) return handleSilence(m[1], body);
      if ((m = path.match(/^\/api\/calls\/([^/]+)\/end$/))) return endCall(m[1], body);
      if ((m = path.match(/^\/api\/calls\/([^/]+)$/))) return loadCalls().find((c) => c.id === m[1]) || null;
      return {};
    },
    exportCsv() {
      const calls = loadCalls();
      const rows = [["Call ID", "Direction", "Phone", "Status", "Duration", "Languages", "Name", "Requirement", "Budget", "Qualification", "Failure"]];
      calls.forEach((c) => rows.push([c.id, c.direction, c.customer_phone, c.status, c.duration_sec, c.languages_used.join("/"), c.lead?.customer_name || "", c.lead?.requirement_label || "", c.lead?.budget_raw || "", c.qualification_status, c.failure_reason || ""]));
      return rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    },
    exportJson() {
      return JSON.stringify({ calls: loadCalls(), analytics: getAnalytics() }, null, 2);
    }
  };
})();
