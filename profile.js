import { getSyllabus, getAvailableBackSubjects, syllabus as defaultSyllabus } from "./syllabus.js";
import { auth, db } from "./firebase-config.js";
import { signOut as firebaseSignOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc, collection, getDocs, updateDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ---------- Elements ----------

const profileLoading = document.getElementById("profileLoading");
const profileNotLoggedIn = document.getElementById("profileNotLoggedIn");
const profileContent = document.getElementById("profileContent");

// ---------- Helpers ----------

function countTotalTopics(syl) {
    let total = 0;
    syl.subjects.forEach(subject => {
        subject.units.forEach(unit => {
            total += unit.topics.length;
        });
    });
    return total;
}

async function getAllUsersProgress(syl) {
    const usersRef = collection(db, "users");
    const snapshot = await getDocs(usersRef);
    const users = [];
    const totalTopics = countTotalTopics(syl);

    snapshot.forEach(docSnap => {
        const data = docSnap.data();
        const profile = data.profile || {};
        const progress = data.progress || {};

        let completed = 0;
        syl.subjects.forEach(subject => {
            subject.units.forEach((unit, ui) => {
                unit.topics.forEach((_, ti) => {
                    if (progress[`${subject.id}-${ui}-${ti}`]) completed++;
                });
            });
        });

        users.push({
            uid: docSnap.id,
            name: profile.studentName || "Unknown",
            progress: totalTopics === 0 ? 0 : Math.round(completed * 100 / totalTopics),
            completed: completed,
            total: totalTopics,
        });
    });

    users.sort((a, b) => b.progress - a.progress);
    users.forEach((u, i) => { u.rank = i + 1; });
    return users;
}

// ---------- Auth State ----------

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        profileLoading.classList.add("hidden");
        profileNotLoggedIn.classList.remove("hidden");
        return;
    }

    try {
        const docRef = doc(db, "users", user.uid);
        const docSnap = await getDoc(docRef);

        if (!docSnap.exists() || !docSnap.data().profile) {
            profileLoading.textContent = "Profile not set up yet. Redirecting...";
            setTimeout(() => { window.location.href = "study.html"; }, 1500);
            return;
        }

        const userData = docSnap.data();
        const profile = userData.profile;
        const progressData = userData.progress || {};

        // Resolve correct syllabus for this student's semester
        const syllabus = getSyllabus(profile) || defaultSyllabus;

        // Hide loading, show content
        profileLoading.classList.add("hidden");
        profileContent.classList.remove("hidden");

        // -- Populate Student Info --
        const pfAvatarEl = document.getElementById("pfAvatar");
        const pfAvatarFallback = document.getElementById("pfAvatarFallback");
        const fullName = (profile.studentName || user.displayName || "Student").trim();
        const initials = fullName.split(/\s+/).map(w => w[0]).join("").substring(0, 2).toUpperCase() || "S";
        const pfAvatarMirror = document.getElementById("pfAvatarMirror");
        const pfAvatarMirrorFallback = document.getElementById("pfAvatarMirrorFallback");
        const pfPhotoSourceNote = document.getElementById("pfPhotoSourceNote");
        if (pfAvatarFallback) pfAvatarFallback.textContent = initials;
        if (pfAvatarMirrorFallback) pfAvatarMirrorFallback.textContent = initials;
        if (pfAvatarEl) {
            if (user.photoURL) {
                pfAvatarEl.onload = () => {
                    pfAvatarEl.style.display = "block";
                    if (pfAvatarFallback) pfAvatarFallback.style.display = "none";
                };
                pfAvatarEl.onerror = () => {
                    pfAvatarEl.style.display = "none";
                    if (pfAvatarFallback) pfAvatarFallback.style.display = "flex";
                };
                pfAvatarEl.src = user.photoURL;
                if (pfAvatarMirror) {
                    pfAvatarMirror.onload = () => {
                        pfAvatarMirror.style.display = "block";
                        if (pfAvatarMirrorFallback) pfAvatarMirrorFallback.style.display = "none";
                    };
                    pfAvatarMirror.onerror = () => {
                        pfAvatarMirror.style.display = "none";
                        if (pfAvatarMirrorFallback) pfAvatarMirrorFallback.style.display = "flex";
                    };
                    pfAvatarMirror.src = user.photoURL;
                }
                if (pfPhotoSourceNote) pfPhotoSourceNote.textContent = "Synced from your connected sign-in account.";
            } else {
                pfAvatarEl.style.display = "none";
                if (pfAvatarFallback) pfAvatarFallback.style.display = "flex";
                if (pfAvatarMirror) pfAvatarMirror.style.display = "none";
                if (pfAvatarMirrorFallback) pfAvatarMirrorFallback.style.display = "flex";
                if (pfPhotoSourceNote) pfPhotoSourceNote.textContent = "Using generated RISE monogram initials.";
            }
        }
        document.getElementById("pfName").textContent = profile.studentName || "--";
        document.getElementById("pfEmail").textContent = user.email || "--";
        document.getElementById("pfBranch").textContent = profile.branch || "--";
        const pfInfoName = document.getElementById("pfInfoName");
        const pfInfoEmail = document.getElementById("pfInfoEmail");
        const pfInfoBranch = document.getElementById("pfInfoBranch");
        const pfInfoSemester = document.getElementById("pfInfoSemester");
        const pfInfoRoll = document.getElementById("pfInfoRoll");
        if (pfInfoName) pfInfoName.textContent = profile.studentName || "--";
        if (pfInfoEmail) pfInfoEmail.textContent = user.email || "--";
        if (pfInfoBranch) pfInfoBranch.textContent = profile.branch || "--";
        if (pfInfoSemester) pfInfoSemester.textContent = profile.semester ? `Semester ${profile.semester}` : "--";
        if (pfInfoRoll) pfInfoRoll.textContent = profile.rollNumber || "--";
        
        const pfSemester = document.getElementById("pfSemester");
        pfSemester.innerHTML = `Sem ${profile.semester} <span style="font-size:10px; margin-left:4px;">✎</span>`;
        pfSemester.onclick = async () => {
            const newSem = prompt("Enter your correct semester (1-8):", profile.semester);
            if (newSem !== null && newSem.trim() !== "" && !isNaN(newSem) && newSem >= 1 && newSem <= 8) {
                const confirmChange = confirm(`Switch to Semester ${newSem}? Your subjects will be updated automatically.`);
                if (confirmChange) {
                    try {
                        await updateDoc(docRef, {
                            "profile.semester": newSem.toString(),
                            progress: {} // Reset progress as subjects changed
                        });
                        alert(`Successfully switched to Semester ${newSem}!`);
                        window.location.reload();
                    } catch (error) {
                        console.error("Error updating semester:", error);
                        alert("There was an error updating your semester.");
                    }
                }
            } else if (newSem !== null) {
                alert("Please enter a valid semester number between 1 and 8.");
            }
        };

        document.getElementById("pfRollNumber").textContent = `Roll: ${profile.rollNumber}`;
        document.getElementById("pfCollege").textContent = profile.college || "--";
        document.getElementById("pfGoal").textContent = profile.goal || "--";

        // -- Event Achievements --
        const quizPts = userData.quizPoints || 0;
        const quizzesPlayed = userData.quizzesPlayed || 0;
        const elQuizPoints = document.getElementById("pfQuizPoints");
        const elQuizzesPlayed = document.getElementById("pfQuizzesPlayed");
        if (elQuizPoints) elQuizPoints.textContent = quizPts;
        if (elQuizzesPlayed) elQuizzesPlayed.textContent = quizzesPlayed;

        // -- Contribution Stars --
        const contribPts   = userData.contributionPoints || 0;
        const totalUploads = userData.totalUploads || 0;
        renderContribStars(contribPts, totalUploads);
        renderEarnedBadges(user, userData);

        // -- Calculate Progress Analytics --
        let total = 0, completed = 0;
        syllabus.subjects.forEach(subject => {
            subject.units.forEach((unit, ui) => {
                unit.topics.forEach((_, ti) => {
                    total++;
                    if (progressData[`${subject.id}-${ui}-${ti}`]) completed++;
                });
            });
        });

        const pct = total === 0 ? 0 : Math.round(completed * 100 / total);
        const remaining = total - completed;

        document.getElementById("pfProgress").textContent = pct + "%";
        document.getElementById("pfProgressBar").style.width = pct + "%";
        document.getElementById("pfCompleted").textContent = `${completed} / ${total}`;
        document.getElementById("pfRemaining").textContent = remaining;
        document.getElementById("pfReadiness").textContent = pct + "%";

        // -- Build Subject-wise Report --
        const reportContainer = document.getElementById("subjectReportContainer");
        reportContainer.innerHTML = "";

        syllabus.subjects.forEach(subject => {
            let subTotal = 0, subDone = 0;
            const remainingTopicsList = [];

            subject.units.forEach((unit, ui) => {
                unit.topics.forEach((topic, ti) => {
                    subTotal++;
                    const key = `${subject.id}-${ui}-${ti}`;
                    if (progressData[key]) {
                        subDone++;
                    } else {
                        remainingTopicsList.push({ topic, unit: unit.name });
                    }
                });
            });

            const subPct = subTotal === 0 ? 0 : Math.round(subDone * 100 / subTotal);

            const card = document.createElement("div");
            card.className = "pf-report-card";

            let remainingHTML = "";
            if (remainingTopicsList.length > 0) {
                remainingHTML = `
                    <div class="pf-remaining-section">
                        <div class="pf-remaining-header" data-toggle="remaining">
                            <span>${remainingTopicsList.length} remaining topics</span>
                            <span class="pf-toggle-arrow">&#9660;</span>
                        </div>
                        <ul class="pf-remaining-list" style="display:none;">
                            ${remainingTopicsList.map(t => `<li><span class="pf-remaining-unit">${t.unit}</span> ${t.topic}</li>`).join("")}
                        </ul>
                    </div>
                `;
            } else {
                remainingHTML = `<div class="pf-completed-badge">All topics completed</div>`;
            }

            card.innerHTML = `
                <div class="pf-report-top">
                    <div>
                        <h4>${subject.name}</h4>
                        <span class="pf-report-count">${subDone} / ${subTotal} topics</span>
                    </div>
                    <span class="pf-report-pct">${subPct}%</span>
                </div>
                <div class="pf-report-bar"><div class="pf-report-fill" style="width:${subPct}%"></div></div>
                ${remainingHTML}
            `;

            reportContainer.appendChild(card);
        });

        // Toggle events for remaining topics
        reportContainer.querySelectorAll(".pf-remaining-header").forEach(header => {
            header.addEventListener("click", () => {
                const list = header.nextElementSibling;
                const arrow = header.querySelector(".pf-toggle-arrow");
                if (list.style.display === "none") {
                    list.style.display = "block";
                    arrow.innerHTML = "&#9650;";
                } else {
                    list.style.display = "none";
                    arrow.innerHTML = "&#9660;";
                }
            });
        });

        // -- Load Leaderboard --
        const leaderboardBody = document.getElementById("leaderboardBody");
        const leaderboardLoading = document.getElementById("leaderboardLoading");
        const pfRankBadge = document.getElementById("pfRankBadge");
        leaderboardBody.innerHTML = "";
        leaderboardLoading.style.display = "block";

        try {
            const allUsers = await getAllUsersProgress(syllabus);
            leaderboardLoading.style.display = "none";

            const myEntry = allUsers.find(u => u.uid === user.uid);
            if (myEntry) {
                pfRankBadge.textContent = `Rank #${myEntry.rank} / ${allUsers.length} students`;
            } else {
                pfRankBadge.textContent = `-- / ${allUsers.length}`;
            }

            allUsers.forEach(u => {
                const tr = document.createElement("tr");
                const isMe = u.uid === user.uid;
                if (isMe) tr.classList.add("pf-leaderboard-me");

                let rankDisplay = u.rank;
                if (u.rank === 1) rankDisplay = "1st";
                else if (u.rank === 2) rankDisplay = "2nd";
                else if (u.rank === 3) rankDisplay = "3rd";
                else rankDisplay = u.rank + "th";

                const displayName = isMe ? `${u.name} (You)` : `Student #${u.rank}`;

                tr.innerHTML = `
                    <td class="pf-rank-cell">
                        <span class="pf-rank-num ${u.rank <= 3 ? 'pf-rank-top' : ''}">${rankDisplay}</span>
                    </td>
                    <td>
                        <span class="pf-lb-name">${displayName}</span>
                    </td>
                    <td>
                        <div class="pf-lb-progress-wrap">
                            <div class="pf-lb-progress-bar"><div class="pf-lb-progress-fill" style="width:${u.progress}%"></div></div>
                            <span class="pf-lb-pct">${u.progress}%</span>
                        </div>
                    </td>
                    <td class="pf-lb-topics">${u.completed} / ${u.total}</td>
                `;

                leaderboardBody.appendChild(tr);
            });

        } catch (err) {
            leaderboardLoading.textContent = "Could not load leaderboard. Check Firestore rules.";
            console.error("Leaderboard error:", err);
        }

        // -- Render Back Subjects --
        const backSubjectsList = document.getElementById("pfBackSubjectsList");
        const backSubjects = profile.backSubjects || [];
        
        if (backSubjects.length === 0) {
            backSubjectsList.innerHTML = `<div style="color:var(--muted); font-size:14px;">No back subjects added yet.</div>`;
        } else {
            backSubjectsList.innerHTML = "";
            backSubjects.forEach(bs => {
                const item = document.createElement("div");
                item.className = "pf-back-item";
                item.innerHTML = `
                    <div style="display:flex; justify-content:space-between; width:100%; align-items:flex-start;">
                        <div class="pf-back-info">
                            <span class="pf-back-icon" style="display:flex;align-items:center;">
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>
                            </span>
                            <div>
                                <div class="pf-back-title">${bs.name} <span style="font-size: 10px; background: rgba(239, 68, 68, 0.1); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.2); padding: 2px 6px; border-radius: 4px; margin-left: 6px; vertical-align: middle;">Needs Attention</span></div>
                                <div class="pf-back-sem">
                                    Semester ${bs.semester} 
                                    ${bs.previousMarks !== undefined ? ` <span style="margin: 0 6px; color: var(--gray-200);">|</span> <strong style="color: #ef4444;">Marks: ${bs.previousMarks}</strong>` : ''}
                                    ${bs.targetMarks !== undefined ? ` <span style="margin: 0 6px; color: var(--gray-200);">|</span> <strong style="color: var(--teal);">Target: ${bs.targetMarks} 🎯</strong>` : ''}
                                </div>
                                <div style="margin-top: 10px; display: flex; gap: 8px;">
                                    <a href="old-papers.html?q=${encodeURIComponent(bs.name)}" style="font-size: 11px; font-weight: 600; color: var(--coral); background: var(--coral-lt); padding: 4px 10px; border-radius: 6px; text-decoration: none; border: 1px solid rgba(232,133,106,0.3);">📄 Find Old Papers</a>
                                    <a href="ai-study.html?q=${encodeURIComponent('Help me study ' + bs.name)}" style="font-size: 11px; font-weight: 600; color: var(--teal); background: var(--mint-lt); padding: 4px 10px; border-radius: 6px; text-decoration: none; border: 1px solid rgba(168,213,191,0.4);">🤖 Ask AI</a>
                                </div>
                            </div>
                        </div>
                        <button class="pf-remove-back" data-id="${bs.subjectId}">Remove</button>
                    </div>
                `;
                backSubjectsList.appendChild(item);
            });

            // Remove logic
            document.querySelectorAll(".pf-remove-back").forEach(btn => {
                btn.addEventListener("click", async (e) => {
                    const idToRemove = e.target.getAttribute("data-id");
                    const updatedBackSubjects = backSubjects.filter(bs => bs.subjectId !== idToRemove);
                    try {
                        const confirmRemove = confirm("Remove this back subject?");
                        if (confirmRemove) {
                            await updateDoc(docRef, { "profile.backSubjects": updatedBackSubjects });
                            window.location.reload();
                        }
                    } catch (error) {
                        console.error("Error removing back subject:", error);
                        alert("Could not remove back subject.");
                    }
                });
            });
        }

        // -- Add Back Subject --
        const pfAddBackBtn = document.getElementById("pfAddBackBtn");
        
        pfAddBackBtn.addEventListener("click", () => {
            window.location.href = "add-back-subject.html";
        });

        // -- Edit Profile Button --
        document.getElementById("pfEditBtn").addEventListener("click", () => {
            window.location.href = "study.html?edit=1";
        });

        // -- Quick Switch Semester Settings Button --
        const pfChangeSemQuickBtn = document.getElementById("pfChangeSemQuickBtn");
        if (pfChangeSemQuickBtn && pfSemester) {
            pfChangeSemQuickBtn.addEventListener("click", () => pfSemester.click());
        }
        if (pfSemester) {
            pfSemester.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    pfSemester.click();
                }
            });
        }

        // -- Sign Out Button --
        document.getElementById("pfSignOutBtn").addEventListener("click", async () => {
            await firebaseSignOut(auth);
            window.location.href = "study.html";
        });

        // -- Semester Complete Button --
        const pfSemCompleteBtn = document.getElementById("pfSemCompleteBtn");
        if (pfSemCompleteBtn) {
            pfSemCompleteBtn.addEventListener("click", async () => {
                const confirmMove = confirm("Are you sure you want to complete this semester? This will move you to the next semester and reset your subject progress.");
                if (confirmMove) {
                    try {
                        const currentSem = parseInt(profile.semester) || 1;
                        const newSem = currentSem + 1;
                        
                        const docRef = doc(db, "users", user.uid);
                        await updateDoc(docRef, {
                            "profile.semester": newSem.toString(),
                            progress: {} // Reset progress
                        });
                        
                        alert(`Congratulations on completing Semester ${currentSem}! 🎉\nWelcome to Semester ${newSem}!`);
                        window.location.reload();
                    } catch (error) {
                        console.error("Error updating semester:", error);
                        alert("There was an error moving to the next semester.");
                    }
                }
            });
        }

    } catch (err) {
        profileLoading.textContent = "Error loading profile.";
        console.error("Profile load error:", err);
    }
});

