document.addEventListener("DOMContentLoaded", () => {
  const homeScreen = document.getElementById("homeScreen");
  const appShell = document.getElementById("appShell");
  const enterWorkspaceBtn = document.getElementById("enterWorkspaceBtn");

  const backBtn = document.getElementById("backBtn");
  const newRequestBtn = document.getElementById("newRequestBtn");
  const stepIndicator = document.getElementById("stepIndicator");

  const inputView = document.getElementById("inputView");
  const resultsView = document.getElementById("resultsView");

  const domainSelect = document.getElementById("domainSelect");
  const rfpFileInput = document.getElementById("rfpFileInput");
  const uploadTriggerBtn = document.getElementById("uploadTriggerBtn");
  const uploadedFileName = document.getElementById("uploadedFileName");

  const requestInput = document.getElementById("requestInput");
  const loadSampleBtn = document.getElementById("loadSampleBtn");
  const charCount = document.getElementById("charCount");
  const inputError = document.getElementById("inputError");
  const analyzeBtn = document.getElementById("analyzeBtn");
  const analyzeBtnText = document.getElementById("analyzeBtnText");

  const regenerateBtn = document.getElementById("regenerateBtn");
  const regenerateBtnText = document.getElementById("regenerateBtnText");
  const clarificationError = document.getElementById("clarificationError");

  const copyBriefBtn = document.getElementById("copyBriefBtn");
  const downloadTxtBtn = document.getElementById("downloadTxtBtn");
  const downloadMdBtn = document.getElementById("downloadMdBtn");
  const exportPdfBtn = document.getElementById("exportPdfBtn");

  let currentReportData = null;
  let lastRequestText = "";

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function enterWorkspace() {
    homeScreen.classList.add("hidden");
    appShell.classList.remove("hidden");
  }

  enterWorkspaceBtn.addEventListener("click", enterWorkspace);

  function showInputView() {
    resultsView.classList.add("hidden");
    inputView.classList.remove("hidden");
    backBtn.classList.add("hidden");
    newRequestBtn.classList.add("hidden");
    stepIndicator.textContent = "Step 01 • Requirement Intake";
  }

  function showResultsView() {
    inputView.classList.add("hidden");
    resultsView.classList.remove("hidden");
    backBtn.classList.remove("hidden");
    newRequestBtn.classList.remove("hidden");
    stepIndicator.textContent = "Step 02 • Executive Intelligence Report";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  backBtn.addEventListener("click", showInputView);

  newRequestBtn.addEventListener("click", () => {
    requestInput.value = "";
    uploadedFileName.textContent = "No file attached";
    charCount.textContent = "0 characters (minimum 15)";
    inputError.classList.add("hidden");
    currentReportData = null;
    showInputView();
  });

  requestInput.addEventListener("input", () => {
    const len = requestInput.value.trim().length;
    charCount.textContent = `${len} characters (minimum 15)`;
    if (len >= 15) inputError.classList.add("hidden");
  });

  loadSampleBtn.addEventListener("click", () => {
    domainSelect.value = "E-Commerce";
    requestInput.value =
      "I want to build an online shopping website for my clothing business. Customers should be able to view different clothes and purchase products. The website should look modern and attractive. I want it completed as soon as possible.";
    requestInput.dispatchEvent(new Event("input"));
  });

  // Multi-Format Document Upload (.pdf, .docx, .txt)
  uploadTriggerBtn.addEventListener("click", () => rfpFileInput.click());

  rfpFileInput.addEventListener("change", async () => {
    const file = rfpFileInput.files[0];
    if (!file) return;

    uploadedFileName.textContent = `Extracting ${file.name}...`;
    inputError.classList.add("hidden");

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/extract-file", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not extract file text.");
      }
      requestInput.value = data.text;
      requestInput.dispatchEvent(new Event("input"));
      uploadedFileName.textContent = `Loaded: ${data.filename}`;
    } catch (err) {
      uploadedFileName.textContent = "Upload failed";
      inputError.textContent = err.message;
      inputError.classList.remove("hidden");
    }
  });

  // Initial Analysis (Brief v1.0)
  analyzeBtn.addEventListener("click", async () => {
    const text = requestInput.value.trim();
    if (text.length < 15) {
      inputError.textContent = "Please enter at least 15 characters describing the project request.";
      inputError.classList.remove("hidden");
      return;
    }

    inputError.classList.add("hidden");
    analyzeBtn.disabled = true;
    analyzeBtnText.textContent = "Analysing Request...";
    lastRequestText = text;

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request_text: text,
          domain_profile: domainSelect.value,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Analysis failed.");
      }
      currentReportData = data;
      renderReport(data);
      showResultsView();
    } catch (err) {
      inputError.textContent = err.message;
      inputError.classList.remove("hidden");
    } finally {
      analyzeBtn.disabled = false;
      analyzeBtnText.textContent = "Analyse Request →";
    }
  });

  // Interactive Client Clarification Loop -> Regenerate Brief v2.0
  regenerateBtn.addEventListener("click", async () => {
    if (!currentReportData) return;
    const answerInputs = document.querySelectorAll(".client-answer-input");
    const clarifications = [];

    answerInputs.forEach((input) => {
      clarifications.push({
        question: input.dataset.question,
        answer: input.value.trim(),
      });
    });

    const hasAnyAnswer = clarifications.some((c) => c.answer.length > 0);
    if (!hasAnyAnswer) {
      clarificationError.textContent = "Enter at least one client answer above before regenerating Brief v2.0.";
      clarificationError.classList.remove("hidden");
      return;
    }

    clarificationError.classList.add("hidden");
    regenerateBtn.disabled = true;
    regenerateBtnText.textContent = "Generating Brief v2.0...";

    try {
      const res = await fetch("/api/regenerate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request_text: lastRequestText,
          domain_profile: currentReportData.domain_profile || domainSelect.value,
          clarifications,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Regeneration failed.");
      }
      currentReportData = data;
      renderReport(data);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      clarificationError.textContent = err.message;
      clarificationError.classList.remove("hidden");
    } finally {
      regenerateBtn.disabled = false;
      regenerateBtnText.textContent = "↻ Regenerate Brief (v2.0)";
    }
  });

  function renderReport(data) {
    const score = Number(data.readiness_score) || 0;
    const scoreRing = document.getElementById("scoreRing");
    document.getElementById("readinessScoreValue").textContent = `${score}%`;

    if (score >= 70) {
      scoreRing.style.borderColor = "#059669";
      scoreRing.style.color = "#059669";
    } else if (score >= 40) {
      scoreRing.style.borderColor = "#d97706";
      scoreRing.style.color = "#d97706";
    } else {
      scoreRing.style.borderColor = "#dc2626";
      scoreRing.style.color = "#dc2626";
    }

    const version = data.brief_version || "1.0";
    document.getElementById("briefVersionBadge").textContent = `Brief v${version}`;
    document.getElementById("editorVersionTag").textContent = `v${version}`;
    document.getElementById("domainBadge").textContent = data.domain_profile || "General Software";
    document.getElementById("auditDomainLabel").textContent = data.domain_profile || "General Software";
    document.getElementById("readinessVerdictTitle").textContent =
      `Brief Readiness: ${score}% — ${data.readiness_verdict || "Evaluated"}`;
    document.getElementById("executiveSummary").textContent = data.summary || "";

    const confirmed = data.confirmed || [];
    const unclear = data.unclear || [];
    const missing = data.missing || [];
    const vague = data.vague_words || [];

    document.getElementById("kpiConfirmed").textContent = confirmed.length;
    document.getElementById("kpiUnclear").textContent = unclear.length;
    document.getElementById("kpiMissing").textContent = missing.length;
    document.getElementById("kpiVague").textContent = vague.length;

    document.getElementById("originalRequestDisplay").textContent = lastRequestText;

    // Confirmed
    document.getElementById("confirmedList").innerHTML = confirmed.length
      ? confirmed
          .map(
            (c) => `<li><strong>${escapeHtml(c.requirement)}</strong>
              <span class="evidence-quote">"${escapeHtml(c.evidence)}"</span></li>`
          )
          .join("")
      : "<li>No explicit requirements confirmed yet.</li>";

    // Unclear
    document.getElementById("unclearList").innerHTML = unclear.length
      ? unclear
          .map(
            (u) => `<li><strong>${escapeHtml(u.requirement)}</strong> — ${escapeHtml(u.clarification_needed)}
              <span class="evidence-quote">"${escapeHtml(u.evidence)}"</span></li>`
          )
          .join("")
      : "<li>No unclear requirements remaining.</li>";

    // Missing
    document.getElementById("missingList").innerHTML = missing.length
      ? missing
          .map(
            (m) => `<li><strong>${escapeHtml(m.item)}</strong><br><small>${escapeHtml(m.impact)}</small></li>`
          )
          .join("")
      : "<li>No critical missing decisions detected.</li>";

    // Vague Words
    document.getElementById("vagueList").innerHTML = vague.length
      ? vague
          .map(
            (v) => `<li><strong>"${escapeHtml(v.term)}"</strong> — ${escapeHtml(v.reason)}<br>
              <small>Ask: ${escapeHtml(v.question_to_ask)}</small></li>`
          )
          .join("")
      : "<li>No subjective buzzwords detected.</li>";

    // Domain Audit
    const audit = data.domain_audit || [];
    document.getElementById("domainAuditGrid").innerHTML = audit
      .map((a) => {
        const cls =
          a.status === "Confirmed"
            ? "badge-green"
            : a.status === "Unclear"
            ? "badge-amber"
            : "badge-red";
        return `<div class="audit-item">
          <div class="audit-top">
            <span>${escapeHtml(a.checkpoint)}</span>
            <span class="badge ${cls}">${escapeHtml(a.status)}</span>
          </div>
          <small>${escapeHtml(a.note)}</small>
        </div>`;
      })
      .join("");

    // Client Questions with Answer Inputs
    const questions = data.client_questions || [];
    document.getElementById("questionsList").innerHTML = questions
      .map(
        (q, idx) => `<div class="question-row">
          <div class="question-header">
            <span class="priority-pill priority-${escapeHtml(q.priority || "Medium")}">${escapeHtml(q.priority || "Medium")}</span>
            <span>${idx + 1}. ${escapeHtml(q.question)}</span>
          </div>
          <input
            type="text"
            class="client-answer-input"
            data-question="${escapeHtml(q.question)}"
            placeholder="Type client's response here to merge into Brief v2.0..."
          />
        </div>`
      )
      .join("");

    // Editable Project Brief
    const brief = data.project_brief || {};
    const scopeItems = (brief.confirmed_scope || [])
      .map((s) => `<li>${escapeHtml(s)}</li>`)
      .join("");
    const criteriaItems = (brief.acceptance_criteria || [])
      .map((ac) => `<li>${escapeHtml(ac)}</li>`)
      .join("");

    document.getElementById("editableBrief").innerHTML = `
      <div class="brief-section">
        <h4>Project Title</h4>
        <p><strong>${escapeHtml(brief.title || "Untitled Project")}</strong></p>
      </div>
      <div class="brief-section">
        <h4>Objective</h4>
        <p>${escapeHtml(brief.objective || "To be confirmed")}</p>
      </div>
      <div class="brief-section">
        <h4>Confirmed Scope</h4>
        <ul>${scopeItems || "<li>To be confirmed</li>"}</ul>
      </div>
      <div class="brief-section">
        <h4>Timeline</h4>
        <p>${escapeHtml(brief.timeline || "To be confirmed")}</p>
      </div>
      <div class="brief-section">
        <h4>Constraints</h4>
        <p>${escapeHtml(brief.constraints || "To be confirmed")}</p>
      </div>
      <div class="brief-section">
        <h4>Acceptance Criteria</h4>
        <ul>${criteriaItems || "<li>To be confirmed</li>"}</ul>
      </div>
    `;

    // Deliverables Checklist
    const deliverables = data.deliverables || [];
    document.getElementById("deliverablesList").innerHTML = deliverables
      .map((d) => {
        const isConfirmed = (d.status || "").toLowerCase() === "confirmed";
        return `<li>
          <span>${escapeHtml(d.item)}</span>
          <span class="badge ${isConfirmed ? "badge-green" : "badge-amber"}">${escapeHtml(d.status)}</span>
        </li>`;
      })
      .join("");
  }

  // Copy Brief
  copyBriefBtn.addEventListener("click", async () => {
    const text = document.getElementById("editableBrief").innerText;
    await navigator.clipboard.writeText(text);
    const original = copyBriefBtn.textContent;
    copyBriefBtn.textContent = "✓ Copied!";
    setTimeout(() => (copyBriefBtn.textContent = original), 1800);
  });

  // Download .txt Report
  downloadTxtBtn.addEventListener("click", () => {
    if (!currentReportData) return;
    const briefText = document.getElementById("editableBrief").innerText;
    const content = [
      `BRIEFREADY — EXECUTIVE INTELLIGENCE REPORT (v${currentReportData.brief_version || "1.0"})`,
      `Domain Profile: ${currentReportData.domain_profile || "General Software"}`,
      `Brief Readiness Score: ${currentReportData.readiness_score || 0}% (${currentReportData.readiness_verdict || ""})`,
      `\nSUMMARY:\n${currentReportData.summary || ""}`,
      `\nORIGINAL CLIENT REQUEST:\n${lastRequestText}`,
      `\nSTRUCTURED PROJECT BRIEF:\n${briefText}`,
    ].join("\n");

    triggerDownload(content, `BriefReady_Report_v${currentReportData.brief_version || "1.0"}.txt`, "text/plain");
  });

  // Download Formatted SOW (.md)
  downloadMdBtn.addEventListener("click", () => {
    if (!currentReportData) return;
    const b = currentReportData.project_brief || {};
    const deliverables = (currentReportData.deliverables || [])
      .map((d) => `- [${d.status === "Confirmed" ? "x" : " "}] **${d.item}** _(${d.status})_`)
      .join("\n");
    const questions = (currentReportData.client_questions || [])
      .map((q, i) => `${i + 1}. **[${q.priority}]** ${q.question}`)
      .join("\n");

    const md = [
      `# Statement of Work (SOW) — ${b.title || "Project Brief"}`,
      `**Brief Version:** v${currentReportData.brief_version || "1.0"} | **Domain:** ${currentReportData.domain_profile || "General Software"} | **Readiness Score:** ${currentReportData.readiness_score || 0}%`,
      `\n## 1. Executive Summary\n${currentReportData.summary || ""}`,
      `\n## 2. Project Objective\n${b.objective || "To be confirmed"}`,
      `\n## 3. Confirmed Scope\n${(b.confirmed_scope || ["To be confirmed"]).map((s) => `- ${s}`).join("\n")}`,
      `\n## 4. Deliverables Checklist\n${deliverables || "- To be confirmed"}`,
      `\n## 5. Timeline & Constraints\n- **Timeline:** ${b.timeline || "To be confirmed"}\n- **Constraints:** ${b.constraints || "To be confirmed"}`,
      `\n## 6. Acceptance Criteria\n${(b.acceptance_criteria || ["To be confirmed"]).map((a) => `- ${a}`).join("\n")}`,
      `\n## 7. Open Client Clarification Questions\n${questions || "None remaining."}`,
      `\n---\n*Generated by BriefReady — AI Project Intelligence (Team Techsphere)*`,
    ].join("\n");

    triggerDownload(md, `BriefReady_SOW_v${currentReportData.brief_version || "1.0"}.md`, "text/markdown");
  });

  // Export SOW (PDF via Print-Ready Window)
  exportPdfBtn.addEventListener("click", () => {
    if (!currentReportData) return;
    const briefHtml = document.getElementById("editableBrief").innerHTML;
    const deliverablesHtml = document.getElementById("deliverablesList").innerHTML;
    const printWin = window.open("", "_blank", "width=850,height=900");
    printWin.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Statement of Work — BriefReady v${escapeHtml(currentReportData.brief_version || "1.0")}</title>
        <style>
          body { font-family: Arial, sans-serif; color: #0f172a; padding: 36px; line-height: 1.55; }
          .header { border-bottom: 2px solid #2563eb; padding-bottom: 12px; margin-bottom: 20px; }
          .meta { font-size: 13px; color: #475569; }
          h1 { margin: 0 0 6px; font-size: 22px; }
          h4 { color: #2563eb; text-transform: uppercase; font-size: 12px; margin: 16px 0 4px; }
          ul { padding-left: 20px; }
          li { margin-bottom: 6px; }
          .footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #cbd5e1; font-size: 12px; color: #64748b; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>Statement of Work (SOW) — BriefReady v${escapeHtml(currentReportData.brief_version || "1.0")}</h1>
          <div class="meta">
            Domain Profile: <strong>${escapeHtml(currentReportData.domain_profile || "General Software")}</strong> |
            Brief Readiness Score: <strong>${escapeHtml(currentReportData.readiness_score || 0)}%</strong>
          </div>
        </div>
        ${briefHtml}
        <h4>Deliverables Checklist</h4>
        <ul>${deliverablesHtml}</ul>
        <div class="footer">Generated by BriefReady • Team Techsphere — CodeEncoders Hackathon</div>
        <script>window.onload = function() { window.print(); };<\/script>
      </body>
      </html>
    `);
    printWin.document.close();
  });

  function triggerDownload(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
});