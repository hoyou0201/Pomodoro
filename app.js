// ===== 뽀모도로 타이머 =====
(function () {
  "use strict";

  const STORAGE_KEY = "pomodoro.state.v1";

  // 기본 상태 (라이트 유저 기본값: 25분 집중 / 5분 휴식)
  const DEFAULTS = {
    settings: {
      workMin: 25,
      breakMin: 5,
      longBreakMin: 15,
      longBreakInterval: 4,
      autoStart: false,
    },
    purposes: ["일반", "공부", "코딩"],
    activePurpose: "일반",
    // 목적별 완료한 뽀모도로 수: { [purpose]: count }
    stats: {},
    completedTotal: 0,
  };

  // ---- 상태 로드/저장 ----
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULTS);
      const parsed = JSON.parse(raw);
      return {
        settings: { ...DEFAULTS.settings, ...(parsed.settings || {}) },
        purposes: Array.isArray(parsed.purposes) && parsed.purposes.length
          ? parsed.purposes
          : [...DEFAULTS.purposes],
        activePurpose: parsed.activePurpose || DEFAULTS.activePurpose,
        stats: parsed.stats || {},
        completedTotal: parsed.completedTotal || 0,
      };
    } catch (e) {
      return structuredClone(DEFAULTS);
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  let state = loadState();

  // ---- 타이머 런타임 ----
  // mode: "work" | "break" | "long"
  const RING_LEN = 2 * Math.PI * 110; // 691.15
  let mode = "work";
  let remaining = state.settings.workMin * 60; // 초
  let totalForMode = remaining;
  let running = false;
  let tickId = null;
  let cycleCount = 0; // 이번 사이클에서 완료한 집중 횟수 (긴 휴식 판단용)

  // ---- DOM ----
  const $ = (id) => document.getElementById(id);
  const els = {
    tabs: document.querySelectorAll(".tab"),
    views: document.querySelectorAll(".view"),
    purposeSelect: $("purpose-select"),
    modeLabel: $("mode-label"),
    timeDisplay: $("time-display"),
    ringProgress: $("ring-progress"),
    startPause: $("start-pause-btn"),
    reset: $("reset-btn"),
    skip: $("skip-btn"),
    roundInfo: $("round-info"),
    // stats
    statsSummary: $("stats-summary"),
    statsList: $("stats-list"),
    resetStats: $("reset-stats-btn"),
    // settings
    workMin: $("work-min"),
    breakMin: $("break-min"),
    longBreakMin: $("long-break-min"),
    longBreakInterval: $("long-break-interval"),
    autoStart: $("auto-start"),
    newPurpose: $("new-purpose"),
    addPurpose: $("add-purpose-btn"),
    purposeList: $("purpose-list"),
    saveSettings: $("save-settings-btn"),
    saveHint: $("save-hint"),
  };

  els.ringProgress.style.strokeDasharray = RING_LEN;

  // ---- 탭 전환 ----
  els.tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.tab;
      els.tabs.forEach((t) => t.classList.toggle("active", t === tab));
      els.views.forEach((v) =>
        v.classList.toggle("active", v.id === "view-" + target)
      );
      if (target === "stats") renderStats();
      if (target === "settings") renderSettingsForm();
    });
  });

  // ---- 표시 ----
  function fmt(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  function modeName(m) {
    return m === "work" ? "집중" : m === "break" ? "휴식" : "긴 휴식";
  }

  function render() {
    els.timeDisplay.textContent = fmt(remaining);
    els.modeLabel.textContent = modeName(mode);
    els.startPause.textContent = running ? "일시정지" : "시작";
    document.body.classList.toggle("is-break", mode !== "work");

    const progress = totalForMode > 0 ? remaining / totalForMode : 0;
    els.ringProgress.style.strokeDashoffset = RING_LEN * (1 - progress);

    els.roundInfo.textContent = "완료한 뽀모도로: " + state.completedTotal;
    document.title =
      (running ? fmt(remaining) + " · " : "") + "🍅 뽀모도로";
  }

  // ---- 타이머 동작 ----
  function durationFor(m) {
    if (m === "work") return state.settings.workMin * 60;
    if (m === "break") return state.settings.breakMin * 60;
    return state.settings.longBreakMin * 60;
  }

  function setMode(m) {
    mode = m;
    totalForMode = durationFor(m);
    remaining = totalForMode;
    render();
  }

  function start() {
    if (running) return;
    running = true;
    const endAt = Date.now() + remaining * 1000;
    tickId = setInterval(() => {
      remaining = Math.max(0, Math.round((endAt - Date.now()) / 1000));
      if (remaining <= 0) {
        clearInterval(tickId);
        running = false;
        onComplete();
        return;
      }
      render();
    }, 250);
    render();
  }

  function pause() {
    if (!running) return;
    running = false;
    clearInterval(tickId);
    render();
  }

  function reset() {
    pause();
    setMode(mode);
  }

  function onComplete() {
    notify();
    if (mode === "work") {
      // 통계 기록
      recordPomodoro();
      cycleCount += 1;
      const isLong = cycleCount % state.settings.longBreakInterval === 0;
      setMode(isLong ? "long" : "break");
    } else {
      setMode("work");
    }
    if (state.settings.autoStart) start();
  }

  // 집중 한 번 완료 시 통계 +1
  function recordPomodoro() {
    const p = state.activePurpose;
    state.stats[p] = (state.stats[p] || 0) + 1;
    state.completedTotal += 1;
    saveState();
  }

  function nextMode() {
    // 건너뛰기: 통계 기록 없이 다음 단계로
    pause();
    if (mode === "work") {
      cycleCount += 1;
      const isLong = cycleCount % state.settings.longBreakInterval === 0;
      setMode(isLong ? "long" : "break");
    } else {
      setMode("work");
    }
  }

  function notify() {
    try {
      const msg =
        mode === "work" ? "집중 완료! 잠시 쉬어요 ☕" : "휴식 끝! 다시 집중해요 💪";
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("🍅 뽀모도로", { body: msg });
      }
      // 짧은 비프음
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
      osc.start();
      osc.stop(ctx.currentTime + 0.5);
    } catch (e) {
      /* 무음 환경 무시 */
    }
  }

  // ---- 컨트롤 이벤트 ----
  els.startPause.addEventListener("click", () => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }
    running ? pause() : start();
  });
  els.reset.addEventListener("click", reset);
  els.skip.addEventListener("click", nextMode);

  // ---- 목적 선택 ----
  function renderPurposeSelect() {
    els.purposeSelect.innerHTML = "";
    state.purposes.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p;
      opt.textContent = p;
      if (p === state.activePurpose) opt.selected = true;
      els.purposeSelect.appendChild(opt);
    });
  }
  els.purposeSelect.addEventListener("change", (e) => {
    state.activePurpose = e.target.value;
    saveState();
  });

  // ---- 통계 ----
  function renderStats() {
    const entries = state.purposes.map((p) => [p, state.stats[p] || 0]);
    // 등록된 목적 외에 통계만 남은 항목도 포함
    Object.keys(state.stats).forEach((p) => {
      if (!state.purposes.includes(p)) entries.push([p, state.stats[p]]);
    });

    const total = state.completedTotal;
    const focusMinutes = Object.entries(state.stats).reduce(
      (sum, [, c]) => sum + c * state.settings.workMin,
      0
    );
    const topName = entries.slice().sort((a, b) => b[1] - a[1])[0];

    els.statsSummary.innerHTML = `
      <div class="stat-card"><div class="num">${total}</div><div class="lbl">총 뽀모도로</div></div>
      <div class="stat-card"><div class="num">${formatMinutes(focusMinutes)}</div><div class="lbl">총 집중 시간</div></div>
      <div class="stat-card"><div class="num">${topName && topName[1] > 0 ? topName[0] : "-"}</div><div class="lbl">최다 목적</div></div>
    `;

    const max = Math.max(1, ...entries.map((e) => e[1]));
    if (!entries.some((e) => e[1] > 0)) {
      els.statsList.innerHTML =
        '<p class="empty-msg">아직 완료한 뽀모도로가 없어요.<br>타이머를 시작해 보세요!</p>';
      return;
    }
    els.statsList.innerHTML = entries
      .sort((a, b) => b[1] - a[1])
      .map(
        ([name, count]) => `
        <div class="stat-row">
          <div class="row-head"><span class="name">${escapeHtml(name)}</span><span class="count">${count}</span></div>
          <div class="bar"><div class="bar-fill" style="width:${(count / max) * 100}%"></div></div>
        </div>`
      )
      .join("");
  }

  function formatMinutes(min) {
    if (min < 60) return min + "분";
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m ? `${h}시간 ${m}분` : `${h}시간`;
  }

  els.resetStats.addEventListener("click", () => {
    if (confirm("모든 통계를 초기화할까요?")) {
      state.stats = {};
      state.completedTotal = 0;
      saveState();
      renderStats();
      render();
    }
  });

  // ---- 설정 ----
  function renderSettingsForm() {
    els.workMin.value = state.settings.workMin;
    els.breakMin.value = state.settings.breakMin;
    els.longBreakMin.value = state.settings.longBreakMin;
    els.longBreakInterval.value = state.settings.longBreakInterval;
    els.autoStart.checked = state.settings.autoStart;
    renderPurposeListEditor();
  }

  function renderPurposeListEditor() {
    els.purposeList.innerHTML = "";
    state.purposes.forEach((p) => {
      const li = document.createElement("li");
      const span = document.createElement("span");
      span.textContent = p;
      const del = document.createElement("button");
      del.className = "del";
      del.textContent = "×";
      del.title = "삭제";
      del.addEventListener("click", () => removePurpose(p));
      li.append(span, del);
      els.purposeList.appendChild(li);
    });
  }

  function addPurpose() {
    const name = els.newPurpose.value.trim();
    if (!name) return;
    if (state.purposes.includes(name)) {
      els.newPurpose.value = "";
      return;
    }
    state.purposes.push(name);
    els.newPurpose.value = "";
    saveState();
    renderPurposeListEditor();
    renderPurposeSelect();
  }

  function removePurpose(name) {
    if (state.purposes.length <= 1) {
      alert("최소 한 개의 목적은 있어야 해요.");
      return;
    }
    state.purposes = state.purposes.filter((p) => p !== name);
    if (state.activePurpose === name) state.activePurpose = state.purposes[0];
    saveState();
    renderPurposeListEditor();
    renderPurposeSelect();
  }

  els.addPurpose.addEventListener("click", addPurpose);
  els.newPurpose.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addPurpose();
  });

  function clamp(v, min, max, fallback) {
    const n = parseInt(v, 10);
    if (isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  els.saveSettings.addEventListener("click", () => {
    state.settings.workMin = clamp(els.workMin.value, 1, 180, 25);
    state.settings.breakMin = clamp(els.breakMin.value, 1, 60, 5);
    state.settings.longBreakMin = clamp(els.longBreakMin.value, 1, 120, 15);
    state.settings.longBreakInterval = clamp(
      els.longBreakInterval.value,
      2,
      12,
      4
    );
    state.settings.autoStart = els.autoStart.checked;
    saveState();
    renderSettingsForm();

    // 타이머가 멈춰 있으면 새 설정을 즉시 반영
    if (!running) setMode(mode);

    els.saveHint.textContent = "저장되었습니다 ✓";
    setTimeout(() => (els.saveHint.textContent = ""), 2000);
  });

  // ---- 유틸 ----
  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  }

  // ---- 초기 렌더 ----
  renderPurposeSelect();
  setMode("work");
})();
