import { getSyllabus, syllabus as defaultSyllabus } from "./syllabus.js";
import { getSubjectIllustration, MODULE_HERO_SVGS } from "./academic-icons.js";
import { auth, db, provider } from "./firebase-config.js";
import { signInWithPopup, signOut as firebaseSignOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc, setDoc, collection, getDocs } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ---------- Auth & User State ----------

// Firebase Auth requires localhost, 127.0.0.1 is not authorized by default.
if (window.location.hostname === '127.0.0.1') {
    window.location.hostname = 'localhost';
}

let currentUser = null;
let progressData = {};
let studentProfile = null;
let syllabus = defaultSyllabus; // resolved per-profile after login
let growthChart = null;

// ---------- Cloud Firestore Database ----------

async function getSavedData() {
    if (!currentUser) return {};
    const docRef = doc(db, "users", currentUser.uid);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
        return docSnap.data().progress || {};
    }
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
    if (docSnap.exists() && docSnap.data().profile) {
        return docSnap.data().profile;
    }
    return null;
}

async function saveStudentProfile(profile) {
    if (!currentUser) return;
    const docRef = doc(db, "users", currentUser.uid);
    await setDoc(docRef, { profile }, { merge: true });
}

// ---------- Elements ----------

const subjectsContainer = document.getElementById("subjectsContainer");
const subjectView = document.getElementById("subjectView");
const subjectTitle = document.getElementById("subjectTitle");
const unitsContainer = document.getElementById("unitsContainer");

const completedTopics = document.getElementById("completedTopics");
const remainingTopics = document.getElementById("remainingTopics");
const overallPercentage = document.getElementById("overallPercentage");
const overallProgress = document.getElementById("overallProgress");
const totalSubjects = document.getElementById("totalSubjects");
const backBtn = document.getElementById("backBtn");
const circleProgress = document.getElementById("circleProgress");
const heroName = document.getElementById("heroName");

// Auth Elements
const loginScreen = document.getElementById("loginScreen");
const dashboard = document.getElementById("dashboard");
const profileName = document.getElementById("profileName");
const profileImage = document.getElementById("profileImage");
const signOutBtn = document.getElementById("signOutBtn");
const firebaseLoginBtn = document.getElementById("firebaseLoginBtn");

// Profile Setup Elements
const profileSetupScreen = document.getElementById("profileSetupScreen");
const profileSetupForm = document.getElementById("profileSetupForm");
const inputStudentName = document.getElementById("inputStudentName");
const inputRollNumber = document.getElementById("inputRollNumber");
const inputBranch = document.getElementById("inputBranch");
const inputSemester = document.getElementById("inputSemester");
const inputCollege = document.getElementById("inputCollege");
const inputGoal = document.getElementById("inputGoal");
const profileSemBadge = document.getElementById("profileSemBadge");
const viewProfileBtn = document.getElementById("viewProfileBtn");

// ========================================
// AUTHENTICATION
// ========================================

