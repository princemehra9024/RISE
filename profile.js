import { getSyllabus, getAvailableBackSubjects, syllabus as defaultSyllabus } from "./syllabus.js";
import { auth, db } from "./firebase-config.js";
import { signOut as firebaseSignOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc, collection, getDocs, updateDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { loadBucket, saveBucket } from "./rise-data.js";

// ---------- Elements ----------
const profileLoading = document.getElementById("profileLoading");
const profileNotLoggedIn = document.getElementById("profileNotLoggedIn");
const profileContent = document.getElementById("profileContent");

let activeUserRef = null;
let activeProfileRef = null;
let activePrefs = null;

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

function applyProfileAvatarUI(photoSrc, fullName) {
    const initials = fullName.split(/\s+/).map(w => w[0]).join("").substring(0, 2).toUpperCase() || "RS";
    const pairs = [
        [document.getElementById("pfAvatar"), document.getElementById("pfAvatarFallback")],
        [document.getElementById("pfPhotoCardImg"), document.getElementById("pfPhotoCardInitials")]
    ];
    pairs.forEach(([imgEl, fbEl]) => {
        if (fbEl) fbEl.textContent = initials;
        if (imgEl) {
            if (photoSrc) {
                imgEl.onload = () => {
                    imgEl.style.display = "block";
                    if (fbEl) fbEl.style.display = "none";
                };
                imgEl.onerror = () => {
                    imgEl.style.display = "none";
                    if (fbEl) fbEl.style.display = "flex";
                };
                imgEl.src = photoSrc;
            } else {
                imgEl.style.display = "none";
                if (fbEl) fbEl.style.display = "flex";
            }
        }
    });
}

function populateOrganizedFields(user, profile) {
    const fullName = (profile.studentName || user.displayName || "Student").trim();
    const photoSrc = profile.photoURL || user.photoURL || "";
    applyProfileAvatarUI(photoSrc, fullName);

    document.getElementById("pfName").textContent = profile.studentName || "--";
    document.getElementById("pfEmail").textContent = user.email || "--";
    document.getElementById("pfBranch").textContent = profile.branch || "--";
    document.getElementById("pfRollNumber").textContent = `Roll: ${profile.rollNumber || "--"}`;
    document.getElementById("pfCollege").textContent = profile.college || "--";
    document.getElementById("pfGoal").textContent = profile.goal || "--";

    // Structured Detail Cards
    const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setText("pfDetailName", fullName);
    setText("pfDetailEmail", user.email || "--");
    setText("pfDetailRoll", profile.rollNumber || "--");
    setText("pfDetailBranch", profile.branch || "--");
    setText("pfDetailSemester", `Semester ${profile.semester || "--"}`);
    setText("pfDetailCollege", profile.college || "--");
    setText("pfDetailGoal", profile.goal || "Study hard & excel!");
}

function escapePfHtml(s) {
    return String(s || "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[m]));
}

function sanitizePfImg(url) {
    const raw = String(url || "").trim();
    if (!raw) return "badge1.jpg";
    if (/^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,|[a-z0-9._/-]+\.(png|jpe?g|webp|gif|svg)$)/i.test(raw)) {
        return raw;
    }
    return "badge1.jpg";
}

let pfAuthTimer = setTimeout(() => {
    if (!profileLoading || profileLoading.classList.contains("hidden")) return;
    profileLoading.innerHTML = `
        <div style="text-align:center;max-width:360px;margin:0 auto;">
            <p style="font-weight:700;color:#191715;margin-bottom:10px;">Taking longer than usual to load your profile.</p>
            <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
                <button type="button" id="btnRetryPfLoad" style="padding:9px 18px;border-radius:10px;border:none;background:#5546D8;color:#fff;font-weight:700;cursor:pointer;">Retry</button>
                <a href="index.html?next=profile.html" style="padding:9px 18px;border-radius:10px;background:#F3F1FF;color:#5546D8;font-weight:700;text-decoration:none;">Go to Sign-In</a>
            </div>
        </div>
    `;
    document.getElementById("btnRetryPfLoad")?.addEventListener("click", () => window.location.reload());
}, 9000);

// ---------- Auth State ----------
onAuthStateChanged(auth, async (user) => {
    if (pfAuthTimer) { clearTimeout(pfAuthTimer); pfAuthTimer = null; }
    if (!user) {
        localStorage.removeItem("rise_is_logged_in");
        localStorage.removeItem("rise_cached_profile");
        profileLoading.classList.add("hidden");
        profileNotLoggedIn.classList.remove("hidden");
        return;
    }

    try {
        const docRef = doc(db, "users", user.uid);
        const docSnap = await Promise.race([
            getDoc(docRef),
            new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000))
        ]);

        if (!docSnap.exists() || !docSnap.data().profile) {
            profileLoading.textContent = "Profile not set up yet. Redirecting to onboarding...";
            setTimeout(() => { window.location.href = "index.html?next=profile.html"; }, 900);
            return;
        }

        const userData = docSnap.data();
        const profile = userData.profile;
        activeUserRef = user;
        activeProfileRef = profile;

        localStorage.setItem("rise_is_logged_in", "1");
        try { localStorage.setItem("rise_cached_profile", JSON.stringify(profile)); } catch (e) {}
        const progressData = userData.progress || {};

        const syllabus = getSyllabus(profile) || defaultSyllabus;

        profileLoading.classList.add("hidden");
        profileContent.classList.remove("hidden");

        populateOrganizedFields(user, profile);

        // Load Preferences / Account Settings cleanly
        try {
            activePrefs = await loadBucket("preferences");
            populateSettingsForm(activePrefs);
        } catch (errPrefs) {
            console.warn("Could not load settings bucket:", errPrefs);
        }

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
                            progress: {}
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

        // Event Achievements
        const quizPts = userData.quizPoints || 0;
        const quizzesPlayed = userData.quizzesPlayed || 0;
        const elQuizPoints = document.getElementById("pfQuizPoints");
        const elQuizzesPlayed = document.getElementById("pfQuizzesPlayed");
        if (elQuizPoints) elQuizPoints.textContent = quizPts;
        if (elQuizzesPlayed) elQuizzesPlayed.textContent = quizzesPlayed;

        // Contribution Stars & Earned Badges
        const contribPts   = userData.contributionPoints || 0;
        const totalUploads = userData.totalUploads || 0;
        renderContribStars(contribPts, totalUploads);
        renderEarnedBadges(user, userData);

        // Calculate Progress Analytics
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

        // Subject-wise Report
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
                            ${remainingTopicsList.map(t => `<li><span class="pf-remaining-unit">${escapePfHtml(t.unit)}</span> ${escapePfHtml(t.topic)}</li>`).join("")}
                        </ul>
                    </div>
                `;
            } else {
                remainingHTML = `<div class="pf-completed-badge">All topics completed</div>`;
            }

            card.innerHTML = `
                <div class="pf-report-top">
                    <div>
                        <h4>${escapePfHtml(subject.name)}</h4>
                        <span class="pf-report-count">${subDone} / ${subTotal} topics</span>
                    </div>
                    <span class="pf-report-pct">${subPct}%</span>
                </div>
                <div class="pf-report-bar"><div class="pf-report-fill" style="width:${subPct}%"></div></div>
                ${remainingHTML}
            `;

            reportContainer.appendChild(card);
        });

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

        // Leaderboard
        const leaderboardBody = document.getElementById("leaderboardBody");
        const leaderboardLoading = document.getElementById("leaderboardLoading");
        const pfRankBadge = document.getElementById("pfRankBadge");

        async function loadProfileLeaderboard() {
            leaderboardBody.innerHTML = "";
            leaderboardLoading.innerHTML = "Loading leaderboard...";
            leaderboardLoading.style.display = "block";

            try {
                const allUsers = await Promise.race([
                    getAllUsersProgress(syllabus),
                    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000))
                ]);
                leaderboardLoading.style.display = "none";

                if (!allUsers || allUsers.length === 0) {
                    pfRankBadge.textContent = "No rankings yet";
                    leaderboardBody.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:18px;color:#594333;">No peer progress rankings yet.</td></tr>`;
                    return;
                }

                const myEntry = allUsers.find(u => u.uid === user.uid);
                pfRankBadge.textContent = myEntry ? `Rank #${myEntry.rank} / ${allUsers.length} students` : `-- / ${allUsers.length}`;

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
                        <td><span class="pf-lb-name">${escapePfHtml(displayName)}</span></td>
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
                console.error("Leaderboard error:", err);
                leaderboardLoading.style.display = "block";
                leaderboardLoading.innerHTML = `
                    <span>Unable to load peer rankings right now.</span>
                    <button type="button" id="btnRetryPfLb" style="margin-left:10px;padding:5px 12px;border-radius:8px;border:none;background:#5546D8;color:#fff;font-weight:700;cursor:pointer;">Retry</button>
                `;
                document.getElementById("btnRetryPfLb")?.addEventListener("click", loadProfileLeaderboard);
            }
        }
        await loadProfileLeaderboard();

        // Back Subjects
        const backSubjectsList = document.getElementById("pfBackSubjectsList");
        const backSubjects = profile.backSubjects || [];

        if (backSubjects.length === 0) {
            backSubjectsList.innerHTML = `<div style="color:#594333; font-size:14px;">No back subjects added yet.</div>`;
        } else {
            backSubjectsList.innerHTML = "";
            backSubjects.forEach(bs => {
                const item = document.createElement("div");
                item.className = "pf-back-item";
                const safeBsName = escapePfHtml(bs.name);
                const safeBsSem = escapePfHtml(bs.semester);
                const safeBsId = escapePfHtml(bs.subjectId);
                item.innerHTML = `
                    <div style="display:flex; justify-content:space-between; width:100%; align-items:flex-start;">
                        <div class="pf-back-info">
                            <span class="pf-back-icon" style="display:flex;align-items:center;">
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>
                            </span>
                            <div>
                                <div class="pf-back-title">${safeBsName} <span style="font-size: 10px; background: #FFE1D9; color: #B42318; border: 1px solid #F28B78; padding: 2px 6px; border-radius: 4px; margin-left: 6px; vertical-align: middle;">Needs Attention</span></div>
                                <div class="pf-back-sem">
                                    Semester ${safeBsSem}
                                    ${bs.previousMarks !== undefined ? ` | <strong style="color: #B42318;">Marks: ${Number(bs.previousMarks)}</strong>` : ''}
                                    ${bs.targetMarks !== undefined ? ` | <strong style="color: #5546D8;">Target: ${Number(bs.targetMarks)}</strong>` : ''}
                                </div>
                                <div style="margin-top: 10px; display: flex; gap: 8px;">
                                    <a href="old-papers.html?q=${encodeURIComponent(bs.name || '')}" style="font-size: 11px; font-weight: 700; color: #191715; background: #FFE1D9; padding: 4px 10px; border-radius: 6px; text-decoration: none;">Find Old Papers</a>
                                    <a href="ai-study.html?topic=${encodeURIComponent(bs.name || '')}" style="font-size: 11px; font-weight: 700; color: #5546D8; background: #F3F1FF; padding: 4px 10px; border-radius: 6px; text-decoration: none;">Ask Astra AI</a>
                                </div>
                            </div>
                        </div>
                        <button class="pf-remove-back" data-id="${safeBsId}">Remove</button>
                    </div>
                `;
                backSubjectsList.appendChild(item);
            });

            document.querySelectorAll(".pf-remove-back").forEach(btn => {
                btn.addEventListener("click", async (e) => {
                    const idToRemove = e.target.getAttribute("data-id");
                    const updatedBackSubjects = backSubjects.filter(bs => bs.subjectId !== idToRemove);
                    try {
                        if (confirm("Remove this back subject?")) {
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

        document.getElementById("pfAddBackBtn").addEventListener("click", () => {
            window.location.href = "add-back-subject.html";
        });

        // Open Inline Edit Profile Modal cleanly from any edit trigger
        const openEditModal = () => {
            document.getElementById("pfInputName").value = activeProfileRef.studentName || "";
            document.getElementById("pfInputRoll").value = activeProfileRef.rollNumber || "";
            document.getElementById("pfInputBranch").value = activeProfileRef.branch || "IMCA";
            document.getElementById("pfInputSemester").value = String(activeProfileRef.semester || "1");
            document.getElementById("pfInputCollege").value = activeProfileRef.college || "";
            document.getElementById("pfInputGoal").value = activeProfileRef.goal || "";
            document.getElementById("pfEditModalOverlay").classList.remove("hidden");
        };
        document.getElementById("pfEditBtn").addEventListener("click", openEditModal);
        document.getElementById("pfEditPersonalBtn")?.addEventListener("click", openEditModal);
        document.getElementById("pfEditAcademicBtn")?.addEventListener("click", openEditModal);

        // Sign Out
        document.getElementById("pfSignOutBtn").addEventListener("click", async () => {
            localStorage.removeItem("rise_is_logged_in");
            localStorage.removeItem("rise_cached_profile");
            await firebaseSignOut(auth);
            window.location.href = "index.html";
        });

        // Complete Semester
        const pfSemCompleteBtn = document.getElementById("pfSemCompleteBtn");
        if (pfSemCompleteBtn) {
            pfSemCompleteBtn.addEventListener("click", async () => {
                if (confirm("Are you sure you want to complete this semester? This will move you to the next semester and reset your subject progress.")) {
                    try {
                        const currentSem = parseInt(profile.semester) || 1;
                        const newSem = currentSem + 1;
                        await updateDoc(docRef, {
                            "profile.semester": newSem.toString(),
                            progress: {}
                        });
                        alert(`Congratulations on completing Semester ${currentSem}! Welcome to Semester ${newSem}!`);
                        window.location.reload();
                    } catch (error) {
                        console.error("Error updating semester:", error);
                        alert("There was an error moving to the next semester.");
                    }
                }
            });
        }

    } catch (err) {
        profileLoading.innerHTML = `
            <div style="text-align:center;max-width:360px;margin:0 auto;">
                <p style="font-weight:700;color:#B42318;margin-bottom:10px;">Unable to load your profile right now.</p>
                <button type="button" id="btnRetryPfErr" style="padding:9px 18px;border-radius:10px;border:none;background:#5546D8;color:#fff;font-weight:700;cursor:pointer;">Retry</button>
            </div>
        `;
        document.getElementById("btnRetryPfErr")?.addEventListener("click", () => window.location.reload());
        console.error("Profile load error:", err);
    }
});

// ============================================================
//  PROFILE PICTURE & INLINE PERSONAL/ACADEMIC EDIT HANDLERS
// ============================================================
const photoFileInput = document.getElementById("pfPhotoFileInput");
const triggerPhotoUpload = () => photoFileInput?.click();
document.getElementById("pfChangePhotoBtn")?.addEventListener("click", triggerPhotoUpload);
document.getElementById("pfQuickCamBtn")?.addEventListener("click", triggerPhotoUpload);

photoFileInput?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file || !activeUserRef || !activeProfileRef) return;
    if (file.size > 5 * 1024 * 1024) {
        alert("Please select an image smaller than 5MB.");
        return;
    }

    const reader = new FileReader();
    reader.onload = (evt) => {
        const img = new Image();
        img.onload = async () => {
            const canvas = document.createElement("canvas");
            const size = 280;
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext("2d");
            const minDim = Math.min(img.width, img.height);
            const sx = (img.width - minDim) / 2;
            const sy = (img.height - minDim) / 2;
            ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
            const compressed = canvas.toDataURL("image/jpeg", 0.85);

            try {
                const docRef = doc(db, "users", activeUserRef.uid);
                await updateDoc(docRef, { "profile.photoURL": compressed });
                activeProfileRef.photoURL = compressed;
                try { localStorage.setItem("rise_cached_profile", JSON.stringify(activeProfileRef)); } catch {}
                applyProfileAvatarUI(compressed, activeProfileRef.studentName || activeUserRef.displayName || "Student");
            } catch (err) {
                console.error("Failed to save profile photo:", err);
                alert("Could not save profile picture.");
            }
        };
        img.src = evt.target.result;
    };
    reader.readAsDataURL(file);
});

document.getElementById("pfResetPhotoBtn")?.addEventListener("click", async () => {
    if (!activeUserRef || !activeProfileRef) return;
    try {
        const docRef = doc(db, "users", activeUserRef.uid);
        await updateDoc(docRef, { "profile.photoURL": "" });
        delete activeProfileRef.photoURL;
        try { localStorage.setItem("rise_cached_profile", JSON.stringify(activeProfileRef)); } catch {}
        applyProfileAvatarUI(activeUserRef.photoURL || "", activeProfileRef.studentName || activeUserRef.displayName || "Student");
    } catch (err) {
        console.error("Could not reset photo:", err);
    }
});

// Inline Edit Modal Close & Submit
const closeEditModal = () => document.getElementById("pfEditModalOverlay")?.classList.add("hidden");
document.getElementById("pfCloseEditModal")?.addEventListener("click", closeEditModal);
document.getElementById("pfCancelEditBtn")?.addEventListener("click", closeEditModal);
document.getElementById("pfEditModalBackdrop")?.addEventListener("click", closeEditModal);

document.getElementById("pfInlineEditForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activeUserRef || !activeProfileRef) return;
    const btn = document.getElementById("pfSaveEditBtn");
    btn.disabled = true;
    btn.textContent = "Saving...";

    const oldSem = String(activeProfileRef.semester || "1");
    const newSem = document.getElementById("pfInputSemester").value;
    const updatedProfile = {
        ...activeProfileRef,
        studentName: document.getElementById("pfInputName").value.trim(),
        rollNumber: document.getElementById("pfInputRoll").value.trim(),
        branch: document.getElementById("pfInputBranch").value,
        semester: newSem,
        college: document.getElementById("pfInputCollege").value.trim(),
        goal: document.getElementById("pfInputGoal").value.trim() || "Study hard & excel!"
    };

    try {
        const docRef = doc(db, "users", activeUserRef.uid);
        const payload = { profile: updatedProfile };
        if (oldSem !== newSem) payload.progress = {};
        await setDoc(docRef, payload, { merge: true });
        activeProfileRef = updatedProfile;
        localStorage.setItem("studentSemester", newSem);
        localStorage.setItem("studentBranch", updatedProfile.branch);
        try { localStorage.setItem("rise_cached_profile", JSON.stringify(updatedProfile)); } catch {}

        populateOrganizedFields(activeUserRef, updatedProfile);
        closeEditModal();
        if (oldSem !== newSem) window.location.reload();
    } catch (err) {
        console.error("Failed updating profile:", err);
        alert("Could not save changes. Please try again.");
    } finally {
        btn.disabled = false;
        btn.textContent = "Save Profile Changes";
    }
});

