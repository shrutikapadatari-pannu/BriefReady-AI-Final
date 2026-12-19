import io
import json
import os
import re
import time
from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request
from google import genai
from google.genai import types
from pypdf import PdfReader
from docx import Document

load_dotenv()

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024  # 5 MB max upload

MODEL_CANDIDATES = [
    os.getenv("GEMINI_MODEL", "gemini-3.8-flash"),
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash-lite",
]

DOMAIN_CHECKLISTS = {
    "General Software": [
        "Core functional features and user roles",
        "Target platform (web, desktop, mobile)",
        "Timeline / target launch date",
        "Design and UI/UX expectations",
        "Content, assets, and hosting ownership",
    ],
    "Web & Mobile App": [
        "Supported platforms (iOS, Android, Responsive Web)",
        "User authentication & role permissions",
        "Third-party APIs, push notifications, or maps",
        "App store deployment / domain & hosting setup",
        "Target launch date and milestone schedule",
    ],
    "E-Commerce": [
        "Product catalog size, variants, and inventory tracking",
        "Payment gateway integration (UPI, cards, wallets)",
        "Shipping, tax calculation, and return/refund workflow",
        "Order tracking and admin inventory dashboard",
        "Launch timeline and domain/SSL hosting",
    ],
    "AI / ML Solution": [
        "Input data format, volume, and data source ownership",
        "Expected model accuracy, latency, and fallback behavior",
        "Privacy, PII handling, and compliance constraints",
        "Model hosting, API quota, and inference budget",
        "Evaluation metrics and acceptance criteria",
    ],
    "Enterprise SaaS": [
        "Multi-tenancy, SSO / RBAC authentication, and audit logs",
        "Subscription billing tiers and user seat limits",
        "Data security, encryption, and compliance standards",
        "SLA uptime expectations and cloud infrastructure",
        "Integration APIs and onboarding timeline",
    ],
}

SYSTEM_INSTRUCTION = """
You are BriefReady, an AI Project Intelligence & Requirements Engineering assistant.
Your job is to audit client project requests with strict accuracy and zero hallucination.

CORE RULES:
1. Never invent timelines, budgets, features, or technical assumptions. Mark any unstated detail as "To be confirmed".
2. Every item in "confirmed" and "unclear" MUST quote an exact supporting substring from the client's request in the "evidence" field.
3. Evaluate the request against the selected Domain Profile checklist.
4. Calculate a realistic quantitative "readiness_score" (integer 0 to 100) based on how well the request covers core scope, timeline, deliverables, and domain-specific technical requirements:
   - 0–39: High Risk (major ambiguity/missing specs)
   - 40–69: Needs Clarification (core idea clear, key specs missing)
   - 70–100: Ready for Development (clear scope, constraints, and acceptance criteria)
5. Return ONLY valid JSON matching this exact schema (no markdown fences, no commentary):
{
  "brief_version": "1.0",
  "domain_profile": "Selected domain name",
  "readiness_score": 45,
  "readiness_verdict": "Needs Clarification",
  "summary": "2-sentence executive summary of the request and key gaps.",
  "confirmed": [
    {"requirement": "Explicitly stated requirement", "evidence": "exact quote from input"}
  ],
  "unclear": [
    {"requirement": "Ambiguous statement", "evidence": "exact quote from input", "clarification_needed": "What needs definition"}
  ],
  "missing": [
    {"item": "Missing requirement or decision", "impact": "Why this matters before coding"}
  ],
  "vague_words": [
    {"term": "exact vague word/phrase", "reason": "Why it is subjective", "question_to_ask": "Specific measurable alternative"}
  ],
  "domain_audit": [
    {"checkpoint": "Domain checklist item", "status": "Confirmed | Unclear | Missing", "note": "Brief finding"}
  ],
  "project_brief": {
    "title": "Clear project title",
    "objective": "Primary business/project goal",
    "confirmed_scope": ["Confirmed feature 1", "Confirmed feature 2"],
    "timeline": "Explicit timeline or To be confirmed",
    "constraints": "Explicit budget/tech constraints or To be confirmed",
    "acceptance_criteria": ["Testable criterion 1", "Testable criterion 2"]
  },
  "deliverables": [
    {"item": "Deliverable name", "status": "Confirmed | To be confirmed"}
  ],
  "client_questions": [
    {"id": "q1", "priority": "High | Medium | Low", "question": "Clear question for the client"}
  ]
}
"""


def get_client():
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is missing in environment variables.")
    return genai.Client(api_key=api_key)


def clean_and_parse_json(raw_text: str) -> dict:
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_text.strip(), flags=re.IGNORECASE)
    return json.loads(cleaned)


