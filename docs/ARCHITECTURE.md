# AuraTrust Bank — Conversation Flow Architecture

## 1. End-to-End Real-Time Voice & Intelligence Flow

```mermaid
flowchart TD
    A["Customer Audio / Browser Mic (en-IN / ta-IN / hi-IN)"] --> B{"Barge-In / Interruption?"}
    B -- Yes --> C["Cancel Active TTS & Log Interruption"]
    B -- No --> D{"Silence > 8s?"}
    C --> E["Speech-to-Text / Turn Input"]
    D -- Yes --> F["Silence Retry Ladder (8s -> 16s -> 24s Disconnect)"]
    F -- "Retries <= 2" --> G["Gentle Multilingual Check-In Prompt"]
    F -- "Retries > 2" --> H["End Call: failed (silence_timeout)"]
    D -- No --> E

    E --> I["Language Detector (EN / TA / HI + Tanglish & Hinglish)"]
    I --> J{"Unclear / Noisy Input?"}
    J -- "Yes (Retries < 3)" --> K["Polite Rephrase Prompt"]
    J -- "Yes (Retries >= 3)" --> L["End Call: failed (asr_comprehension_failure)"]
    J -- No --> M["Banking NLU / Optional Cloud LLM"]

    M --> N{"Edge Case Detected?"}
    N -- "Requirement Change" --> O["Archive Old Product -> Update Record"]
    N -- "Contradiction" --> P["Ask Gentle Clarifying Question (Pending State)"]
    N -- "Off-Topic Question" --> Q["Brief Polite Reply + Steer Back to Banking"]
    N -- "Normal Discovery" --> R["Extract Name, Product, Budget, Interest, Callback"]

    O --> S["Configurable Rule Engine (qualification_rules.json)"]
    P --> S
    Q --> S
    R --> S

    S --> T["SQLite Memory (calls, turns, leads) + Analytics Dashboard"]
    T --> U["Text-to-Speech (en-IN / ta-IN / hi-IN) — Professional & Gentle"]
```

## 2. Backend REST API Reference

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Server health and supported languages |
| `POST` | `/api/calls/start` | Start inbound or outbound call, recalls returning customer context by phone |
| `POST` | `/api/calls/{id}/turn` | Process customer utterance (`text`, `interrupted`), detect language switch, extract slots |
| `POST` | `/api/calls/{id}/silence` | Trigger silence retry ladder (`8s` → `16s` → `24s` `silence_timeout`) |
| `POST` | `/api/calls/{id}/end` | Finalize call, compute duration, qualification score, and summary |
| `POST` | `/api/calls/{id}/audio` | Store permitted `.webm`/`.wav` recording when `recording_permitted=true` |
| `GET` | `/api/calls/{id}/audio` | Stream stored permitted audio sample |
| `GET` | `/api/calls` | List & filter calls (`status`, `qualification_status`, `direction`, `search`) |
| `GET` | `/api/analytics` | Aggregate KPIs, qualification breakdown, failure reasons, language stats |
| `GET` | `/api/calls/export.csv` | Download full analytics report as CSV |
| `GET` | `/api/calls/export.json` | Download full analytics + transcripts as JSON |
| `GET` / `PUT` | `/api/rules` | View or update configurable qualification rules and re-score leads |
| `GET` / `POST` | `/api/scenarios` & `/api/scenarios/run` | List and execute all 18 banking test conversation scenarios |

## 3. Advanced Challenge Handling

1. **Mid-Call Requirement Change:** If a customer switches products (e.g., Personal Loan → Home Loan), the previous product and budget are appended to `leads.revisions_json`, the active slots are updated, `customer_name` and `preferred_callback_time` are preserved, and lead qualification is re-computed immediately.
2. **Contradictory Information:**
   - **Budget shifts ≥ 3×** without an explicit product change trigger `pending_clarification = {"type": "budget", ...}`. Ananya gently asks which figure to record before overwriting.
   - **Opt-out after prior callback/high interest** triggers `pending_clarification = {"type": "interest"}` so Ananya respectfully confirms whether to close or reschedule.
3. **Unrelated / Off-Topic Questions:** Recognized without clearing extracted slots; Ananya responds politely and guides back to the next missing qualification field.
4. **Cross-Call Memory:** Starting a new call with an existing `customer_phone` automatically greets the returning customer by name and recalls their prior banking requirement.