function resolveSafeNextUrl() {
    try {
        const next = new URLSearchParams(window.location.search).get("next") || "";
        if (!next) return "";
        if (/^[a-z0-9-]+\.html(?:[?#][^\r\n]*)?$/i.test(next) && !/^index\.html(?:$|[?#])/i.test(next)) {
            return next;
        }
    } catch {}
    return "";
}

function redirectToUnifiedAuth(extraQuery = "") {
    const file = window.location.pathname.split("/").pop() || "study.html";
    const targetNext = /^index\.html$/i.test(file) ? "study.html" : `${file}${window.location.search || ""}`;
    const q = extraQuery ? `&${extraQuery.replace(/^\?/, "")}` : "";
    window.location.replace(`index.html?next=${encodeURIComponent(targetNext)}${q}`);
}

const studyAuthLoading = document.getElementById("studyAuthLoading");
const studyAuthMsg = document.getElementById("studyAuthMsg");
let studyAuthTimeoutId = null;

if (studyAuthLoading && !loginScreen) {
    studyAuthTimeoutId = setTimeout(() => {
        if (studyAuthLoading.classList.contains("hidden")) return;
        studyAuthLoading.innerHTML = `
            <div style="max-width:360px;">
                <p style="font-weight:700;color:#191715;margin-bottom:10px;">Taking longer than usual to load your Study Hub.</p>
                <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
                    <button type="button" id="btnRetryStudyAuth" style="padding:9px 18px;border-radius:10px;border:none;background:#5546D8;color:#fff;font-weight:700;cursor:pointer;">Retry</button>
                    <a href="index.html?next=study.html" style="padding:9px 18px;border-radius:10px;background:#F3F1FF;color:#5546D8;font-weight:700;text-decoration:none;">Go to Sign-In</a>
                </div>
            </div>
        `;
        document.getElementById("btnRetryStudyAuth")?.addEventListener("click", () => window.location.reload());
    }, 9000);
}

firebaseLoginBtn?.addEventListener("click", async () => {
    const originalText = firebaseLoginBtn.innerHTML;
    firebaseLoginBtn.disabled = true;
    firebaseLoginBtn.innerHTML = `<span style="opacity:0.7">Signing in...</span>`;
    try {
        await signInWithPopup(auth, provider);
    } catch (error) {
        console.error("Login Failed:", error);
        firebaseLoginBtn.disabled = false;
        firebaseLoginBtn.innerHTML = originalText;
        // Show user-friendly error
        let msg = "Login failed. Please try again.";
        if (error.code === "auth/popup-blocked") {
            msg = "Popup was blocked! Please allow popups for this site and try again.";
        } else if (error.code === "auth/popup-closed-by-user") {
            msg = "Sign-in was cancelled. Please try again.";
        } else if (error.code === "auth/network-request-failed") {
            msg = "Network error. Check your internet connection and try again.";
        } else if (error.code === "auth/unauthorized-domain") {
            msg = "Sign-in is not available from this web address. Please open the official RISE site or contact support.";
        }
        const errDiv = document.createElement("div");
        errDiv.style.cssText = "color:#e05a4e;background:rgba(224,90,78,0.1);border:1px solid rgba(224,90,78,0.3);border-radius:10px;padding:10px 14px;font-size:13px;margin-top:12px;text-align:center;";
        errDiv.textContent = msg;
        const existing = firebaseLoginBtn.parentNode.querySelector(".login-error-msg");
        if (existing) existing.remove();
        errDiv.className = "login-error-msg";
        firebaseLoginBtn.parentNode.insertBefore(errDiv, firebaseLoginBtn.nextSibling);
    }
});

// Hydrate cached header name & course badge immediately to prevent text flicker
try {
    if (document.documentElement.classList.contains("rise-authed")) {
        const cachedProf = JSON.parse(localStorage.getItem("rise_cached_profile") || "null");
        if (cachedProf && typeof updateHeaderBadge === "function") updateHeaderBadge(cachedProf);
    }
} catch (e) {}

if (signOutBtn) {
    signOutBtn.addEventListener("click", async () => {
        localStorage.removeItem("rise_is_logged_in");
        localStorage.removeItem("rise_cached_profile");
        document.documentElement.classList.remove("rise-authed");
        await firebaseSignOut(auth);
    });
}

onAuthStateChanged(auth, async (user) => {
    if (studyAuthTimeoutId) {
        clearTimeout(studyAuthTimeoutId);
        studyAuthTimeoutId = null;
    }

    if (user) {
        currentUser = user;

        // Update Google Profile UI
        if (profileName) profileName.textContent = currentUser.displayName || currentUser.email;
        if (profileImage) profileImage.src = currentUser.photoURL || "";

        // Hide Login
        if (loginScreen) loginScreen.classList.add("hidden");

        // Load Student Profile from Firestore
        try {
            studentProfile = await Promise.race([
                getStudentProfile(),
                new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000))
            ]);
        } catch (error) {
            console.error("Error loading profile:", error);
            if (!loginScreen && studyAuthLoading) {
                studyAuthLoading.classList.remove("hidden");
                studyAuthLoading.innerHTML = `
                    <div style="max-width:360px;">
                        <p style="font-weight:700;color:#B42318;margin-bottom:10px;">Unable to load your Study Hub right now.</p>
                        <button type="button" id="btnRetryStudyProf" style="padding:9px 18px;border-radius:10px;border:none;background:#5546D8;color:#fff;font-weight:700;cursor:pointer;">Retry</button>
                    </div>
                `;
                document.getElementById("btnRetryStudyProf")?.addEventListener("click", () => window.location.reload());
                return;
            }
            studentProfile = null;
        }

        if (!studentProfile) {
            // First time user (or error): clear authed guard & show profile setup
            localStorage.removeItem("rise_is_logged_in");
            localStorage.removeItem("rise_cached_profile");
            document.documentElement.classList.remove("rise-authed");
            if (!profileSetupScreen || !loginScreen) {
                redirectToUnifiedAuth();
                return;
            }
            if (dashboard) dashboard.classList.add("hidden");
            profileSetupScreen.classList.remove("hidden");
        } else {
            // Returning user: persist auth flag so future page switches never blink Login!
            localStorage.setItem("rise_is_logged_in", "1");
            try { localStorage.setItem("rise_cached_profile", JSON.stringify(studentProfile)); } catch (e) {}
            updateHeaderBadge(studentProfile);

            // Check if editing
            const urlParams = new URLSearchParams(window.location.search);
            const safeNext = resolveSafeNextUrl();
            if (loginScreen && safeNext && urlParams.get("edit") !== "1") {
                window.location.replace(safeNext);
                return;
            }

            if (urlParams.get('edit') === '1') {
                if (!profileSetupScreen) {
                    redirectToUnifiedAuth("edit=1");
                    return;
                }
                if (dashboard) dashboard.classList.add("hidden");
                profileSetupScreen.classList.remove("hidden");
                
                inputStudentName.value = studentProfile.studentName || "";
                inputRollNumber.value = studentProfile.rollNumber || "";
                inputBranch.value = studentProfile.branch || "";
                inputSemester.value = studentProfile.semester || "";
                inputCollege.value = studentProfile.college || "";
                inputGoal.value = studentProfile.goal || "";
            } else {
                if (profileSetupScreen) profileSetupScreen.classList.add("hidden");
                if (studyAuthLoading) studyAuthLoading.classList.add("hidden");
                if (dashboard) dashboard.classList.remove("hidden");
            }

            // Resolve correct syllabus for this student's semester
            syllabus = getSyllabus(studentProfile) || defaultSyllabus;

            // Load Progress Data from Firestore
            try {
                progressData = await getSavedData();
            } catch (error) {
                console.error("Error loading progress:", error);
                progressData = {};
            }
            createSubjectCards();
            updateDashboard();
        }
    } else {
        // Clear auth guard & user state
        localStorage.removeItem("rise_is_logged_in");
        localStorage.removeItem("rise_cached_profile");
        document.documentElement.classList.remove("rise-authed");
        currentUser = null;
        progressData = {};
        studentProfile = null;

        if (!loginScreen) {
            redirectToUnifiedAuth();
            return;
        }

        // Hide Dashboard & Setup, Show Login
        if (dashboard) dashboard.classList.add("hidden");
        if (profileSetupScreen) profileSetupScreen.classList.add("hidden");
        loginScreen.classList.remove("hidden");
    }
});