// ============================================================
//  CONTRIBUTION STARS RENDERER
// ============================================================
const CONTRIB_TIERS = [
    { name: "First Spark",    icon: "🌟", min: 1,   color: "#FBBF24" },
    { name: "Bronze Star",    icon: "🥉", min: 10,  color: "#CD7F32" },
    { name: "Silver Scholar", icon: "🥈", min: 30,  color: "#C0C0C0" },
    { name: "Gold Guardian",  icon: "🥇", min: 60,  color: "#FFD700" },
    { name: "Legend",         icon: "👑", min: 100, color: "#A855F7" },
];

function renderContribStars(pts, uploads) {
    const section = document.getElementById("pfContribSection");
    if (!section) return;
    section.style.display = "block";

    // Points & uploads
    document.getElementById("pfContribPts").textContent    = `${pts} pts`;
    document.getElementById("pfTotalUploads").textContent  = uploads;

    // Light up stars
    const stars = document.querySelectorAll("#pfStarsRow .pf-star");
    let lit = 0;
    CONTRIB_TIERS.forEach((t, i) => { if (pts >= t.min) lit = i + 1; });
    stars.forEach((s, i) => {
        if (i < lit) {
            s.style.filter = "none";
            s.style.transform = "scale(1.1)";
        } else {
            s.style.filter = "grayscale(1) brightness(0.4)";
            s.style.transform = "scale(1)";
        }
    });

    // Current tier badge
    let currentTier = null;
    CONTRIB_TIERS.forEach(t => { if (pts >= t.min) currentTier = t; });
    const tierEl = document.getElementById("pfCurrentTier");
    if (currentTier) {
        tierEl.textContent = `${currentTier.icon} ${currentTier.name}`;
        tierEl.style.color = currentTier.color;
        tierEl.style.borderColor = currentTier.color + "44";
        tierEl.style.background  = currentTier.color + "1A";
    } else {
        tierEl.textContent = "🎯 Not Yet Contributed";
        tierEl.style.color = "#9896B8";
    }

    // Tier list
    document.getElementById("pfTierList").innerHTML = CONTRIB_TIERS.map(t => {
        const achieved = pts >= t.min;
        return `
        <div style="display:flex;align-items:center;gap:12px;padding:12px 16px;border-radius:12px;
                    background:${achieved ? t.color + '14' : 'rgba(255,255,255,0.03)'};
                    border:1px solid ${achieved ? t.color + '33' : 'transparent'};
                    transition:all 0.2s;">
            <span style="font-size:22px;">${t.icon}</span>
            <span style="font-size:14px;font-weight:700;color:${achieved ? '#F1F0FF' : '#6B6A8A'};flex:1;">${t.name}</span>
            <span style="font-size:12px;font-weight:700;color:${achieved ? t.color : '#4D4D6B'};">
                ${achieved ? '✓ Achieved' : t.min + '+ pts'}
            </span>
        </div>`;
    }).join("");

    // Next milestone progress bar
    const nextTier = CONTRIB_TIERS.find(t => pts < t.min);
    const milestoneEl  = document.getElementById("pfNextMilestone");
    const milestoneBar = document.getElementById("pfMilestoneBar");
    const milestoneText = document.getElementById("pfNextMilestoneText");

    if (nextTier) {
        const prevMin = CONTRIB_TIERS[CONTRIB_TIERS.indexOf(nextTier) - 1]?.min || 0;
        const pct = Math.min(100, Math.round((pts - prevMin) / (nextTier.min - prevMin) * 100));
        milestoneEl.style.display = "block";
        milestoneText.textContent = `${nextTier.icon} ${nextTier.name} — ${nextTier.min - pts} more points needed (upload ${Math.ceil((nextTier.min - pts) / 10)} more paper${Math.ceil((nextTier.min - pts) / 10) > 1 ? 's' : ''})`;
        setTimeout(() => { milestoneBar.style.width = pct + "%"; }, 100);
    } else {
        milestoneEl.style.display = "none";
    }
}