// ============================================================
//  EXISTING ACCOUNT SETTINGS (Synced via rise-data preferences)
// ============================================================
function populateSettingsForm(prefs) {
    if (!prefs) return;
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = Boolean(v); };

    setVal("pfPrefStudyTarget", prefs.dailyStudyTargetMins ?? 120);
    setVal("pfPrefStudyStart", prefs.preferredStudyStart || "18:00");
    setVal("pfPrefStudyEnd", prefs.preferredStudyEnd || "22:00");

    const nc = prefs.notificationsConfig || {};
    setChk("pfNotifAssignments", nc.assignments !== false);
    setChk("pfNotifExams", nc.exams !== false);
    setChk("pfNotifHydration", nc.hydration);
    setChk("pfNotifBedtime", nc.bedtime);
}

document.getElementById("pfSettingsForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById("pfSettingsMsg");
    const updated = {
        ...(activePrefs || {}),
        dailyStudyTargetMins: Number(document.getElementById("pfPrefStudyTarget").value || 120),
        preferredStudyStart: document.getElementById("pfPrefStudyStart").value || "18:00",
        preferredStudyEnd: document.getElementById("pfPrefStudyEnd").value || "22:00",
        notificationsConfig: {
            ...((activePrefs && activePrefs.notificationsConfig) || {}),
            assignments: document.getElementById("pfNotifAssignments").checked,
            exams: document.getElementById("pfNotifExams").checked,
            hydration: document.getElementById("pfNotifHydration").checked,
            bedtime: document.getElementById("pfNotifBedtime").checked
        }
    };
    await saveBucket("preferences", updated);
    activePrefs = updated;
    if (msgEl) {
        msgEl.textContent = "Account settings saved";
        setTimeout(() => { msgEl.textContent = ""; }, 2500);
    }
});