// ========================================
// PROFILE SETUP FORM
// ========================================

profileSetupForm?.addEventListener("submit", async (e) => {
    e.preventDefault();

    const saveBtn = document.getElementById("saveProfileBtn");
    const originalBtnText = saveBtn.textContent;
    saveBtn.textContent = "Saving...";
    saveBtn.disabled = true;

    // Remove any previous error
    const existingErr = profileSetupForm.querySelector(".setup-error-msg");
    if (existingErr) existingErr.remove();

    const profile = {
        studentName: inputStudentName.value.trim(),
        rollNumber: inputRollNumber.value.trim(),
        branch: inputBranch.value,
        semester: inputSemester.value,
        college: inputCollege.value.trim(),
        goal: inputGoal.value.trim() || "Study hard & excel!",
    };

    try {
        await saveStudentProfile(profile);
        studentProfile = profile;
        localStorage.setItem("rise_is_logged_in", "1");
        try { localStorage.setItem("rise_cached_profile", JSON.stringify(profile)); } catch (e) {}
        document.documentElement.classList.add("rise-authed");

        updateHeaderBadge(profile);

        // Remove edit param or honor unified auth ?next= redirect
        const safeNext = resolveSafeNextUrl();
        if (safeNext) {
            window.location.replace(safeNext);
            return;
        }
        window.history.replaceState({}, document.title, window.location.pathname);

        // Show dashboard
        if (profileSetupScreen) profileSetupScreen.classList.add("hidden");
        if (studyAuthLoading) studyAuthLoading.classList.add("hidden");
        if (dashboard) dashboard.classList.remove("hidden");

        // Resolve correct syllabus for this student's semester
        syllabus = getSyllabus(studentProfile) || defaultSyllabus;

        // Load Progress
        try {
            progressData = await getSavedData();
        } catch (err) {
            console.warn("Could not load progress data:", err);
            progressData = {};
        }
        createSubjectCards();
        updateDashboard();

        saveBtn.textContent = originalBtnText;
        saveBtn.disabled = false;
    } catch (error) {
        console.error("Profile save failed:", error);
        saveBtn.textContent = originalBtnText;
        saveBtn.disabled = false;

        // Show error message in the form
        let errMsg = "Failed to save profile. Please try again.";
        if (error.code === "permission-denied") {
            errMsg = "Unable to save your profile right now. Please sign out and sign back in, then try again.";
        } else if (error.code === "unavailable" || error.message?.includes("network")) {
            errMsg = "Network error. Check your internet connection and try again.";
        }
        const errDiv = document.createElement("div");
        errDiv.className = "setup-error-msg";
        errDiv.style.cssText = "color:#e05a4e;background:rgba(224,90,78,0.1);border:1px solid rgba(224,90,78,0.3);border-radius:10px;padding:10px 14px;font-size:13px;margin-top:12px;text-align:center;";
        errDiv.textContent = errMsg;
        saveBtn.parentNode.insertBefore(errDiv, saveBtn);
    }
});

