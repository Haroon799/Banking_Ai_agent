"""Multilingual Banking NLU, Slot Extraction, Contradiction Handling, and Optional LLM Adapter."""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from typing import Any

from backend.config import get_setting, load_rules
from backend.language import LANGUAGE_NAMES, detect_language

# Multilingual response templates: strictly professional, warm, and gentle.
PROMPTS: dict[str, dict[str, str]] = {
    "greeting_inbound": {
        "en": "Vanakkam and good day! Welcome to AuraTrust Bank. I am Ananya, your banking advisor. How may I gently assist you with a loan, fixed deposit, or credit card today?",
        "ta": "வணக்கம்! AuraTrust வங்கிக்கு அன்புடன் வரவேற்கிறேன். நான் அனன்யா, உங்கள் வங்கி ஆலோசகர். வீட்டுக் கடன், தனிநபர் கடன் அல்லது வைப்பு நிதி குறித்து இன்று நான் உங்களுக்கு எப்படி உதவ முடியும்?",
        "hi": "नमस्ते! AuraTrust बैंक में आपका हार्दिक स्वागत है। मैं अनन्या हूँ, आपकी बैंकिंग सलाहकार। आज मैं होम लोन, पर्सनल लोन या फिक्स्ड डिपॉज़िट में आपकी किस प्रकार सहायता कर सकती हूँ?",
    },
    "greeting_outbound": {
        "en": "Good day! This is Ananya calling gently from AuraTrust Bank regarding personalized banking and loan options. Is this a convenient moment for a brief chat, and may I know your good name?",
        "ta": "வணக்கம்! நான் AuraTrust வங்கியிலிருந்து அனன்யா பேசுகிறேன். உங்கள் வங்கி மற்றும் கடன் தேவைகள் குறித்து அன்புடன் பேச அழைத்தேன். இப்போது பேச உங்களுக்கு வசதியாக உள்ளதா? உங்கள் நல்ல பெயரைத் தெரிந்துகொள்ளலாமா?",
        "hi": "नमस्ते! मैं AuraTrust बैंक से अनन्या बोल रही हूँ। आपकी बैंकिंग और लोन आवश्यकताओं के संबंध में आपसे विनम्रता से बात करने के लिए कॉल किया है। क्या अभी बात करना सुविधाजनक रहेगा, और क्या मैं आपका शुभ नाम जान सकती हूँ?",
    },
    "returning_customer": {
        "en": "Welcome back, {name}! It is wonderful to speak with you again. Earlier we noted your interest in {product}. Would you like to continue with that or explore something new today?",
        "ta": "மீண்டும் வரவேற்கிறேன், {name}! உங்களுடன் மீண்டும் பேசுவதில் மகிழ்ச்சி. முன்பு நீங்கள் {product} குறித்து கேட்டிருந்தீர்கள். அதையே தொடரலாமா அல்லது வேறு தேவை உள்ளதா?",
        "hi": "पुनः स्वागत है, {name} जी! आपसे दोबारा बात करके बहुत अच्छा लगा। पिछली बार आपने {product} में रुचि दिखाई थी। क्या आप उसी के बारे में आगे बढ़ना चाहेंगे या आज कोई नई आवश्यकता है?",
    },
    "language_switched": {
        "en": "Certainly! I have switched to English so you feel completely comfortable. ",
        "ta": "நிச்சயமாக! இனி நாம் தமிழில் அன்புடன் பேசலாம். ",
        "hi": "जी बिल्कुल! अब हम हिन्दी में आराम से बात कर सकते हैं। ",
    },
    "interruption_ack": {
        "en": "Please go ahead, I am listening attentively. ",
        "ta": "தயவுசெய்து சொல்லுங்கள், நான் கவனமாகக் கேட்கிறேன். ",
        "hi": "जी कृपया बताइए, मैं ध्यान से सुन रही हूँ। ",
    },
    "silence_retry_1": {
        "en": "Hello, are you still there? Please take your time—I am right here whenever you are ready.",
        "ta": "ஹலோ, நீங்கள் இணைப்பில் இருக்கிறீர்களா? அவசரமில்லை, நீங்கள் தயாராக இருக்கும்போது பேசலாம்.",
        "hi": "हैलो, क्या आप अभी भी कॉल पर हैं? कृपया आराम से समय लें, जब आप तैयार हों तब बताएं।",
    },
    "silence_retry_2": {
        "en": "I still cannot hear you clearly. You may speak in English, Tamil, or Hindi, or let me know if you prefer a callback later.",
        "ta": "உங்கள் குரல் இன்னும் தெளிவாகக் கேட்கவில்லை. நீங்கள் தமிழ், ஆங்கிலம் அல்லது இந்தியில் பேசலாம், அல்லது பிறகு அழைக்கச் சொல்லலாம்.",
        "hi": "आपकी आवाज़ अभी भी स्पष्ट नहीं आ रही है। आप हिन्दी, तमिल या अंग्रेज़ी में बात कर सकते हैं, या बाद में कॉलबैक का समय बता सकते हैं।",
    },
    "silence_disconnect": {
        "en": "Since I haven't heard back, I will gently close this call for now and schedule a polite follow-up later. Have a wonderful day!",
        "ta": "தற்போது பதில் கிடைக்காததால் இந்த அழைப்பை மரியாதையுடன் முடிக்கிறேன். பின்னர் உங்களைத் தொடர்பு கொள்கிறோம். நன்றி!",
        "hi": "अभी उत्तर न मिलने के कारण मैं यह कॉल विनम्रतापूर्वक समाप्त कर रही हूँ। हम बाद में फिर संपर्क करेंगे। आपका दिन शुभ हो!",
    },
    "unclear_retry": {
        "en": "I beg your pardon, I didn't quite catch that clearly. Could you please repeat your requirement in English, Tamil, or Hindi?",
        "ta": "மன்னிக்கவும், நீங்கள் சொன்னது தெளிவாகப் புரியவில்லை. தயவுசெய்து மீண்டும் ஒருமுறை மெதுவாகச் சொல்ல முடியுமா?",
        "hi": "माफ़ कीजिए, मैं आपकी बात स्पष्ट रूप से समझ नहीं पाई। क्या आप कृपया इसे दोबारा बता सकते हैं?",
    },
    "unclear_fail": {
        "en": "I am so sorry for the connection difficulty. Let me arrange for a human banking specialist to assist you personally. Thank you for your patience.",
        "ta": "இணைப்புத் தடங்கலுக்கு மிகவும் வருந்துகிறேன். எங்கள் வங்கி அதிகாரி உங்களை நேரடியாகத் தொடர்பு கொண்டு உதவுவார். நன்றி.",
        "hi": "कनेक्शन में असुविधा के लिए क्षमा चाहती हूँ। मैं अपने वरिष्ठ बैंकिंग विशेषज्ञ से आपको कॉल करवाती हूँ। धन्यवाद।",
    },
    "off_topic": {
        "en": "That is a thoughtful question! While my expertise is dedicated to AuraTrust Bank services, I would be delighted to help you with your banking needs. ",
        "ta": "நல்ல கேள்வி! நான் AuraTrust வங்கி சேவைகளுக்காக உதவும் ஆலோசகர் என்பதால், உங்கள் வங்கி மற்றும் கடன் தேவைகளில் முழுமையாக உதவ விரும்புகிறேன். ",
        "hi": "बहुत अच्छा सवाल है! चूँकि मैं AuraTrust बैंक की सेवाओं में आपकी सहायता के लिए हूँ, आइए हम आपकी बैंकिंग आवश्यकता पर ध्यान दें। ",
    },
    "requirement_changed": {
        "en": "Of course, plans evolve! I have gently updated your request from {old_product} to {new_product} while keeping all your other details safe. ",
        "ta": "நிச்சயமாக, தேவைகள் மாறுவது இயல்பே! உங்கள் மற்ற விவரங்களைப் பாதுகாத்து, உங்கள் கோரிக்கையை {old_product} என்பதிலிருந்து {new_product} என மாற்றியுள்ளேன். ",
        "hi": "जी बिल्कुल, आवश्यकता बदलना स्वाभाविक है! आपकी बाकी जानकारी सुरक्षित रखते हुए मैंने आपका अनुरोध {old_product} से बदलकर {new_product} कर दिया है। ",
    },
    "contradiction_budget": {
        "en": "Just to make sure I note everything accurately—earlier you mentioned {old_val}, and now you mentioned {new_val}. Which amount would you like me to record for your {product}?",
        "ta": "தகவல் துல்லியமாக இருக்க ஒரு சிறிய உறுதிப்படுத்தல்—முன்பு {old_val} என்று கூறினீர்கள், இப்போது {new_val} என்கிறீர்கள். உங்கள் {product} தேவைக்கு எதைப் பதிவு செய்யட்டும்?",
        "hi": "सही जानकारी दर्ज करने के लिए कृपया स्पष्ट करें—पहले आपने {old_val} बताया था और अभी {new_val} कहा है। आपके {product} के लिए मैं कौन सी राशि दर्ज करूँ?",
    },
    "contradiction_interest": {
        "en": "I want to respect your preference completely—earlier you seemed open to a callback, and now it sounds like you may not want to proceed. Would you prefer that I close this request politely or schedule a callback for later?",
        "ta": "உங்கள் விருப்பத்திற்கு முழு மதிப்பளிக்கிறேன்—முன்பு அழைப்பு குறித்து பேசினீர்கள், இப்போது வேண்டாம் எனத் தோன்றுகிறது. இதை அன்புடன் முடித்துவிடலாமா அல்லது பிறகு தொடர்பு கொள்ளலாமா?",
        "hi": "मैं आपकी पसंद का पूरा सम्मान करती हूँ—पहले आप कॉलबैक के लिए सहमत थे, और अब शायद आगे नहीं बढ़ना चाहते। क्या मैं इस अनुरोध को विनम्रता से बंद कर दूँ या बाद के लिए समय तय करूँ?",
    },
    "opt_out": {
        "en": "Thank you for letting me know so candidly. I have marked your preference respectfully and will not trouble you further. Wishing you a pleasant day ahead!",
        "ta": "தெளிவாகத் தெரிவித்தமைக்கு நன்றி. உங்கள் விருப்பத்தை மரியாதையுடன் பதிவு செய்துவிட்டேன், இனி தொந்தரவு செய்ய மாட்டோம். இனிய நாளாக அமைய வாழ்த்துக்கள்!",
        "hi": "स्पष्ट रूप से बताने के लिए धन्यवाद। मैंने आपकी प्राथमिकता सम्मानपूर्वक दर्ज कर ली है और अब आपको परेशान नहीं किया जाएगा। आपका दिन शुभ हो!",
    },
    "qualified_wrap": {
        "en": "Thank you so much, {name}! Everything looks wonderful for your {product} ({budget}). Our Relationship Manager will call you at {callback}. Is there anything else I can clarify gently for you?",
        "ta": "மிக்க நன்றி, {name}! உங்கள் {product} ({budget}) விண்ணப்ப விவரங்கள் தயாராக உள்ளன. எங்கள் வங்கி அதிகாரி {callback} நேரத்தில் உங்களை அழைப்பார். வேறு ஏதேனும் சந்தேகம் உள்ளதா?",
        "hi": "बहुत-बहुत धन्यवाद, {name} जी! आपके {product} ({budget}) की सभी जानकारी दर्ज हो गई है। हमारे रिलेशनशिप मैनेजर आपको {callback} पर कॉल करेंगे। क्या मैं कोई और सहायता कर सकती हूँ?",
    },
}