// ============================================================
//  CONTRIBUTION STARS RENDERER
// ============================================================
const CONTRIB_TIERS = [
    { name: "First Spark",    icon: "✦", min: 1,   color: "#F5C542" },
    { name: "Bronze Star",    icon: "★", min: 10,  color: "#F28B78" },
    { name: "Silver Scholar", icon: "★", min: 30,  color: "#E2E8F0" },
    { name: "Gold Guardian",  icon: "★", min: 60,  color: "#F5C542" },
    { name: "Legend",         icon: "♛", min: 100, color: "#A855F7" },
];

function renderContribStars(pts, uploads) {
    const section = document.getElementById("pfContribSection");
    if (!section) return;
    section.style.display = "block";

    document.getElementById("pfContribPts").textContent   = `${pts} pts`;
    document.getElementById("pfTotalUploads").textContent = uploads;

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

    let currentTier = null;
    CONTRIB_TIERS.forEach(t => { if (pts >= t.min) currentTier = t; });

    const tierEl = document.getElementById("pfCurrentTier");
    if (currentTier) {
        tierEl.textContent = `${currentTier.icon} ${currentTier.name}`;
        tierEl.style.color = currentTier.color;
        tierEl.style.borderColor = currentTier.color + "44";
        tierEl.style.background  = currentTier.color + "1A";
    } else {
        tierEl.textContent = "Not Yet Contributed";
        tierEl.style.color = "#F3F1FF";
    }

    document.getElementById("pfTierList").innerHTML = CONTRIB_TIERS.map(t => {
        const achieved = pts >= t.min;
        return `
        <div style="display:flex;align-items:center;gap:12px;padding:12px 16px;border-radius:12px;
                    background:${achieved ? t.color + '14' : 'rgba(255,255,255,0.03)'};
                    border:1px solid ${achieved ? t.color + '33' : 'transparent'};
                    transition:all 0.2s;">
            <span style="font-size:18px;">${t.icon}</span>
            <span style="font-size:14px;font-weight:700;color:${achieved ? '#F1F0FF' : '#94A3B8'};flex:1;">${t.name}</span>
            <span style="font-size:12px;font-weight:700;color:${achieved ? t.color : '#94A3B8'};">
                ${achieved ? 'Achieved' : t.min + '+ pts'}
            </span>
        </div>`;
    }).join("");

    const nextTier = CONTRIB_TIERS.find(t => pts < t.min);
    const milestoneEl   = document.getElementById("pfNextMilestone");
    const milestoneBar  = document.getElementById("pfMilestoneBar");
    const milestoneText = document.getElementById("pfNextMilestoneText");

    if (nextTier) {
        const prevMin = CONTRIB_TIERS[CONTRIB_TIERS.indexOf(nextTier) - 1]?.min || 0;
        const pct = Math.min(100, Math.round((pts - prevMin) / (nextTier.min - prevMin) * 100));
        milestoneEl.style.display = "block";
        milestoneText.textContent = `${nextTier.icon} ${nextTier.name} — ${nextTier.min - pts} more points needed`;
        setTimeout(() => { milestoneBar.style.width = pct + "%"; }, 100);
    } else {
        milestoneEl.style.display = "none";
    }
}

