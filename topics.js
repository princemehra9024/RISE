import { getSyllabus, syllabus as defaultSyllabus } from "./syllabus.js";
import { getSubjectIllustration } from "./academic-icons.js";
import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ---------- State ----------
let currentUser = null;
let progressData = {};
let studentProfile = null;
let syllabus = defaultSyllabus;
let activeSubjectIndex = 0;
let activeUnitIndex = 0;
let activeStatusFilter = "all"; // 'all' | 'pending' | 'in-progress' | 'done'
let activeViewMode = "tabs";     // 'tabs' | 'accordion'
let activeSearchQuery = "";

// ---------- Firestore helpers ----------
async function getSavedData() {
    if (!currentUser) return {};
    const docRef = doc(db, "users", currentUser.uid);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) return docSnap.data().progress || {};
    return {};
}

async function saveData(data) {
    if (!currentUser) return;
    const docRef = doc(db, "users", currentUser.uid);
    await setDoc(docRef, { progress: data }, { merge: true });
}

async function getStudentProfile() {
    if (!currentUser) return null;
    const docRef = doc(db, "users", currentUser.uid);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists() && docSnap.data().profile) return docSnap.data().profile;
    return null;
}

function getTopicState(key) {
    const val = progressData[key];
    if (val === true || val === 2) return 2;
    if (val === 1) return 1;
    return 0;
}

// ---------- DOM ----------
const loadingScreen = document.getElementById("loadingScreen");
const topicsApp = document.getElementById("topicsApp");
const subjectNav = document.getElementById("subjectNav");
const subjectTitle = document.getElementById("subjectTitle");
const subjectMeta = document.getElementById("subjectMeta");
const subjectProgressFill = document.getElementById("subjectProgressFill");
const subjectProgressText = document.getElementById("subjectProgressText");
const tpSubjectPendingBadge = document.getElementById("tpSubjectPendingBadge");
const tpHeroSubjectIllus = document.getElementById("tpHeroSubjectIllus");
const tpOverallMeta = document.getElementById("tpOverallMeta");
const unitTabs = document.getElementById("unitTabs");
const tpActiveUnitBanner = document.getElementById("tpActiveUnitBanner");
const topicsArea = document.getElementById("topicsArea");
const topicsGrid = document.getElementById("topicsGrid");
const tpAccordionArea = document.getElementById("tpAccordionArea");
const sidebarRingFill = document.getElementById("sidebarRingFill");
const sidebarPct = document.getElementById("sidebarPct");

let topicsAuthTimer = setTimeout(() => {
    if (!loadingScreen || loadingScreen.classList.contains("hidden")) return;
    loadingScreen.innerHTML = `
        <div class="loading-content">
            <p style="font-weight:700;color:#191715;margin-bottom:10px;">Taking longer than usual to load your syllabus.</p>
            <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
                <button type="button" id="btnRetryTopicsLoad" style="padding:9px 18px;border-radius:10px;border:none;background:#5546D8;color:#fff;font-weight:700;cursor:pointer;">Retry</button>
                <a href="index.html?next=topics.html" style="padding:9px 18px;border-radius:10px;background:#F3F1FF;color:#5546D8;font-weight:700;text-decoration:none;">Go to Sign-In</a>
            </div>
        </div>
    `;
    document.getElementById("btnRetryTopicsLoad")?.addEventListener("click", () => window.location.reload());
}, 9000);