// --- RENDER EARNED BADGES (STRICT DEDUP + INTERACTIVE VIEW & CLAIM ANIMATION) ---
async function renderEarnedBadges(user, userData) {
    const grid = document.getElementById("pfBadgesGrid");
    const countEl = document.getElementById("pfBadgesCount");
    const headerRow = document.getElementById("pfHeaderBadgesRow");
    if (!grid) return;

    const getCanonKey = (b) => {
        if (b && b.quizId) return `quiz_${b.quizId}`;
        if (b && b.id && b.id.startsWith("badge_") && b.id !== "badge_quiz_explorer" && b.id !== "badge_scholar") {
            return `quiz_${b.id.slice(6)}`;
        }
        return ((b && (b.id || b.name)) || "unknown").toString().toLowerCase().trim();
    };

    const mergeBadge = (map, badge) => {
        const k = getCanonKey(badge);
        const existing = map.get(k);
        if (!existing) {
            map.set(k, { ...badge });
        } else {
            map.set(k, {
                ...existing,
                ...badge,
                upgraded: Boolean(existing.upgraded || badge.upgraded),
                image: badge.image || existing.image,
                earnedAt: existing.earnedAt || badge.earnedAt
            });
        }
    };

    const firestoreBadges = Array.isArray(userData.badges) ? [...userData.badges] : [];
    let localBadges = [];
    try { localBadges = JSON.parse(localStorage.getItem("myEarnedBadges") || "[]"); } catch (e) { localBadges = []; }

    const badgeMap = new Map();
    firestoreBadges.forEach(b => mergeBadge(badgeMap, b));
    localBadges.forEach(b => mergeBadge(badgeMap, b));

    const studentName = (userData.profile?.studentName || user?.displayName || "").trim().toLowerCase();
    const userUid = user?.uid;

    try {
        const quizzesSnap = await getDocs(collection(db, "quizzes"));
        for (const qDoc of quizzesSnap.docs) {
            const quizData = qDoc.data();
            const quizId = qDoc.id;
            const canonKey = `quiz_${quizId}`;
            if (badgeMap.has(canonKey)) continue;

            try {
                const partSnap = await getDocs(collection(db, "quizzes", quizId, "participants"));
                const parts = [];
                partSnap.forEach(pDoc => parts.push(pDoc.data()));
                parts.sort((a, b) => (b.score !== a.score ? b.score - a.score : (a.completedAt || 0) - (b.completedAt || 0)));

                const pIdx = parts.findIndex(p => (p.userId === userUid || p.uid === userUid) || (studentName && p.name && p.name.trim().toLowerCase() === studentName));
                if (pIdx !== -1) {
                    const foundPart = parts[pIdx];
                    const rank = pIdx + 1;
                    const medalTier = rank === 1 ? "gold" : rank === 2 ? "silver" : rank === 3 ? "bronze" : "finisher";
                    let img = quizData.badgeImage || "badge1.jpg";
                    if (quizData.badgeMode === "podium" && quizData.podiumBadges) {
                        if (rank === 1) img = quizData.podiumBadges.gold || img;
                        else if (rank === 2) img = quizData.podiumBadges.silver || img;
                        else if (rank === 3) img = quizData.podiumBadges.bronze || img;
                    }
                    const suffix = rank === 1 ? "Gold Medal (1st)" : rank === 2 ? "Silver Medal (2nd)" : rank === 3 ? "Bronze Medal (3rd)" : "Badge";
                    mergeBadge(badgeMap, {
                        id: "badge_" + quizId,
                        quizId: quizId,
                        name: `${quizData.name || "Quiz"} — ${suffix}`,
                        quizName: quizData.name || "Quiz Challenge",
                        image: img,
                        rank: rank,
                        medalTier: medalTier,
                        upgraded: false,
                        score: foundPart.score,
                        totalQuestions: foundPart.totalQuestions || (quizData.questions ? quizData.questions.length : 1),
                        percentage: Math.round(((foundPart.score || 0) / (foundPart.totalQuestions || 1)) * 100),
                        earnedAt: new Date(foundPart.completedAt || Date.now()).toISOString()
                    });
                }
            } catch (errP) {}
        }
    } catch (errQ) {
        console.warn("Could not check quizzes for retroactive badges:", errQ);
    }

    if (badgeMap.size === 0 && ((userData.quizzesPlayed || 0) > 0 || (userData.quizPoints || 0) > 0)) {
        mergeBadge(badgeMap, {
            id: "badge_quiz_explorer",
            name: "Quiz Explorer Badge",
            quizName: "Quiz Challenge",
            image: "badge1.jpg",
            score: userData.quizPoints || 10,
            earnedAt: new Date().toISOString()
        });
    }

    let completedTopics = 0;
    const progressData = userData.progress || {};
    Object.keys(progressData).forEach(k => { if (progressData[k]) completedTopics++; });
    if (completedTopics >= 3 && !badgeMap.has("badge_scholar")) {
        mergeBadge(badgeMap, {
            id: "badge_scholar",
            name: "Active Scholar Badge",
            quizName: "Curriculum Progress",
            image: "badge2.jpg",
            earnedAt: new Date().toISOString()
        });
    }

    const allBadges = Array.from(badgeMap.values());
    window._pfEarnedBadges = allBadges;
    window._pfActiveUser = user;
    window._pfStudentDisplayName = userData.profile?.studentName || user?.displayName || "Student";

    localStorage.setItem("myEarnedBadges", JSON.stringify(allBadges));

    // Sync & auto-heal duplicates in Firestore cleanly
    if (user && (allBadges.length !== firestoreBadges.length)) {
        try {
            await setDoc(doc(db, "users", user.uid), { badges: allBadges }, { merge: true });
        } catch (e) {
            console.warn("Could not sync deduplicated badges to Firestore", e);
        }
    }

    if (countEl) countEl.textContent = `${allBadges.length} Badge${allBadges.length === 1 ? "" : "s"}`;

    if (headerRow) {
        if (allBadges.length > 0) {
            headerRow.innerHTML = `
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    ${allBadges.slice(0, 4).map((b, idx) => `
                        <div class="pf-header-badge-chip" onclick="openProfileBadgeModal(${idx}, false)" title="Inspect ${b.name}">
                            <img src="${b.image || 'badge1.jpg'}" alt="${b.name}" class="pf-header-badge-img">
                            <span>${b.name.replace(" Badge", "")}</span>
                        </div>
                    `).join("")}
                    ${allBadges.length > 4 ? `<span class="pf-header-badge-count">+${allBadges.length - 4} more</span>` : ""}
                </div>
            `;
        } else {
            headerRow.innerHTML = "";
        }
    }

    if (allBadges.length === 0) {
        grid.innerHTML = `
            <div class="pf-badges-empty">
                <div style="font-size:2rem; margin-bottom:8px;">🎖️</div>
                <div style="font-weight:700; color:var(--primary); margin-bottom:4px;">No badges earned yet</div>
                <div style="font-size:0.85rem;">Complete quizzes and community events to unlock and claim your badges!</div>
                <a href="events.html" style="display:inline-block; margin-top:12px; background:var(--primary); color:var(--accent); padding:8px 18px; border-radius:20px; font-weight:700; text-decoration:none; font-size:0.82rem;">Play Events & Unlock Badges ↗</a>
            </div>
        `;
        return;
    }

    grid.innerHTML = allBadges.map((b, idx) => {
        const dateStr = b.earnedAt ? new Date(b.earnedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Recently";
        const tier = b.medalTier || (b.rank === 1 ? "gold" : b.rank === 2 ? "silver" : b.rank === 3 ? "bronze" : "default");
        const tierRibbon = tier === "gold" ? "🥇 1st Place Gold" : tier === "silver" ? "🥈 2nd Place Silver" : tier === "bronze" ? "🥉 3rd Place Bronze" : "";
        return `
            <div class="pf-badge-card tier-${tier}">
                ${tierRibbon ? `<span class="pf-medal-ribbon ribbon-${tier}">${tierRibbon}</span>` : ""}
                <div class="pf-badge-glow" onclick="openProfileBadgeModal(${idx}, false)" title="Click to inspect 3D medal">
                    <img src="${b.image || 'badge1.jpg'}" alt="${b.name}" class="pf-badge-img">
                </div>
                <div class="pf-badge-name">${b.name || "Achievement Badge"}</div>
                <div class="pf-badge-quiz">${b.quizName ? `Event: ${b.quizName}` : (b.score !== undefined ? `Score: ${b.score}` : "")}</div>
                <div class="pf-badge-status-pill">✓ ${b.upgraded ? "Upgraded" : "Unlocked"} · ${dateStr}</div>
                <button type="button" class="pf-badge-unified-btn ${b.upgraded ? "is-upgraded" : ""}" onclick="openProfileBadgeModal(${idx}, true)">
                    <span>${b.upgraded ? "✓ Claimed & Upgraded! (Replay ✨)" : "🎁 Claim & View Medal ✨"}</span>
                </button>
                <div class="pf-badge-card-actions">
                    <button type="button" class="pf-badge-change-img-btn" onclick="promptUpdateProfileBadge('${b.id || b.quizId}')" title="Change/Upload real badge image">📷 Change Real Badge</button>
                </div>
            </div>
        `;
    }).join("");
}

// --- INTERACTIVE 3D VIEW MEDAL & CLAIM ANIMATION MODAL ON PROFILE ---
(function initProfileBadgeModal() {
    const overlay = document.getElementById("pfBadgeViewModalOverlay");
    const backdrop = document.getElementById("pfBadgeModalBackdrop");
    const closeBtn = document.getElementById("pfCloseBadgeModal");
    const modalCard = document.getElementById("pfBadgeModalCard");
    const stageEl = document.getElementById("pfBadgeStage");
    const tiltCard = document.getElementById("pfBadgeTiltCard");
    const flipBtn = document.getElementById("pfBtnFlipMedal");
    const spinBtn = document.getElementById("pfBtnSpinMedal");
    const certBtn = document.getElementById("pfBtnModalCert");
    const claimBtn = document.getElementById("pfBtnModalClaim");
    const afterPop = document.getElementById("pfClaimedAfterPop");
    if (!overlay || !stageEl || !tiltCard) return;

    let activeIdx = 0;
    let isFlipped = false;

    const playChime = (kind) => {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const notes = kind === "upgrade" ? [523.25, 659.25, 783.99, 1046.5] : kind === "flip" ? [587.33, 880] : [440, 554.37, 659.25];
            notes.forEach((f, i) => {
                const o = ctx.createOscillator(), g = ctx.createGain();
                o.type = "triangle"; o.frequency.value = f;
                g.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.08);
                g.gain.exponentialRampToValueAtTime(0.09, ctx.currentTime + i * 0.08 + 0.02);
                g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.08 + 0.35);
                o.connect(g); g.connect(ctx.destination);
                o.start(ctx.currentTime + i * 0.08); o.stop(ctx.currentTime + i * 0.08 + 0.38);
            });
        } catch (e) {}
    };

    const fireConfetti = (tier) => {
        const palettes = {
            gold: ["#F5C842", "#FDE68A", "#C4F135", "#FFFFFF", "#D97706"],
            silver: ["#E2E8F0", "#94A3B8", "#C4F135", "#FFFFFF", "#38BDF8"],
            bronze: ["#CD7F32", "#FDBA74", "#C4F135", "#FFFFFF", "#EA580C"]
        };
        const colors = palettes[tier] || palettes.gold;
        for (let i = 0; i < 42; i++) {
            const conf = document.createElement("div");
            const size = 6 + Math.random() * 6;
            conf.style.cssText = `position:fixed; z-index:99999; width:${size}px; height:${size}px; border-radius:${i % 2 === 0 ? "50%" : "2px"}; background:${colors[i % colors.length]}; left:${20 + Math.random() * 60}vw; top:28vh; transition:all ${0.9 + Math.random() * 0.6}s cubic-bezier(0.16,1,0.3,1); opacity:1; pointer-events:none;`;
            document.body.appendChild(conf);
            setTimeout(() => { conf.style.transform = `translateY(${Math.random() * 55 + 20}vh) translateX(${(Math.random() - 0.5) * 320}px) rotate(${Math.random() * 540}deg)`; conf.style.opacity = "0"; }, 20);
            setTimeout(() => conf.remove(), 1600);
        }
    };

    const toggleFlip = () => {
        isFlipped = !isFlipped;
        tiltCard.classList.remove("tilting");
        tiltCard.style.transform = "";
        tiltCard.classList.toggle("flipped", isFlipped);
        if (flipBtn) {
            flipBtn.classList.toggle("active", isFlipped);
            flipBtn.innerHTML = isFlipped ? "🏅 Show Front" : "🔄 Flip Back";
        }
        playChime("flip");
    };

    const runClaimUpgradeAnimation = async () => {
        const badges = window._pfEarnedBadges || [];
        const b = badges[activeIdx];
        if (!b) return;
        const tier = b.medalTier || (b.rank === 1 ? "gold" : b.rank === 2 ? "silver" : b.rank === 3 ? "bronze" : "gold");
        if (isFlipped) toggleFlip();
        stageEl.classList.remove("upgrading");
        void stageEl.offsetWidth;
        stageEl.classList.add("upgrading");
        playChime("upgrade");
        fireConfetti(tier);

        // Mark upgraded in-place (ZERO duplicate badge created)
        if (!b.upgraded) {
            b.upgraded = true;
            localStorage.setItem("myEarnedBadges", JSON.stringify(badges));
            const u = window._pfActiveUser;
            if (u) {
                try { await setDoc(doc(db, "users", u.uid), { badges }, { merge: true }); } catch (e) {}
            }
            const statusPills = document.querySelectorAll(".pf-badge-status-pill");
            const dateStr = b.earnedAt ? new Date(b.earnedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Recently";
            if (statusPills[activeIdx]) statusPills[activeIdx].textContent = `✓ Upgraded · ${dateStr}`;
            const unifiedBtns = document.querySelectorAll(".pf-badge-unified-btn");
            if (unifiedBtns[activeIdx]) {
                unifiedBtns[activeIdx].classList.add("is-upgraded");
                unifiedBtns[activeIdx].innerHTML = "<span>✓ Claimed &amp; Upgraded! (Replay ✨)</span>";
            }
        }

        setTimeout(() => {
            stageEl.classList.remove("upgrading");
            stageEl.classList.add("claimed-upgraded");
            if (afterPop) afterPop.classList.remove("hidden");
            if (claimBtn) {
                claimBtn.classList.add("claimed");
                claimBtn.innerHTML = "<span>✓ Claimed &amp; Upgraded! (Replay ✨)</span>";
            }
            document.getElementById("pfViewCongratsTitle").textContent = "Medal Claimed & Upgraded!";
        }, 720);
    };

    stageEl.onmousemove = (ev) => {
        if (isFlipped || stageEl.classList.contains("upgrading")) return;
        tiltCard.classList.add("tilting");
        const r = stageEl.getBoundingClientRect();
        const dx = (ev.clientX - r.left) / r.width - 0.5;
        const dy = (ev.clientY - r.top) / r.height - 0.5;
        tiltCard.style.transform = `rotateY(${dx * 30}deg) rotateX(${-dy * 30}deg) scale(1.06)`;
    };
    stageEl.onmouseleave = () => { tiltCard.classList.remove("tilting"); if (!isFlipped) tiltCard.style.transform = ""; };
    stageEl.onclick = toggleFlip;
    if (flipBtn) flipBtn.onclick = toggleFlip;
    if (spinBtn) spinBtn.onclick = () => {
        const b = (window._pfEarnedBadges || [])[activeIdx];
        const tier = b?.medalTier || "gold";
        if (isFlipped) toggleFlip();
        stageEl.classList.remove("upgrading"); void stageEl.offsetWidth; stageEl.classList.add("upgrading");
        playChime("unlock"); fireConfetti(tier);
        setTimeout(() => stageEl.classList.remove("upgrading"), 850);
    };
    if (claimBtn) claimBtn.onclick = runClaimUpgradeAnimation;
    if (certBtn) certBtn.onclick = () => {
        const b = (window._pfEarnedBadges || [])[activeIdx];
        if (!b) return;
        const holder = window._pfStudentDisplayName || "Student";
        const canvas = document.createElement("canvas"); canvas.width = 1200; canvas.height = 850;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#FAF7F2"; ctx.fillRect(0,0,1200,850);
        ctx.strokeStyle = "#064E3B"; ctx.lineWidth = 14; ctx.strokeRect(28,28,1144,794);
        ctx.strokeStyle = "#C4F135"; ctx.lineWidth = 4; ctx.strokeRect(48,48,1104,754);
        ctx.textAlign = "center"; ctx.fillStyle = "#064E3B"; ctx.font = "bold 20px Inter, sans-serif";
        ctx.fillText("✦  RISE CAMPUS PLATFORM  ✦", 600, 130);
        ctx.font = "bold 54px Georgia, serif"; ctx.fillText("Certificate of Achievement", 600, 210);
        ctx.fillStyle = "#6B7280"; ctx.font = "24px Inter, sans-serif"; ctx.fillText("AWARDED TO", 600, 295);
        ctx.fillStyle = "#064E3B"; ctx.font = "italic bold 62px Georgia, serif";
        ctx.fillText(holder.replace(/\b\w/g, c => c.toUpperCase()), 600, 385);
        ctx.strokeStyle = "#F59E0B"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(350,415); ctx.lineTo(850,415); ctx.stroke();
        ctx.fillStyle = "#047857"; ctx.font = "bold 34px Inter, sans-serif"; ctx.fillText(b.name || "Medal", 600, 505);
        ctx.fillStyle = "#1F2937"; ctx.font = "23px Inter, sans-serif";
        ctx.fillText(`Event: ${b.quizName || "RISE Challenge"}${b.rank ? `  ·  Rank #${b.rank}` : ""}`, 600, 565);
        const a = document.createElement("a"); a.download = `${(b.name || "Medal").replace(/[^a-z0-9]+/gi, "_")}_Certificate.png`; a.href = canvas.toDataURL("image/png"); a.click();
    };

    const closeModal = () => overlay.classList.add("hidden");
    if (closeBtn) closeBtn.onclick = closeModal;
    if (backdrop) backdrop.onclick = closeModal;

    window.openProfileBadgeModal = (idx, autoTriggerAnim = false) => {
        const b = (window._pfEarnedBadges || [])[idx];
        if (!b) return;
        activeIdx = idx;
        isFlipped = false;
        tiltCard.classList.remove("flipped", "tilting");
        tiltCard.style.transform = "";
        if (flipBtn) { flipBtn.classList.remove("active"); flipBtn.innerHTML = "🔄 Flip Back"; }

        const tier = b.medalTier || (b.rank === 1 ? "gold" : b.rank === 2 ? "silver" : b.rank === 3 ? "bronze" : "default");
        if (modalCard) {
            modalCard.classList.remove("tier-gold", "tier-silver", "tier-bronze", "tier-default");
            modalCard.classList.add(`tier-${tier}`);
        }
        const tierText = tier === "gold" ? "🥇 1ST PLACE · GOLD MEDAL" : tier === "silver" ? "🥈 2ND PLACE · SILVER MEDAL" : tier === "bronze" ? "🥉 3RD PLACE · BRONZE MEDAL" : "🎖️ ACHIEVEMENT BADGE";
        document.getElementById("pfViewTierBanner").textContent = tierText;
        document.getElementById("pfModalBadgeImg").src = b.image || "badge1.jpg";
        document.getElementById("pfModalBadgeName").textContent = b.name || "Achievement Badge";
        const dateStr = b.earnedAt ? new Date(b.earnedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Recently";
        document.getElementById("pfModalBadgeMeta").textContent = `${b.quizName ? `Event: ${b.quizName} · ` : ""}${b.percentage !== undefined ? `Score: ${b.percentage}% · ` : ""}${dateStr}`;
        document.getElementById("pfModalBackHolder").textContent = window._pfStudentDisplayName || "Student";
        document.getElementById("pfModalBackScore").textContent = b.percentage !== undefined ? `Score: ${b.percentage}%` : (b.score !== undefined ? `Score: ${b.score}` : "Verified");
        document.getElementById("pfModalBackRank").textContent = b.rank ? `Rank #${b.rank}` : "RISE Achiever";

        const upgraded = Boolean(b.upgraded);
        stageEl.classList.toggle("claimed-upgraded", upgraded);
        if (afterPop) afterPop.classList.toggle("hidden", !upgraded);
        document.getElementById("pfViewCongratsTitle").textContent = upgraded ? "Medal Claimed & Upgraded!" : "Inspect Your Medal";
        if (claimBtn) {
            claimBtn.classList.toggle("claimed", upgraded);
            claimBtn.innerHTML = upgraded ? "<span>✓ Claimed &amp; Upgraded! (Replay ✨)</span>" : "<span>Claim &amp; Upgrade Badge ✦</span>";
        }

        overlay.classList.remove("hidden");
        if (autoTriggerAnim) {
            setTimeout(runClaimUpgradeAnimation, 150);
        } else {
            playChime("unlock");
        }
    };
})();

window.promptUpdateProfileBadge = (quizIdOrBadgeId) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async (evt) => {
            const img = new Image();
            img.onload = async () => {
                const canvas = document.createElement('canvas');
                const size = Math.min(img.width, img.height, 400);
                canvas.width = size;
                canvas.height = size;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, size, size);
                const compressed = canvas.toDataURL('image/png', 0.9);

                // Update localStorage
                let badges = [];
                try { badges = JSON.parse(localStorage.getItem('myEarnedBadges') || '[]'); } catch(err) {}
                badges = badges.map(b => (b.id === quizIdOrBadgeId || b.quizId === quizIdOrBadgeId) ? { ...b, image: compressed } : b);
                localStorage.setItem('myEarnedBadges', JSON.stringify(badges));

                // Update Firestore
                if (auth.currentUser) {
                    try {
                        const uRef = doc(db, 'users', auth.currentUser.uid);
                        await updateDoc(uRef, { badges: badges });
                    } catch(errDb) { console.warn(errDb); }
                }

                alert("✓ Badge image updated successfully!");
                window.location.reload();
            };
            img.src = evt.target.result;
        };
        reader.readAsDataURL(file);
    };
    input.click();
};

// Quick section nav active state
document.querySelectorAll(".pf-snav-pill").forEach(pill => {
    pill.addEventListener("click", () => {
        document.querySelectorAll(".pf-snav-pill").forEach(p => p.classList.remove("active"));
        pill.classList.add("active");
    });
});

// Interactive Workspace Filter Tabs
document.querySelectorAll(".pf-wtab").forEach(tab => {
    tab.addEventListener("click", () => {
        document.querySelectorAll(".pf-wtab").forEach(t => {
            t.classList.remove("active");
            t.setAttribute("aria-selected", "false");
        });
        tab.classList.add("active");
        tab.setAttribute("aria-selected", "true");
        const filter = tab.dataset.filter;
        document.querySelectorAll(".pf-filter-panel").forEach(panel => {
            if (filter === "all" || panel.dataset.panel === filter) {
                panel.style.display = "";
            } else {
                panel.style.display = "none";
            }
        });
    });
});
