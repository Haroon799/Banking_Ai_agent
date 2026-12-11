# AuraTrust Bank — Multilingual AI Voice Agent (English • தமிழ் • हिन्दी)

A complete **Banking Sector Multilingual AI Voice Agent** ("Ananya") built to handle inbound and outbound customer calls with a **professional, gentle** tone across **English**, **Tamil**, and **Hindi** (including mid-call switching, Tanglish, and Hinglish).

## Features & Deliverables Covered
- **Working AI Voice Agent (Inbound + Outbound):** Real-time browser microphone STT (`en-IN`, `ta-IN`, `hi-IN`), natural TTS, barge-in interruption handling, silence detection & retry ladder, and permitted audio recording storage.
- **Multilingual & Mid-Call Language Switching:** Seamless switching between English, Tamil (தமிழ்), and Hindi (हिन्दी) without losing customer context.
- **Banking Domain Intelligence:** Handles Home Loans, Personal Loans, Car Loans, MSME/Business Loans, Fixed Deposits, and Credit Cards; extracts customer name, requirement, budget (INR/Lakhs/Crores), interest level, and preferred callback time.
- **Advanced Challenge Support:** Recognizes mid-call requirement changes, contradictory budgets/intent, off-topic questions, and cross-call returning customer memory.
- **Configurable Lead Qualification Engine:** Editable rules in `config/qualification_rules.json` and via the Dashboard **Qualification Rules** tab.
- **Backend APIs & SQLite Database:** Full REST API + persistent `calls`, `turns`, and `leads` tables (`data/banking_voice_agent.db`).
- **Call Analytics Dashboard:** Real-time KPIs, qualification results, failure reasons, language stats, searchable transcript inspector, audio playback, and CSV/JSON export.
- **18 Automated Test Scenarios:** Runnable via CLI (`python tests/test_scenarios.py`) or directly from the **18 Test Scenarios** tab in the UI.
- **Conversation Flow Architecture:** Documented with Mermaid diagrams in `docs/ARCHITECTURE.md`.

---

## Quick Start on Your Laptop

### 1. Run the Application (Zero Mandatory Dependencies)
```powershell
python app.py
```
Open **http://localhost:8000** in Chrome or Microsoft Edge (recommended for built-in English, Tamil, and Hindi Web Speech recognition and TTS).

### 2. Optional: Enable Cloud LLM (Gemini / OpenAI / Groq)
Copy `.env.example` to `.env` and add any key (`GEMINI_API_KEY`, `OPENAI_API_KEY`, or `GROQ_API_KEY`). If left blank, the built-in zero-dependency multilingual banking NLU runs offline automatically.

### 3. Run the 18 Automated Test Scenarios
```powershell
python tests/test_scenarios.py
```

---

## How to Export / Share as a Link to Another Laptop

### Option 1: Share a Live Working URL (No Setup Needed on the Other Laptop)
Keep `python app.py` running on port `8000` and start a tunnel:
```powershell
# Using Cloudflare Tunnel (gives an instant HTTPS link for mic + dashboard)
cloudflared tunnel --url http://localhost:8000

# Or using ngrok
ngrok http 8000
```
Share the generated `https://...` URL, or share a **direct call inspection link** such as:
`https://<your-tunnel-url>/call/CALL-XXXXXXXX`

### Option 2: Share the Project Code Link (GitHub / Cloud Drive)
1. Push this project folder to GitHub (`.gitignore` already excludes `.env` and local `.db` files).
2. Send the GitHub repository URL to the other person.
3. On their laptop:
   ```powershell
   git clone <repo-url>
   cd banking-voice-agent
   python app.py
   ```

---

## Recording the Demo Video (Successful + Failed Handling)
1. Start the server (`python app.py`) and open `http://localhost:8000` in Chrome/Edge.
2. Start screen recording (Windows Game Bar `Win + G` or OBS Studio).
3. **Part A — Successful Multilingual Call:** Start an inbound call → speak/click English Home Loan → switch mid-call to Tamil (`தமிழ்`) → trigger a **Change Requirement** or **Interrupt Agent** → show the live **Qualification Score** reaching `Qualified (Hot)`.
4. **Part B — Failed Conversation Handling:** Start an outbound Hindi call → trigger **Simulate 8s Silence** 3 times (or send 3 unclear inputs) → show graceful disconnect and `silence_timeout` logged in **Call Analytics**.
5. Open **Call Analytics** → click **View** on both calls → show transcripts, failure reasons, and CSV/JSON export.