PRODUCT_LABELS_MULTILINGUAL: dict[str, dict[str, str]] = {
    "home_loan": {"en": "Home Loan", "ta": "வீட்டுக் கடன்", "hi": "होम लोन"},
    "personal_loan": {"en": "Personal Loan", "ta": "தனிநபர் கடன்", "hi": "पर्सनल लोन"},
    "car_loan": {"en": "Car / Auto Loan", "ta": "கார் கடன்", "hi": "कार लोन"},
    "business_loan": {"en": "MSME / Business Loan", "ta": "வணிகக் கடன்", "hi": "बिज़नेस लोन"},
    "fixed_deposit": {"en": "Fixed Deposit", "ta": "வைப்பு நிதி (FD)", "hi": "फिक्स्ड डिपॉज़िट"},
    "credit_card": {"en": "Credit Card", "ta": "கிரெடிட் கார்டு", "hi": "क्रेडिट कार्ड"},
}

PRODUCT_KEYWORDS: dict[str, list[str]] = {
    "home_loan": [
        "home loan", "housing loan", "house loan", "mortgage", "flat", "property", "apartment",
        "வீட்டு கடன்", "வீட்டுக் கடன்", "வீடு", "veedu", "veetu kadan", "house",
        "होम लोन", "घर", "मकान", "ghar", "makaan",
    ],
    "personal_loan": [
        "personal loan", "emergency loan", "medical loan", "wedding loan", "salary loan",
        "தனிநபர் கடன்", "தனிப்பட்ட கடன்", "personal", "thaninabar",
        "पर्सनल लोन", "व्यक्तिगत लोन", "vyaktigat",
    ],
    "car_loan": [
        "car loan", "auto loan", "vehicle loan", "bike loan", "suv", "sedan", "car",
        "கார் கடன்", "வாகன கடன்", "கார்", "vandi", "car kadan",
        "कार लोन", "गाड़ी", "वाहन", "gaadi",
    ],
    "business_loan": [
        "business loan", "msme", "shop loan", "working capital", "startup loan", "enterprise",
        "வணிக கடன்", "வணிகக் கடன்", "தொழில் கடன்", "business", "thozhil",
        "बिज़नेस लोन", "व्यापार", "दुकान", "vyapar",
    ],
    "fixed_deposit": [
        "fixed deposit", "fd", "deposit", "savings", "wealth", "investment", "term deposit",
        "வைப்பு நிதி", "பிக்சட் டெபாசிட்", "சேமிப்பு", "semippu",
        "फिक्स्ड डिपॉज़िट", "एफडी", "निवेश", "बचत",
    ],
    "credit_card": [
        "credit card", "card", "cashback card", "lounge", "rewards card",
        "கிரெடிட் கார்டு", "கார்டு",
        "क्रेडिट कार्ड", "कार्ड",
    ],
}

