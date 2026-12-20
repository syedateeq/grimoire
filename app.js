(function () {
  "use strict";

  const STORAGE_KEY = "cp-tracker-state-v1";
  const THEME_KEY = "cp-tracker-theme";

  const data = window.CP_DATA || { topics: [], questions: [] };
  const topics = data.topics || [];
  const questions = data.questions || [];

  // Local date helpers (YYYY-MM-DD in user's local timezone)
  function getLocalDateStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseLocalDate(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function addDaysLocal(date, delta) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta);
  }

  function formatDisplayDate(date) {
    return date.toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric"
    });
  }

  // Duplicate detection (by URL if present, otherwise by platform + normalized title)
  function computeDuplicates(items) {
    const urlGroups = new Map();
    const titleGroups = new Map();

    for (const q of items) {
      if (q.url && q.url.trim()) {
        const key = q.url.trim().toLowerCase();
        if (!urlGroups.has(key)) urlGroups.set(key, []);
        urlGroups.get(key).push(q.id);
      }
      const titleKey = `${(q.platform || "").toLowerCase()}::${q.title.trim().toLowerCase()}`;
      if (!titleGroups.has(titleKey)) titleGroups.set(titleKey, []);
      titleGroups.get(titleKey).push(q.id);
    }

    const duplicateMap = new Map();
    for (const q of items) {
      const reasons = [];
      if (q.url && q.url.trim()) {
        const peers = urlGroups.get(q.url.trim().toLowerCase()) || [];
        if (peers.length > 1) {
          reasons.push(`Duplicate URL (#${peers.join(", #")})`);
        }
      }
      const titleKey = `${(q.platform || "").toLowerCase()}::${q.title.trim().toLowerCase()}`;
      const titlePeers = titleGroups.get(titleKey) || [];
      if (titlePeers.length > 1 && reasons.length === 0) {
        reasons.push(`Repeated problem (#${titlePeers.join(", #")})`);
      }
      if (reasons.length > 0) {
        duplicateMap.set(q.id, reasons.join(" · "));
      }
    }
    return duplicateMap;
  }

  const duplicateMap = computeDuplicates(questions);

  // State management
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          solved: parsed && typeof parsed.solved === "object" && parsed.solved !== null ? parsed.solved : {},
          revision: parsed && typeof parsed.revision === "object" && parsed.revision !== null ? parsed.revision : {},
          expandedTopics: parsed && typeof parsed.expandedTopics === "object" && parsed.expandedTopics !== null
            ? parsed.expandedTopics
            : { 1: true }
        };
      }
    } catch (_) {
      // Fall back to clean state
    }
    return { solved: {}, revision: {}, expandedTopics: { 1: true } };
  }

  let state = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      showToast("Could not save to localStorage");
    }
  }

  // Theme management
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = saved || (prefersDark ? "dark" : "light");
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const icon = document.getElementById("theme-icon");
    if (icon) icon.textContent = theme === "dark" ? "☀" : "☾";
    localStorage.setItem(THEME_KEY, theme);
  }

  // Daily activity & streak calculations
  function getDailyCounts() {
    const counts = {};
    for (const qId of Object.keys(state.solved)) {
      const dateStr = state.solved[qId];
      if (typeof dateStr === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        counts[dateStr] = (counts[dateStr] || 0) + 1;
      }
    }
    return counts;
  }

  function computeStreaks(dailyCounts) {
    const today = new Date();
    const todayStr = getLocalDateStr(today);
    const yesterdayStr = getLocalDateStr(addDaysLocal(today, -1));

    let currentStreak = 0;
    let cursor = null;

    if (dailyCounts[todayStr] > 0) {
      cursor = today;
    } else if (dailyCounts[yesterdayStr] > 0) {
      cursor = addDaysLocal(today, -1);
    }

    if (cursor) {
      while (dailyCounts[getLocalDateStr(cursor)] > 0) {
        currentStreak += 1;
        cursor = addDaysLocal(cursor, -1);
      }
    }

    const activeDates = Object.keys(dailyCounts)
      .filter((d) => dailyCounts[d] > 0)
      .sort();

    let longestStreak = 0;
    let run = 0;
    let prevDate = null;

    for (const dateStr of activeDates) {
      const d = parseLocalDate(dateStr);
      if (prevDate) {
        const expectedNext = addDaysLocal(prevDate, 1);
        if (getLocalDateStr(expectedNext) === dateStr) {
          run += 1;
        } else {
          run = 1;
        }
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prevDate = d;
    }

    return { currentStreak, longestStreak };
  }

  // DOM references
  const statTotal = document.getElementById("stat-total");
  const statSolved = document.getElementById("stat-solved");
  const statUnsolved = document.getElementById("stat-unsolved");
  const statPercent = document.getElementById("stat-percent");
  const statCurrentStreak = document.getElementById("stat-current-streak");
  const statLongestStreak = document.getElementById("stat-longest-streak");
  const progressSummary = document.getElementById("progress-summary");
  const progressFill = document.getElementById("overall-progress-fill");
  const progressTrack = document.getElementById("overall-progress-track");

  const heatmapSummary = document.getElementById("heatmap-summary");
  const heatmapMonths = document.getElementById("heatmap-months");
  const heatmapGrid = document.getElementById("heatmap-grid");

  const duplicateBanner = document.getElementById("duplicate-banner");
  const duplicateBannerText = document.getElementById("duplicate-banner-text");
  const filterDuplicatesBtn = document.getElementById("filter-duplicates-btn");

  const searchInput = document.getElementById("search-input");
  const filterTopic = document.getElementById("filter-topic");
  const filterPlatform = document.getElementById("filter-platform");
  const filterDifficulty = document.getElementById("filter-difficulty");
  const filterStatus = document.getElementById("filter-status");
  const toggleAllBtn = document.getElementById("toggle-all-btn");

  const topicsContainer = document.getElementById("topics-container");
  const emptyState = document.getElementById("empty-state");
  const clearFiltersBtn = document.getElementById("clear-filters-btn");

  const exportBtn = document.getElementById("export-btn");
  const importInput = document.getElementById("import-input");
  const resetBtn = document.getElementById("reset-btn");
  const themeToggle = document.getElementById("theme-toggle");

  const confirmModal = document.getElementById("confirm-modal");
  const cancelResetBtn = document.getElementById("cancel-reset-btn");
  const confirmResetBtn = document.getElementById("confirm-reset-btn");
  const toastEl = document.getElementById("toast");

  let toastTimer = null;
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2600);
  }

  // Populate filter dropdowns dynamically from data
  function populateFilterOptions() {
    for (const t of topics) {
      const opt = document.createElement("option");
      opt.value = String(t.id);
      opt.textContent = `${String(t.id).padStart(2, "0")}. ${t.name}`;
      filterTopic.appendChild(opt);
    }

    const platforms = Array.from(new Set(questions.map((q) => q.platform).filter(Boolean)));
    for (const p of platforms) {
      const opt = document.createElement("option");
      opt.value = p;
      opt.textContent = p;
      filterPlatform.appendChild(opt);
    }

    const difficulties = Array.from(new Set(questions.map((q) => q.difficulty).filter(Boolean)));
    for (const d of difficulties) {
      const opt = document.createElement("option");
      opt.value = d;
      opt.textContent = d;
      filterDifficulty.appendChild(opt);
    }
    const unknownOpt = document.createElement("option");
    unknownOpt.value = "unknown";
    unknownOpt.textContent = "Unspecified";
    filterDifficulty.appendChild(unknownOpt);

    if (duplicateMap.size > 0) {
      duplicateBanner.hidden = false;
      duplicateBannerText.textContent = `${duplicateMap.size} entries share a repeated problem/URL across topics and are preserved with a Duplicate badge.`;
    }
  }

  // Render dashboard stats & heatmap
  function renderDashboard() {
    const total = questions.length;
    const validIds = new Set(questions.map((q) => String(q.id)));
    const solvedCount = Object.keys(state.solved).filter((id) => validIds.has(id)).length;
    const unsolvedCount = Math.max(0, total - solvedCount);
    const pct = total > 0 ? Math.round((solvedCount / total) * 100) : 0;

    const dailyCounts = getDailyCounts();
    const { currentStreak, longestStreak } = computeStreaks(dailyCounts);

    statTotal.textContent = String(total);
    statSolved.textContent = String(solvedCount);
    statUnsolved.textContent = String(unsolvedCount);
    statPercent.textContent = `${pct}%`;
    statCurrentStreak.textContent = String(currentStreak);
    statLongestStreak.textContent = String(longestStreak);

    progressSummary.textContent = `${solvedCount} of ${total} solved (${pct}%)`;
    progressFill.style.width = `${pct}%`;
    progressTrack.setAttribute("aria-valuenow", String(pct));

    renderHeatmap(dailyCounts);
  }

  function getHeatLevel(count) {
    if (!count || count <= 0) return 0;
    if (count === 1) return 1;
    if (count === 2) return 2;
    if (count <= 4) return 3;
    return 4;
  }

  function renderHeatmap(dailyCounts) {
    const today = new Date();
    const startDate = addDaysLocal(today, -364);
    const leadingEmpty = startDate.getDay(); // 0 = Sun
    const totalCells = leadingEmpty + 365;
    const numWeeks = Math.ceil(totalCells / 7);

    let yearSolved = 0;
    const monthLabels = new Map();

    heatmapGrid.innerHTML = "";
    heatmapMonths.innerHTML = "";

    for (let i = 0; i < numWeeks * 7; i++) {
      const dayIndex = i - leadingEmpty;
      const cell = document.createElement("span");
      cell.className = "heat-cell";

      if (dayIndex < 0 || dayIndex >= 365) {
        cell.classList.add("is-empty");
        heatmapGrid.appendChild(cell);
        continue;
      }

      const d = addDaysLocal(startDate, dayIndex);
      const dateStr = getLocalDateStr(d);
      const count = dailyCounts[dateStr] || 0;
      yearSolved += count;

      const level = getHeatLevel(count);
      cell.classList.add(`level-${level}`);
      const label = count === 1 ? "1 question" : `${count} questions`;
      cell.title = `${label} on ${formatDisplayDate(d)}`;
      cell.setAttribute("aria-label", cell.title);
      heatmapGrid.appendChild(cell);

      const weekCol = Math.floor(i / 7);
      if (d.getDate() === 1 || dayIndex === 0) {
        if (!monthLabels.has(weekCol)) {
          monthLabels.set(
            weekCol,
            d.toLocaleDateString(undefined, { month: "short" })
          );
        }
      }
    }

    for (let w = 0; w < numWeeks; w++) {
      const span = document.createElement("span");
      span.className = "heatmap-month-label";
      span.textContent = monthLabels.get(w) || "";
      heatmapMonths.appendChild(span);
    }

    heatmapSummary.textContent = `${yearSolved} question${yearSolved === 1 ? "" : "s"} solved in the last 365 days`;
  }

  // Filter logic
  function getActiveFilters() {
    return {
      query: searchInput.value.trim().toLowerCase(),
      topicId: filterTopic.value,
      platform: filterPlatform.value,
      difficulty: filterDifficulty.value,
      status: filterStatus.value
    };
  }

  function hasActiveFilter(filters) {
    return (
      filters.query !== "" ||
      filters.topicId !== "all" ||
      filters.platform !== "all" ||
      filters.difficulty !== "all" ||
      filters.status !== "all"
    );
  }

  function matchesFilters(q, filters) {
    if (filters.topicId !== "all" && String(q.topicId) !== filters.topicId) {
      return false;
    }
    if (filters.platform !== "all" && q.platform !== filters.platform) {
      return false;
    }
    if (filters.difficulty !== "all") {
      if (filters.difficulty === "unknown") {
        if (q.difficulty) return false;
      } else if (q.difficulty !== filters.difficulty) {
        return false;
      }
    }
    const isSolved = Boolean(state.solved[String(q.id)]);
    const isRevision = Boolean(state.revision[String(q.id)]);
    if (filters.status === "solved" && !isSolved) return false;
    if (filters.status === "unsolved" && isSolved) return false;
    if (filters.status === "revision" && !isRevision) return false;
    if (filters.status === "duplicates" && !duplicateMap.has(q.id)) return false;

    if (filters.query) {
      const haystack = `${q.id} ${q.title} ${q.pattern || ""} ${q.platform || ""}`.toLowerCase();
      if (!haystack.includes(filters.query)) return false;
    }
    return true;
  }

  // Render topics & question rows
  function renderTopics() {
    const filters = getActiveFilters();
    const filtering = hasActiveFilter(filters);

    topicsContainer.innerHTML = "";
    let visibleCount = 0;

    for (const topic of topics) {
      const allInTopic = questions.filter((q) => q.topicId === topic.id);
      const matched = allInTopic.filter((q) => matchesFilters(q, filters));

      if (filtering && matched.length === 0) continue;
      visibleCount += matched.length;

      const solvedInTopic = allInTopic.filter((q) => Boolean(state.solved[String(q.id)])).length;
      const totalInTopic = allInTopic.length;
      const pct = totalInTopic > 0 ? Math.round((solvedInTopic / totalInTopic) * 100) : 0;
      const isExpanded = filtering ? true : Boolean(state.expandedTopics[topic.id]);

      const card = document.createElement("article");
      card.className = "topic-card";

      const header = document.createElement("button");
      header.type = "button";
      header.className = "topic-header";
      header.setAttribute("aria-expanded", String(isExpanded));
      header.innerHTML = `
        <div class="topic-left">
          <span class="topic-chevron" aria-hidden="true">${isExpanded ? "▾" : "▸"}</span>
          <span class="topic-index">${String(topic.id).padStart(2, "0")}</span>
          <h2 class="topic-title">${escapeHtml(topic.name)}</h2>
        </div>
        <div class="topic-right">
          <div class="topic-mini-bar" aria-hidden="true">
            <div class="topic-mini-fill" style="width: ${pct}%"></div>
          </div>
          <span class="topic-count">${solvedInTopic} / ${totalInTopic}</span>
          <span class="topic-percent">${pct}%</span>
        </div>
      `;

      header.addEventListener("click", () => {
        if (filtering) return;
        state.expandedTopics[topic.id] = !state.expandedTopics[topic.id];
        saveState();
        renderTopics();
      });

      card.appendChild(header);

      if (isExpanded) {
        const body = document.createElement("div");
        body.className = "topic-body";

        for (const q of matched) {
          body.appendChild(createQuestionRow(q));
        }

        card.appendChild(body);
      }

      topicsContainer.appendChild(card);
    }

    emptyState.hidden = visibleCount > 0;
    updateToggleAllLabel();
  }

  function createQuestionRow(q) {
    const solvedDate = state.solved[String(q.id)];
    const isSolved = Boolean(solvedDate);
    const isRevision = Boolean(state.revision[String(q.id)]);
    const row = document.createElement("div");
    row.className = `question-row${isSolved ? " is-solved" : ""}`;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "q-check";
    checkbox.checked = isSolved;
    checkbox.setAttribute("aria-label", `Mark ${q.title} as solved`);
    checkbox.addEventListener("change", () => {
      toggleQuestion(q.id, checkbox.checked);
    });

    const num = document.createElement("span");
    num.className = "q-num";
    num.textContent = `#${q.id}`;

    const main = document.createElement("div");
    main.className = "q-main";

    if (q.url) {
      const titleLink = document.createElement("a");
      titleLink.className = "question-title-link";
      titleLink.href = q.url;
      titleLink.target = "_blank";
      titleLink.rel = "noopener noreferrer";
      titleLink.textContent = q.title;
      main.appendChild(titleLink);
    } else {
      const titleSpan = document.createElement("span");
      titleSpan.className = "question-title-text";
      titleSpan.textContent = q.title;
      main.appendChild(titleSpan);
    }

    if (q.pattern) {
      const patternTag = document.createElement("span");
      patternTag.className = "tag";
      patternTag.textContent = q.pattern;
      main.appendChild(patternTag);
    }

    if (duplicateMap.has(q.id)) {
      const dupTag = document.createElement("span");
      dupTag.className = "tag tag-duplicate";
      dupTag.textContent = "Duplicate";
      dupTag.title = duplicateMap.get(q.id);
      main.appendChild(dupTag);
    }

    if (solvedDate) {
      const dateTag = document.createElement("span");
      dateTag.className = "tag tag-solved-date";
      dateTag.textContent = `Solved ${solvedDate}`;
      main.appendChild(dateTag);
    }

    const platformBadge = document.createElement("span");
    platformBadge.className = "badge-platform";
    platformBadge.textContent = q.platform || "—";

    const diffBadge = document.createElement("span");
    diffBadge.className = "badge-diff";
    diffBadge.textContent = q.difficulty || "—";
    if (!q.difficulty) {
      diffBadge.title = "Difficulty not specified in source list";
    }

    const revisionBtn = document.createElement("button");
    revisionBtn.type = "button";
    revisionBtn.className = `btn revision-btn${isRevision ? " is-active" : ""}`;
    revisionBtn.setAttribute("aria-pressed", String(isRevision));
    revisionBtn.title = isRevision ? "Marked for revision" : "Mark as Need Revision";
    revisionBtn.textContent = isRevision ? "★ Need Revision" : "☆ Revision";
    revisionBtn.addEventListener("click", () => {
      toggleRevision(q.id);
    });

    let actionEl;
    if (q.url) {
      actionEl = document.createElement("a");
      actionEl.className = "btn open-link-btn";
      actionEl.href = q.url;
      actionEl.target = "_blank";
      actionEl.rel = "noopener noreferrer";
      actionEl.textContent = "Open ↗";
    } else {
      actionEl = document.createElement("button");
      actionEl.type = "button";
      actionEl.className = "btn open-link-btn is-disabled";
      actionEl.disabled = true;
      actionEl.title = "Direct URL not provided in source data";
      actionEl.textContent = "No URL";
    }

    row.appendChild(checkbox);
    row.appendChild(num);
    row.appendChild(main);
    row.appendChild(platformBadge);
    row.appendChild(diffBadge);
    row.appendChild(revisionBtn);
    row.appendChild(actionEl);

    return row;
  }

  function toggleQuestion(id, solved) {
    const key = String(id);
    if (solved) {
      state.solved[key] = getLocalDateStr();
    } else {
      delete state.solved[key];
    }
    saveState();
    renderDashboard();
    renderTopics();
  }

  function toggleRevision(id) {
    const key = String(id);
    if (state.revision[key]) {
      delete state.revision[key];
    } else {
      state.revision[key] = true;
    }
    saveState();
    renderTopics();
  }

  function updateToggleAllLabel() {
    const allExpanded = topics.every((t) => Boolean(state.expandedTopics[t.id]));
    toggleAllBtn.textContent = allExpanded ? "Collapse All" : "Expand All";
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Event listeners
  searchInput.addEventListener("input", renderTopics);
  filterTopic.addEventListener("change", renderTopics);
  filterPlatform.addEventListener("change", renderTopics);
  filterDifficulty.addEventListener("change", renderTopics);
  filterStatus.addEventListener("change", renderTopics);

  clearFiltersBtn.addEventListener("click", () => {
    searchInput.value = "";
    filterTopic.value = "all";
    filterPlatform.value = "all";
    filterDifficulty.value = "all";
    filterStatus.value = "all";
    renderTopics();
  });

  filterDuplicatesBtn.addEventListener("click", () => {
    filterStatus.value = "duplicates";
    renderTopics();
  });

  toggleAllBtn.addEventListener("click", () => {
    const allExpanded = topics.every((t) => Boolean(state.expandedTopics[t.id]));
    for (const t of topics) {
      state.expandedTopics[t.id] = !allExpanded;
    }
    saveState();
    renderTopics();
  });

  themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    applyTheme(current === "dark" ? "light" : "dark");
  });

  // Export JSON
  exportBtn.addEventListener("click", () => {
    const payload = {
      app: "CP Tracker",
      version: 1,
      exportedAt: new Date().toISOString(),
      solved: state.solved,
      revision: state.revision
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cp-tracker-progress-${getLocalDateStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Progress exported as JSON");
  });

  // Import JSON
  importInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const validIds = new Set(questions.map((q) => String(q.id)));
        const nextSolved = {};
        const nextRevision = {};

        if (parsed && typeof parsed.solved === "object" && !Array.isArray(parsed.solved)) {
          for (const [id, dateVal] of Object.entries(parsed.solved)) {
            if (validIds.has(String(id)) && typeof dateVal === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateVal)) {
              nextSolved[String(id)] = dateVal;
            }
          }
        } else if (Array.isArray(parsed && parsed.solvedIds)) {
          const todayStr = getLocalDateStr();
          for (const id of parsed.solvedIds) {
            if (validIds.has(String(id))) nextSolved[String(id)] = todayStr;
          }
        } else {
          throw new Error("Invalid format");
        }

        if (parsed && typeof parsed.revision === "object" && parsed.revision !== null && !Array.isArray(parsed.revision)) {
          for (const [id, flag] of Object.entries(parsed.revision)) {
            if (validIds.has(String(id)) && flag) {
              nextRevision[String(id)] = true;
            }
          }
        }

        state.solved = nextSolved;
        state.revision = nextRevision;
        saveState();
        renderDashboard();
        renderTopics();
        showToast(`Imported ${Object.keys(nextSolved).length} solved, ${Object.keys(nextRevision).length} revision`);
      } catch (_) {
        showToast("Invalid JSON backup file");
      } finally {
        importInput.value = "";
      }
    };
    reader.readAsText(file);
  });

  // Reset confirmation modal
  resetBtn.addEventListener("click", () => {
    confirmModal.hidden = false;
  });

  cancelResetBtn.addEventListener("click", () => {
    confirmModal.hidden = true;
  });

  confirmModal.addEventListener("click", (e) => {
    if (e.target === confirmModal) confirmModal.hidden = true;
  });

  confirmResetBtn.addEventListener("click", () => {
    state.solved = {};
    state.revision = {};
    saveState();
    confirmModal.hidden = true;
    renderDashboard();
    renderTopics();
    showToast("All progress has been reset");
  });

  // Initialize
  initTheme();
  populateFilterOptions();
  renderDashboard();
  renderTopics();
})();
