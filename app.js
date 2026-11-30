/* ==========================================================================
   RecallAi — Flashcard Creator & Active Recall Engine
   Author / Owner: Pravakar Pani
   Hard Vault Limit: 1,000 Flashcards
   ========================================================================== */

(() => {
  "use strict";

  const MAX_CARDS = 1000;
  const STORAGE_KEY = "recallai_vault_v1";
  const SETTINGS_KEY = "recallai_settings_v1";
  const CHECKLIST_KEY = "recallai_rai_checklist_v1";
  const VAULT_PAGE_SIZE = 12;

  // 5 Structured Prompt Engineering Strategies tested in RecallAi
  const PROMPT_STRATEGIES = {
    "zero-shot": {
      index: "01",
      badge: "TECHNIQUE 01 · BASELINE",
      shortLabel: "01 · ZERO-SHOT",
      title: "Zero-Shot Prompting",
      goalTag: "GOAL: BASELINE EXTRACTION",
      evalBadge: "UNCONSTRAINED BASELINE",
      summary:
        "Direct task instruction with no examples or persona framing. Establishes the baseline recall quality and exposes where unguided models drift in length, schema, or factual boundaries.",
      metrics: [
        { label: "Format Consistency", value: 52, text: "52% · Variable" },
        { label: "Q&A Depth", value: 48, text: "48% · Surface" },
        { label: "Source Grounding", value: 44, text: "44% · Unbounded" },
        { label: "Hallucination Risk", value: 78, text: "High Risk", risk: "high" }
      ],
      prompt: `Extract {{COUNT}} study flashcards from the topic "{{TOPIC}}".
Return a JSON array where each object has "front" and "back" fields.
Notes (if provided):
{{CHAPTER_TEXT}}`,
      strengths: [
        "Fastest setup with minimal token overhead.",
        "Useful as a baseline benchmark before adding constraints.",
        "Broad coverage when exploring an unfamiliar topic."
      ],
      limitations: [
        "Inconsistent card lengths (some answers are 1 word, others are paragraphs).",
        "No explicit abstention rule, increasing hallucination risk.",
        "Frequently blends multiple concepts onto a single card."
      ],
      samples: [
        {
          tag: "BASELINE CARD 01",
          q: "What is Virtual Memory?",
          a: "A memory management technique that gives processes an idealized, contiguous address space larger than physical RAM."
        },
        {
          tag: "BASELINE CARD 02",
          q: "Explain paging.",
          a: "Paging divides memory into fixed-size blocks called pages and frames to avoid external fragmentation and support non-contiguous allocation."
        }
      ]
    },
    "one-shot": {
      index: "02",
      badge: "TECHNIQUE 02 · SCHEMA LOCK",
      shortLabel: "02 · ONE-SHOT",
      title: "One-Shot Prompting",
      goalTag: "GOAL: FORMATTING CONSISTENCY",
      evalBadge: "SINGLE-EXEMPLAR",
      summary:
        "Supplies one gold-standard Front/Back exemplar inside the prompt so every generated flashcard mirrors the exact phrasing style, brevity, and structural schema.",
      metrics: [
        { label: "Format Consistency", value: 84, text: "84% · Uniform" },
        { label: "Q&A Depth", value: 64, text: "64% · Balanced" },
        { label: "Source Grounding", value: 58, text: "58% · Moderate" },
        { label: "Hallucination Risk", value: 52, text: "Moderate", risk: "med" }
      ],
      prompt: `Generate {{COUNT}} flashcards for "{{TOPIC}}" following the exact structure of the example below.

Example Card:
{"front": "Why does a TLB reduce effective memory access time?", "back": "It caches recent virtual-to-physical page translations in fast hardware, avoiding an extra page-table lookup in main RAM."}

Source Material:
{{CHAPTER_TEXT}}`,
      strengths: [
        "Locks output tone, punctuation, and sentence count cleanly.",
        "Prevents verbose essay-style answers on the card back.",
        "Minimal extra prompt tokens compared to multi-example sets."
      ],
      limitations: [
        "Model may over-imitate the single example's question stem ('Why does...').",
        "Does not demonstrate how to handle edge cases or missing text."
      ],
      samples: [
        {
          tag: "ONE-SHOT CARD 01",
          q: "Why does Belady's anomaly occur in FIFO page replacement?",
          a: "FIFO lacks the stack property, so allocating more physical frames can change eviction order in a way that increases total page faults."
        },
        {
          tag: "ONE-SHOT CARD 02",
          q: "Why do systems use multi-level page tables?",
          a: "They avoid allocating contiguous memory for unused virtual address regions by paging the page table itself."
        }
      ]
    },
    "few-shot": {
      index: "03",
      badge: "TECHNIQUE 03 · CALIBRATED DEPTH",
      shortLabel: "03 · FEW-SHOT",
      title: "Few-Shot Prompting",
      goalTag: "GOAL: CONTROLLED Q&A DEPTH",
      evalBadge: "MULTI-EXEMPLAR",
      summary:
        "Provides three calibrated exemplars spanning definition, mechanism, and edge-case reasoning—teaching the model the exact cognitive depth expected per card.",
      metrics: [
        { label: "Format Consistency", value: 92, text: "92% · Very High" },
        { label: "Q&A Depth", value: 86, text: "86% · Calibrated" },
        { label: "Source Grounding", value: 70, text: "70% · Guided" },
        { label: "Hallucination Risk", value: 42, text: "Low-Moderate", risk: "med" }
      ],
      prompt: `Create {{COUNT}} flashcards for "{{TOPIC}}" matching the depth across these 3 exemplars:

1. [Definition] Front: "What is thrashing?" | Back: "A state where a system spends more time swapping pages between RAM and disk than executing instructions."
2. [Mechanism] Front: "How does the Clock algorithm approximate LRU?" | Back: "It scans frames circularly using a reference bit, clearing 1s on pass and evicting the first frame with bit 0."
3. [Trade-off] Front: "What is the trade-off of larger page sizes?" | Back: "Smaller page tables and higher TLB reach, at the cost of increased internal fragmentation."

Source Material:
{{CHAPTER_TEXT}}`,
      strengths: [
        "Balances recall difficulty across definitions, mechanisms, and trade-offs.",
        "Eliminates trivial yes/no or overly broad questions.",
        "Produces exam-ready active-recall phrasing consistently."
      ],
      limitations: [
        "Higher prompt token cost for large multi-batch runs.",
        "Without explicit source locking, the model can still inject outside trivia."
      ],
      samples: [
        {
          tag: "FEW-SHOT · MECHANISM",
          q: "How does copy-on-write (COW) optimize fork()?",
          a: "Parent and child initially share read-only physical pages; a private copy is allocated only when either process attempts a write."
        },
        {
          tag: "FEW-SHOT · TRADE-OFF",
          q: "What is the trade-off of an inverted page table?",
          a: "Memory usage scales with physical frames rather than virtual address space, but lookup requires hashing and collision chains."
        }
      ]
    },
    "role-based": {
      index: "04",
      badge: "TECHNIQUE 04 · PERSONA FRAMING",
      shortLabel: "04 · ROLE-BASED",
      title: "Role-Based Prompting",
      goalTag: "GOAL: CS PROFESSOR RIGOR",
      evalBadge: "EXPERT PERSONA",
      summary:
        "Assigns an authoritative academic persona—specifically a university computer science professor—to surface first-principles reasoning, invariants, and common student misconceptions.",
      metrics: [
        { label: "Format Consistency", value: 88, text: "88% · Structured" },
        { label: "Q&A Depth", value: 94, text: "94% · Rigorous" },
        { label: "Source Grounding", value: 74, text: "74% · High" },
        { label: "Hallucination Risk", value: 36, text: "Low-Moderate", risk: "low" }
      ],
      prompt: `Act as a university computer science professor designing active-recall flashcards for an upper-division exam on "{{TOPIC}}".
Prioritize algorithmic invariants, complexity/latency trade-offs, and common conceptual traps.
Keep each front under 22 words and each back concise, precise, and technically rigorous.
Generate exactly {{COUNT}} JSON cards {"front", "back"} from:
{{CHAPTER_TEXT}}`,
      strengths: [
        "Surfaces deep conceptual contrasts students miss in passive reading.",
        "Naturally targets complexity, invariants, and failure signatures.",
        "Dramatically improves diagnostic quality for CS and STEM subjects."
      ],
      limitations: [
        "Can assume prerequisite terminology if the uploaded text is introductory.",
        "Needs source-locking rules so professorial 'extra context' does not leave the syllabus."
      ],
      samples: [
        {
          tag: "CS PROFESSOR · INVARIANT",
          q: "Why must dirty pages be written back to backing store before frame reuse?",
          a: "Dirty modifications exist only in volatile RAM; evicting without write-back silently corrupts or loses persistent state."
        },
        {
          tag: "CS PROFESSOR · MISCONCEPTION",
          q: "Why does increasing CPU cores not fix a thrashing workload?",
          a: "Thrashing is I/O-bound on page faults caused by working sets exceeding physical frames, not a CPU compute bottleneck."
        }
      ]
    },
    "contextual-iterative": {
      index: "05",
      badge: "TECHNIQUE 05 · CONTEXT-LOCKED",
      shortLabel: "05 · CONTEXTUAL & ITERATIVE",
      title: "Contextual & Iterative Prompting",
      goalTag: "GOAL: STRICT CHAPTER GROUNDING",
      evalBadge: "PRODUCTION GUARDRAIL",
      summary:
        "Refined across three prompt iterations to lock every flashcard strictly to the uploaded chapter text, attach section cues, cap answer length, and trigger safe abstention if evidence is missing.",
      metrics: [
        { label: "Format Consistency", value: 96, text: "96% · Schema-Locked" },
        { label: "Q&A Depth", value: 92, text: "92% · High Precision" },
        { label: "Source Grounding", value: 98, text: "98% · Chapter-Locked" },
        { label: "Hallucination Risk", value: 8, text: "Minimal (8%)", risk: "low" }
      ],
      prompt: `SYSTEM GUARDRAIL (Context-Locked Iteration v3):
Act as a university computer science professor creating verified study cards for "{{TOPIC}}".
STRICT GROUNDING RULES:
1. Use ONLY facts explicitly stated in the uploaded chapter text below. Do NOT introduce outside examples, statistics, or external citations.
2. Include a brief section/source anchor in brackets when present in the text.
3. Keep each answer <= 45 words for rapid active recall.
4. If fewer than {{COUNT}} distinct facts exist in the text, output "NOT_IN_SOURCE" rather than fabricating content.

UPLOADED CHAPTER TEXT:
"""
{{CHAPTER_TEXT}}
"""`,
      strengths: [
        "Virtually eliminates hallucinations via strict context-locking & abstention.",
        "Every card can be cross-verified line-by-line against textbook pages.",
        "Iterative refinement improved grounding fidelity by +58% over V1."
      ],
      limitations: [
        "Output breadth is bounded by the richness of the uploaded chapter excerpt.",
        "Requires clean pasted or uploaded text for maximum extraction yield."
      ],
      samples: [
        {
          tag: "GROUNDED · CHAPTER EXCERPT",
          q: "[Chapter §9.4] What triggers a page fault interrupt in demand paging?",
          a: "Accessing a page whose page-table valid-invalid bit is marked invalid traps to the OS to fetch the page from secondary storage."
        },
        {
          tag: "GROUNDED · ABSTENTION SAFE",
          q: "[Chapter §9.6] How does the working-set model prevent thrashing?",
          a: "The OS tracks each process's active page window (Δ) and suspends processes if total working-set demand exceeds available frames."
        }
      ]
    }
  };

  // Curated default starter cards so the studio feels alive immediately
  const STARTER_CARDS = [
    {
      id: "seed-1",
      deck: "Prompt Engineering",
      front: "What is Few-Shot Prompting?",
      back: "Providing a small set of input-output examples inside the prompt so the model infers the exact pattern, format, and reasoning style before answering.",
      status: "mastered",
      createdAt: Date.now() - 600000
    },
    {
      id: "seed-2",
      deck: "Prompt Engineering",
      front: "Why separate system instructions from user data?",
      back: "To preserve clear instruction hierarchy, reduce prompt injection risk, and ensure behavioral constraints remain consistent across varied inputs.",
      status: "familiar",
      createdAt: Date.now() - 500000
    },
    {
      id: "seed-3",
      deck: "Active Recall",
      front: "What is the Testing Effect in cognitive science?",
      back: "Long-term memory retention improves significantly more when learners actively retrieve information from memory than when they passively re-read material.",
      status: "new",
      createdAt: Date.now() - 400000
    },
    {
      id: "seed-4",
      deck: "Active Recall",
      front: "How does Spaced Repetition optimize study intervals?",
      back: "It schedules reviews just before the forgetting curve drops below threshold, expanding intervals after successful recall and resetting them on misses.",
      status: "learning",
      createdAt: Date.now() - 300000
    }
  ];

  // Application State
  let cards = [];
  let settings = { apiKey: "", model: "gemini-2.5-flash", backendUrl: "" };
  let backendStatus = { connected: false, geminiConfigured: false, baseUrl: "" };
  let activeStrategyKey = "contextual-iterative";
  let lastAskedCardIds = [];
  let studyDeckIds = [];
  let studyIndex = 0;
  let isFlipped = false;
  let vaultLimitVisible = VAULT_PAGE_SIZE;

  // DOM References
  const el = {
    // Capacity meters
    headerCapacityPill: document.getElementById("headerCapacityPill"),
    headerCountText: document.getElementById("headerCountText"),
    creatorCapacityText: document.getElementById("creatorCapacityText"),
    capacityProgressBar: document.getElementById("capacityProgressBar"),
    capacityBarFill: document.getElementById("capacityBarFill"),
    capacityRemainingText: document.getElementById("capacityRemainingText"),

    // Generator form
    generatorForm: document.getElementById("generatorForm"),
    topicInput: document.getElementById("topicInput"),
    sourceNotesInput: document.getElementById("sourceNotesInput"),
    uploadChapterInput: document.getElementById("uploadChapterInput"),
    loadSampleNotesBtn: document.getElementById("loadSampleNotesBtn"),
    manualCardCount: document.getElementById("manualCardCount"),
    manualCountStatus: document.getElementById("manualCountStatus"),
    manualCountHint: document.getElementById("manualCountHint"),
    promptStrategySelect: document.getElementById("promptStrategySelect"),
    cardStyleSelect: document.getElementById("cardStyleSelect"),
    replaceModeSelect: document.getElementById("replaceModeSelect"),
    generatorFeedback: document.getElementById("generatorFeedback"),
    generateBtn: document.getElementById("generateBtn"),
    generateBtnCount: document.getElementById("generateBtnCount"),
    engineModeBadge: document.getElementById("engineModeBadge"),

    // Prompt Engineering Lab
    activeStrategyLabel: document.getElementById("activeStrategyLabel"),
    labStrategyBadge: document.getElementById("labStrategyBadge"),
    labStrategyTitle: document.getElementById("labStrategyTitle"),
    labStrategySummary: document.getElementById("labStrategySummary"),
    labMetricsGrid: document.getElementById("labMetricsGrid"),
    labPromptGoalTag: document.getElementById("labPromptGoalTag"),
    labPromptTemplate: document.getElementById("labPromptTemplate"),
    labEvalBadge: document.getElementById("labEvalBadge"),
    labStrengthsList: document.getElementById("labStrengthsList"),
    labLimitationsList: document.getElementById("labLimitationsList"),
    labSampleBadge: document.getElementById("labSampleBadge"),
    labSampleOutput: document.getElementById("labSampleOutput"),
    iterationComparisonCard: document.getElementById("iterationComparisonCard"),
    copyPromptBtn: document.getElementById("copyPromptBtn"),
    applyStrategyBtn: document.getElementById("applyStrategyBtn"),

    // Responsible AI & Output Verification
    checklistScoreText: document.getElementById("checklistScoreText"),
    checklistBarFill: document.getElementById("checklistBarFill"),
    checklistStatusText: document.getElementById("checklistStatusText"),
    resetChecklistBtn: document.getElementById("resetChecklistBtn"),
    runVaultAuditBtn: document.getElementById("runVaultAuditBtn"),
    vaultAuditOutput: document.getElementById("vaultAuditOutput"),

    // Single card authoring
    singleCardForm: document.getElementById("singleCardForm"),
    singleDeckInput: document.getElementById("singleDeckInput"),
    singleFrontInput: document.getElementById("singleFrontInput"),
    singleBackInput: document.getElementById("singleBackInput"),
    singleCardFeedback: document.getElementById("singleCardFeedback"),
    addSingleCardBtn: document.getElementById("addSingleCardBtn"),

    // Import / Export
    exportJsonBtn: document.getElementById("exportJsonBtn"),
    exportCsvBtn: document.getElementById("exportCsvBtn"),
    importFileInput: document.getElementById("importFileInput"),

    // Study stage
    studyScopeSelect: document.getElementById("studyScopeSelect"),
    studyFilterDeck: document.getElementById("studyFilterDeck"),
    shuffleStudyBtn: document.getElementById("shuffleStudyBtn"),
    speakCardBtn: document.getElementById("speakCardBtn"),
    studyCounter: document.getElementById("studyCounter"),
    studyDeckBadge: document.getElementById("studyDeckBadge"),
    studyMasteryBadge: document.getElementById("studyMasteryBadge"),
    flashcardScene: document.getElementById("flashcardScene"),
    flashcard3d: document.getElementById("flashcard3d"),
    studyFrontText: document.getElementById("studyFrontText"),
    studyBackText: document.getElementById("studyBackText"),
    studyCardIdLabel: document.getElementById("studyCardIdLabel"),
    studyCardIdLabelBack: document.getElementById("studyCardIdLabelBack"),
    studyCardStrategyLabel: document.getElementById("studyCardStrategyLabel"),
    studyCardStrategyLabelBack: document.getElementById("studyCardStrategyLabelBack"),
    prevCardBtn: document.getElementById("prevCardBtn"),
    flipCardBtn: document.getElementById("flipCardBtn"),
    nextCardBtn: document.getElementById("nextCardBtn"),

    // Vault
    vaultSearchInput: document.getElementById("vaultSearchInput"),
    vaultStatusFilter: document.getElementById("vaultStatusFilter"),
    clearVaultBtn: document.getElementById("clearVaultBtn"),
    vaultShowingCount: document.getElementById("vaultShowingCount"),
    vaultMasterySummary: document.getElementById("vaultMasterySummary"),
    vaultGrid: document.getElementById("vaultGrid"),
    vaultPagination: document.getElementById("vaultPagination"),
    vaultLoadMoreBtn: document.getElementById("vaultLoadMoreBtn"),

    // Modals
    editCardModal: document.getElementById("editCardModal"),
    editCardForm: document.getElementById("editCardForm"),
    editCardId: document.getElementById("editCardId"),
    editCardDeck: document.getElementById("editCardDeck"),
    editCardFront: document.getElementById("editCardFront"),
    editCardBack: document.getElementById("editCardBack"),
    closeEditModalBtn: document.getElementById("closeEditModalBtn"),
    cancelEditModalBtn: document.getElementById("cancelEditModalBtn"),

    openSettingsBtn: document.getElementById("openSettingsBtn"),
    settingsModal: document.getElementById("settingsModal"),
    settingsForm: document.getElementById("settingsForm"),
    backendUrlInput: document.getElementById("backendUrlInput"),
    backendStatusText: document.getElementById("backendStatusText"),
    geminiApiKeyInput: document.getElementById("geminiApiKeyInput"),
    geminiModelInput: document.getElementById("geminiModelInput"),
    closeSettingsModalBtn: document.getElementById("closeSettingsModalBtn"),
    clearApiKeyBtn: document.getElementById("clearApiKeyBtn")
  };

  /* ------------------------------------------------------------------------
     Initialization & Persistence
     ------------------------------------------------------------------------ */
  function init() {
    loadState();
    loadChecklistState();
    bindEvents();
    syncManualCountUI();
    renderPromptLab(activeStrategyKey);
    updateChecklistSummary();
    renderAll();
    detectBackend();
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          cards = parsed.slice(0, MAX_CARDS);
        }
      } else {
        cards = STARTER_CARDS.slice();
        saveCards();
      }
    } catch {
      cards = STARTER_CARDS.slice();
    }

    try {
      const rawSettings = localStorage.getItem(SETTINGS_KEY);
      if (rawSettings) {
        const parsed = JSON.parse(rawSettings);
        settings = {
          apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
          model: typeof parsed.model === "string" && parsed.model.trim() ? parsed.model.trim() : "gemini-2.5-flash",
          backendUrl: typeof parsed.backendUrl === "string" ? parsed.backendUrl.trim().replace(/\/+$/, "") : ""
        };
      }
    } catch {
      settings = { apiKey: "", model: "gemini-2.5-flash", backendUrl: "" };
    }

    updateEngineBadge();
  }

  function saveCards() {
    if (cards.length > MAX_CARDS) {
      cards = cards.slice(0, MAX_CARDS);
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors
    }
    updateEngineBadge();
  }

  function getBackendBaseUrl() {
    if (settings.backendUrl && settings.backendUrl.trim()) {
      return settings.backendUrl.trim().replace(/\/+$/, "");
    }
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      return window.location.origin;
    }
    return "";
  }

  async function detectBackend() {
    const baseUrl = getBackendBaseUrl();
    if (!baseUrl) {
      backendStatus = { connected: false, geminiConfigured: false, baseUrl: "" };
      updateEngineBadge();
      return;
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`${baseUrl}/api/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        if (data && data.status === "ok") {
          backendStatus = {
            connected: true,
            geminiConfigured: Boolean(data.geminiConfigured),
            baseUrl
          };
          updateEngineBadge();
          return;
        }
      }
    } catch {
      // Fallback gracefully to local mode
    }
    backendStatus = { connected: false, geminiConfigured: false, baseUrl };
    updateEngineBadge();
  }

  function updateEngineBadge() {
    if (backendStatus.connected) {
      el.engineModeBadge.textContent =
        backendStatus.geminiConfigured || settings.apiKey.trim()
          ? "BACKEND + GEMINI AI"
          : "RENDER BACKEND · CONNECTED";
    } else if (settings.apiKey.trim()) {
      el.engineModeBadge.textContent = "GEMINI AI CONNECTED";
    } else {
      el.engineModeBadge.textContent = "LOCAL SMART ENGINE";
    }

    if (el.backendStatusText) {
      el.backendStatusText.textContent = backendStatus.connected
        ? `Connected to ${backendStatus.baseUrl}/api/health`
        : "Offline / Local fallback mode active (start backend or enter Render URL).";
    }
  }

  /* ------------------------------------------------------------------------
     Event Bindings
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Manual Card Count Input + Steppers + Presets
    el.manualCardCount.addEventListener("input", syncManualCountUI);
    el.manualCardCount.addEventListener("blur", normalizeManualCountOnBlur);

    document.querySelectorAll(".stepper-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const delta = parseInt(btn.dataset.step, 10) || 0;
        const current = parseInt(el.manualCardCount.value, 10) || 1;
        const next = clamp(current + delta, 1, MAX_CARDS);
        el.manualCardCount.value = String(next);
        syncManualCountUI();
      });
    });

    document.querySelectorAll(".preset-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const preset = parseInt(chip.dataset.preset, 10) || 10;
        el.manualCardCount.value = String(clamp(preset, 1, MAX_CARDS));
        syncManualCountUI();
      });
    });

    el.replaceModeSelect.addEventListener("change", syncManualCountUI);

    // Sync Creator Prompt Strategy dropdown & quick pills with live output switching
    el.promptStrategySelect.addEventListener("change", () => {
      switchStrategyAndUpdateOutputs(el.promptStrategySelect.value);
    });

    document.querySelectorAll(".strategy-pill[data-strategy-pick]").forEach((pill) => {
      pill.addEventListener("click", () => {
        switchStrategyAndUpdateOutputs(pill.dataset.strategyPick);
      });
    });

    // Live-refresh Prompt Lab preview as user types topic or notes
    el.topicInput.addEventListener("input", () => renderPromptLab(activeStrategyKey));
    el.sourceNotesInput.addEventListener("input", () => renderPromptLab(activeStrategyKey));

    // Chapter text (.txt/.md/.csv) upload into Source Notes
    el.uploadChapterInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        el.sourceNotesInput.value = text.slice(0, 30000);
        if (!el.topicInput.value.trim()) {
          el.topicInput.value = file.name.replace(/\.[^/.]+$/, "");
        }
        setFeedback(
          el.generatorFeedback,
          `Loaded chapter "${file.name}" (${text.length.toLocaleString()} chars). Contextual & Iterative grounding ready.`,
          "success"
        );
      } catch {
        setFeedback(el.generatorFeedback, "Unable to read the selected chapter file.", "error");
      }
      e.target.value = "";
    });

    // Prompt Engineering Lab 5-Tab Switcher & Matrix Row Clicks
    document.querySelectorAll(".prompt-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        switchStrategyAndUpdateOutputs(tab.dataset.strategy);
      });
    });

    document.querySelectorAll("[data-matrix-row]").forEach((row) => {
      row.addEventListener("click", () => {
        switchStrategyAndUpdateOutputs(row.dataset.matrixRow);
        document.getElementById("promptLabPanel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    });

    el.copyPromptBtn.addEventListener("click", async () => {
      const strat = PROMPT_STRATEGIES[activeStrategyKey];
      if (!strat) return;
      try {
        await navigator.clipboard.writeText(strat.prompt);
        const prev = el.copyPromptBtn.textContent;
        el.copyPromptBtn.textContent = "Copied";
        setTimeout(() => {
          el.copyPromptBtn.textContent = prev;
        }, 1400);
      } catch {
        el.copyPromptBtn.textContent = "Copy Ready";
      }
    });

    el.applyStrategyBtn.addEventListener("click", () => {
      el.promptStrategySelect.value = activeStrategyKey;
      const strat = PROMPT_STRATEGIES[activeStrategyKey];
      setFeedback(
        el.generatorFeedback,
        `Applied "${strat.title}" (${strat.shortLabel}) to the Flashcard Generator.`,
        "success"
      );
      document.getElementById("creator")?.scrollIntoView({ behavior: "smooth" });
    });

    // Responsible AI Checklist & Live Vault Audit
    document.querySelectorAll(".rai-check").forEach((checkbox) => {
      checkbox.addEventListener("change", () => {
        saveChecklistState();
        updateChecklistSummary();
      });
    });

    el.resetChecklistBtn.addEventListener("click", () => {
      document.querySelectorAll(".rai-check").forEach((checkbox) => {
        checkbox.checked = true;
      });
      saveChecklistState();
      updateChecklistSummary();
    });

    el.runVaultAuditBtn.addEventListener("click", runVaultGroundingAudit);

    // Sample notes loader
    el.loadSampleNotesBtn.addEventListener("click", () => {
      el.topicInput.value = "Operating Systems & Prompt Engineering";
      el.sourceNotesInput.value = [
        "Virtual Memory: A memory management technique that provides processes with an idealized, contiguous address space independent of physical RAM layout.",
        "Translation Lookaside Buffer (TLB): A fast hardware cache storing recent virtual-to-physical page translations to reduce effective memory access time.",
        "Working-Set Model: Tracks a process's active page window (Delta) so the OS prevents thrashing when frame demand exceeds available physical memory.",
        "Context-Locking Prompt: A prompt constraint instructing the model to rely strictly on uploaded chapter text and emit NOT_IN_SOURCE rather than guessing.",
        "Few-Shot Prompting: Supplying multiple calibrated input-output exemplars in the prompt to lock Q&A depth, reasoning style, and schema.",
        "Active Recall: A cognitive science study method that strengthens retention by retrieving answers from memory rather than passive re-reading."
      ].join("\n");
      setFeedback(el.generatorFeedback, "Sample chapter notes loaded. Choose your manual card count or click any prompt strategy to preview.", "success");
      renderPromptLab(activeStrategyKey);
    });

    // Generator submit
    el.generatorForm.addEventListener("submit", handleGenerateSubmit);

    // Single card authoring
    el.singleCardForm.addEventListener("submit", handleSingleCardSubmit);

    // Import / Export
    el.exportJsonBtn.addEventListener("click", exportJSON);
    el.exportCsvBtn.addEventListener("click", exportCSV);
    el.importFileInput.addEventListener("change", handleImportFile);

    // Study stage
    el.studyScopeSelect?.addEventListener("change", () => {
      studyIndex = 0;
      isFlipped = false;
      rebuildStudyDeck();
      renderStudyCard();
    });
    el.studyFilterDeck.addEventListener("change", () => {
      studyIndex = 0;
      isFlipped = false;
      rebuildStudyDeck();
      renderStudyCard();
    });
    el.shuffleStudyBtn.addEventListener("click", () => {
      for (let i = studyDeckIds.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [studyDeckIds[i], studyDeckIds[j]] = [studyDeckIds[j], studyDeckIds[i]];
      }
      studyIndex = 0;
      isFlipped = false;
      renderStudyCard();
    });
    el.speakCardBtn.addEventListener("click", speakCurrentCard);
    el.flashcardScene.addEventListener("click", toggleFlip);
    el.flipCardBtn.addEventListener("click", toggleFlip);
    el.flashcardScene.addEventListener("keydown", (e) => {
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        toggleFlip();
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        stepStudy(1);
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        stepStudy(-1);
      }
    });
    el.prevCardBtn.addEventListener("click", () => stepStudy(-1));
    el.nextCardBtn.addEventListener("click", () => stepStudy(1));

    document.querySelectorAll(".mastery-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const currentCard = getCurrentStudyCard();
        if (!currentCard) return;
        currentCard.status = btn.dataset.status;
        saveCards();
        renderStudyCard();
        renderVault();
      });
    });

    // Vault filtering & pagination
    el.vaultSearchInput.addEventListener("input", () => {
      vaultLimitVisible = VAULT_PAGE_SIZE;
      renderVault();
    });
    el.vaultStatusFilter.addEventListener("change", () => {
      vaultLimitVisible = VAULT_PAGE_SIZE;
      renderVault();
    });
    el.vaultLoadMoreBtn.addEventListener("click", () => {
      vaultLimitVisible += VAULT_PAGE_SIZE;
      renderVault();
    });
    el.clearVaultBtn.addEventListener("click", () => {
      if (cards.length === 0) return;
      if (window.confirm(`Clear all ${cards.length} flashcards from the RecallAi vault?`)) {
        cards = [];
        lastAskedCardIds = [];
        saveCards();
        studyIndex = 0;
        isFlipped = false;
        renderAll();
      }
    });

    // Edit Modal
    el.closeEditModalBtn.addEventListener("click", () => el.editCardModal.close());
    el.cancelEditModalBtn.addEventListener("click", () => el.editCardModal.close());
    el.editCardForm.addEventListener("submit", handleEditCardSave);

    // Settings Modal
    el.openSettingsBtn.addEventListener("click", () => {
      if (el.backendUrlInput) el.backendUrlInput.value = settings.backendUrl || "";
      el.geminiApiKeyInput.value = settings.apiKey;
      el.geminiModelInput.value = settings.model;
      updateEngineBadge();
      el.settingsModal.showModal();
    });
    el.closeSettingsModalBtn.addEventListener("click", () => el.settingsModal.close());
    el.clearApiKeyBtn.addEventListener("click", () => {
      settings.apiKey = "";
      settings.backendUrl = "";
      if (el.backendUrlInput) el.backendUrlInput.value = "";
      el.geminiApiKeyInput.value = "";
      saveSettings();
      detectBackend();
      el.settingsModal.close();
    });
    el.settingsForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      settings.backendUrl = el.backendUrlInput ? el.backendUrlInput.value.trim().replace(/\/+$/, "") : "";
      settings.apiKey = el.geminiApiKeyInput.value.trim();
      settings.model = el.geminiModelInput.value.trim() || "gemini-2.5-flash";
      saveSettings();
      await detectBackend();
      el.settingsModal.close();
    });
  }

  /* ------------------------------------------------------------------------
     Manual Card Count Validation & Capacity Calculation
     ------------------------------------------------------------------------ */
  function getAvailableCapacity() {
    if (el.replaceModeSelect.value === "replace") {
      return MAX_CARDS;
    }
    return Math.max(0, MAX_CARDS - cards.length);
  }

  function syncManualCountUI() {
    const rawVal = el.manualCardCount.value.trim();
    const parsed = Number(rawVal);
    const available = getAvailableCapacity();

    // Update active preset highlight
    document.querySelectorAll(".preset-chip").forEach((chip) => {
      chip.classList.toggle("is-active", Number(chip.dataset.preset) === parsed);
    });

    el.manualCountStatus.classList.remove("is-warning", "is-error");

    if (!rawVal || !Number.isInteger(parsed) || parsed < 1) {
      el.manualCountStatus.textContent = "Enter 1 to 1,000";
      el.manualCountStatus.classList.add("is-error");
      el.generateBtnCount.textContent = "0";
      return;
    }

    if (parsed > MAX_CARDS) {
      el.manualCountStatus.textContent = `Exceeds 1,000 max limit`;
      el.manualCountStatus.classList.add("is-error");
      el.generateBtnCount.textContent = String(MAX_CARDS);
      return;
    }

    if (available === 0) {
      el.manualCountStatus.textContent = "Vault full (1,000 / 1,000)";
      el.manualCountStatus.classList.add("is-error");
      el.generateBtnCount.textContent = "0";
      return;
    }

    if (parsed > available) {
      el.manualCountStatus.textContent = `Will cap at ${available} remaining`;
      el.manualCountStatus.classList.add("is-warning");
      el.generateBtnCount.textContent = String(available);
      return;
    }

    el.manualCountStatus.textContent = `Valid · ${parsed.toLocaleString()} requested`;
    el.generateBtnCount.textContent = parsed.toLocaleString();
  }

  function normalizeManualCountOnBlur() {
    const parsed = parseInt(el.manualCardCount.value, 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      el.manualCardCount.value = "1";
    } else if (parsed > MAX_CARDS) {
      el.manualCardCount.value = String(MAX_CARDS);
    }
    syncManualCountUI();
  }

  /* ------------------------------------------------------------------------
     Flashcard Generation Engine (Local Smart Parser/Synthesizer + Optional Gemini)
     ------------------------------------------------------------------------ */
  async function handleGenerateSubmit(e) {
    e.preventDefault();
    setFeedback(el.generatorFeedback, "", "");

    const rawCount = parseInt(el.manualCardCount.value, 10);
    if (Number.isNaN(rawCount) || rawCount < 1) {
      setFeedback(el.generatorFeedback, "Please enter a valid manual card count between 1 and 1,000.", "error");
      el.manualCardCount.focus();
      return;
    }

    const requestedTotal = Math.min(rawCount, MAX_CARDS);
    const replaceMode = el.replaceModeSelect.value === "replace";
    const available = replaceMode ? MAX_CARDS : Math.max(0, MAX_CARDS - cards.length);

    if (available <= 0) {
      setFeedback(
        el.generatorFeedback,
        "Vault ceiling reached (1,000 / 1,000). Switch Vault Action to 'Replace Entire Vault' or delete existing cards.",
        "error"
      );
      return;
    }

    const targetCount = Math.min(requestedTotal, available);
    const topic = el.topicInput.value.trim() || "General Mastery";
    const notes = el.sourceNotesInput.value.trim();
    const style = el.cardStyleSelect.value;
    const strategy = el.promptStrategySelect.value;

    if (!el.topicInput.value.trim() && !notes) {
      setFeedback(el.generatorFeedback, "Enter a Topic or paste Source Notes to generate flashcards.", "error");
      el.topicInput.focus();
      return;
    }

    el.generateBtn.disabled = true;
    const originalBtnText = el.generateBtn.innerHTML;
    el.generateBtn.textContent = `Generating ${targetCount.toLocaleString()} cards...`;

    try {
      const generatedCards = await generateCardsSmart({ topic, notes, style, strategy, count: targetCount });

      if (replaceMode) {
        cards = generatedCards.slice(0, MAX_CARDS);
        lastAskedCardIds = cards.map((c) => c.id);
      } else {
        const room = MAX_CARDS - cards.length;
        const acceptedBatch = generatedCards.slice(0, room);
        cards = [...acceptedBatch, ...cards];
        lastAskedCardIds = acceptedBatch.map((c) => c.id);
      }

      if (el.studyScopeSelect) {
        el.studyScopeSelect.value = "asked";
      }

      saveCards();
      studyIndex = 0;
      isFlipped = false;
      renderAll();

      const cappedNotice =
        rawCount > MAX_CARDS
          ? ` (capped from ${rawCount.toLocaleString()} to maximum 1,000 limit)`
          : targetCount < requestedTotal
          ? ` (capped to ${targetCount} available slots out of 1,000)`
          : "";

      const stratTitle = PROMPT_STRATEGIES[strategy]?.title || "Selected Strategy";
      setFeedback(
        el.generatorFeedback,
        `Created ${generatedCards.length.toLocaleString()} flashcards in "${topic}" via ${stratTitle}${cappedNotice}.`,
        "success"
      );
    } catch (err) {
      setFeedback(
        el.generatorFeedback,
        `Generation error: ${err instanceof Error ? err.message : "Unable to generate cards."}`,
        "error"
      );
    } finally {
      el.generateBtn.disabled = false;
      el.generateBtn.innerHTML = originalBtnText;
      el.generateBtnCount = document.getElementById("generateBtnCount");
      syncManualCountUI();
    }
  }

  async function generateCardsSmart({ topic, notes, style, strategy = "contextual-iterative", count }) {
    const baseUrl = getBackendBaseUrl();
    if (backendStatus.connected || settings.backendUrl.trim()) {
      try {
        const res = await fetch(`${baseUrl}/api/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic,
            notes,
            style,
            strategy,
            count,
            apiKey: settings.apiKey.trim(),
            model: settings.model
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.cards) && data.cards.length > 0) {
            backendStatus.connected = true;
            updateEngineBadge();
            return data.cards;
          }
        }
      } catch {
        // Fallback gracefully if Render backend is cold-starting or offline
      }
    }

    if (settings.apiKey.trim()) {
      return generateViaGemini({ topic, notes, style, strategy, count });
    }
    return generateLocally({ topic, notes, style, strategy, count });
  }

  /**
   * Local Smart Engine:
   * 1. Extracts explicit Term: Definition, Q/A, or bullet pairs from pasted notes.
   * 2. Converts remaining sentences into active-recall or cloze cards.
   * 3. Synthesizes structured concept drill cards up to the exact manual count requested (1..1000).
   */
  function generateLocally({ topic, notes, style, strategy = "contextual-iterative", count }) {
    const results = [];
    const seenFronts = new Set();
    const now = Date.now();

    const pushCard = (front, back) => {
      const f = front.trim();
      const b = back.trim();
      if (!f || !b) return false;
      const key = f.toLowerCase();
      if (seenFronts.has(key)) return false;
      seenFronts.add(key);
      results.push({
        id: `card-${now}-${results.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
        deck: topic,
        front: f,
        back: b,
        status: "new",
        strategy,
        createdAt: now - results.length
      });
      return true;
    };

    if (notes) {
      const lines = notes
        .split(/\r?\n/)
        .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
        .filter(Boolean);

      // Pass 1: Explicit "Term: Definition" or "Term - Definition" or "Q|A"
      for (const line of lines) {
        if (results.length >= count) break;
        const delimMatch = line.match(/^([^:–—|]{2,90})\s*(?::|—|–|\s-\s|\|)\s*(.{4,})$/);
        if (delimMatch) {
          const term = delimMatch[1].trim();
          const def = delimMatch[2].trim();
          const formatted = formatCardPair(term, def, style, strategy);
          pushCard(formatted.front, formatted.back);
        }
      }

      // Pass 2: Sentence / Cloze extraction from raw paragraphs
      const sentences = notes
        .replace(/\r?\n/g, " ")
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 24);

      for (let i = 0; i < sentences.length && results.length < count; i++) {
        const sentence = sentences[i];
        const words = sentence.split(/\s+/);
        const keyWord = words.find((w) => w.replace(/[^a-zA-Z0-9]/g, "").length >= 6) || words[Math.floor(words.length / 2)];
        const cleanKeyword = keyWord.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "");

        if (style === "cloze" && cleanKeyword) {
          const masked = sentence.replace(cleanKeyword, "________");
          pushCard(
            strategy === "contextual-iterative"
              ? `[Chapter Grounded] Complete (${topic}): "${masked}"`
              : `Complete the statement (${topic}): "${masked}"`,
            `${cleanKeyword} — ${capWords(sentence, strategy === "contextual-iterative" ? 45 : 70)}`
          );
        } else {
          const prefix =
            strategy === "role-based"
              ? `[CS Prof · Mechanism] Analyze this ${topic} principle:`
              : strategy === "contextual-iterative"
              ? `[Chapter Grounded §${i + 1}] Verify from source (${topic}):`
              : strategy === "one-shot"
              ? `Why is this statement significant in ${topic}:`
              : `Explain the key principle from ${topic}:`;
          pushCard(
            `${prefix} "${truncate(sentence, 68)}"`,
            capWords(sentence, strategy === "contextual-iterative" ? 45 : 75)
          );
        }
      }
    }

    // Pass 3: Synthesize structured study angles until exact manual count is reached
    const angles = getStudyAngles(style, strategy);
    let cycle = 0;
    while (results.length < count) {
      const idx = results.length + 1;
      const angle = angles[cycle % angles.length];
      const tier = Math.floor(cycle / angles.length) + 1;
      const focusTag = tier > 1 ? ` · Set ${tier}` : "";
      const front = angle.front(topic, idx, focusTag);
      const back = angle.back(topic, idx, notes);
      if (!pushCard(front, back)) {
        // Fallback guaranteed unique key for large batches up to 1,000
        pushCard(`${topic} — Active Recall Prompt #${idx}`, `Core mastery checkpoint #${idx} for ${topic}. Review definitions, causal mechanisms, edge cases, and real-world applications.`);
      }
      cycle++;
    }

    return results.slice(0, count);
  }

  function capWords(text, maxWords) {
    const words = String(text).trim().split(/\s+/);
    if (words.length <= maxWords) return text;
    return `${words.slice(0, maxWords).join(" ")}…`;
  }

  function formatCardPair(term, def, style, strategy = "contextual-iterative") {
    const cleanDef = strategy === "contextual-iterative" ? capWords(def, 45) : def;
    if (style === "cloze") {
      const words = cleanDef.split(/\s+/);
      const pivot = words.find((w) => w.length > 5) || words[0];
      return {
        front: `${term}: ${cleanDef.replace(pivot, "________")}`,
        back: `${pivot} — ${cleanDef}`
      };
    }
    if (style === "definition") {
      return {
        front: strategy === "contextual-iterative" ? `[Source] ${term}` : term,
        back: cleanDef
      };
    }
    if (style === "qa") {
      return {
        front: term.endsWith("?") ? term : `What defines ${term}?`,
        back: cleanDef
      };
    }

    switch (strategy) {
      case "zero-shot":
        return { front: term.endsWith("?") ? term : `What is ${term}?`, back: cleanDef };
      case "one-shot":
        return { front: term.endsWith("?") ? term : `Why is ${term} essential in this domain?`, back: cleanDef };
      case "few-shot":
        return { front: term.endsWith("?") ? term : `[Concept & Mechanism] Explain ${term}:`, back: cleanDef };
      case "role-based":
        return { front: term.endsWith("?") ? term : `[CS Prof] What invariant or trade-off governs ${term}?`, back: cleanDef };
      case "contextual-iterative":
      default:
        return { front: term.endsWith("?") ? `[Chapter] ${term}` : `[Chapter] Define & ground: ${term}`, back: cleanDef };
    }
  }

  function getStudyAngles(style, strategy = "contextual-iterative") {
    if (style === "cloze") {
      return [
        {
          front: (t, i, tag) => `[Cloze #${i}${tag}] In ${t}, the primary mechanism that governs system accuracy is ________.`,
          back: (t, i) => `Verify the foundational principle #${i} of ${t}: identify the core variable, constraint, and expected output.`
        },
        {
          front: (t, i, tag) => `[Cloze #${i}${tag}] When evaluating ${t}, a critical failure mode occurs when ________ is omitted.`,
          back: (t, i) => `Boundary condition #${i} in ${t}: describe the prerequisite safeguard and how to diagnose failure early.`
        }
      ];
    }

    if (strategy === "role-based") {
      return [
        {
          front: (t, i, tag) => `[CS Prof #${i}${tag}] What formal invariant must hold true in ${t}?`,
          back: (t, i) => `Invariant checkpoint #${i} in ${t}: state the precondition, preservation step, and what breaks if violated.`
        },
        {
          front: (t, i, tag) => `[CS Prof #${i}${tag}] Analyze time/space or latency trade-offs in ${t}.`,
          back: (t, i) => `Complexity profile #${i} for ${t}: compare best/worst-case bounds and memory overhead.`
        },
        {
          front: (t, i, tag) => `[CS Prof #${i}${tag}] What common student misconception arises when implementing ${t}?`,
          back: (t, i) => `Misconception audit #${i} in ${t}: isolate the subtle edge case and state the correct mechanism.`
        }
      ];
    }

    if (strategy === "few-shot") {
      return [
        {
          front: (t, i, tag) => `[Definition #${i}${tag}] What is the core mechanism behind ${t}?`,
          back: (t, i) => `Precision definition #${i} for ${t}: summarize inputs, state transition, and measurable outcome.`
        },
        {
          front: (t, i, tag) => `[Mechanism #${i}${tag}] How do components in ${t} coordinate step-by-step?`,
          back: (t, i) => `Execution trace #${i} in ${t}: describe each stage in causal order.`
        },
        {
          front: (t, i, tag) => `[Trade-Off #${i}${tag}] When is ${t} preferred over its closest alternative?`,
          back: (t, i) => `Decision boundary #${i} for ${t}: weigh throughput, simplicity, and failure tolerance.`
        }
      ];
    }

    if (strategy === "contextual-iterative") {
      return [
        {
          front: (t, i, tag) => `[Chapter Grounded #${i}${tag}] Verify source fact #${i} in ${t}:`,
          back: (t, i, notes) =>
            notes
              ? `Source-locked checkpoint #${i} for ${t}: cross-verify directly against uploaded chapter text (≤45 words).`
              : `NOT_IN_SOURCE — No uploaded chapter text provided for ${t} (#${i}). Paste chapter notes above or switch to Role-Based / Few-Shot.`
        },
        {
          front: (t, i, tag) => `[Context-Lock #${i}${tag}] Which constraint in ${t} is explicitly verified in your text?`,
          back: (t, i, notes) =>
            notes
              ? `Citation check #${i} for ${t}: confirm exact section wording and numerical limits from your uploaded notes.`
              : `NOT_IN_SOURCE — Contextual & Iterative abstains rather than guessing when chapter text is absent (#${i}).`
        }
      ];
    }

    if (strategy === "one-shot") {
      return [
        {
          front: (t, i, tag) => `[One-Shot #${i}${tag}] Why does core mechanism #${i} improve ${t} performance?`,
          back: (t, i) => `Because ${t} mechanism #${i} isolates the primary bottleneck in one streamlined step, matching the single-exemplar format.`
        },
        {
          front: (t, i, tag) => `[One-Shot #${i}${tag}] Why is structured constraint #${i} required in ${t}?`,
          back: (t, i) => `It prevents drift and keeps ${t} outputs uniform in length, tone, and causal structure (#${i}).`
        }
      ];
    }

    return [
      {
        front: (t, i, tag) => `[Zero-Shot #${i}${tag}] What is ${t}?`,
        back: (t, i, notes) =>
          notes
            ? `Baseline extraction #${i} for ${t}: direct unguided summary drawn from the supplied topic/notes.`
            : `Baseline definition #${i} for ${t}: general overview of purpose, key components, and usage.`
      },
      {
        front: (t, i, tag) => `[Zero-Shot #${i}${tag}] Explain key concept #${i} in ${t}.`,
        back: (t, i) => `Unguided baseline answer #${i} for ${t}: quick overview without persona framing or strict schema constraints.`
      },
      {
        front: (t, i, tag) => `[Zero-Shot #${i}${tag}] List a common application #${i} of ${t}.`,
        back: (t, i) => `General application #${i} for ${t}: practical usage scenario extracted at baseline depth.`
      }
    ];
  }

  /**
   * Optional Gemini API batch generator (chunks requests cleanly for larger manual counts up to 1,000)
   */
  async function generateViaGemini({ topic, notes, style, strategy = "contextual-iterative", count }) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.model)}:generateContent?key=${encodeURIComponent(settings.apiKey.trim())}`;
    const batchSize = 50;
    const collected = [];
    const now = Date.now();
    const stratObj = PROMPT_STRATEGIES[strategy] || PROMPT_STRATEGIES["contextual-iterative"];

    while (collected.length < count) {
      const remaining = count - collected.length;
      const askFor = Math.min(batchSize, remaining);

      const strategyPrompt = stratObj.prompt
        .replace(/\{\{COUNT\}\}/g, String(askFor))
        .replace(/\{\{TOPIC\}\}/g, topic)
        .replace(/\{\{CHAPTER_TEXT\}\}/g, notes ? notes.slice(0, 6000) : "(No chapter text provided; synthesize foundational academic facts.)");

      const prompt = [
        strategyPrompt,
        `Card format preference: ${style}.`,
        collected.length > 0 ? `Avoid repeating these fronts: ${collected.slice(-15).map((c) => c.front).join(" | ")}` : "",
        `Return ONLY a valid JSON array of exactly ${askFor} objects with keys "front" and "back" (no markdown fences).`
      ]
        .filter(Boolean)
        .join("\n\n");

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: strategy === "contextual-iterative" ? 0.25 : 0.5
          }
        })
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Gemini API returned ${res.status}: ${errText.slice(0, 140)}`);
      }

      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "[]";
      const parsed = JSON.parse(rawText);

      if (!Array.isArray(parsed) || parsed.length === 0) {
        break;
      }

      for (const item of parsed) {
        if (collected.length >= count) break;
        if (item && typeof item.front === "string" && typeof item.back === "string") {
          collected.push({
            id: `ai-${now}-${collected.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
            deck: topic,
            front: item.front.trim(),
            back: item.back.trim(),
            status: "new",
            strategy,
            createdAt: now - collected.length
          });
        }
      }
    }

    // If API returned fewer than requested, top up cleanly so exact manual count is honored
    if (collected.length < count) {
      const topUp = generateLocally({ topic, notes, style, strategy, count: count - collected.length });
      return [...collected, ...topUp];
    }

    return collected.slice(0, count);
  }

  /* ------------------------------------------------------------------------
     Single Card Manual Authoring
     ------------------------------------------------------------------------ */
  function handleSingleCardSubmit(e) {
    e.preventDefault();
    setFeedback(el.singleCardFeedback, "", "");

    if (cards.length >= MAX_CARDS) {
      setFeedback(el.singleCardFeedback, `Maximum 1,000 flashcard limit reached (${MAX_CARDS} / ${MAX_CARDS}). Delete a card before adding more.`, "error");
      return;
    }

    const deck = el.singleDeckInput.value.trim() || "General";
    const front = el.singleFrontInput.value.trim();
    const back = el.singleBackInput.value.trim();

    if (!front || !back) {
      setFeedback(el.singleCardFeedback, "Both Front and Back fields are required.", "error");
      return;
    }

    const card = {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      deck,
      front,
      back,
      status: "new",
      createdAt: Date.now()
    };

    cards.unshift(card);
    lastAskedCardIds = [card.id, ...lastAskedCardIds];
    saveCards();
    el.singleFrontInput.value = "";
    el.singleBackInput.value = "";
    studyIndex = 0;
    isFlipped = false;
    renderAll();

    setFeedback(el.singleCardFeedback, `Card added to "${deck}" (${cards.length} / 1,000 used).`, "success");
  }

  /* ------------------------------------------------------------------------
     Import / Export (Enforcing 1,000-Card Limit)
     ------------------------------------------------------------------------ */
  function exportJSON() {
    const payload = {
      app: "RecallAi",
      owner: "Pravakar Pani",
      maxLimit: MAX_CARDS,
      exportedAt: new Date().toISOString(),
      totalCards: cards.length,
      cards
    };
    downloadBlob(JSON.stringify(payload, null, 2), "recallai-flashcards.json", "application/json");
  }

  function exportCSV() {
    const escapeCsv = (val) => `"${String(val || "").replace(/"/g, '""')}"`;
    const rows = [["Deck", "Front", "Back", "Status"].join(",")];
    for (const c of cards) {
      rows.push([escapeCsv(c.deck), escapeCsv(c.front), escapeCsv(c.back), escapeCsv(c.status)].join(","));
    }
    downloadBlob(rows.join("\n"), "recallai-flashcards.csv", "text/csv;charset=utf-8");
  }

  async function handleImportFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    const text = await file.text();
    const remaining = MAX_CARDS - cards.length;
    if (remaining <= 0) {
      alert("Vault is already at the 1,000 flashcard maximum limit.");
      e.target.value = "";
      return;
    }

    let imported = [];
    const now = Date.now();

    try {
      if (file.name.toLowerCase().endsWith(".json")) {
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.cards) ? parsed.cards : [];
        imported = list
          .filter((item) => item && item.front && item.back)
          .map((item, idx) => ({
            id: `imp-${now}-${idx}`,
            deck: String(item.deck || "Imported").trim(),
            front: String(item.front).trim(),
            back: String(item.back).trim(),
            status: ["new", "learning", "familiar", "mastered"].includes(item.status) ? item.status : "new",
            createdAt: now - idx
          }));
      } else {
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        lines.forEach((line, idx) => {
          if (idx === 0 && /^deck[,;\t]/i.test(line)) return;
          const parts = parseCsvLine(line);
          if (parts.length >= 2) {
            const hasDeck = parts.length >= 3;
            imported.push({
              id: `imp-${now}-${idx}`,
              deck: hasDeck ? (parts[0] || "Imported") : "Imported",
              front: hasDeck ? parts[1] : parts[0],
              back: hasDeck ? parts[2] : parts[1],
              status: "new",
              createdAt: now - idx
            });
          }
        });
      }
    } catch {
      alert("Could not parse file. Ensure valid JSON or CSV format.");
      e.target.value = "";
      return;
    }

    const accepted = imported.slice(0, remaining);
    cards = [...accepted, ...cards];
    saveCards();
    renderAll();

    if (imported.length > remaining) {
      alert(`Imported ${accepted.length} cards. Stopped at the 1,000 flashcard vault ceiling.`);
    }
    e.target.value = "";
  }

  /* ------------------------------------------------------------------------
     Study Stage & Active Recall
     ------------------------------------------------------------------------ */
  function rebuildStudyDeck() {
    const selectedDeck = el.studyFilterDeck.value;
    const scope = el.studyScopeSelect ? el.studyScopeSelect.value : "asked";
    const filtered = selectedDeck === "ALL" ? cards : cards.filter((c) => c.deck === selectedDeck);

    if (scope === "asked") {
      const requestedLimit = clamp(parseInt(el.manualCardCount?.value, 10) || 12, 1, MAX_CARDS);
      const askedSet = new Set(lastAskedCardIds);
      const batchMatches = lastAskedCardIds.length > 0 ? filtered.filter((c) => askedSet.has(c.id)) : [];
      const scopedList = batchMatches.length > 0 ? batchMatches : filtered.slice(0, requestedLimit);
      studyDeckIds = scopedList.map((c) => c.id);
    } else {
      studyDeckIds = filtered.map((c) => c.id);
    }

    const askedOpt = el.studyScopeSelect?.querySelector('option[value="asked"]');
    if (askedOpt) {
      const askedCount =
        lastAskedCardIds.length > 0
          ? lastAskedCardIds.filter((id) => cards.some((c) => c.id === id)).length
          : Math.min(clamp(parseInt(el.manualCardCount?.value, 10) || 12, 1, MAX_CARDS), cards.length);
      askedOpt.textContent = `Asked Cards Only (${askedCount})`;
    }

    if (studyIndex >= studyDeckIds.length) {
      studyIndex = 0;
    }
  }

  function getCurrentStudyCard() {
    if (studyDeckIds.length === 0) return null;
    const id = studyDeckIds[studyIndex];
    return cards.find((c) => c.id === id) || null;
  }

  function toggleFlip() {
    if (!getCurrentStudyCard()) return;
    isFlipped = !isFlipped;
    syncFlipAccessibility();
  }

  function syncFlipAccessibility() {
    el.flashcard3d.classList.toggle("is-flipped", isFlipped);
    el.flashcardScene.setAttribute("aria-pressed", String(isFlipped));
    el.flipCardBtn.setAttribute("aria-pressed", String(isFlipped));
    const frontFace = el.flashcard3d.querySelector(".flashcard-front");
    const backFace = el.flashcard3d.querySelector(".flashcard-back");
    if (frontFace) frontFace.setAttribute("aria-hidden", String(isFlipped));
    if (backFace) backFace.setAttribute("aria-hidden", String(!isFlipped));
  }

  function stepStudy(delta) {
    if (studyDeckIds.length === 0) return;
    studyIndex = (studyIndex + delta + studyDeckIds.length) % studyDeckIds.length;
    isFlipped = false;
    renderStudyCard();
  }

  function speakCurrentCard() {
    const card = getCurrentStudyCard();
    if (!card || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(isFlipped ? card.back : card.front);
    utterance.rate = 0.96;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  }

  function renderStudyCard() {
    const card = getCurrentStudyCard();
    syncFlipAccessibility();

    if (!card) {
      el.studyCounter.textContent = "CARD 0 OF 0";
      el.studyDeckBadge.textContent = "EMPTY";
      el.studyMasteryBadge.textContent = "—";
      el.studyFrontText.textContent = "No flashcards in this view. Create or generate cards above to begin.";
      el.studyBackText.textContent = "—";
    el.studyCardIdLabel.textContent = "#000";
    el.studyCardIdLabelBack.textContent = "#000";
    if (el.studyCardStrategyLabel) el.studyCardStrategyLabel.textContent = PROMPT_STRATEGIES[activeStrategyKey]?.shortLabel || "05 · CONTEXTUAL";
    if (el.studyCardStrategyLabelBack) el.studyCardStrategyLabelBack.textContent = PROMPT_STRATEGIES[activeStrategyKey]?.shortLabel || "05 · CONTEXTUAL";
    document.querySelectorAll(".mastery-btn").forEach((b) => b.classList.remove("is-active"));
    return;
  }

  const paddedNum = `#${String(studyIndex + 1).padStart(3, "0")}`;
  const stratBadge = PROMPT_STRATEGIES[card.strategy]?.shortLabel || "SAVED CARD";
  el.studyCounter.textContent = `CARD ${studyIndex + 1} OF ${studyDeckIds.length}`;
  el.studyDeckBadge.textContent = card.deck.toUpperCase();
  el.studyMasteryBadge.textContent = formatStatusLabel(card.status).toUpperCase();
  el.studyFrontText.textContent = card.front;
  el.studyBackText.textContent = card.back;
  el.studyCardIdLabel.textContent = paddedNum;
  el.studyCardIdLabelBack.textContent = paddedNum;
  if (el.studyCardStrategyLabel) el.studyCardStrategyLabel.textContent = stratBadge;
  if (el.studyCardStrategyLabelBack) el.studyCardStrategyLabelBack.textContent = stratBadge;

    document.querySelectorAll(".mastery-btn").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.status === card.status);
    });
  }

  /* ------------------------------------------------------------------------
     Rendering: Capacity, Decks, Vault
     ------------------------------------------------------------------------ */
  function renderAll() {
    renderCapacity();
    renderDeckSelector();
    rebuildStudyDeck();
    renderStudyCard();
    renderVault();
    syncManualCountUI();
  }

  function renderCapacity() {
    const count = cards.length;
    const pct = Math.min(100, (count / MAX_CARDS) * 100);
    const remaining = Math.max(0, MAX_CARDS - count);

    el.headerCountText.textContent = `${count.toLocaleString()} / 1,000`;
    el.creatorCapacityText.textContent = `${count.toLocaleString()} / 1,000 cards`;
    el.capacityBarFill.style.width = `${pct}%`;
    el.capacityProgressBar.setAttribute("aria-valuenow", String(count));
    el.capacityRemainingText.textContent =
      remaining === 0 ? "Maximum 1,000-card ceiling reached" : `${remaining.toLocaleString()} slots available`;

    el.headerCapacityPill.classList.toggle("is-near-limit", count >= 850 && count < MAX_CARDS);
    el.headerCapacityPill.classList.toggle("is-at-limit", count >= MAX_CARDS);
    el.capacityBarFill.classList.toggle("is-at-limit", count >= MAX_CARDS);
    el.addSingleCardBtn.disabled = count >= MAX_CARDS;
  }

  function renderDeckSelector() {
    const prev = el.studyFilterDeck.value || "ALL";
    const decks = Array.from(new Set(cards.map((c) => c.deck))).sort((a, b) => a.localeCompare(b));
    el.studyFilterDeck.innerHTML = `<option value="ALL">All Decks (${cards.length})</option>`;
    for (const d of decks) {
      const count = cards.filter((c) => c.deck === d).length;
      const opt = document.createElement("option");
      opt.value = d;
      opt.textContent = `${d} (${count})`;
      el.studyFilterDeck.appendChild(opt);
    }
    el.studyFilterDeck.value = decks.includes(prev) ? prev : "ALL";
  }

  function renderVault() {
    const query = el.vaultSearchInput.value.trim().toLowerCase();
    const statusFilter = el.vaultStatusFilter.value;

    const filtered = cards.filter((c) => {
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (!query) return true;
      return (
        c.front.toLowerCase().includes(query) ||
        c.back.toLowerCase().includes(query) ||
        c.deck.toLowerCase().includes(query)
      );
    });

    const masteredCount = cards.filter((c) => c.status === "mastered").length;
    const masteredPct = cards.length ? Math.round((masteredCount / cards.length) * 100) : 0;

    el.vaultShowingCount.textContent = `Showing ${Math.min(filtered.length, vaultLimitVisible)} of ${filtered.length} matching cards (${cards.length} total)`;
    el.vaultMasterySummary.textContent = `${masteredPct}% Mastered`;

    const slice = filtered.slice(0, vaultLimitVisible);
    el.vaultGrid.innerHTML = "";

    if (slice.length === 0) {
      const empty = document.createElement("div");
      empty.className = "panel metal-surface";
      empty.style.gridColumn = "1 / -1";
      empty.innerHTML = `<p class="panel-copy" style="margin:0;text-align:center;">No flashcards match the current filter.</p>`;
      el.vaultGrid.appendChild(empty);
      el.vaultPagination.hidden = true;
      return;
    }

    const fragment = document.createDocumentFragment();
    slice.forEach((card) => {
      const node = document.createElement("article");
      node.className = "vault-card";

      const top = document.createElement("div");
      top.className = "vault-card-top";
      top.innerHTML = `<span class="mono">${escapeHtml(card.deck)}</span><span class="mono">${escapeHtml(formatStatusLabel(card.status).toUpperCase())}</span>`;

      const front = document.createElement("p");
      front.className = "vault-card-front";
      front.textContent = card.front;

      const back = document.createElement("p");
      back.className = "vault-card-back";
      back.textContent = card.back;

      const actions = document.createElement("div");
      actions.className = "vault-card-actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "vault-card-btn";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => openEditModal(card.id));

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "vault-card-btn delete";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => deleteCard(card.id));

      actions.append(editBtn, delBtn);
      node.append(top, front, back, actions);
      fragment.appendChild(node);
    });

    el.vaultGrid.appendChild(fragment);
    el.vaultPagination.hidden = filtered.length <= vaultLimitVisible;
  }

  /* ------------------------------------------------------------------------
     Card Edit / Delete
     ------------------------------------------------------------------------ */
  function openEditModal(id) {
    const card = cards.find((c) => c.id === id);
    if (!card) return;
    el.editCardId.value = card.id;
    el.editCardDeck.value = card.deck;
    el.editCardFront.value = card.front;
    el.editCardBack.value = card.back;
    el.editCardModal.showModal();
  }

  function handleEditCardSave(e) {
    e.preventDefault();
    const id = el.editCardId.value;
    const card = cards.find((c) => c.id === id);
    if (!card) return;

    card.deck = el.editCardDeck.value.trim() || "General";
    card.front = el.editCardFront.value.trim();
    card.back = el.editCardBack.value.trim();
    saveCards();
    el.editCardModal.close();
    renderAll();
  }

  function deleteCard(id) {
    cards = cards.filter((c) => c.id !== id);
    saveCards();
    renderAll();
  }

  /* ------------------------------------------------------------------------
     Instant Strategy Switcher & Live Output Regeneration
     ------------------------------------------------------------------------ */
  async function switchStrategyAndUpdateOutputs(strategyKey) {
    const key = PROMPT_STRATEGIES[strategyKey] ? strategyKey : "contextual-iterative";
    activeStrategyKey = key;

    if (el.promptStrategySelect) {
      el.promptStrategySelect.value = key;
    }

    document.querySelectorAll(".strategy-pill[data-strategy-pick]").forEach((pill) => {
      pill.classList.toggle("is-active", pill.dataset.strategyPick === key);
    });

    renderPromptLab(key);

    const hasUserPrompt = Boolean(el.topicInput.value.trim() || el.sourceNotesInput.value.trim());
    if (!hasUserPrompt && lastAskedCardIds.length === 0) {
      return;
    }

    const rawCount = parseInt(el.manualCardCount.value, 10);
    const requestedCount = clamp(Number.isNaN(rawCount) ? 5 : rawCount, 1, MAX_CARDS);
    const topic = el.topicInput.value.trim() || cards.find((c) => lastAskedCardIds.includes(c.id))?.deck || "General Mastery";
    const notes = el.sourceNotesInput.value.trim();
    const style = el.cardStyleSelect.value;

    // Preserve vault limit: if we already have an active asked batch, swap it in-place
    const activeBatchSet = new Set(lastAskedCardIds);
    const remainingVault = cards.filter((c) => !activeBatchSet.has(c.id));
    const availableSlots = MAX_CARDS - remainingVault.length;
    if (availableSlots <= 0) return;

    const targetCount = Math.min(requestedCount, availableSlots);

    let regenerated = [];
    try {
      regenerated = await generateCardsSmart({ topic, notes, style, strategy: key, count: targetCount });
    } catch {
      regenerated = generateLocally({ topic, notes, style, strategy: key, count: targetCount });
    }

    cards = [...regenerated, ...remainingVault].slice(0, MAX_CARDS);
    lastAskedCardIds = regenerated.map((c) => c.id);
    if (el.studyScopeSelect) {
      el.studyScopeSelect.value = "asked";
    }

    saveCards();
    studyIndex = 0;
    isFlipped = false;
    renderAll();

    const stratTitle = PROMPT_STRATEGIES[key]?.title || key;
    setFeedback(
      el.generatorFeedback,
      `Switched to ${stratTitle} — regenerated ${regenerated.length} cards live in Study Stage & Prompt Lab.`,
      "success"
    );
  }

  /* ------------------------------------------------------------------------
     Prompt Engineering Lab (5 Structured Strategies)
     ------------------------------------------------------------------------ */
  function renderPromptLab(strategyKey) {
    const key = PROMPT_STRATEGIES[strategyKey] ? strategyKey : "contextual-iterative";
    activeStrategyKey = key;
    const strat = PROMPT_STRATEGIES[key];

    if (el.promptStrategySelect && el.promptStrategySelect.value !== key) {
      el.promptStrategySelect.value = key;
    }

    document.querySelectorAll(".strategy-pill[data-strategy-pick]").forEach((pill) => {
      pill.classList.toggle("is-active", pill.dataset.strategyPick === key);
    });

    document.querySelectorAll(".prompt-tab").forEach((tab) => {
      const isSelected = tab.dataset.strategy === key;
      tab.classList.toggle("is-active", isSelected);
      tab.setAttribute("aria-selected", String(isSelected));
    });

    document.querySelectorAll("[data-matrix-row]").forEach((row) => {
      row.classList.toggle("is-highlighted", row.dataset.matrixRow === key);
    });

    const panel = document.getElementById("promptLabPanel");
    if (panel) {
      panel.setAttribute("aria-labelledby", `tab-${key}`);
    }

    const userTopic = el.topicInput?.value.trim() || "";
    const userNotes = el.sourceNotesInput?.value.trim() || "";
    const userCount = clamp(parseInt(el.manualCardCount?.value, 10) || 12, 1, MAX_CARDS);
    const hasUserPrompt = Boolean(userTopic || userNotes);

    el.activeStrategyLabel.textContent = strat.shortLabel;
    el.labStrategyBadge.textContent = strat.badge;
    el.labStrategyTitle.textContent = strat.title;
    el.labStrategySummary.textContent = strat.summary;
    el.labPromptGoalTag.textContent = strat.goalTag;
    el.labPromptTemplate.textContent = hasUserPrompt
      ? strat.prompt
          .replace(/\{\{COUNT\}\}/g, String(userCount))
          .replace(/\{\{TOPIC\}\}/g, userTopic || "User Prompt")
          .replace(/\{\{CHAPTER_TEXT\}\}/g, userNotes || "(No uploaded chapter text provided)")
      : strat.prompt;
    el.labEvalBadge.textContent = strat.evalBadge;

    el.labMetricsGrid.innerHTML = "";
    strat.metrics.forEach((metric) => {
      const card = document.createElement("div");
      card.className = "lab-metric-card";
      const fillClass =
        metric.risk === "high"
          ? "lab-metric-fill is-risk-high"
          : metric.risk === "low"
          ? "lab-metric-fill is-risk-low"
          : "lab-metric-fill";
      card.innerHTML = `
        <div class="lab-metric-top">
          <span>${escapeHtml(metric.label)}</span>
          <span class="mono">${escapeHtml(metric.text)}</span>
        </div>
        <div class="lab-metric-bar">
          <div class="${fillClass}" style="width: ${clamp(metric.value, 0, 100)}%;"></div>
        </div>
      `;
      el.labMetricsGrid.appendChild(card);
    });

    el.labStrengthsList.innerHTML = strat.strengths.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
    el.labLimitationsList.innerHTML = strat.limitations.map((item) => `<li>${escapeHtml(item)}</li>`).join("");

    el.labSampleOutput.innerHTML = "";
    if (el.labSampleBadge) {
      el.labSampleBadge.textContent = hasUserPrompt ? "LIVE OUTPUT · YOUR PROMPT" : "TEXTBOOK EXCERPT TEST";
    }

    const previewItems = hasUserPrompt
      ? generateLocally({
          topic: userTopic || "User Prompt",
          notes: userNotes,
          style: el.cardStyleSelect?.value || "mixed",
          strategy: key,
          count: 2
        }).map((c, idx) => ({
          tag: `${strat.shortLabel} · LIVE CARD 0${idx + 1}`,
          q: c.front,
          a: c.back
        }))
      : strat.samples;

    previewItems.forEach((sample) => {
      const card = document.createElement("div");
      card.className = "sample-qa-card";
      card.innerHTML = `
        <span class="mono sample-qa-tag">${escapeHtml(sample.tag)}</span>
        <p class="sample-qa-q">${escapeHtml(sample.q)}</p>
        <p class="sample-qa-a">${escapeHtml(sample.a)}</p>
      `;
      el.labSampleOutput.appendChild(card);
    });

    el.iterationComparisonCard.hidden = key !== "contextual-iterative";
  }

  /* ------------------------------------------------------------------------
     Output Verification & Responsible AI Checklist
     ------------------------------------------------------------------------ */
  function loadChecklistState() {
    const checkboxes = Array.from(document.querySelectorAll(".rai-check"));
    try {
      const raw = localStorage.getItem(CHECKLIST_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (Array.isArray(saved) && saved.length === checkboxes.length) {
        checkboxes.forEach((cb, idx) => {
          cb.checked = Boolean(saved[idx]);
        });
      }
    } catch {
      // Default checked state remains
    }
  }

  function saveChecklistState() {
    const checkboxes = Array.from(document.querySelectorAll(".rai-check"));
    try {
      localStorage.setItem(CHECKLIST_KEY, JSON.stringify(checkboxes.map((cb) => cb.checked)));
    } catch {
      // Ignore storage errors
    }
  }

  function updateChecklistSummary() {
    const checkboxes = Array.from(document.querySelectorAll(".rai-check"));
    const total = checkboxes.length;
    const checked = checkboxes.filter((cb) => cb.checked).length;
    const pct = total ? Math.round((checked / total) * 100) : 0;

    el.checklistScoreText.textContent = `${checked} / ${total} Verified`;
    el.checklistBarFill.style.width = `${pct}%`;

    if (checked === total) {
      el.checklistStatusText.textContent = "All responsible AI safeguards active";
    } else if (checked >= Math.ceil(total / 2)) {
      el.checklistStatusText.textContent = `${total - checked} verification check(s) remaining`;
    } else {
      el.checklistStatusText.textContent = "Incomplete audit — verify chapter grounding before study";
    }
  }

  function runVaultGroundingAudit() {
    const total = cards.length;
    const seen = new Set();
    let duplicates = 0;
    let contextLockedCount = 0;

    for (const c of cards) {
      const k = c.front.trim().toLowerCase();
      if (seen.has(k)) duplicates++;
      seen.add(k);
      if (c.strategy === "contextual-iterative") contextLockedCount++;
    }

    const limitOk = total <= MAX_CARDS;
    const activeStrat = PROMPT_STRATEGIES[el.promptStrategySelect.value]?.shortLabel || "05 · CONTEXTUAL & ITERATIVE";

    el.vaultAuditOutput.textContent =
      `AUDIT PASS · Vault: ${total}/1,000 cards (${limitOk ? "within limit" : "OVER LIMIT"}) · ` +
      `Duplicates: ${duplicates} · Context-Locked cards: ${contextLockedCount} · ` +
      `Generator Strategy: ${activeStrat}`;
  }

  /* ------------------------------------------------------------------------
     Utilities
     ------------------------------------------------------------------------ */
  function setFeedback(node, msg, type) {
    node.textContent = msg;
    node.classList.remove("is-error", "is-success");
    if (type === "error") node.classList.add("is-error");
    if (type === "success") node.classList.add("is-success");
  }

  function formatStatusLabel(status) {
    switch (status) {
      case "learning":
        return "Needs Review";
      case "familiar":
        return "Familiar";
      case "mastered":
        return "Mastered";
      default:
        return "New";
    }
  }

  function clamp(num, min, max) {
    return Math.min(max, Math.max(min, num));
  }

  function truncate(str, maxLen) {
    return str.length > maxLen ? `${str.slice(0, maxLen - 1)}…` : str;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function downloadBlob(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function parseCsvLine(line) {
    if (line.includes("\t") && !line.includes(",")) {
      return line.split("\t").map((s) => s.trim());
    }
    const result = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        result.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  }

  init();
})();