// ---------- Auth ----------
onAuthStateChanged(auth, async (user) => {
    if (topicsAuthTimer) { clearTimeout(topicsAuthTimer); topicsAuthTimer = null; }
    if (user) {
        currentUser = user;
        try {
            studentProfile = await Promise.race([
                getStudentProfile(),
                new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000))
            ]);
        } catch (e) {
            console.error("Error loading profile:", e);
            if (loadingScreen) {
                loadingScreen.innerHTML = `
                    <div class="loading-content">
                        <p style="font-weight:700;color:#B42318;margin-bottom:10px;">Could not load your syllabus right now. Please check your connection.</p>
                        <button type="button" id="btnRetryTopicsErr" style="padding:9px 18px;border-radius:10px;border:none;background:#5546D8;color:#fff;font-weight:700;cursor:pointer;">Retry</button>
                    </div>
                `;
                document.getElementById("btnRetryTopicsErr")?.addEventListener("click", () => window.location.reload());
            }
            return;
        }

        if (!studentProfile) {
            window.location.href = "index.html?next=topics.html";
            return;
        }

        syllabus = getSyllabus(studentProfile) || defaultSyllabus;

        try {
            progressData = await Promise.race([
                getSavedData(),
                new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000))
            ]);
        } catch (e) {
            console.error("Error loading progress:", e);
            progressData = {};
        }

        const urlParams = new URLSearchParams(window.location.search);
        const subjectId = urlParams.get("subject");
        if (subjectId) {
            const idx = syllabus.subjects.findIndex(s => s.id === subjectId);
            if (idx >= 0) activeSubjectIndex = idx;
        }
        const unitParam = Number(urlParams.get("unit"));
        if (!Number.isNaN(unitParam) && unitParam >= 0) {
            const activeSub = syllabus.subjects[activeSubjectIndex];
            if (activeSub && activeSub.units && activeSub.units[unitParam]) {
                activeUnitIndex = unitParam;
            }
        }

        buildSidebar();
        selectSubject(activeSubjectIndex);
        updateOverallProgress();

        loadingScreen.classList.add("hidden");
        topicsApp.classList.remove("hidden");
    } else {
        window.location.href = "index.html?next=topics.html";
    }
});

// ---------- Controls Binding ----------
document.getElementById("tpStatusFilters")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".tp-filter-pill");
    if (!btn) return;
    activeStatusFilter = btn.dataset.tpStatus || "all";
    document.querySelectorAll("#tpStatusFilters .tp-filter-pill").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    renderCurrentSubjectView();
});

document.getElementById("tpTopicSearch")?.addEventListener("input", (e) => {
    activeSearchQuery = e.target.value || "";
    renderCurrentSubjectView();
});

document.getElementById("tpViewTabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".tp-view-btn");
    if (!btn) return;
    activeViewMode = btn.dataset.tpView || "tabs";
    document.querySelectorAll("#tpViewTabs .tp-view-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    renderCurrentSubjectView();
});

// ---------- Build sidebar subject list ----------
function buildSidebar() {
    subjectNav.innerHTML = "";
    syllabus.subjects.forEach((subject, index) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "tp-subject-btn";
        btn.dataset.index = index;

        const { completed, pending, total } = getSubjectProgress(subject);
        const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
        const isRedZone = pct < 35;

        btn.innerHTML = `
            <span class="tp-subject-svg">${getSubjectIllustration(subject.id, subject.name)}</span>
            <span class="tp-subject-info">
                <span class="tp-subject-name">${escapeHtml(subject.name)}</span>
                <span class="tp-subject-sub">${completed}/${total} done &middot; ${pending} pending</span>
            </span>
            <span class="tp-subject-pct ${isRedZone ? "tp-red-zone" : ""}">${pct}%</span>
        `;

        btn.addEventListener("click", () => {
            activeSubjectIndex = index;
            activeUnitIndex = 0;
            selectSubject(index);
        });

        subjectNav.appendChild(btn);
    });
}

function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, m => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    }[m]));
}

// ---------- Select a subject ----------
function selectSubject(index) {
    const subject = syllabus.subjects[index];
    if (!subject) return;

    Array.from(subjectNav.children).forEach((btn, i) => {
        btn.classList.toggle("active", i === index);
    });

    const { completed, pending, total } = getSubjectProgress(subject);
    const pct = total === 0 ? 0 : Math.round((completed / total) * 100);

    subjectTitle.textContent = subject.name;
    subjectMeta.textContent = `${subject.units.length} Units · ${total} Topics · ${completed} Completed`;
    subjectProgressFill.style.width = pct + "%";
    subjectProgressText.textContent = pct + "% Complete";
    if (tpSubjectPendingBadge) {
        tpSubjectPendingBadge.textContent = pending === 0 ? "All done" : `${pending} pending`;
    }
    if (tpHeroSubjectIllus) {
        tpHeroSubjectIllus.innerHTML = getSubjectIllustration(subject.id, subject.name);
    }

    buildUnitTabs(subject);
    renderCurrentSubjectView();
}