// --- RENDER EARNED BADGES ---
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

    if (user && (allBadges.length !== firestoreBadges.length)) {
        try {
            await setDoc(doc(db, "users", user.uid), { badges: allBadges }, { merge: true });
        } catch (e) {}
    }

    if (countEl) countEl.textContent = `${allBadges.length} Badge${allBadges.length === 1 ? "" : "s"}`;

    if (headerRow) {
        if (allBadges.length > 0) {
            headerRow.innerHTML = `
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    ${allBadges.slice(0, 4).map((b, idx) => `
                        <div class="pf-header-badge-chip" onclick="openProfileBadgeModal(${idx}, false)" title="Inspect ${escapePfHtml(b.name)}">
                            <img src="${escapePfHtml(sanitizePfImg(b.image))}" alt="${escapePfHtml(b.name)}" class="pf-header-badge-img">
                            <span>${escapePfHtml((b.name || "Badge").replace(" Badge", ""))}</span>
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
            <div class="pf-badges-empty" style="grid-column:1/-1;text-align:center;padding:30px;color:#594333;">
                <svg width="58" height="54" viewBox="0 0 64 58" fill="none" style="margin-bottom:8px;">
                    <circle cx="32" cy="24" r="16" fill="#F3F1FF" stroke="#5546D8" stroke-width="2"/>
                    <path d="M24 38L20 52L32 46L44 52L40 38" stroke="#F28B78" stroke-width="2" stroke-linejoin="round"/>
                    <circle cx="32" cy="24" r="6" fill="#F5C542"/>
                </svg>
                <div style="font-weight:800; color:#191715; margin-bottom:4px;">No badges earned yet</div>
                <div style="font-size:0.85rem;">Complete quizzes and community events to unlock and claim your medals.</div>
                <a href="events.html" style="display:inline-block; margin-top:12px; background:#5546D8; color:#FFFFFF; padding:8px 18px; border-radius:20px; font-weight:800; text-decoration:none; font-size:0.82rem;">Explore Events →</a>
            </div>
        `;
        return;
    }

    grid.innerHTML = allBadges.map((b, idx) => {
        const dateStr = b.earnedAt ? new Date(b.earnedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Recently";
        const tier = b.medalTier || (b.rank === 1 ? "gold" : b.rank === 2 ? "silver" : b.rank === 3 ? "bronze" : "default");
        const tierRibbon = tier === "gold" ? "1st Place Gold" : tier === "silver" ? "2nd Place Silver" : tier === "bronze" ? "3rd Place Bronze" : "";
        const safeBadgeName = escapePfHtml(b.name || "Achievement Badge");
        const safeBadgeQuiz = b.quizName ? `Event: ${escapePfHtml(b.quizName)}` : (b.score !== undefined ? `Score: ${Number(b.score)}` : "");
        const safeBadgeId = escapePfHtml(b.id || b.quizId || "");
        const safeImg = escapePfHtml(sanitizePfImg(b.image));
        return `
            <div class="pf-badge-card tier-${tier}">
                ${tierRibbon ? `<span class="pf-medal-ribbon ribbon-${tier}">${tierRibbon}</span>` : ""}
                <div class="pf-badge-glow" onclick="openProfileBadgeModal(${idx}, false)" title="Click to inspect 3D medal">
                    <img src="${safeImg}" alt="${safeBadgeName}" class="pf-badge-img">
                </div>
                <div class="pf-badge-name">${safeBadgeName}</div>
                <div class="pf-badge-quiz">${safeBadgeQuiz}</div>
                <div class="pf-badge-status-pill">${b.upgraded ? "Upgraded" : "Unlocked"} · ${escapePfHtml(dateStr)}</div>
                <button type="button" class="pf-badge-unified-btn ${b.upgraded ? "is-upgraded" : ""}" onclick="openProfileBadgeModal(${idx}, true)">
                    <span>${b.upgraded ? "Claimed & Upgraded (Replay)" : "Claim & View Medal"}</span>
                </button>
                <div class="pf-badge-card-actions">
                    <button type="button" class="pf-badge-change-img-btn" onclick="promptUpdateProfileBadge('${safeBadgeId}')">Change Real Badge</button>
                </div>
            </div>
        `;
    }).join("");
}

// --- INTERACTIVE 3D VIEW MEDAL & CLAIM ANIMATION MODAL ---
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

    const toggleFlip = () => {
        isFlipped = !isFlipped;
        tiltCard.classList.remove("tilting");
        tiltCard.style.transform = "";
        tiltCard.classList.toggle("flipped", isFlipped);
        if (flipBtn) {
            flipBtn.classList.toggle("active", isFlipped);
            flipBtn.textContent = isFlipped ? "Show Front" : "Flip Back";
        }
    };

    const runClaimUpgradeAnimation = async () => {
        const badges = window._pfEarnedBadges || [];
        const b = badges[activeIdx];
        if (!b) return;
        if (isFlipped) toggleFlip();
        stageEl.classList.remove("upgrading");
        void stageEl.offsetWidth;
        stageEl.classList.add("upgrading");

        if (!b.upgraded) {
            b.upgraded = true;
            localStorage.setItem("myEarnedBadges", JSON.stringify(badges));
            const u = window._pfActiveUser;
            if (u) {
                try { await setDoc(doc(db, "users", u.uid), { badges }, { merge: true }); } catch (e) {}
            }
            const statusPills = document.querySelectorAll(".pf-badge-status-pill");
            const dateStr = b.earnedAt ? new Date(b.earnedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Recently";
            if (statusPills[activeIdx]) statusPills[activeIdx].textContent = `Upgraded · ${dateStr}`;
            const unifiedBtns = document.querySelectorAll(".pf-badge-unified-btn");
            if (unifiedBtns[activeIdx]) {
                unifiedBtns[activeIdx].classList.add("is-upgraded");
                unifiedBtns[activeIdx].innerHTML = "<span>Claimed &amp; Upgraded (Replay)</span>";
            }
        }

        setTimeout(() => {
            stageEl.classList.remove("upgrading");
            stageEl.classList.add("claimed-upgraded");
            if (afterPop) afterPop.classList.remove("hidden");
            if (claimBtn) {
                claimBtn.classList.add("claimed");
                claimBtn.innerHTML = "<span>Claimed &amp; Upgraded (Replay)</span>";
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
        if (isFlipped) toggleFlip();
        stageEl.classList.remove("upgrading"); void stageEl.offsetWidth; stageEl.classList.add("upgrading");
        setTimeout(() => stageEl.classList.remove("upgrading"), 850);
    };
    if (claimBtn) claimBtn.onclick = runClaimUpgradeAnimation;
    if (certBtn) certBtn.onclick = () => {
        const b = (window._pfEarnedBadges || [])[activeIdx];
        if (!b) return;
        const holder = window._pfStudentDisplayName || "Student";
        const canvas = document.createElement("canvas"); canvas.width = 1200; canvas.height = 850;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#FFF8EC"; ctx.fillRect(0,0,1200,850);
        ctx.strokeStyle = "#5546D8"; ctx.lineWidth = 14; ctx.strokeRect(28,28,1144,794);
        ctx.strokeStyle = "#F5C542"; ctx.lineWidth = 4; ctx.strokeRect(48,48,1104,754);
        ctx.textAlign = "center"; ctx.fillStyle = "#191715"; ctx.font = "bold 20px Inter, sans-serif";
        ctx.fillText("RISE CAMPUS PLATFORM", 600, 130);
        ctx.font = "bold 54px Georgia, serif"; ctx.fillText("Certificate of Achievement", 600, 210);
        ctx.fillStyle = "#594333"; ctx.font = "24px Inter, sans-serif"; ctx.fillText("AWARDED TO", 600, 295);
        ctx.fillStyle = "#5546D8"; ctx.font = "italic bold 62px Georgia, serif";
        ctx.fillText(holder.replace(/\b\w/g, c => c.toUpperCase()), 600, 385);
        ctx.strokeStyle = "#F5C542"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(350,415); ctx.lineTo(850,415); ctx.stroke();
        ctx.fillStyle = "#191715"; ctx.font = "bold 34px Inter, sans-serif"; ctx.fillText(b.name || "Medal", 600, 505);
        ctx.fillStyle = "#594333"; ctx.font = "23px Inter, sans-serif";
        ctx.fillText(`Event: ${b.quizName || "RISE Challenge"}${b.rank ? ` · Rank #${b.rank}` : ""}`, 600, 565);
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
        if (flipBtn) { flipBtn.classList.remove("active"); flipBtn.textContent = "Flip Back"; }

        const tier = b.medalTier || (b.rank === 1 ? "gold" : b.rank === 2 ? "silver" : b.rank === 3 ? "bronze" : "default");
        if (modalCard) {
            modalCard.classList.remove("tier-gold", "tier-silver", "tier-bronze", "tier-default");
            modalCard.classList.add(`tier-${tier}`);
        }
        const tierText = tier === "gold" ? "1ST PLACE · GOLD MEDAL" : tier === "silver" ? "2ND PLACE · SILVER MEDAL" : tier === "bronze" ? "3RD PLACE · BRONZE MEDAL" : "ACHIEVEMENT BADGE";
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
            claimBtn.innerHTML = upgraded ? "<span>Claimed &amp; Upgraded (Replay)</span>" : "<span>Claim &amp; Upgrade Badge</span>";
        }

        overlay.classList.remove("hidden");
        if (autoTriggerAnim) setTimeout(runClaimUpgradeAnimation, 150);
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

                let badges = [];
                try { badges = JSON.parse(localStorage.getItem('myEarnedBadges') || '[]'); } catch(err) {}
                badges = badges.map(b => (b.id === quizIdOrBadgeId || b.quizId === quizIdOrBadgeId) ? { ...b, image: compressed } : b);
                localStorage.setItem('myEarnedBadges', JSON.stringify(badges));

                if (auth.currentUser) {
                    try {
                        const uRef = doc(db, 'users', auth.currentUser.uid);
                        await updateDoc(uRef, { badges: badges });
                    } catch(errDb) {}
                }

                alert("Badge image updated successfully!");
                window.location.reload();
            };
            img.src = evt.target.result;
        };
        reader.readAsDataURL(file);
    };
    input.click();
};

// Interactive Workspace Filter Tabs
document.querySelectorAll(".pf-wtab").forEach(tab => {
    tab.addEventListener("click", () => {
        document.querySelectorAll(".pf-wtab").forEach(t => t.classList.remove("active"));
        tab.classList.add("active");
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