OFF_TOPIC_KEYWORDS = [
    "weather", "rain", "cricket", "score", "match", "movie", "song", "joke",
    "recipe", "biryani", "news", "stock market", "bitcoin", "politics", "traffic",
    "வானிலை", "கிரிக்கெட்", "சினிமா", "நகைச்சுவை", "மழை",
    "मौसम", "क्रिकेट", "फिल्म", "चुटकुला", "खाना",
]

CHANGE_SIGNALS = [
    "actually", "changed my mind", "change to", "instead", "rather", "switch to",
    "no wait", "correction", "not that", "make it", "earlier i said",
    "இல்லை", "மாற்ற", "பதிலாக", "வேண்டாம் அது", "மாத்திடுங்க", "illa", "maathunga",
    "नहीं", "बदल", "बजाय", "अरे नहीं", "दूसरा", "nahi", "badal",
]

UNCLEAR_PATTERNS = re.compile(r"^[\W_]*(?:uh+|um+|hmm+|\?+|\.+|noise|static|inaudible|hello\??)?[\W_]*$", re.IGNORECASE)


def format_inr(amount: int) -> str:
    if amount >= 10_000_000:
        return f"₹{amount / 10_000_000:.2f} Cr"
    if amount >= 100_000:
        return f"₹{amount / 100_000:.1f} Lakhs"
    return f"₹{amount:,}"