// ---------- Build unit tabs ----------
function buildUnitTabs(subject) {
    unitTabs.innerHTML = "";
    subject.units.forEach((unit, uIndex) => {
        const up = getUnitProgress(subject, uIndex);
        const tab = document.createElement("button");
        tab.type = "button";
        const isExtra = unit.name.toLowerCase().startsWith("extra");
        tab.className = `tp-unit-tab${isExtra ? " tp-unit-tab-extra" : ""}`;
        tab.innerHTML = `<span>${escapeHtml(unit.name || `Unit ${uIndex + 1}`)}</span><span class="tp-unit-frac">${up.completed}/${up.total}</span>`;
        tab.addEventListener("click", () => {
            activeUnitIndex = uIndex;
            renderCurrentSubjectView();
        });
        unitTabs.appendChild(tab);
    });
}

function renderCurrentSubjectView() {
    const subject = syllabus.subjects[activeSubjectIndex];
    if (!subject) return;

    const hasSearch = activeSearchQuery.trim().length > 0;
    const useAccordion = activeViewMode === "accordion" || hasSearch;

    if (useAccordion) {
        unitTabs.classList.add("hidden");
        topicsArea.classList.add("hidden");
        tpAccordionArea.classList.remove("hidden");
        renderAccordionUnits(subject);
    } else {
        unitTabs.classList.remove("hidden");
        topicsArea.classList.remove("hidden");
        tpAccordionArea.classList.add("hidden");
        selectUnit(activeUnitIndex);
    }
}

// ---------- Select a unit ----------
function selectUnit(uIndex) {
    const subject = syllabus.subjects[activeSubjectIndex];
    if (!subject || !subject.units[uIndex]) return;

    Array.from(unitTabs.children).forEach((tab, i) => {
        tab.classList.toggle("active", i === uIndex);
    });

    const unit = subject.units[uIndex];
    const up = getUnitProgress(subject, uIndex);
    const pendingUnit = Math.max(0, up.total - up.completed);
    if (tpActiveUnitBanner) {
        tpActiveUnitBanner.innerHTML = `
            <strong>${escapeHtml(unit.name)}</strong>
            <span>${up.completed} completed &middot; ${pendingUnit} pending</span>
        `;
    }

    renderTopicsInto(topicsGrid, subject, unit, uIndex);
}

function matchesTopicFilter(state, topicName) {
    if (activeStatusFilter === "pending" && state !== 0) return false;
    if (activeStatusFilter === "in-progress" && state !== 1) return false;
    if (activeStatusFilter === "done" && state !== 2) return false;
    const q = activeSearchQuery.trim().toLowerCase();
    if (q && !String(topicName || "").toLowerCase().includes(q)) return false;
    return true;
}