// ========================================
// HEADER BADGE
// ========================================

function updateHeaderBadge(profile) {
    if (profileSemBadge && profile) {
        profileSemBadge.textContent = `${profile.branch} · Sem ${profile.semester}`;
    }
    
    const heroCourseBadge = document.getElementById("heroCourseBadge");
    if (heroCourseBadge && profile) {
        heroCourseBadge.textContent = `${profile.branch} — Semester ${profile.semester}`;
        heroCourseBadge.style.display = "inline-block";
    }

    const name = profile?.studentName || currentUser?.displayName || "Student";
    if (profileName) profileName.textContent = name;
    if (heroName)    heroName.textContent = name + "!";
}

// ========================================
// INITIAL LOAD
// ========================================

viewProfileBtn?.addEventListener("click", () => {
    window.location.href = "profile.html";
});

document.getElementById("oldPapersBtn")?.addEventListener("click", () => {
    window.location.href = "old-papers.html";
});

// Highlight active sidebar nav
document.getElementById("navDashboard")?.addEventListener("click", (e) => {
    e.preventDefault();
    subjectView.classList.add("hidden");
    subjectsContainer.style.display = "grid";
});

// Note: createSubjectCards and updateDashboard are called after Firebase loads data.

backBtn.addEventListener("click", () => {

    subjectView.classList.add("hidden");

    subjectsContainer.style.display = "grid";

});

// ========================================
// CREATE SUBJECT CARDS
// ========================================

let activeStudyFilter = "all";
let activeStudySearch = "";

const studyHeroIllus = document.getElementById("studyHeroIllus");
if (studyHeroIllus) {
    studyHeroIllus.innerHTML = MODULE_HERO_SVGS.studyHub;
}