def extract_budget(text: str) -> tuple[str | None, int | None]:
    """Parse INR amounts in English, Tamil, and Hindi (lakhs, crores, thousands, raw numbers)."""
    cleaned = text.replace(",", "").strip()
    patterns = [
        (r"(\d+(?:\.\d+)?)\s*(?:cr|crore|crores|கோடி|kodi|करोड़)(?=\s|[.,!?]|$)", 10_000_000),
        (r"(\d+(?:\.\d+)?)\s*(?:l|lac|lacs|lakh|lakhs|லட்சம்|latcham|laksham|लाख)(?=\s|[.,!?]|$)", 100_000),
        (r"(\d+(?:\.\d+)?)\s*(?:k|thousand|ஆயிரம்|aayiram|हज़ार|hazar)(?=\s|[.,!?]|$)", 1_000),
        (r"(?:rs\.?|inr|₹)\s*(\d{4,9})(?=\s|[.,!?]|$)", 1),
        (r"\b(\d{5,9})\b", 1),
    ]
    for pat, mult in patterns:
        m = re.search(pat, cleaned, re.IGNORECASE)
        if m:
            val = int(float(m.group(1)) * mult)
            return format_inr(val), val
    return None, None


def extract_name(text: str) -> str | None:
    patterns = [
        (r"(?:my name is|call me)\s+([A-Za-z][A-Za-z\s]{1,28}?)(?:[,.!]|$|\s+(?:and|from|looking|calling|need|want))", True),
        (r"(?:i am|i'm|this is)\s+([A-Za-z][A-Za-z\s]{1,28}?)(?:[,.!]|$|\s+(?:and|from|looking|calling|need|want))", False),
        (r"(?:என் பெயர்)\s+([^\s,.!?]{2,24})", True),
        (r"(?:நான்)\s+([^\s,.!?]{2,24})", False),
        (r"(?:मेरा नाम)\s+([^\s,.!?]{2,24})", True),
        (r"(?:मैं)\s+([^\s,.!?]{2,24})", False),
        (r"(?:peru|peyar|naam)\s+([A-Za-z]{2,24})", True),
    ]
    blocked = {
        "interested", "calling", "looking", "ananya", "good", "fine", "speaking",
        "here", "sorry", "not", "ready", "confused", "very", "really", "so",
        "quite", "extremely", "currently", "already", "still", "just", "also",
        "exploring", "comparing", "thinking", "glad", "happy", "available",
        "sure", "ok", "okay", "only", "unable", "back", "muted",
    }
    for pat, _explicit in patterns:
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            candidate = m.group(1).strip(" .,!?")
            words = [w.lower() for w in candidate.split()]
            if any(w in blocked for w in words):
                continue
            if len(candidate) >= 2:
                return candidate.title() if candidate.isascii() else candidate
    return None


def extract_callback_time(text: str) -> str | None:
    patterns = [
        r"\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+(?:at|around|morning|afternoon|evening))?(?:\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?",
        r"\b(\d{1,2}(?::\d{2})?\s*(?:am|pm))\b",
        r"\b(morning|afternoon|evening|weekend|after\s+\d{1,2}\s*(?:am|pm)?)\b",
        r"(நாளை|இன்று|மாலை|காலை|\d{1,2}\s*மணி)",
        r"(कल|आज|सुबह|शाम|\d{1,2}\s*बजे)",
    ]
    for pat in patterns:
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            return m.group(0).strip()
    return None


def extract_interest(text: str) -> str | None:
    lower = text.lower()
    neg_phrases = [
        "not interested", "no thanks", "don't call", "do not call", "cancel",
        "stop calling", "no loan", "don't want", "not looking", "drop it",
        "வேண்டாம்", "விருப்பம் இல்லை", "vendaam", "thevai illa",
        "नहीं चाहिए", "रुचि नहीं", "मत कॉल", "band karo",
    ]
    if any(p in lower for p in neg_phrases):
        return "not_interested"

    high_phrases = [
        "very interested", "definitely", "urgent", "asap", "ready to apply",
        "proceed", "apply", "call me", "confirm", "yes please", "book callback",
        "நிச்சயமாக", "அவசரம்", "விண்ணப்பிக்க", "தொடரலாம்",
        "ज़रूर", "तुरंत", "आवेदन", "बहुत रुचि", "हाँ बिल्कुल",
    ]
    if any(p in lower for p in high_phrases):
        return "high"

    med_phrases = [
        "exploring", "checking", "maybe", "thinking", "comparing", "tell me more",
        "rates", "interest rate", "பார்க்கிறேன்", "தெரிந்து", "जानना", "सोच",
    ]
    if any(p in lower for p in med_phrases):
        return "medium"
    return None


def extract_product(text: str) -> str | None:
    lower = text.lower()
    for prod_key, keywords in PRODUCT_KEYWORDS.items():
        if any(kw in lower for kw in keywords):
            return prod_key
    return None