def generate_with_fallback(prompt: str) -> dict:
    client = get_client()
    last_error = None

    for model_id in MODEL_CANDIDATES:
        for _ in range(2):
            try:
                response = client.models.generate_content(
                    model=model_id,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        system_instruction=SYSTEM_INSTRUCTION,
                        temperature=0.2,
                        response_mime_type="application/json",
                    ),
                )
                return clean_and_parse_json(response.text)
            except Exception as exc:
                last_error = exc
                err_str = str(exc)
                if "503" in err_str or "429" in err_str or "UNAVAILABLE" in err_str:
                    time.sleep(1.5)
                    continue
                raise exc

    raise RuntimeError(f"All Gemini models are temporarily busy. Please try again in a few seconds. ({last_error})")


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/extract-file", methods=["POST"])
def extract_file():
    if "file" not in request.files:
        return jsonify({"error": "No file uploaded."}), 400

    uploaded = request.files["file"]
    filename = (uploaded.filename or "").lower()

    if not filename:
        return jsonify({"error": "Invalid file name."}), 400

    try:
        file_bytes = uploaded.read()
        extracted_text = ""

        if filename.endswith(".txt") or filename.endswith(".md"):
            extracted_text = file_bytes.decode("utf-8", errors="ignore")
        elif filename.endswith(".pdf"):
            reader = PdfReader(io.BytesIO(file_bytes))
            pages = [page.extract_text() or "" for page in reader.pages]
            extracted_text = "\n".join(pages)
        elif filename.endswith(".docx"):
            doc = Document(io.BytesIO(file_bytes))
            paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
            extracted_text = "\n".join(paragraphs)
        else:
            return jsonify({"error": "Unsupported format. Please upload a .pdf, .docx, or .txt file."}), 400

        extracted_text = extracted_text.strip()
        if len(extracted_text) < 15:
            return jsonify({"error": "Could not extract enough readable text from this file."}), 400

        return jsonify({"text": extracted_text, "filename": uploaded.filename})
    except Exception as exc:
        return jsonify({"error": f"Failed to read document: {str(exc)}"}), 500


@app.route("/api/analyze", methods=["POST"])
def analyze():
    data = request.get_json(silent=True) or {}
    raw_request = (data.get("request_text") or "").strip()
    domain_profile = (data.get("domain_profile") or "General Software").strip()

    if len(raw_request) < 15:
        return jsonify({"error": "Please enter at least 15 characters describing the project request."}), 400

    checklist = DOMAIN_CHECKLISTS.get(domain_profile, DOMAIN_CHECKLISTS["General Software"])
    prompt = (
        f"Selected Domain Profile: {domain_profile}\n"
        f"Domain Technical Checklist to Audit:\n- " + "\n- ".join(checklist) + "\n\n"
        f"Client Project Request:\n\"\"\"\n{raw_request}\n\"\"\""
    )

    try:
        result = generate_with_fallback(prompt)
        result["brief_version"] = "1.0"
        result["domain_profile"] = domain_profile
        return jsonify(result)
    except RuntimeError as err:
        return jsonify({"error": str(err)}), 500
    except Exception as exc:
        return jsonify({"error": f"AI analysis failed: {str(exc)}"}), 502


@app.route("/api/regenerate", methods=["POST"])
def regenerate():
    data = request.get_json(silent=True) or {}
    raw_request = (data.get("request_text") or "").strip()
    domain_profile = (data.get("domain_profile") or "General Software").strip()
    clarifications = data.get("clarifications") or []

    if not raw_request:
        return jsonify({"error": "Original project request is required."}), 400

    answered = [
        c for c in clarifications
        if (c.get("answer") or "").strip()
    ]
    if not answered:
        return jsonify({"error": "Please enter at least one client answer before regenerating Brief v2.0."}), 400

    checklist = DOMAIN_CHECKLISTS.get(domain_profile, DOMAIN_CHECKLISTS["General Software"])
    qa_block = "\n".join(
        f"- Q: {item.get('question', '')}\n  Client Answer: {item.get('answer', '').strip()}"
        for item in answered
    )

    prompt = (
        f"Selected Domain Profile: {domain_profile}\n"
        f"Domain Technical Checklist:\n- " + "\n- ".join(checklist) + "\n\n"
        f"Original Client Project Request:\n\"\"\"\n{raw_request}\n\"\"\"\n\n"
        f"CONFIRMED CLIENT CLARIFICATIONS (Merge these into Brief Version 2.0, replacing 'To be confirmed' where answered, "
        f"updating the readiness_score upward accordingly, and removing resolved items from missing/unclear):\n"
        f"{qa_block}"
    )

    try:
        result = generate_with_fallback(prompt)
        result["brief_version"] = "2.0"
        result["domain_profile"] = domain_profile
        return jsonify(result)
    except RuntimeError as err:
        return jsonify({"error": str(err)}), 500
    except Exception as exc:
        return jsonify({"error": f"Brief v2.0 regeneration failed: {str(exc)}"}), 502


if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)