function escapeStudyHtml(s) {
    return String(s || "").replace(/[&<>"']/g, m => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    }[m]));
}

function applyStudyFilters() {
    if (!subjectsContainer) return;
    const cards = Array.from(subjectsContainer.querySelectorAll(".subject-card"));
    const q = activeStudySearch.trim().toLowerCase();
    let visible = 0;

    cards.forEach(card => {
        const status = card.dataset.status || "needs-focus";
        const searchBlob = (card.dataset.search || "").toLowerCase();
        const matchesFilter = activeStudyFilter === "all" || status === activeStudyFilter;
        const matchesQuery = !q || searchBlob.includes(q);
        const show = matchesFilter && matchesQuery;
        card.style.display = show ? "" : "none";
        if (show) visible++;
    });

    const oldEmpty = subjectsContainer.querySelector(".study-empty-filter");
    if (oldEmpty) oldEmpty.remove();
    if (visible === 0 && cards.length > 0) {
        const empty = document.createElement("div");
        empty.className = "study-empty-filter";
        empty.textContent = "No subjects match the current filter or topic keyword.";
        subjectsContainer.appendChild(empty);
    }
}

document.getElementById("studyFilterPills")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".study-filter-pill");
    if (!btn) return;
    activeStudyFilter = btn.dataset.studyFilter || "all";
    document.querySelectorAll("#studyFilterPills .study-filter-pill").forEach(p => p.classList.remove("active"));
    btn.classList.add("active");
    applyStudyFilters();
});

document.getElementById("studySearchInput")?.addEventListener("input", (e) => {
    activeStudySearch = e.target.value || "";
    applyStudyFilters();
});

function createSubjectCards() {
    if (!subjectsContainer) return;
    subjectsContainer.innerHTML = "";
    if (totalSubjects) totalSubjects.textContent = syllabus.subjects.length;

    syllabus.subjects.forEach(subject => {
        const totalInSubject = (subject.units || []).reduce((sum, u) => sum + (u.topics ? u.topics.length : 0), 0);
        const topicKeywords = [
            subject.name,
            ...(subject.units || []).flatMap(u => [u.name, ...(u.topics || [])])
        ].join(" ");

        const unitPreviewRows = (subject.units || []).map((unit, uIdx) => `
            <a href="topics.html?subject=${encodeURIComponent(subject.id)}&unit=${uIdx}" class="study-unit-row">
                <span class="study-unit-row-title">${escapeStudyHtml(unit.name)}</span>
                <span class="study-unit-row-ratio" id="${subject.id}-unit-${uIdx}-ratio">0/${(unit.topics || []).length}</span>
            </a>
        `).join("");

        const card = document.createElement("div");
        card.className = "subject-card";
        card.dataset.subjectId = subject.id;
        card.dataset.search = topicKeywords;

        card.innerHTML = `
            <div class="study-card-top">
                <div class="study-card-illus">${getSubjectIllustration(subject.id, subject.name)}</div>
                <div class="study-card-head">
                    <div class="study-card-badges">
                        <span class="study-unit-chip">${(subject.units || []).length} Units · ${totalInSubject} Topics</span>
                        <span class="study-pending-chip" id="${subject.id}-pending">${totalInSubject} pending</span>
                    </div>
                    <h2>${escapeStudyHtml(subject.name)}</h2>
                </div>
            </div>

            <div class="study-progress-wrap">
                <div class="study-progress-meta">
                    <p id="${subject.id}-text">0% Completed</p>
                    <p id="${subject.id}-count" style="color:#5546D8;">0 / ${totalInSubject}</p>
                </div>
                <div class="mini-progress">
                    <div class="mini-fill" id="${subject.id}-bar"></div>
                </div>
            </div>

            <details class="study-unit-accordion">
                <summary>
                    <span>Preview Units &amp; Topics (${(subject.units || []).length})</span>
                    <svg class="study-acc-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="6 9 12 15 18 9"/></svg>
                </summary>
                <div class="study-unit-list">
                    ${unitPreviewRows}
                </div>
            </details>

            <div class="study-card-actions">
                <button type="button" class="study-open-btn" data-id="${escapeStudyHtml(subject.id)}">
                    Open Syllabus Tracker →
                </button>
            </div>
        `;

        card.querySelector(".study-open-btn").addEventListener("click", () => {
            window.location.href = `topics.html?subject=${subject.id}`;
        });

        subjectsContainer.appendChild(card);
    });
}

// ========================================
// OPEN SUBJECT
// ========================================