function createTopicPill(subject, uIndex, topic, topicIndex) {
    const topicKey = `${subject.id}-${uIndex}-${topicIndex}`;
    const state = getTopicState(topicKey);

    let pillClass = "";
    let icon = "";
    if (state === 1) {
        pillClass = "in-progress";
        icon = "⏱";
    } else if (state === 2) {
        pillClass = "done";
        icon = "✓";
    }

    const pill = document.createElement("div");
    pill.className = `tp-pill ${pillClass}`;
    pill.innerHTML = `
        <span class="tp-pill-check">${icon}</span>
        <span class="tp-pill-text">${escapeHtml(topic)}</span>
        <div class="tp-pill-actions">
            <button type="button" class="tp-action-btn tp-copy" title="Copy Topic">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            </button>
            <button type="button" class="tp-action-btn tp-ai" title="Study with Astra AI">
                <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
            </button>
        </div>
    `;

    const copyBtn = pill.querySelector(".tp-copy");
    const aiBtn = pill.querySelector(".tp-ai");

    copyBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(topic).then(() => {
            const orig = copyBtn.innerHTML;
            copyBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>';
            setTimeout(() => (copyBtn.innerHTML = orig), 1500);
        });
    });

    aiBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        window.location.href = "ai-study.html?topic=" + encodeURIComponent(topic);
    });

    pill.addEventListener("click", (e) => {
        if (e.target.closest(".tp-action-btn")) return;
        let newState = getTopicState(topicKey) + 1;
        if (newState > 2) newState = 0;

        const prevSubProgress = getSubjectProgress(subject);
        const wasSub100 = prevSubProgress.total > 0 && prevSubProgress.completed === prevSubProgress.total;

        const prevUnitProgress = getUnitProgress(subject, uIndex);
        const wasUnit100 = prevUnitProgress.total > 0 && prevUnitProgress.completed === prevUnitProgress.total;

        progressData[topicKey] = newState;
        saveData(progressData);

        pill.classList.remove("done", "in-progress");
        if (newState === 1) {
            pill.classList.add("in-progress");
            pill.querySelector(".tp-pill-check").textContent = "⏱";
        } else if (newState === 2) {
            pill.classList.add("done");
            pill.querySelector(".tp-pill-check").textContent = "✓";
        } else {
            pill.querySelector(".tp-pill-check").textContent = "";
        }

        refreshProgressUI();

        // Keep unit tabs and filters accurate
        buildUnitTabs(subject);
        if (activeStatusFilter !== "all" || activeViewMode === "accordion") {
            renderCurrentSubjectView();
        } else if (tpActiveUnitBanner) {
            const up = getUnitProgress(subject, uIndex);
            tpActiveUnitBanner.innerHTML = `
                <strong>${escapeHtml(subject.units[uIndex].name)}</strong>
                <span>${up.completed} completed &middot; ${Math.max(0, up.total - up.completed)} pending</span>
            `;
            Array.from(unitTabs.children).forEach((tab, i) => tab.classList.toggle("active", i === activeUnitIndex));
        }

        const newSubProgress = getSubjectProgress(subject);
        const isSubNow100 = newSubProgress.total > 0 && newSubProgress.completed === newSubProgress.total;

        const newUnitProgress = getUnitProgress(subject, uIndex);
        const isUnitNow100 = newUnitProgress.total > 0 && newUnitProgress.completed === newUnitProgress.total;

        const stickerModal = document.getElementById("completionSticker");
        const stickerTitle = document.getElementById("stickerTitle");
        const stickerMsg = document.getElementById("stickerMsg");

        if (!wasSub100 && isSubNow100) {
            if (stickerTitle) stickerTitle.textContent = "Subject Completed!";
            if (stickerMsg) stickerMsg.textContent = "Awesome job! You've mastered all the topics in this subject.";
            if (stickerModal) stickerModal.classList.remove("hidden");
        } else if (!wasUnit100 && isUnitNow100) {
            if (stickerTitle) stickerTitle.textContent = "Unit Completed!";
            if (stickerMsg) stickerMsg.textContent = "Great work! You've finished all topics in this unit.";
            if (stickerModal) stickerModal.classList.remove("hidden");
        }
    });

    return pill;
}

// ---------- Render topics as pills ----------
function renderTopicsInto(targetGrid, subject, unit, uIndex) {
    targetGrid.innerHTML = "";
    let shown = 0;

    unit.topics.forEach((topic, topicIndex) => {
        const topicKey = `${subject.id}-${uIndex}-${topicIndex}`;
        const state = getTopicState(topicKey);
        if (!matchesTopicFilter(state, topic)) return;
        shown++;
        targetGrid.appendChild(createTopicPill(subject, uIndex, topic, topicIndex));
    });

    if (shown === 0) {
        const empty = document.createElement("div");
        empty.className = "tp-empty-state";
        empty.textContent = "No topics match the selected status filter or search query in this unit.";
        targetGrid.appendChild(empty);
    }
}

// ---------- Render Expandable All-Units Accordion ----------
function renderAccordionUnits(subject) {
    tpAccordionArea.innerHTML = "";
    let totalShownUnits = 0;

    subject.units.forEach((unit, uIndex) => {
        const matchingIndices = [];
        unit.topics.forEach((t, ti) => {
            const st = getTopicState(`${subject.id}-${uIndex}-${ti}`);
            if (matchesTopicFilter(st, t)) matchingIndices.push(ti);
        });

        if (activeSearchQuery.trim() && matchingIndices.length === 0) return;
        if (activeStatusFilter !== "all" && matchingIndices.length === 0) return;

        totalShownUnits++;
        const up = getUnitProgress(subject, uIndex);
        const pct = up.total === 0 ? 0 : Math.round((up.completed / up.total) * 100);
        const pend = Math.max(0, up.total - up.completed);

        const details = document.createElement("details");
        details.className = "tp-unit-acc";
        if (uIndex === activeUnitIndex || activeSearchQuery.trim().length > 0) {
            details.open = true;
        }

        const summary = document.createElement("summary");
        summary.innerHTML = `
            <span class="tp-acc-left">
                <strong>${escapeHtml(unit.name)}</strong>
                <span>${up.completed}/${up.total} completed &middot; ${pend} pending</span>
            </span>
            <span class="tp-acc-right">
                <span class="tp-acc-bar"><div style="width:${pct}%"></div></span>
                <span class="tp-acc-pct">${pct}%</span>
            </span>
        `;
        details.appendChild(summary);

        const body = document.createElement("div");
        body.className = "tp-acc-body";
        const grid = document.createElement("div");
        grid.className = "tp-topics-grid";
        matchingIndices.forEach(ti => {
            grid.appendChild(createTopicPill(subject, uIndex, unit.topics[ti], ti));
        });
        body.appendChild(grid);
        details.appendChild(body);
        tpAccordionArea.appendChild(details);
    });

    if (totalShownUnits === 0) {
        const empty = document.createElement("div");
        empty.className = "tp-empty-state";
        empty.textContent = "No matching topics found across units in this subject.";
        tpAccordionArea.appendChild(empty);
    }
}