def _try_cloud_llm(
    text: str,
    active_language: str,
    lead: dict[str, Any],
    history: list[dict[str, Any]],
) -> str | None:
    """Optional cloud LLM response polish when GEMINI_API_KEY, OPENAI_API_KEY, or GROQ_API_KEY is set."""
    gemini_key = get_setting("GEMINI_API_KEY")
    openai_key = get_setting("OPENAI_API_KEY")
    groq_key = get_setting("GROQ_API_KEY")
    if not (gemini_key or openai_key or groq_key):
        return None

    lang_name = LANGUAGE_NAMES.get(active_language, "English")
    recent_turns = "\n".join(
        f"{t['speaker']}: {t['text']}" for t in history[-6:]
    )
    system_prompt = (
        f"You are Ananya, a professional, gentle, empathetic banking advisor at AuraTrust Bank. "
        f"Respond strictly in {lang_name} (if Tamil use natural Tamil script, if Hindi use natural Devanagari, "
        f"if English use polite Indian banking English). Keep your reply concise (2-3 sentences max) suitable for voice TTS. "
        f"Current customer context: {json.dumps(lead, ensure_ascii=False)}. "
        f"Conversation so far:\n{recent_turns}\nCustomer just said: {text}"
    )

    try:
        if gemini_key:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={gemini_key}"
            payload = {"contents": [{"parts": [{"text": system_prompt}]}]}
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                return data["candidates"][0]["content"]["parts"][0]["text"].strip()

        api_url = "https://api.openai.com/v1/chat/completions" if openai_key else "https://api.groq.com/openai/v1/chat/completions"
        token = openai_key or groq_key
        model = "gpt-4o-mini" if openai_key else "llama-3.3-70b-versatile"
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": text},
            ],
            "temperature": 0.4,
            "max_tokens": 180,
        }
        req = urllib.request.Request(
            api_url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return data["choices"][0]["message"]["content"].strip()
    except (urllib.error.URLError, KeyError, IndexError, TimeoutError, ValueError):
        return None


def analyze_turn(
    text: str,
    current_language: str,
    lead: dict[str, Any],
    history: list[dict[str, Any]],
    pending_clarification: dict[str, Any] | None = None,
    interrupted: bool = False,
) -> dict[str, Any]:
    """Analyze a customer utterance, update slots, detect anomalies, and craft a gentle response."""
    rules = load_rules()
    new_lang, lang_switched = detect_language(text, current_language)

    # 1. Check for unclear/inaudible input (except when answering a short yes/no or callback)
    if UNCLEAR_PATTERNS.match(text.strip()):
        return {
            "language": new_lang,
            "language_switched": lang_switched,
            "intent": "unclear_input",
            "event_type": "unclear_retry",
            "updates": {},
            "revisions": [],
            "pending_clarification": pending_clarification,
            "reply": None,  # Handled by call_manager retry counter
            "opt_out": False,
        }

    # 2. Extract slots from current utterance
    new_name = extract_name(text)
    new_prod = extract_product(text)
    new_budget_raw, new_budget_inr = extract_budget(text)
    new_interest = extract_interest(text)
    new_callback = extract_callback_time(text)
    lower = text.lower()
    is_change_signal = any(sig in lower for sig in CHANGE_SIGNALS)
    is_off_topic = any(kw in lower for kw in OFF_TOPIC_KEYWORDS) and not new_prod and not new_budget_inr

    updates: dict[str, Any] = {}
    revisions: list[dict[str, Any]] = []
    event_type = "interruption" if interrupted else ("language_switch" if lang_switched else "normal")
    intent = "provide_details"
    prefix = ""

    if interrupted:
        prefix += PROMPTS["interruption_ack"][new_lang]
    if lang_switched:
        prefix += PROMPTS["language_switched"][new_lang]

    # 3. Resolve pending contradiction clarification if active
    if pending_clarification:
        ctype = pending_clarification.get("type")
        if ctype == "budget":
            if new_budget_inr is not None:
                revisions.append({
                    "field": "budget",
                    "old": lead.get("budget_raw"),
                    "new": new_budget_raw,
                    "reason": "clarified_contradiction",
                })
                updates["budget_raw"] = new_budget_raw
                updates["budget_inr"] = new_budget_inr
                pending_clarification = None
                event_type = "contradiction_resolved"
                intent = "clarify_budget"
        elif ctype == "interest":
            if new_interest == "not_interested" or any(w in lower for w in ("close", "no", "stop", "வேண்டாம்", "नहीं", "बंद")):
                updates["interest_level"] = "not_interested"
                pending_clarification = None
                return {
                    "language": new_lang,
                    "language_switched": lang_switched,
                    "intent": "opt_out",
                    "event_type": "customer_declined",
                    "updates": updates,
                    "revisions": revisions,
                    "pending_clarification": None,
                    "reply": prefix + PROMPTS["opt_out"][new_lang],
                    "opt_out": True,
                }
            elif new_callback or new_interest in ("high", "medium") or any(w in lower for w in ("callback", "schedule", "yes", "continue", "ஆம்", "பிறகு", "हाँ", "कल")):
                updates["interest_level"] = "medium" if not new_interest else new_interest
                if new_callback:
                    updates["preferred_callback_time"] = new_callback
                pending_clarification = None
                event_type = "contradiction_resolved"
                intent = "confirm_callback"

    # 4. Handle pure off-topic / unrelated questions without losing context
    if is_off_topic:
        intent = "off_topic_question"
        event_type = "off_topic"
        follow_q = _next_discovery_question(new_lang, {**lead, **updates}, rules)
        return {
            "language": new_lang,
            "language_switched": lang_switched,
            "intent": intent,
            "event_type": event_type,
            "updates": updates,
            "revisions": revisions,
            "pending_clarification": pending_clarification,
            "reply": prefix + PROMPTS["off_topic"][new_lang] + follow_q,
            "opt_out": False,
        }

    # 5. Handle explicit opt-out vs contradiction with prior high interest / callback
    if new_interest == "not_interested" and not new_prod:
        prior_engaged = lead.get("preferred_callback_time") or lead.get("interest_level") == "high"
        if prior_engaged and event_type != "contradiction_resolved":
            intent = "contradiction_interest"
            event_type = "contradiction"
            return {
                "language": new_lang,
                "language_switched": lang_switched,
                "intent": intent,
                "event_type": event_type,
                "updates": updates,
                "revisions": revisions,
                "pending_clarification": {"type": "interest"},
                "reply": prefix + PROMPTS["contradiction_interest"][new_lang],
                "opt_out": False,
            }
        updates["interest_level"] = "not_interested"
        return {
            "language": new_lang,
            "language_switched": lang_switched,
            "intent": "opt_out",
            "event_type": "customer_declined",
            "updates": updates,
            "revisions": revisions,
            "pending_clarification": None,
            "reply": prefix + PROMPTS["opt_out"][new_lang],
            "opt_out": True,
        }

    # 6. Apply non-contradictory name, callback, interest updates
    if new_name:
        updates["customer_name"] = new_name
    if new_callback:
        updates["preferred_callback_time"] = new_callback
    if new_interest:
        updates["interest_level"] = new_interest
    elif (new_prod or new_budget_inr or new_callback) and not lead.get("interest_level"):
        updates["interest_level"] = "high" if new_callback else "medium"

    # 7. Detect requirement change mid-call
    old_prod = lead.get("requirement")
    if new_prod and old_prod and new_prod != old_prod:
        old_label = PRODUCT_LABELS_MULTILINGUAL.get(old_prod, {}).get(new_lang, old_prod)
        new_label = PRODUCT_LABELS_MULTILINGUAL.get(new_prod, {}).get(new_lang, new_prod)
        revisions.append({
            "field": "requirement",
            "old": old_prod,
            "new": new_prod,
            "reason": "mid_call_requirement_change",
        })
        updates["requirement"] = new_prod
        updates["requirement_label"] = rules["products"][new_prod]["label"]
        if new_budget_inr is not None:
            revisions.append({
                "field": "budget",
                "old": lead.get("budget_raw"),
                "new": new_budget_raw,
                "reason": "updated_with_new_product",
            })
            updates["budget_raw"] = new_budget_raw
            updates["budget_inr"] = new_budget_inr
        event_type = "requirement_change"
        intent = "change_requirement"
        prefix += PROMPTS["requirement_changed"][new_lang].format(
            old_product=old_label, new_product=new_label
        )
    elif new_prod and not old_prod:
        updates["requirement"] = new_prod
        updates["requirement_label"] = rules["products"][new_prod]["label"]

    # 8. Detect budget contradiction (large shift >=3x or <=0.33x without product change)
    old_budget_inr = lead.get("budget_inr")
    if (
        new_budget_inr is not None
        and old_budget_inr
        and event_type not in ("requirement_change", "contradiction_resolved")
        and new_budget_inr != old_budget_inr
    ):
        ratio = max(new_budget_inr, old_budget_inr) / max(1, min(new_budget_inr, old_budget_inr))
        if ratio >= 3.0 and not is_change_signal:
            prod_key = updates.get("requirement") or lead.get("requirement") or "home_loan"
            prod_label = PRODUCT_LABELS_MULTILINGUAL.get(prod_key, {}).get(new_lang, "loan")
            return {
                "language": new_lang,
                "language_switched": lang_switched,
                "intent": "contradiction_budget",
                "event_type": "contradiction",
                "updates": updates,
                "revisions": revisions,
                "pending_clarification": {
                    "type": "budget",
                    "old": lead.get("budget_raw"),
                    "new": new_budget_raw,
                },
                "reply": prefix + PROMPTS["contradiction_budget"][new_lang].format(
                    old_val=lead.get("budget_raw"),
                    new_val=new_budget_raw,
                    product=prod_label,
                ),
                "opt_out": False,
            }
        revisions.append({
            "field": "budget",
            "old": lead.get("budget_raw"),
            "new": new_budget_raw,
            "reason": "budget_updated",
        })
        updates["budget_raw"] = new_budget_raw
        updates["budget_inr"] = new_budget_inr
    elif new_budget_inr is not None and not old_budget_inr:
        updates["budget_raw"] = new_budget_raw
        updates["budget_inr"] = new_budget_inr

    # 9. Craft gentle contextual response (LLM if configured, otherwise deterministic banking response)
    merged_lead = {**lead, **updates}
    cloud_reply = _try_cloud_llm(text, new_lang, merged_lead, history)
    if cloud_reply:
        reply = prefix + cloud_reply
    else:
        reply = prefix + _build_banking_reply(new_lang, merged_lead, updates, rules, text)

    return {
        "language": new_lang,
        "language_switched": lang_switched,
        "intent": intent,
        "event_type": event_type,
        "sentiment": detect_sentiment(text, new_interest, interrupted, pending_clarification is not None),
        "updates": updates,
        "revisions": revisions,
        "pending_clarification": pending_clarification,
        "reply": reply,
        "opt_out": False,
    }


def detect_sentiment(
    text: str,
    interest: str | None = None,
    interrupted: bool = False,
    clarifying: bool = False,
) -> str:
    """Estimate customer conversational mood for live empathy coaching."""
    lower = text.lower()
    if interest == "not_interested" or any(w in lower for w in ("angry", "annoyed", "stop calling", "waste")):
        return "declining"
    if clarifying or any(w in lower for w in ("confused", "wait", "actually", "changed my mind", "doubt", "புரியல", "समझ")):
        return "hesitant"
    if interrupted or interest == "high" or any(w in lower for w in ("thank", "great", "good", "please", "நன்றி", "धन्यवाद", "மகிழ்ச்சி")):
        return "receptive"
    if any(w in lower for w in ("rate", "interest", "how", "what", "which", "எவ்வளவு", "कितना")):
        return "curious"
    return "receptive"


def compute_banking_estimate(lead: dict[str, Any]) -> dict[str, Any] | None:
    """Compute indicative monthly EMI or Fixed Deposit maturity preview from extracted slots."""
    req = lead.get("requirement")
    amount = lead.get("budget_inr")
    if not req or not amount or amount <= 0:
        return None

    # Standard indicative tenures & rates for AuraTrust Bank products
    configs = {
        "home_loan": {"rate": 8.55, "months": 240, "tenure_label": "20 Years", "kind": "loan"},
        "personal_loan": {"rate": 11.25, "months": 36, "tenure_label": "3 Years", "kind": "loan"},
        "car_loan": {"rate": 9.10, "months": 60, "tenure_label": "5 Years", "kind": "loan"},
        "business_loan": {"rate": 12.00, "months": 48, "tenure_label": "4 Years", "kind": "loan"},
        "fixed_deposit": {"rate": 7.50, "months": 36, "tenure_label": "3 Years", "kind": "deposit"},
        "credit_card": {"rate": 0.0, "months": 12, "tenure_label": "Annual Limit", "kind": "card"},
    }
    cfg = configs.get(req)
    if not cfg:
        return None

    if cfg["kind"] == "deposit":
        years = cfg["months"] / 12
        maturity = int(round(amount * ((1 + (cfg["rate"] / 100) / 4) ** (4 * years))))
        return {
            "kind": "deposit",
            "product_label": lead.get("requirement_label") or "Fixed Deposit",
            "amount_formatted": format_inr(amount),
            "indicative_rate": f"{cfg['rate']:.2f}% p.a.",
            "tenure_label": cfg["tenure_label"],
            "headline_label": "Est. Maturity Value",
            "headline_value": format_inr(maturity),
            "tier": "AuraTrust Wealth Priority" if amount >= 1_000_000 else "Standard Term Deposit",
        }
    if cfg["kind"] == "card":
        return {
            "kind": "card",
            "product_label": lead.get("requirement_label") or "Credit Card",
            "amount_formatted": format_inr(amount),
            "indicative_rate": "0% for 50 days",
            "tenure_label": "Revolving Limit",
            "headline_label": "Suggested Credit Limit",
            "headline_value": format_inr(amount),
            "tier": "Signature Lounge Tier",
        }

    r = (cfg["rate"] / 100.0) / 12.0
    n = cfg["months"]
    emi = int(round(amount * r * ((1 + r) ** n) / (((1 + r) ** n) - 1)))
    return {
        "kind": "loan",
        "product_label": lead.get("requirement_label") or "Loan",
        "amount_formatted": format_inr(amount),
        "indicative_rate": f"{cfg['rate']:.2f}% p.a.",
        "tenure_label": cfg["tenure_label"],
        "headline_label": "Indicative Monthly EMI",
        "headline_value": f"₹{emi:,} / mo",
        "tier": "Priority Pre-Approved Track" if amount >= 1_000_000 else "Fast-Track Digital Track",
    }


def _build_banking_reply(
    lang: str,
    lead: dict[str, Any],
    updates: dict[str, Any],
    rules: dict[str, Any],
    raw_text: str,
) -> str:
    prod_key = lead.get("requirement")
    prod_info = rules["products"].get(prod_key) if prod_key else None
    prod_local = PRODUCT_LABELS_MULTILINGUAL.get(prod_key or "", {}).get(lang, "")

    if any(w in raw_text.lower() for w in ("document", "kyc", "eligibility", "eligible", "paper", "ஆவணம்", "தகுதி", "दस्तावेज़", "पात्रता")):
        doc_msg = {
            "en": "For faster digital processing, we only need PAN, Aadhaar, and your latest 3-month salary slips or bank statements. ",
            "ta": "விரைவான ஒப்புதலுக்கு பான் (PAN), ஆதார் மற்றும் கடந்த 3 மாத வங்கி அறிக்கை போதுமானது. ",
            "hi": "तेज़ प्रक्रिया के लिए केवल पैन, आधार और पिछले 3 महीनों का बैंक स्टेटमेंट पर्याप्त है। ",
        }[lang]
        return doc_msg + _next_discovery_question(lang, lead, rules)

    if any(w in raw_text.lower() for w in ("emi", "monthly", "tenure", "installment", "மாதாந்திர", "ईएमआई")):
        est = compute_banking_estimate(lead)
        if est:
            emi_msg = {
                "en": f"For {est['product_label']} ({est['amount_formatted']}), your {est['headline_label'].lower()} is {est['headline_value']} over {est['tenure_label']}. ",
                "ta": f"உங்கள் {est['product_label']} ({est['amount_formatted']}) தேவைக்கு {est['tenure_label']} காலத்திற்கு {est['headline_value']} ஆகிறது. ",
                "hi": f"आपके {est['product_label']} ({est['amount_formatted']}) के लिए {est['tenure_label']} की अवधि में अनुमानित राशि {est['headline_value']} है। ",
            }[lang]
            return emi_msg + _next_discovery_question(lang, lead, rules)

    # If user specifically asks about interest rates
    if any(w in raw_text.lower() for w in ("rate", "interest", "vatti", "வட்டி", "ब्याज", "byaj")):
        rate_str = prod_info["interest_rate_range"] if prod_info else "8.40% - 14.00% p.a. depending on the product"
        rate_msg = {
            "en": f"Our current indicative rate for {prod_local or 'our loans'} starts around {rate_str}. ",
            "ta": f"எங்கள் {prod_local or 'கடன்'} திட்டத்திற்கான தற்போதைய வட்டி விகிதம் சுமார் {rate_str} ஆகும். ",
            "hi": f"हमारे {prod_local or 'लोन'} के लिए वर्तमान ब्याज दर लगभग {rate_str} से शुरू होती है। ",
        }[lang]
        return rate_msg + _next_discovery_question(lang, lead, rules)

    # If all core fields are captured, deliver warm wrap-up
    if (
        lead.get("customer_name")
        and lead.get("requirement")
        and lead.get("budget_raw")
        and lead.get("preferred_callback_time")
    ):
        return PROMPTS["qualified_wrap"][lang].format(
            name=lead["customer_name"],
            product=prod_local,
            budget=lead["budget_raw"],
            callback=lead["preferred_callback_time"],
        )

    # Acknowledge newly captured fields politely, then ask next missing piece
    ack_parts: list[str] = []
    if updates.get("customer_name"):
        ack_parts.append({
            "en": f"Lovely to meet you, {updates['customer_name']}. ",
            "ta": f"உங்களைச் சந்தித்ததில் மிக்க மகிழ்ச்சி, {updates['customer_name']}. ",
            "hi": f"आपसे बात करके बहुत अच्छा लगा, {updates['customer_name']} जी। ",
        }[lang])
    if updates.get("requirement") and not any(s in raw_text.lower() for s in CHANGE_SIGNALS):
        ack_parts.append({
            "en": f"I would be happy to assist you with our {prod_local} options. ",
            "ta": f"உங்கள் {prod_local} தேவைக்கு உதவுவதில் மகிழ்ச்சி அடைகிறேன். ",
            "hi": f"आपके {prod_local} की आवश्यकता में सहायता करके मुझे खुशी होगी। ",
        }[lang])
    if updates.get("budget_raw"):
        ack_parts.append({
            "en": f"I have noted {updates['budget_raw']} as your target amount. ",
            "ta": f"{updates['budget_raw']} தொகையைக் குறித்துக்கொண்டுள்ளேன். ",
            "hi": f"मैंने {updates['budget_raw']} की राशि दर्ज कर ली है। ",
        }[lang])

    return "".join(ack_parts) + _next_discovery_question(lang, lead, rules)


def _next_discovery_question(lang: str, lead: dict[str, Any], rules: dict[str, Any]) -> str:
    if not lead.get("customer_name"):
        return {
            "en": "May I kindly ask for your good name so I can personalize your banking consultation?",
            "ta": "உங்கள் ஆலோசனையைத் தொடங்க உங்கள் நல்ல பெயரைத் தெரிந்துகொள்ளலாமா?",
            "hi": "क्या मैं आपका शुभ नाम जान सकती हूँ ताकि आपकी सहायता शुरू कर सकूँ?",
        }[lang]
    if not lead.get("requirement"):
        return {
            "en": "Which banking product are you looking for today—a Home Loan, Personal Loan, Car Loan, Business Loan, Fixed Deposit, or Credit Card?",
            "ta": "உங்களுக்கு எந்த வங்கி சேவை தேவை—வீட்டுக் கடன், தனிநபர் கடன், கார் கடன், வணிகக் கடன், வைப்பு நிதி அல்லது கிரெடிட் கார்டு?",
            "hi": "आपको किस बैंकिंग सेवा की आवश्यकता है—होम लोन, पर्सनल लोन, कार लोन, बिज़नेस लोन, फिक्स्ड डिपॉज़िट या क्रेडिट कार्ड?",
        }[lang]
    if not lead.get("budget_raw"):
        return {
            "en": "Approximately what loan or deposit amount are you considering?",
            "ta": "சுமார் எவ்வளவு தொகை தேவைப்படும் என்று கூற முடியுமா?",
            "hi": "लगभग कितनी राशि के बारे में आप विचार कर रहे हैं?",
        }[lang]
    if not lead.get("preferred_callback_time"):
        return {
            "en": "What day and time would be most convenient for our senior Relationship Manager to call you back?",
            "ta": "எங்கள் வங்கி அதிகாரி உங்களை மீண்டும் அழைக்க எந்த நாள் மற்றும் நேரம் வசதியாக இருக்கும்?",
            "hi": "हमारे रिलेशनशिप मैनेजर के कॉलबैक के लिए कौन सा दिन और समय सबसे सुविधाजनक रहेगा?",
        }[lang]
    return {
        "en": "Would you like me to confirm your callback slot and send the product checklist?",
        "ta": "உங்கள் அழைப்பு நேரத்தை உறுதிசெய்து விவரங்களை அனுப்பலாமா?",
        "hi": "क्या मैं आपका कॉलबैक समय कन्फर्म करके विवरण भेज दूँ?",
    }[lang]