function openSubject(subjectId) {

    const subject = syllabus.subjects.find(s => s.id === subjectId);

    if (!subject) return;

    subjectsContainer.style.display = "none";

    subjectView.classList.remove("hidden");

    subjectTitle.innerHTML = `${subject.name}`;

    unitsContainer.innerHTML = `
        <div class="unit-tabs" id="unitTabs"></div>
        <div class="unit-topics-container" id="unitTopicsContainer"></div>
    `;

    const tabsContainer = document.getElementById("unitTabs");
    const topicsContainer = document.getElementById("unitTopicsContainer");

    function renderTopics(uIndex) {
        // Update active tab style
        Array.from(tabsContainer.children).forEach((tab, idx) => {
            if (idx === uIndex) tab.classList.add("active-tab");
            else tab.classList.remove("active-tab");
        });

        const unit = subject.units[uIndex];
        let topicsHTML = "";
        
        unit.topics.forEach((topic, topicIndex) => {
            const topicKey = `${subject.id}-${uIndex}-${topicIndex}`;
            const checked = progressData[topicKey] ? "checked" : "";
            const completedClass = progressData[topicKey] ? "completed" : "";
            topicsHTML += `
                <label class="topic-pill ${completedClass}">
                    <input type="checkbox" class="topic-checkbox" data-key="${topicKey}" ${checked} style="display: none;">
                    <span>${topic}</span>
                </label>
            `;
        });
        
        topicsContainer.innerHTML = `
            <div class="unit-topics-header">
                <h3>${unit.name}</h3>
            </div>
            <div class="topic-list" style="display: block; padding-top: 0;">
                ${topicsHTML}
            </div>
        `;
        
        // Re-attach checkbox events for newly rendered topics
        addCheckboxEvents();
    }

    subject.units.forEach((unit, unitIndex) => {
        const tab = document.createElement("button");
        tab.className = "unit-tab";
        tab.textContent = `Unit ${unitIndex + 1}`;
        tab.addEventListener("click", () => renderTopics(unitIndex));
        tabsContainer.appendChild(tab);
    });

    // Initial render of first unit
    if (subject.units.length > 0) {
        renderTopics(0);
    }
}

// ========================================
// UNIT OPEN/CLOSE
// ========================================

function addToggle() {

    document.querySelectorAll(".unit-header").forEach(header => {

        header.addEventListener("click", () => {

            const list = header.nextElementSibling;

            if (list.style.display === "block") {

                list.style.display = "none";

            } else {

                list.style.display = "block";

            }

        });

    });

}

// ========================================
// CHECKBOX EVENTS
// ========================================

function addCheckboxEvents() {
    document.querySelectorAll(".topic-checkbox").forEach(box => {
        box.addEventListener("change", function () {
            if (this.checked) {
                this.parentElement.classList.add("completed");
            } else {
                this.parentElement.classList.remove("completed");
            }
            progressData[this.dataset.key] = this.checked;
            saveData(progressData);
            updateDashboard();
        });
    });
}

// ========================================
// UPDATE DASHBOARD
// ========================================