// ---------- Refresh all progress numbers ----------
function refreshProgressUI() {
    const subject = syllabus.subjects[activeSubjectIndex];
    if (!subject) return;

    const { completed, pending, total } = getSubjectProgress(subject);
    const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
    subjectProgressFill.style.width = pct + "%";
    subjectProgressText.textContent = pct + "% Complete";
    subjectMeta.textContent = `${subject.units.length} Units · ${total} Topics · ${completed} Completed`;
    if (tpSubjectPendingBadge) {
        tpSubjectPendingBadge.textContent = pending === 0 ? "All done" : `${pending} pending`;
    }

    syllabus.subjects.forEach((s, i) => {
        const btn = subjectNav.children[i];
        if (!btn) return;
        const sp = getSubjectProgress(s);
        const sPct = sp.total === 0 ? 0 : Math.round((sp.completed / sp.total) * 100);
        const badge = btn.querySelector(".tp-subject-pct");
        const subMeta = btn.querySelector(".tp-subject-sub");
        if (badge) {
            badge.textContent = sPct + "%";
            badge.classList.toggle("tp-red-zone", sPct < 35);
        }
        if (subMeta) {
            subMeta.textContent = `${sp.completed}/${sp.total} done · ${sp.pending} pending`;
        }
    });

    updateOverallProgress();
}

// ---------- Overall progress ----------
function updateOverallProgress() {
    let total = 0, completed = 0;
    syllabus.subjects.forEach(subject => {
        subject.units.forEach((unit, uIndex) => {
            unit.topics.forEach((_, tIndex) => {
                total++;
                if (getTopicState(`${subject.id}-${uIndex}-${tIndex}`) === 2) completed++;
            });
        });
    });

    const overall = total === 0 ? 0 : Math.round((completed / total) * 100);
    sidebarPct.textContent = overall + "%";
    if (tpOverallMeta) {
        tpOverallMeta.textContent = `${completed} done · ${Math.max(0, total - completed)} pending`;
    }

    const circumference = 213.63;
    const offset = circumference - (overall / 100) * circumference;
    sidebarRingFill.style.strokeDashoffset = offset;
}

// ---------- Helper: get subject progress ----------
function getSubjectProgress(subject) {
    let total = 0, completed = 0;
    subject.units.forEach((unit, uIndex) => {
        unit.topics.forEach((_, tIndex) => {
            total++;
            if (getTopicState(`${subject.id}-${uIndex}-${tIndex}`) === 2) completed++;
        });
    });
    return { completed, pending: Math.max(0, total - completed), total };
}

// ---------- Helper: get unit progress ----------
function getUnitProgress(subject, uIndex) {
    let total = 0, completed = 0;
    const unit = subject.units[uIndex];
    if (unit) {
        unit.topics.forEach((_, tIndex) => {
            total++;
            if (getTopicState(`${subject.id}-${uIndex}-${tIndex}`) === 2) completed++;
        });
    }
    return { completed, total };
}

// ---------- Close Sticker Modal ----------
const closeStickerBtn = document.getElementById("closeStickerBtn");
if (closeStickerBtn) {
    closeStickerBtn.addEventListener("click", () => {
        const modal = document.getElementById("completionSticker");
        if (modal) modal.classList.add("hidden");
    });
}
