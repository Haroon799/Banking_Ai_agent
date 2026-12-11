# Demo Video Recording Guide (Successful & Failed Conversation Handling)

## Setup (30 seconds)
1. Open PowerShell in the project folder and start the server:
   ```powershell
   python app.py
   ```
2. Open **http://localhost:8000** in Microsoft Edge or Google Chrome.
3. Start screen recording via **Windows Game Bar (`Win + G`)** or **OBS Studio**.

## Scene 1: Successful Multilingual Banking Call (EN → TA → HI + Advanced Challenge)
1. Keep **Call Direction = Inbound**, **Language = English**, and check **Permitted Audio Sample Recording**.
2. Click **Start Voice Call** — Ananya greets you warmly aloud.
3. Click **`EN: Home Loan 45L`** (or speak into the microphone) — show **Customer Intelligence** extracting Name, Home Loan, ₹45.0 Lakhs, and Callback Time.
4. Click **`TA: Switch to Tamil`** — show Ananya switching to Tamil (`தமிழ்`) mid-call without losing prior details.
5. Click **`Change Requirement`** or **`Contradiction (Budget)`** — show **Context Revisions & Contradictions** updating cleanly.
6. Click **✋ Interrupt Agent (Barge-In)** while Ananya speaks — show TTS stopping immediately and Ananya acknowledging politely.
7. Click **End Call**.

## Scene 2: Failed Conversation Handling (Silence Timeout & Recovery)
1. Switch **Call Direction = Outbound** and **Language = Hindi**.
2. Click **Start Voice Call**.
3. Click **⏳ Simulate 8s Silence** 3 times — show retry 1, retry 2, and automatic graceful termination (`status = failed`, `failure_reason = silence_timeout`).

## Scene 3: Call Analytics Dashboard, Export & Shareable Link
1. Open the **Call Analytics** tab — highlight Qualification Rate, Failure Reasons, and Language Breakdown.
2. Click **View** on both the Successful and Failed calls to inspect full transcripts.
3. Click **Copy Direct Link** (`/call/CALL-XXXXXXXX`) and **⬇ Export CSV** to demonstrate sharing & reporting.