function updateDashboard() {

    let total = 0;

    let completed = 0;

    syllabus.subjects.forEach(subject => {

        let subjectTotal = 0;

        let subjectCompleted = 0;

        subject.units.forEach((unit, unitIndex) => {

            let unitTotal = 0;
            let unitCompleted = 0;

            unit.topics.forEach((topic, topicIndex) => {

                subjectTotal++;
                unitTotal++;
                total++;

                const key = `${subject.id}-${unitIndex}-${topicIndex}`;
                const val = progressData[key];
                const isDone = val === true || val === 2;

                if (isDone) {
                    completed++;
                    subjectCompleted++;
                    unitCompleted++;
                }

            });

            const ratioEl = document.getElementById(`${subject.id}-unit-${unitIndex}-ratio`);
            if (ratioEl) ratioEl.textContent = `${unitCompleted}/${unitTotal}`;

        });

        const percent = subjectTotal === 0
            ? 0
            : Math.round(subjectCompleted * 100 / subjectTotal);
        const subjectPending = Math.max(0, subjectTotal - subjectCompleted);

        const bar = document.getElementById(subject.id + "-bar");

        const text = document.getElementById(subject.id + "-text");
        const countEl = document.getElementById(subject.id + "-count");
        const pendingEl = document.getElementById(subject.id + "-pending");
        const cardEl = subjectsContainer ? subjectsContainer.querySelector(`.subject-card[data-subject-id="${subject.id}"]`) : null;

        if (bar) {

            bar.style.width = percent + "%";

        }

        if (text) {

            text.textContent = percent + "% Completed";

        }

        if (countEl) {

            countEl.textContent = `${subjectCompleted} / ${subjectTotal}`;

        }

        if (pendingEl) {

            pendingEl.textContent = subjectPending === 0 ? "Completed" : `${subjectPending} pending`;
            pendingEl.classList.toggle("is-done", subjectPending === 0 && subjectTotal > 0);

        }

        if (cardEl) {

            cardEl.dataset.status = percent >= 100 ? "completed" : percent < 35 ? "needs-focus" : "in-progress";

        }

    });

    const overall = total === 0
        ? 0
        : Math.round(completed * 100 / total);

    completedTopics.textContent = completed;
    remainingTopics.textContent = total - completed;
    overallPercentage.textContent = overall + "%";
    overallProgress.style.width = overall + "%";

    // Chart.js Advanced Pie Chart Update
    const ctx = document.getElementById('growthChart');
    if (ctx && typeof Chart !== 'undefined') {
        const labels = [];
        const dataValues = []; 
        const actualPercents = [];
        const backgroundColors = [];
        
        const isStudyPage = document.querySelector(".study-page") !== null;
        const themeColors = isStudyPage
            ? ['#5546D8', '#F5C542', '#7E6FF2', '#594333', '#2D9CDB']
            : ['#1C3D35', '#F5C842', '#A8D5BF', '#2D5A4A', '#E8856A'];
        const redZoneColor = isStudyPage ? '#F28B78' : '#e05a4e';

        syllabus.subjects.forEach((subject, index) => {
            let sTotal = 0;
            let sComp = 0;
            subject.units.forEach((u, uIndex) => {
                u.topics.forEach((t, tIndex) => {
                    sTotal++;
                    const val = progressData[`${subject.id}-${uIndex}-${tIndex}`];
                    if (val === true || val === 2) sComp++;
                });
            });
            const pct = sTotal === 0 ? 0 : Math.round((sComp * 100) / sTotal);
            
            // Only add the subject to the chart if it has completed topics
            // to show actual growth. If 0, it doesn't take up space in the completed section.
            labels.push(subject.name);
            dataValues.push(sComp); 
            actualPercents.push(pct);
            
            // Red zone if < 35%
            backgroundColors.push(pct < 35 ? redZoneColor : themeColors[index % themeColors.length]);
        });
        
        // Add the "Uncompleted" slice
        const remainingTotal = total - completed;
        if (remainingTotal > 0) {
            labels.push("Remaining");
            dataValues.push(remainingTotal);
            actualPercents.push(0);
            backgroundColors.push('#E5E7EB'); // Light gray for uncompleted
        }

        if (growthChart) {
            growthChart.data.labels = labels;
            growthChart.data.datasets[0].data = dataValues;
            growthChart.data.datasets[0].backgroundColor = backgroundColors;
            growthChart.data.datasets[0].actualData = actualPercents;
            growthChart.update();
        } else {
            growthChart = new Chart(ctx, {
                type: 'doughnut',
                data: {
                    labels: labels,
                    datasets: [{
                        data: dataValues,
                        actualData: actualPercents,
                        backgroundColor: backgroundColors,
                        borderWidth: 2,
                        borderColor: '#FAF7F2',
                        hoverOffset: 4
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '75%',
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            callbacks: {
                                label: function(context) {
                                    const labelName = context.label;
                                    if (labelName === "Remaining") {
                                        return ` ${context.raw} Topics Remaining`;
                                    }
                                    const pct = context.dataset.actualData[context.dataIndex];
                                    let label = ` ${labelName}: ${pct}% Completed`;
                                    if (pct < 35) label += ' (Red Zone)';
                                    return label;
                                }
                            }
                        }
                    }
                }
            });
        }
    }

    applyStudyFilters();
}