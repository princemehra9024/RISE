// events.js

import { db, auth } from './firebase-config.js';
import { collection, addDoc, onSnapshot, query, orderBy, doc, setDoc, updateDoc, getDoc, getDocs, increment, arrayUnion } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

document.addEventListener('DOMContentLoaded', () => {
    function escapeEventHtml(str) {
        return String(str || '').replace(/[&<>"']/g, m => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[m]));
    }

    function sanitizeEventImg(url) {
        const raw = String(url || '').trim();
        if (!raw) return '';
        if (/^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,|data:image\/svg\+xml;utf8,|[a-z0-9._/-]+\.(png|jpe?g|webp|gif|svg)$)/i.test(raw)) {
            return raw;
        }
        return '';
    }

    let isPublishingEvent = false;

    // MODALS
    const orgModal = document.getElementById('eventModalOverlay');
    const joinModal = document.getElementById('joinQuizModalOverlay');
    const playModal = document.getElementById('playQuizModalOverlay');

    // BUTTONS & FORMS
    const btnOpenOrgModal = document.getElementById('btnOpenAddModal');
    const btnOpenHeroOrg = document.getElementById('btnOpenHeroOrg');
    const eventsContainer = document.getElementById('dynamicEventsContainer');
    const formAddEvent = document.getElementById('formAddEvent');
    const formJoinQuiz = document.getElementById('formJoinQuiz');

    if (btnOpenHeroOrg) {
        btnOpenHeroOrg.addEventListener('click', () => {
            orgModal.classList.add('active');
            document.body.style.overflow = 'hidden';
            if (questionCount === 0) addQuestionBlock();
        });
    }
    
    // QUIZ STATE
    let currentQuiz = null;
    let currentQuestionIndex = 0;
    let score = 0;
    let allQuizzes = [];
    let currentUser = null;
    let joinName = '';
    let joinCourse = 'IMCA';
    let joinSemester = '1';
    let currentActivityFilter = 'all';
    let currentOrganizeBadgeBase64 = null;
    let podiumBadgesState = { gold: null, silver: null, bronze: null };

    function createMedalSvgUri(tier) {
        const configs = {
            gold: {
                rim1: "#FFF7CC", rim2: "#F59E0B", rim3: "#92400E",
                face1: "#FEF3C7", face2: "#F59E0B", face3: "#B45309",
                ribbonL: "#065F46", ribbonR: "#047857", text: "#78350F", laurel: "#92400E",
                rank: "1", label: "GOLD PRIZE", icon: "♛"
            },
            silver: {
                rim1: "#FFFFFF", rim2: "#94A3B8", rim3: "#475569",
                face1: "#F8FAFC", face2: "#CBD5E1", face3: "#64748B",
                ribbonL: "#1E293B", ribbonR: "#334155", text: "#1E293B", laurel: "#475569",
                rank: "2", label: "SILVER PRIZE", icon: "✦"
            },
            bronze: {
                rim1: "#FFEDD5", rim2: "#D97706", rim3: "#7C2D12",
                face1: "#FED7AA", face2: "#CD7F32", face3: "#9A3412",
                ribbonL: "#064E3B", ribbonR: "#14532D", text: "#431407", laurel: "#7C2D12",
                rank: "3", label: "BRONZE PRIZE", icon: "★"
            },
            finisher: {
                rim1: "#ECFCCB", rim2: "#84CC16", rim3: "#064E3B",
                face1: "#D9F99D", face2: "#10B981", face3: "#065F46",
                ribbonL: "#064E3B", ribbonR: "#047857", text: "#064E3B", laurel: "#064E3B",
                rank: "★", label: "MERIT", icon: "✦"
            }
        };
        const c = configs[tier] || configs.gold;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">` +
            `<defs>` +
            `<linearGradient id="rim_${tier}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c.rim1}"/><stop offset="55%" stop-color="${c.rim2}"/><stop offset="100%" stop-color="${c.rim3}"/></linearGradient>` +
            `<radialGradient id="face_${tier}" cx="32%" cy="26%" r="76%"><stop offset="0%" stop-color="${c.face1}"/><stop offset="65%" stop-color="${c.face2}"/><stop offset="100%" stop-color="${c.face3}"/></radialGradient>` +
            `<linearGradient id="gloss_${tier}" x1="0" y1="0" x2="0.8" y2="1"><stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.55"/><stop offset="50%" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>` +
            `</defs>` +
            `<path d="M36 0 L54 32 L66 32 L48 0 Z" fill="${c.ribbonL}"/>` +
            `<path d="M84 0 L66 32 L54 32 L72 0 Z" fill="${c.ribbonR}"/>` +
            `<rect x="49" y="18" width="22" height="7" rx="3.5" fill="url(#rim_${tier})"/>` +
            `<circle cx="60" cy="68" r="48" fill="url(#rim_${tier})"/>` +
            `<circle cx="60" cy="68" r="41" fill="url(#face_${tier})" stroke="#FFFFFF" stroke-opacity="0.65" stroke-width="1.5"/>` +
            `<circle cx="60" cy="68" r="36" fill="none" stroke="${c.laurel}" stroke-opacity="0.32" stroke-width="1.4" stroke-dasharray="3 3"/>` +
            `<path d="M29 66 C29 82, 39 94, 52 96" fill="none" stroke="${c.laurel}" stroke-opacity="0.45" stroke-width="2.5" stroke-linecap="round"/>` +
            `<path d="M91 66 C91 82, 81 94, 68 96" fill="none" stroke="${c.laurel}" stroke-opacity="0.45" stroke-width="2.5" stroke-linecap="round"/>` +
            `<path d="M24 68 A36 36 0 0 1 88 44 A38 38 0 0 0 24 68 Z" fill="url(#gloss_${tier})"/>` +
            `<text x="60" y="49" text-anchor="middle" font-size="13" fill="${c.text}" fill-opacity="0.85">${c.icon}</text>` +
            `<text x="60" y="79" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="31" fill="${c.text}">${c.rank}</text>` +
            `<text x="60" y="93" text-anchor="middle" font-family="Arial,sans-serif" font-weight="800" font-size="7.2" letter-spacing="1.2" fill="${c.text}" fill-opacity="0.9">${c.label}</text>` +
            `</svg>`;
        return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
    }

    function initPodiumPreviews() {
        podiumBadgesState = {
            gold: createMedalSvgUri("gold"),
            silver: createMedalSvgUri("silver"),
            bronze: createMedalSvgUri("bronze")
        };
        const pg = document.getElementById("ppPreviewGold");
        const ps = document.getElementById("ppPreviewSilver");
        const pb = document.getElementById("ppPreviewBronze");
        if (pg) pg.src = podiumBadgesState.gold;
        if (ps) ps.src = podiumBadgesState.silver;
        if (pb) pb.src = podiumBadgesState.bronze;
    }
    initPodiumPreviews();

    // Badge Mode Toggle (1st/2nd/3rd Medals vs Single Custom Badge)
    const badgeModeBtns = document.querySelectorAll("#badgeModeToggle .bm-btn");
    const inputBadgeMode = document.getElementById("inputBadgeMode");
    const podiumPrizeGrid = document.getElementById("podiumPrizeGrid");
    const orgBadgeUploadBox = document.getElementById("badgeUploadBox");
    badgeModeBtns.forEach(btn => {
        btn.addEventListener("click", () => {
            badgeModeBtns.forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            const mode = btn.dataset.bmode || "podium";
            if (inputBadgeMode) inputBadgeMode.value = mode;
            if (mode === "podium") {
                if (podiumPrizeGrid) podiumPrizeGrid.classList.remove("hidden");
                if (orgBadgeUploadBox) orgBadgeUploadBox.classList.add("hidden");
            } else {
                if (podiumPrizeGrid) podiumPrizeGrid.classList.add("hidden");
                if (orgBadgeUploadBox) orgBadgeUploadBox.classList.remove("hidden");
            }
        });
    });

    // Custom uploaders for Gold / Silver / Bronze
    [["inputGoldBadge", "gold", "ppPreviewGold"], ["inputSilverBadge", "silver", "ppPreviewSilver"], ["inputBronzeBadge", "bronze", "ppPreviewBronze"]].forEach(([inputId, tier, imgId]) => {
        const inp = document.getElementById(inputId);
        if (!inp) return;
        inp.addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            try {
                const compressed = await compressBadgeFile(file);
                podiumBadgesState[tier] = compressed;
                const imgEl = document.getElementById(imgId);
                if (imgEl) imgEl.src = compressed;
            } catch (err) { console.warn("Medal upload error:", err); }
        });
    });
    let targetQuizForBadgeUpload = null;

    // Helper: compress badge image via Canvas to max 400x400 PNG/JPEG (~30KB)
    function compressBadgeFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    const size = Math.min(img.width, img.height, 400);
                    canvas.width = size;
                    canvas.height = size;
                    const ctx = canvas.getContext('2d');
                    const sx = (img.width - size) / 2;
                    const sy = (img.height - size) / 2;
                    ctx.drawImage(img, sx > 0 ? sx : 0, sy > 0 ? sy : 0, Math.min(img.width, img.height), Math.min(img.width, img.height), 0, 0, size, size);
                    resolve(canvas.toDataURL('image/png', 0.9));
                };
                img.onerror = reject;
                img.src = e.target.result;
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    // Global function to upload real badge for any existing quiz
    window.promptUploadBadgeForQuiz = (quizId, event) => {
        if (event) event.stopPropagation();
        targetQuizForBadgeUpload = quizId;
        const uploader = document.getElementById('dynamicBadgeUploaderInput');
        if (uploader) {
            uploader.value = '';
            uploader.click();
        }
    };

    onAuthStateChanged(auth, (user) => {
        if (user) { localStorage.setItem("rise_is_logged_in", "1"); }
        currentUser = user;
    });

    // --- 1. MODAL HELPERS ---
    const closeAllModals = () => {
        orgModal.classList.remove('active');
        joinModal.classList.remove('active');
        playModal.classList.remove('active');
        document.body.style.overflow = '';
    };

    document.querySelectorAll('.modal-close').forEach(btn => {
        btn.addEventListener('click', closeAllModals);
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && (orgModal.classList.contains('active') || joinModal.classList.contains('active'))) {
            closeAllModals();
        }
    });

    // --- 2. ORGANIZE QUIZ (CREATE) ---
    const btnAddQuestionBtn = document.getElementById('btnAddQuestionBtn');
    const questionsContainer = document.getElementById('questionsContainer');
    let questionCount = 0;

    const addQuestionBlock = () => {
        questionCount++;
        const qHtml = `
            <div class="q-block" style="background: rgba(28,61,53,0.05); padding: 15px; border-radius: 8px; margin-bottom: 15px; border: 1px solid rgba(28,61,53,0.1);">
                <input type="text" class="q-text" placeholder="Question ${questionCount}" required style="margin-bottom: 10px; font-weight: bold;">
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;">
                    <input type="text" class="q-optA" placeholder="Option A" required>
                    <input type="text" class="q-optB" placeholder="Option B" required>
                    <input type="text" class="q-optC" placeholder="Option C" required>
                    <input type="text" class="q-optD" placeholder="Option D" required>
                </div>
                <select class="q-correct" required>
                    <option value="" disabled selected>Select Correct Answer...</option>
                    <option value="A">Option A</option>
                    <option value="B">Option B</option>
                    <option value="C">Option C</option>
                    <option value="D">Option D</option>
                </select>
            </div>
        `;
        questionsContainer.insertAdjacentHTML('beforeend', qHtml);
    };

    btnAddQuestionBtn.addEventListener('click', addQuestionBlock);

    const csvUpload = document.getElementById('csvUpload');
    if (csvUpload) {
        csvUpload.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            
            const reader = new FileReader();
            reader.onload = (event) => {
                const text = event.target.result;
                const lines = text.split(/\r?\n/);
                let addedCount = 0;
                
                const parseCSVLine = (str) => {
                    let ret = [], keep = false, curr = '';
                    for (let i = 0; i < str.length; i++) {
                        let c = str[i];
                        if (c === '"') {
                            keep = !keep;
                        } else if (c === ',' && !keep) {
                            ret.push(curr.trim());
                            curr = '';
                        } else {
                            curr += c;
                        }
                    }
                    ret.push(curr.trim());
                    return ret.map(c => c.replace(/^"|"$/g, '').trim());
                };
                
                lines.forEach((line, index) => {
                    if (!line.trim()) return;
                    
                    let cols = parseCSVLine(line);
                    
                    if (cols.length >= 6) {
                        // Forgiving parsing: if > 6 columns, assume all extra commas were in the question
                        let questionText = cols.slice(0, cols.length - 5).join(', ');
                        let optA = cols[cols.length - 5];
                        let optB = cols[cols.length - 4];
                        let optC = cols[cols.length - 3];
                        let optD = cols[cols.length - 2];
                        let correctRaw = cols[cols.length - 1];
                        
                        // Skip header
                        if (index === 0 && (questionText.toLowerCase().includes('question') || correctRaw.toLowerCase().includes('correct'))) return;
                        
                        let blocks = document.querySelectorAll('.q-block');
                        let newBlock = blocks[blocks.length - 1];
                        
                        // Check if the last block is empty, if not, add a new one
                        if (newBlock) {
                            let isEmpty = !newBlock.querySelector('.q-text').value && 
                                          !newBlock.querySelector('.q-optA').value && 
                                          !newBlock.querySelector('.q-optB').value && 
                                          !newBlock.querySelector('.q-optC').value && 
                                          !newBlock.querySelector('.q-optD').value;
                            if (!isEmpty) {
                                addQuestionBlock();
                                blocks = document.querySelectorAll('.q-block');
                                newBlock = blocks[blocks.length - 1];
                            }
                        } else {
                            addQuestionBlock();
                            blocks = document.querySelectorAll('.q-block');
                            newBlock = blocks[blocks.length - 1];
                        }
                        
                        newBlock.querySelector('.q-text').value = questionText;
                        newBlock.querySelector('.q-optA').value = optA;
                        newBlock.querySelector('.q-optB').value = optB;
                        newBlock.querySelector('.q-optC').value = optC;
                        newBlock.querySelector('.q-optD').value = optD;
                        
                        const correctOpt = correctRaw.toUpperCase().replace(/[^ABCD]/g, '').substring(0, 1);
                        if (['A', 'B', 'C', 'D'].includes(correctOpt)) {
                            newBlock.querySelector('.q-correct').value = correctOpt;
                        }
                        addedCount++;
                    }
                });
                
                if (addedCount > 0) {
                    alert(`Successfully imported ${addedCount} questions from CSV!`);
                } else {
                    alert('Could not parse CSV. Ensure it has at least 6 columns (Question, Option A, Option B, Option C, Option D, Correct Option).');
                }
            };
            reader.readAsText(file);
            e.target.value = ''; // Reset input
        });
    }

    // --- SEMESTER TOGGLE SETUP ---
    const semesterToggle = document.getElementById('semesterToggle');
    const semesterSelect = document.getElementById('inputQuizSemester');
    
    if (semesterToggle) {
        semesterToggle.querySelectorAll('.sem-toggle-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                semesterToggle.querySelectorAll('.sem-toggle-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                
                if (btn.getAttribute('data-mode') === 'specific') {
                    semesterSelect.style.display = 'block';
                    semesterSelect.value = '1';
                } else {
                    semesterSelect.style.display = 'none';
                    semesterSelect.value = 'all';
                }
            });
        });
    }

    
    // --- TWO-TYPE PICKER IN MODAL ---
    const typeCards = document.querySelectorAll('.event-type-card');
    const inputEventType = document.getElementById('inputEventType');
    const specialExtraFields = document.getElementById('specialEventExtraFields');
    const lblEventName = document.getElementById('lblEventName');
    const inputEventName = document.getElementById('inputEventName');

    typeCards.forEach(card => {
        card.addEventListener('click', () => {
            typeCards.forEach(c => c.classList.remove('active'));
            card.classList.add('active');
            const selectedType = card.dataset.type;
            if (inputEventType) inputEventType.value = selectedType;

            if (selectedType === 'special_event') {
                if (specialExtraFields) specialExtraFields.style.display = 'block';
                if (lblEventName) lblEventName.textContent = 'Special Event / Challenge Name';
                if (inputEventName) inputEventName.placeholder = 'e.g. Annual CodeFest 2026, AI Workshop, Campus Hackathon';
            } else {
                if (specialExtraFields) specialExtraFields.style.display = 'none';
                if (lblEventName) lblEventName.textContent = 'Quiz Name';
                if (inputEventName) inputEventName.placeholder = 'e.g. Mid-term Data Structures Quiz, DBMS Unit 3 Test';
            }
        });
    });

    // Special category chips
    const scChips = document.querySelectorAll('.sc-chip');
    const inputSpecialCategory = document.getElementById('inputSpecialCategory');
    scChips.forEach(chip => {
        chip.addEventListener('click', () => {
            scChips.forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            if (inputSpecialCategory) inputSpecialCategory.value = chip.dataset.cat;
        });
    });

    // --- ACTIVITY FILTER BAR (ALL / COLLEGE SEM / SPECIAL EVENT) ---
    const filterTabs = document.querySelectorAll('.ef-tab');
    filterTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            filterTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            currentActivityFilter = tab.dataset.filter || 'all';
            renderQuizzes(allQuizzes);
        });
    });

    formAddEvent.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isPublishingEvent) return;
        const submitEventBtn = formAddEvent.querySelector('.btn-submit-event');
        if (submitEventBtn && submitEventBtn.disabled) return;
        const eventName = document.getElementById('inputEventName').value.trim();
        const eventDesc = document.getElementById('inputEventDesc').value.trim();
        const orgName = document.getElementById('inputOrgName').value.trim();
        const quizSemester = document.getElementById('inputQuizSemester').value;
        const quizCourse = document.getElementById('inputQuizCourse')?.value || 'all';
        const eventType = document.getElementById('inputEventType')?.value || 'college_sem';
        const specialCategory = document.getElementById('inputSpecialCategory')?.value || '🏆 Hackathon';
        const eventDate = document.getElementById('inputEventDate')?.value.trim() || '';

        const qBlocks = document.querySelectorAll('.q-block');
        if (qBlocks.length === 0) {
            alert('Please add at least one question!');
            return;
        }

        const questions = [];
        qBlocks.forEach(block => {
            questions.push({
                q: block.querySelector('.q-text').value,
                a: block.querySelector('.q-optA').value,
                b: block.querySelector('.q-optB').value,
                c: block.querySelector('.q-optC').value,
                d: block.querySelector('.q-optD').value,
                correct: block.querySelector('.q-correct').value
            });
        });

        // Extract custom badge image if uploaded
        let badgeImageBase64 = null;
        const badgePreviewImg = document.querySelector('.badge-preview-img');
        if (badgePreviewImg) {
            badgeImageBase64 = badgePreviewImg.src;
        }

        if (!currentUser) {
            alert('Please sign in first on the Campus Dashboard to publish a quiz or event.');
            return;
        }

        isPublishingEvent = true;
        const origEventBtnText = submitEventBtn ? submitEventBtn.textContent : '';
        if (submitEventBtn) {
            submitEventBtn.disabled = true;
            submitEventBtn.textContent = 'Publishing...';
        }

        const newQuiz = {
            name: eventName,
            desc: eventDesc,
            eventType: eventType,
            specialCategory: eventType === 'special_event' ? specialCategory : null,
            eventDate: eventType === 'special_event' ? eventDate : null,
            questions: questions,
            organizer: orgName,
            creatorUid: currentUser.uid,
            course: quizCourse,
            semester: quizSemester,
            badgeMode: document.getElementById("inputBadgeMode")?.value || "podium",
            podiumBadges: (document.getElementById("inputBadgeMode")?.value || "podium") === "podium" ? { ...podiumBadgesState } : null,
            badgeImage: (document.getElementById("inputBadgeMode")?.value || "podium") === "podium"
                ? podiumBadgesState.gold
                : (currentOrganizeBadgeBase64 || badgeImageBase64 || null),
            createdAt: new Date().getTime()
        };

        try {
            await addDoc(collection(db, 'quizzes'), newQuiz);
            
            // --- AUTOMATIC HOME PAGE POST ---

            const newPost = {
                id: Date.now().toString(),
                author: orgName,
                time: "Just now",
                content: `I just published a new quiz: ${eventName}\n\n${eventDesc}\n\nOpen Events & Quizzes: ${window.location.origin}/events.html`,
                likes: 0,
                comments: [],
                isLiked: false,
                isFollowing: false,
                initials: orgName.charAt(0).toUpperCase(),
                color: "#E8856A",
                category: "Latest",
                image: badgeImageBase64 // Use badge image as the post image
            };
            
            let customPosts = JSON.parse(localStorage.getItem('customFeedPosts') || '[]');
            customPosts.unshift(newPost);
            localStorage.setItem('customFeedPosts', JSON.stringify(customPosts));
            // ---------------------------------

            closeAllModals();
            formAddEvent.reset();
            currentOrganizeBadgeBase64 = null;
            initPodiumPreviews();
            // Reset to College Sem Quiz
            const defaultTypeBtn = document.getElementById('typeBtnCollegeSem');
            if (defaultTypeBtn) defaultTypeBtn.click();
            questionsContainer.innerHTML = '';
            questionCount = 0;
            
            // Reset badge upload UI if it exists
            const badgeUploadBox = document.getElementById('badgeUploadBox');
            const badgeUploadContent = document.getElementById('badgeUploadContent');
            if (badgeUploadBox && badgeUploadContent) {
                badgeUploadContent.innerHTML = `
                    <span class="upload-icon">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                    </span>
                    <span class="upload-text">Upload Custom Badge</span>
                    <span class="upload-subtext">Click to browse (JPG, PNG)</span>
                `;
                badgeUploadBox.classList.remove('has-image');
            }

            // Reset semester toggle
            if (semesterToggle) {
                semesterToggle.querySelectorAll('.sem-toggle-btn').forEach(b => b.classList.remove('active'));
                semesterToggle.querySelector('[data-mode="all"]').classList.add('active');
                semesterSelect.style.display = 'none';
                semesterSelect.value = 'all';
            }
        } catch (error) {
            console.error("Error adding document: ", error);
            alert("Failed to publish quiz.");
        } finally {
            isPublishingEvent = false;
            if (submitEventBtn) {
                submitEventBtn.disabled = false;
                if (origEventBtnText) submitEventBtn.textContent = origEventBtnText;
            }
        }
    });

    // --- 3. RENDER GRID (WITH TWO TYPES & TABS) ---
    const renderQuizzes = (events) => {
        eventsContainer.innerHTML = '';

        // Update counts in filter bar
        const totalAll = allQuizzes.length;
        const totalSem = allQuizzes.filter(q => q.eventType !== 'special_event').length;
        const totalSpecial = allQuizzes.filter(q => q.eventType === 'special_event').length;

        const elCountAll = document.getElementById('countAll');
        const elCountSem = document.getElementById('countCollegeSem');
        const elCountSpecial = document.getElementById('countSpecialEvent');

        if (elCountAll) elCountAll.textContent = totalAll;
        if (elCountSem) elCountSem.textContent = totalSem;
        if (elCountSpecial) elCountSpecial.textContent = totalSpecial;

        // Filter events
        let displayList = events;
        if (currentActivityFilter === 'college_sem') {
            displayList = events.filter(q => q.eventType !== 'special_event');
        } else if (currentActivityFilter === 'special_event') {
            displayList = events.filter(q => q.eventType === 'special_event');
        }

        // Add Card
        const addCardHTML = `
            <div class="event-card add-card" id="btnOpenAddModalDynamic">
                <div class="add-icon-wrap">
                    <span class="add-icon">+</span>
                </div>
                <div class="add-title">${currentActivityFilter === 'special_event' ? 'Create Special Event' : 'Organize Event / Quiz'}</div>
                <div class="add-desc">Click here to plan a College Sem Quiz or Special Campus Event.</div>
            </div>
        `;
        eventsContainer.insertAdjacentHTML('beforeend', addCardHTML);
        
        document.getElementById('btnOpenAddModalDynamic').addEventListener('click', () => {
            orgModal.classList.add('active');
            document.body.style.overflow = 'hidden';
            if (questionCount === 0) addQuestionBlock(); // Add first empty question
        });

        // Custom Quizzes
        displayList.forEach(evt => {
            const rawOrg = evt.organizer || 'Student';
            const orgInitials = escapeEventHtml(rawOrg.charAt(0).toUpperCase() || 'S');
            const orgName = escapeEventHtml(rawOrg);
            
            const participantCount = Number(evt.participantCount || 0);
            
            const semVal = evt.semester || 'all';
            const semBadge = semVal !== 'all' 
                ? `<span class="ec-sem-badge">Sem ${escapeEventHtml(semVal)}</span>` 
                : `<span class="ec-sem-badge ec-sem-all">All Sem</span>`;
            
            const isSpecial = (evt.eventType === 'special_event');
            const typeBadge = isSpecial 
                ? `<span class="ec-badge ec-badge-special">${escapeEventHtml(evt.specialCategory || 'SPECIAL EVENT')}</span>`
                : `<span class="ec-badge ec-badge-sem">Sem Quiz</span>`;

            const statusPill = `<span class="ec-status-pill ${isSpecial ? 'ec-status-live' : 'ec-status-open'}">${isSpecial ? 'Event Live' : 'Open Quiz'}</span>`;

            const datePill = (isSpecial && evt.eventDate) 
                ? `<div class="ec-date-row"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg><span>${escapeEventHtml(evt.eventDate)}</span></div>`
                : '';

            const safeBadgeImg = sanitizeEventImg(evt.badgeImage);
            const safeEvtId = escapeEventHtml(evt.id);

            const cardHTML = `
                <div class="event-card ${isSpecial ? 'special-event-card' : ''}">
                    <div class="ec-header">
                        ${typeBadge}
                        <div style="display: flex; align-items: center; gap: 6px;">
                            ${statusPill}
                            ${!isSpecial ? semBadge : ''}
                            <span class="ec-date">${evt.questions ? evt.questions.length : 0} Qs</span>
                        </div>
                    </div>
                    ${datePill}
                    ${evt.badgeMode === "podium" ? `<div class="ec-podium-strip">1st Gold · 2nd Silver · 3rd Bronze Prizes</div>` : ""}
                    ${safeBadgeImg ? `
                        <div class="ec-badge-preview-banner">
                            <img src="${escapeEventHtml(safeBadgeImg)}" class="ec-card-badge-img" alt="Badge Reward">
                            <span class="ec-badge-reward-pill">Event Merit Badge</span>
                        </div>
                    ` : `
                        <div class="ec-badge-preview-banner ec-badge-add-banner" onclick="promptUploadBadgeForQuiz('${safeEvtId}', event)" title="Click to upload the badge image for this quiz">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5546D8" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                            <span class="ec-badge-reward-pill">+ Add Badge Image</span>
                        </div>
                    `}
                    <h3 class="ec-title">${escapeEventHtml(evt.name || 'Campus Event')}</h3>
                    <p class="ec-desc">${escapeEventHtml(evt.desc || '')}</p>
                    <div class="ec-footer">
                        <div class="ec-org">
                            <div class="ec-org-av">${orgInitials}</div>
                            <span class="ec-org-name">${orgName}</span>
                        </div>
                        <div style="display: flex; align-items: center; gap: 10px;">
                            ${participantCount > 0 ? `<span class="participant-count-badge">${participantCount} played</span>` : ''}
                            <button class="ec-action-btn join-btn" data-id="${safeEvtId}">Join / View</button>
                        </div>
                    </div>
                </div>
            `;
            eventsContainer.insertAdjacentHTML('beforeend', cardHTML);
        });

        if (displayList.length === 0) {
            const emptyHTML = `
                <div class="events-empty-filter">
                    <div style="margin-bottom: 10px; display:flex; justify-content:center;" aria-hidden="true">
                        <svg width="68" height="58" viewBox="0 0 80 64" fill="none">
                            <rect x="10" y="12" width="60" height="44" rx="12" fill="#F3F1FF" stroke="#5546D8" stroke-width="2"/>
                            <line x1="10" y1="26" x2="70" y2="26" stroke="#5546D8" stroke-width="2"/>
                            <circle cx="40" cy="40" r="7" fill="#FFE1D9" stroke="#F28B78" stroke-width="2"/>
                            <path d="M40 36V44M36 40H44" stroke="#191715" stroke-width="2" stroke-linecap="round"/>
                        </svg>
                    </div>
                    <h3 style="margin: 0 0 4px; font-weight: 800; color: #191715;">No ${currentActivityFilter === 'special_event' ? 'Special Events' : 'College Sem Quizzes'} found</h3>
                    <p style="margin: 0; font-size: 0.86rem; color: #594333;">Use "Organize Event / Quiz" above to create the first one for your batch.</p>
                </div>
            `;
            eventsContainer.insertAdjacentHTML('beforeend', emptyHTML);
        }

        // Join Buttons
        document.querySelectorAll('.join-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const quizId = e.target.getAttribute('data-id');
                currentQuiz = allQuizzes.find(q => q.id === quizId);
                
                if (currentQuiz) {
                    document.getElementById('joinQuizTitle').innerText = currentQuiz.name;
                    try {
                        const cached = JSON.parse(localStorage.getItem('rise_cached_profile') || '{}') || {};
                        const nameInp = document.getElementById('joinName');
                        const courseSel = document.getElementById('joinCourse');
                        const semSel = document.getElementById('joinSem');
                        if (nameInp && !nameInp.value.trim()) nameInp.value = cached.studentName || localStorage.getItem('studentName') || '';
                        if (courseSel && (cached.branch || localStorage.getItem('studentBranch'))) {
                            courseSel.value = cached.branch || localStorage.getItem('studentBranch');
                        }
                        if (semSel && (cached.semester || localStorage.getItem('studentSemester'))) {
                            semSel.value = String(cached.semester || localStorage.getItem('studentSemester'));
                        }
                    } catch {}
                    joinModal.classList.add('active');
                    document.body.style.overflow = 'hidden';
                }
            });
        });
    };

    // Initialize with Firebase realtime listener + timeout/retry fallback
    let eventsLoaded = false;
    const eventsLoadTimer = setTimeout(() => {
        if (!eventsLoaded) renderQuizzes(allQuizzes);
    }, 7000);

    const q = query(collection(db, "quizzes"), orderBy("createdAt", "desc"));
    onSnapshot(q, (snapshot) => {
        eventsLoaded = true;
        clearTimeout(eventsLoadTimer);
        allQuizzes = [];
        snapshot.forEach((doc) => {
            allQuizzes.push({ id: doc.id, ...doc.data() });
        });
        renderQuizzes(allQuizzes);
    }, (err) => {
        eventsLoaded = true;
        clearTimeout(eventsLoadTimer);
        console.warn("Events Firestore fallback:", err);
        renderQuizzes(allQuizzes);
    });

    // --- 4. JOIN & PLAY QUIZ ---
    formJoinQuiz.addEventListener('submit', (e) => {
        e.preventDefault();
        joinName = document.getElementById('joinName').value.trim();
        joinCourse = document.getElementById('joinCourse')?.value || 'IMCA';
        joinSemester = document.getElementById('joinSem')?.value || '1';
        
        closeAllModals();
        
        // Setup Play Modal
        document.getElementById('playQuizTitle').innerText = currentQuiz.name;
        document.getElementById('playQuizParticipant').innerText = `Playing as: ${joinName}`;
        currentQuestionIndex = 0;
        score = 0;
        
        document.getElementById('btnClosePlayModal').style.display = 'none';

        document.getElementById('playQuizContent').classList.remove('hidden');
        document.getElementById('btnNextQuestion').classList.add('hidden'); // hidden initially
        document.getElementById('playQuizResult').classList.add('hidden');
        
        renderQuestion();
        playModal.classList.add('active');
        document.body.style.overflow = 'hidden';
    });

    const renderQuestion = () => {
        if (!currentQuiz) return;
        
        document.getElementById('playQuizProgress').innerText = `${currentQuestionIndex + 1} / ${currentQuiz.questions.length}`;
        const q = currentQuiz.questions[currentQuestionIndex];
        
        const content = document.getElementById('playQuizContent');
        content.innerHTML = `
            <h3 style="font-size: 1.35rem; color: #191715; margin-bottom: 22px; line-height: 1.4;">${currentQuestionIndex + 1}. ${escapeEventHtml(q.q)}</h3>
            <div style="display: flex; flex-direction: column; gap: 12px;" id="optionsGroup">
                <label class="quiz-option" data-val="A">
                    <div class="opt-letter">A</div>
                    <div class="opt-text">${escapeEventHtml(q.a)}</div>
                </label>
                <label class="quiz-option" data-val="B">
                    <div class="opt-letter">B</div>
                    <div class="opt-text">${escapeEventHtml(q.b)}</div>
                </label>
                <label class="quiz-option" data-val="C">
                    <div class="opt-letter">C</div>
                    <div class="opt-text">${escapeEventHtml(q.c)}</div>
                </label>
                <label class="quiz-option" data-val="D">
                    <div class="opt-letter">D</div>
                    <div class="opt-text">${escapeEventHtml(q.d)}</div>
                </label>
            </div>
        `;
        
        const btnNext = document.getElementById('btnNextQuestion');
        btnNext.innerText = (currentQuestionIndex === currentQuiz.questions.length - 1) ? 'Finish Quiz' : 'Next Question';
        btnNext.classList.add('hidden');
        
        let answered = false;
        const options = content.querySelectorAll('.quiz-option');
        options.forEach(opt => {
            opt.addEventListener('click', function() {
                if (answered) return;
                answered = true;
                
                const selectedVal = this.getAttribute('data-val');
                const correctVal = q.correct;
                
                if (selectedVal === correctVal) {
                    this.classList.add('correct');
                    score++;
                } else {
                    this.classList.add('wrong');
                    const correctEl = content.querySelector(`.quiz-option[data-val="${correctVal}"]`);
                    if (correctEl) correctEl.classList.add('correct');
                }
                
                options.forEach(o => {
                    o.style.cursor = 'not-allowed';
                    o.style.pointerEvents = 'none';
                });
                
                // Auto-advance after 1.5 seconds
                setTimeout(() => {
                    currentQuestionIndex++;
                    
                    if (currentQuestionIndex < currentQuiz.questions.length) {
                        renderQuestion();
                    } else {
                        // FINISH - Save result and show scoreboard
                        finishQuiz();
                    }
                }, 1500);
            });
        });
    };

    // --- 5. FINISH QUIZ & SHOW SCOREBOARD ---
    async function finishQuiz() {
        // Hide quiz content
        document.getElementById('playQuizContent').classList.add('hidden');
        document.getElementById('btnNextQuestion').classList.add('hidden');
        document.getElementById('playQuizResult').classList.remove('hidden');
        
        const totalQuestions = currentQuiz.questions.length;
        const pointsEarned = score * 10;
        
        // Check prior participation so we NEVER double-count quizzesPlayed or quizPoints
        try {
            const existingPartSnap = await getDocs(collection(db, 'quizzes', currentQuiz.id, 'participants'));
            let alreadyPlayedQuiz = false;
            existingPartSnap.forEach(d => {
                const pd = d.data();
                if ((currentUser && pd.userId === currentUser.uid) || (joinName && pd.name && pd.name.trim().toLowerCase() === joinName.toLowerCase())) {
                    alreadyPlayedQuiz = true;
                }
            });

            const participantData = {
                name: joinName,
                course: joinCourse,
                semester: joinSemester,
                score: score,
                totalQuestions: totalQuestions,
                points: pointsEarned,
                completedAt: new Date().getTime(),
                userId: currentUser ? currentUser.uid : null
            };

            if (!alreadyPlayedQuiz) {
                await addDoc(collection(db, 'quizzes', currentQuiz.id, 'participants'), participantData);
                const quizRef = doc(db, 'quizzes', currentQuiz.id);
                await setDoc(quizRef, { participantCount: increment(1) }, { merge: true });
                if (currentUser) {
                    const userRef = doc(db, 'users', currentUser.uid);
                    await setDoc(userRef, {
                        quizPoints: increment(pointsEarned),
                        quizzesPlayed: increment(1)
                    }, { merge: true });
                }
            }
        } catch (err) {
            console.error("Error saving quiz result: ", err);
        }
        
        // Fetch all participants for this quiz and show animated scoreboard
        try {
            const participantsSnap = await getDocs(collection(db, 'quizzes', currentQuiz.id, 'participants'));
            let participants = [];
            participantsSnap.forEach(docSnap => {
                participants.push(docSnap.data());
            });
            
            // Sort by score descending (highest first), then by completedAt ascending (earlier = better)
            participants.sort((a, b) => {
                if (b.score !== a.score) return b.score - a.score;
                return (a.completedAt || 0) - (b.completedAt || 0);
            });
            
            renderScoreboard(participants, totalQuestions);
        } catch (err) {
            console.error("Error fetching participants: ", err);
            // Fallback: show just the user's score
            renderScoreboard([{
                name: joinName,
                score: score,
                totalQuestions: totalQuestions,
                points: score * 10
            }], totalQuestions);
        }
        
        // Prevent replay
        const joinBtn = document.querySelector(`.join-btn[data-id="${currentQuiz.id}"]`);
        if (joinBtn) {
            joinBtn.innerText = 'Completed';
            joinBtn.style.opacity = '0.5';
            joinBtn.style.cursor = 'not-allowed';
            joinBtn.style.pointerEvents = 'none';
        }
    }

    // --- 6. ANIMATED SCOREBOARD RENDERER ---
    function renderScoreboard(participants, totalQuestions) {
        const resultDiv = document.getElementById('playQuizResult');
        
        // Find if user is in list
        const userIndex = participants.findIndex(p => p.name === joinName);
        const userRank = userIndex >= 0 ? userIndex + 1 : participants.length;
        const userScore = score;
        const percentage = Math.round((userScore / totalQuestions) * 100);
        
        // Determine message and Stage 6 color based on percentage
        let resultEmoji, resultMsg, resultColor;
        if (percentage >= 90) {
            resultEmoji = '★'; resultMsg = 'Outstanding!'; resultColor = '#5546D8';
        } else if (percentage >= 70) {
            resultEmoji = '✦'; resultMsg = 'Great Job!'; resultColor = '#5546D8';
        } else if (percentage >= 50) {
            resultEmoji = '•'; resultMsg = 'Good Effort!'; resultColor = '#594333';
        } else {
            resultEmoji = '→'; resultMsg = 'Keep Practicing!'; resultColor = '#F28B78';
        }
        
        // Build scoreboard HTML
        let scoreboardRows = '';
        participants.forEach((p, idx) => {
            const rank = idx + 1;
            const isCurrentUser = (p.name === joinName && idx === userIndex);
            const initial = p.name.charAt(0).toUpperCase();
            const pScore = p.score || 0;
            const pTotal = p.totalQuestions || totalQuestions;
            const pPercentage = Math.round((pScore / pTotal) * 100);
            
            // Rank medal
            let rankDisplay;
            if (rank === 1) rankDisplay = '<span class="sb-medal sb-gold">🥇</span>';
            else if (rank === 2) rankDisplay = '<span class="sb-medal sb-silver">🥈</span>';
            else if (rank === 3) rankDisplay = '<span class="sb-medal sb-bronze">🥉</span>';
            else rankDisplay = `<span class="sb-rank-num">${rank}</span>`;
            
            // Avatar gradient colors per rank
            const avatarColors = [
                'linear-gradient(135deg, #FFD700, #FDB931)',
                'linear-gradient(135deg, #C0C0C0, #9E9E9E)',
                'linear-gradient(135deg, #CD7F32, #E29B5A)',
                'linear-gradient(135deg, #667eea, #764ba2)',
                'linear-gradient(135deg, #f093fb, #f5576c)',
                'linear-gradient(135deg, #4facfe, #00f2fe)',
                'linear-gradient(135deg, #43e97b, #38f9d7)',
                'linear-gradient(135deg, #fa709a, #fee140)'
            ];
            const avatarBg = avatarColors[idx % avatarColors.length];
            
            scoreboardRows += `
                <div class="sb-row ${isCurrentUser ? 'sb-row-you' : ''}" style="animation-delay: ${idx * 0.15}s;">
                    <div class="sb-row-rank">${rankDisplay}</div>
                    <div class="sb-row-avatar" style="background: ${avatarBg};">${escapeEventHtml(initial)}</div>
                    <div class="sb-row-info">
                        <span class="sb-row-name">${escapeEventHtml(p.name)}${isCurrentUser ? ' <span class="sb-you-badge">YOU</span>' : ''}</span>
                    </div>
                    <div class="sb-row-score">
                        <span class="sb-score-value" data-target="${pScore}">${pScore}</span>
                        <span class="sb-score-total">/ ${pTotal}</span>
                    </div>
                    <div class="sb-row-bar-wrap">
                        <div class="sb-row-bar" style="--bar-width: ${pPercentage}%; animation-delay: ${idx * 0.15 + 0.3}s;"></div>
                    </div>
                </div>
            `;
        });
        
        // Determine Rank-Based Badge Reward (1st Gold, 2nd Silver, 3rd Bronze, or Participant)
        let medalTier = "finisher";
        let tierBannerText = "🎖️ QUIZ ACHIEVEMENT BADGE";
        let tierSuffix = "Badge";
        if (userRank === 1) { medalTier = "gold"; tierBannerText = "🥇 1ST PLACE · GOLD MEDAL"; tierSuffix = "Gold Medal (1st)"; }
        else if (userRank === 2) { medalTier = "silver"; tierBannerText = "🥈 2ND PLACE · SILVER MEDAL"; tierSuffix = "Silver Medal (2nd)"; }
        else if (userRank === 3) { medalTier = "bronze"; tierBannerText = "🥉 3RD PLACE · BRONZE MEDAL"; tierSuffix = "Bronze Medal (3rd)"; }

        let badgeImg = currentQuiz.badgeImage || createMedalSvgUri(medalTier);
        if (currentQuiz.badgeMode === "podium" && currentQuiz.podiumBadges) {
            if (userRank === 1) badgeImg = currentQuiz.podiumBadges.gold || createMedalSvgUri("gold");
            else if (userRank === 2) badgeImg = currentQuiz.podiumBadges.silver || createMedalSvgUri("silver");
            else if (userRank === 3) badgeImg = currentQuiz.podiumBadges.bronze || createMedalSvgUri("bronze");
            else badgeImg = createMedalSvgUri("finisher");
        } else if (!currentQuiz.badgeImage) {
            badgeImg = createMedalSvgUri(medalTier);
        }
        const badgeName = `${currentQuiz.name} — ${tierSuffix}`;

        // Check if already claimed locally
        let earnedBadges = [];
        try {
            earnedBadges = JSON.parse(localStorage.getItem("myEarnedBadges") || "[]");
        } catch (e) { earnedBadges = []; }
        const isAlreadyClaimed = earnedBadges.some(b => b.quizId === currentQuiz.id);

        resultDiv.innerHTML = `
            <div class="quiz-result-screen">
                <!-- Result Header with Animation -->
                <div class="result-header">
                    <div class="result-emoji-wrap">
                        <span class="result-emoji">${userRank === 1 ? "🥇" : userRank === 2 ? "🥈" : userRank === 3 ? "🥉" : resultEmoji}</span>
                    </div>
                    <h2 class="result-msg" style="color: ${resultColor};">${resultMsg}</h2>
                    <div class="result-score-circle" style="--score-color: ${resultColor};">
                        <svg viewBox="0 0 100 100" class="result-ring">
                            <circle cx="50" cy="50" r="44" class="ring-bg" />
                            <circle cx="50" cy="50" r="44" class="ring-fill" style="--percentage: ${percentage};" />
                        </svg>
                        <div class="result-score-text">
                            <span class="score-num" id="animatedScore">0</span>
                            <span class="score-denom">/ ${totalQuestions}</span>
                        </div>
                    </div>
                    <p class="result-rank-text">You ranked <strong>#${userRank}</strong> out of <strong>${participants.length}</strong> participant${participants.length > 1 ? "s" : ""}</p>
                </div>

                <!-- Interactive Rank Medal Reward Card -->
                <div class="result-badge-reward-card tier-${medalTier}">
                    <div class="rb-badge-glow-wrap" id="rbInteractiveTrigger" title="Click to open interactive medal">
                        <img src="${escapeEventHtml(sanitizeEventImg(badgeImg) || createMedalSvgUri(medalTier))}" alt="Reward Medal" class="rb-badge-img">
                    </div>
                    <div class="rb-badge-details">
                        <span class="rb-badge-eyebrow">${tierBannerText}</span>
                        <h4 class="rb-badge-title">${escapeEventHtml(badgeName)}</h4>
                        <p class="rb-badge-sub">Score: ${userScore}/${totalQuestions} (${percentage}%) · Rank #${userRank}</p>
                    </div>
                    <button type="button" class="btn-claim-badge ${isAlreadyClaimed ? "claimed" : ""}" id="btnClaimQuizBadge">
                        <span>${isAlreadyClaimed ? "✓ Claimed & Upgraded" : "Claim & Upgrade ✦"}</span>
                    </button>
                </div>

                <!-- Scoreboard -->
                <div class="scoreboard-section">
                    <div class="scoreboard-header">
                        <span class="scoreboard-icon">📋</span>
                        <h3>Scoreboard</h3>
                        <span class="scoreboard-count">${participants.length} participant${participants.length > 1 ? "s" : ""}</span>
                    </div>
                    <div class="scoreboard-list">
                        ${scoreboardRows}
                    </div>
                </div>

                <button class="btn-submit-event btn-finish-quiz" id="btnFinishQuizNew" style="max-width: 280px; margin: 30px auto 0;">
                    Back to Events ✦
                </button>
            </div>
        `;

        animateScoreCount("animatedScore", userScore, 1200);

        document.getElementById("btnFinishQuizNew").addEventListener("click", () => {
            closeAllModals();
            formJoinQuiz.reset();
        });

        const badgeClaimData = {
            id: "badge_" + currentQuiz.id,
            quizId: currentQuiz.id,
            name: badgeName,
            quizName: currentQuiz.name,
            image: badgeImg,
            rank: userRank,
            medalTier: medalTier,
            upgraded: true,
            score: userScore,
            totalQuestions: totalQuestions,
            percentage: percentage,
            earnedAt: new Date().toISOString()
        };

        function fireConfettiBurst(tier) {
            const palettes = {
                gold: ["#F5C842", "#FDE68A", "#C4F135", "#FFFFFF", "#D97706"],
                silver: ["#E2E8F0", "#94A3B8", "#C4F135", "#FFFFFF", "#38BDF8"],
                bronze: ["#CD7F32", "#FDBA74", "#C4F135", "#FFFFFF", "#EA580C"],
                finisher: ["#C4F135", "#064E3B", "#F5C842", "#10B981", "#FFFFFF"]
            };
            const colors = palettes[tier] || palettes.gold;
            for (let i = 0; i < 42; i++) {
                const conf = document.createElement("div");
                const size = 6 + Math.random() * 6;
                const startX = 20 + Math.random() * 60;
                conf.style.cssText = `position:fixed; z-index:99999; width:${size}px; height:${size}px; border-radius:${i % 2 === 0 ? "50%" : "2px"}; background:${colors[i % colors.length]}; left:${startX}vw; top:28vh; transition:all ${0.9 + Math.random() * 0.6}s cubic-bezier(0.16, 1, 0.3, 1); opacity:1; pointer-events:none;`;
                document.body.appendChild(conf);
                setTimeout(() => {
                    conf.style.transform = `translateY(${Math.random() * 55 + 20}vh) translateX(${(Math.random() - 0.5) * 320}px) rotate(${Math.random() * 540}deg)`;
                    conf.style.opacity = "0";
                }, 20);
                setTimeout(() => conf.remove(), 1600);
            }
        }

        function playMedalChime(kind) {
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                const ctx = new AudioCtx();
                const notes = kind === "upgrade" ? [523.25, 659.25, 783.99, 1046.5] : kind === "flip" ? [587.33, 880] : [440, 554.37, 659.25];
                notes.forEach((freq, i) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = "triangle";
                    osc.frequency.value = freq;
                    gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.08);
                    gain.gain.exponentialRampToValueAtTime(0.09, ctx.currentTime + i * 0.08 + 0.02);
                    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.08 + 0.35);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(ctx.currentTime + i * 0.08);
                    osc.stop(ctx.currentTime + i * 0.08 + 0.38);
                });
            } catch (e) {}
        }

        function downloadQuickEventCertificate() {
            const canvas = document.createElement("canvas");
            canvas.width = 1200; canvas.height = 850;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#FAF7F2"; ctx.fillRect(0, 0, 1200, 850);
            ctx.strokeStyle = "#064E3B"; ctx.lineWidth = 14; ctx.strokeRect(28, 28, 1144, 794);
            ctx.strokeStyle = "#C4F135"; ctx.lineWidth = 4; ctx.strokeRect(48, 48, 1104, 754);
            ctx.textAlign = "center";
            ctx.fillStyle = "#064E3B"; ctx.font = "bold 20px Inter, sans-serif";
            ctx.fillText("✦  RISE CAMPUS PLATFORM  ✦", 600, 130);
            ctx.font = "bold 54px Georgia, serif";
            ctx.fillText("Certificate of Achievement", 600, 210);
            ctx.fillStyle = "#6B7280"; ctx.font = "24px Inter, sans-serif";
            ctx.fillText("AWARDED TO", 600, 295);
            ctx.fillStyle = "#064E3B"; ctx.font = "italic bold 62px Georgia, serif";
            ctx.fillText((joinName || "Student").replace(/\b\w/g, c => c.toUpperCase()), 600, 385);
            ctx.strokeStyle = "#F59E0B"; ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.moveTo(350, 415); ctx.lineTo(850, 415); ctx.stroke();
            ctx.fillStyle = "#047857"; ctx.font = "bold 34px Inter, sans-serif";
            ctx.fillText(badgeName, 600, 505);
            ctx.fillStyle = "#1F2937"; ctx.font = "23px Inter, sans-serif";
            ctx.fillText(`Rank #${userRank} of ${participants.length}  ·  Score: ${userScore}/${totalQuestions} (${percentage}%)`, 600, 565);
            ctx.fillStyle = "#6B7280"; ctx.font = "bold 18px Inter, sans-serif";
            ctx.fillText(`ISSUED: ${new Date().toLocaleDateString().toUpperCase()}`, 320, 720);
            ctx.fillText("VERIFIED CREDENTIAL", 880, 720);
            const a = document.createElement("a");
            a.download = `${badgeName.replace(/[^a-z0-9]+/gi, "_")}_Certificate.png`;
            a.href = canvas.toDataURL("image/png");
            a.click();
        }

        const stageEl = document.getElementById("badgeInteractiveStage");
        const tiltCardEl = document.getElementById("badgeTiltCard");
        const celebrationCard = document.getElementById("badgeCelebrationCard");
        const afterPopEl = document.getElementById("claimedAfterPop");
        const flipBtn = document.getElementById("btnFlipMedal");
        const shineBtn = document.getElementById("btnShineMedal");
        const quickCertBtn = document.getElementById("btnQuickCertPng");
        let isFlipped = false;

        const toggleFlip = () => {
            if (!tiltCardEl) return;
            isFlipped = !isFlipped;
            tiltCardEl.classList.remove("tilting");
            tiltCardEl.style.transform = "";
            tiltCardEl.classList.toggle("flipped", isFlipped);
            if (flipBtn) {
                flipBtn.classList.toggle("active", isFlipped);
                flipBtn.innerHTML = isFlipped ? "🏅 Show Front" : "🔄 Flip Back";
            }
            playMedalChime("flip");
        };

        const triggerSpinAndShine = () => {
            if (!stageEl || !tiltCardEl) return;
            if (isFlipped) toggleFlip();
            stageEl.classList.remove("upgrading");
            void stageEl.offsetWidth;
            stageEl.classList.add("upgrading");
            playMedalChime("unlock");
            setTimeout(() => stageEl.classList.remove("upgrading"), 850);
        };

        if (flipBtn) flipBtn.onclick = toggleFlip;
        if (shineBtn) shineBtn.onclick = () => { triggerSpinAndShine(); fireConfettiBurst(medalTier); };
        if (quickCertBtn) quickCertBtn.onclick = downloadQuickEventCertificate;

        if (stageEl && tiltCardEl) {
            stageEl.onmousemove = (ev) => {
                if (isFlipped || stageEl.classList.contains("upgrading")) return;
                tiltCardEl.classList.add("tilting");
                const rect = stageEl.getBoundingClientRect();
                const dx = (ev.clientX - rect.left) / rect.width - 0.5;
                const dy = (ev.clientY - rect.top) / rect.height - 0.5;
                tiltCardEl.style.transform = `rotateY(${dx * 30}deg) rotateX(${-dy * 30}deg) scale(1.06)`;
            };
            stageEl.onmouseleave = () => {
                tiltCardEl.classList.remove("tilting");
                if (!isFlipped) tiltCardEl.style.transform = "";
            };
            stageEl.onclick = toggleFlip;
        }

        const executeClaimBadge = async (btnElement) => {
            if (isFlipped) toggleFlip();
            if (stageEl) {
                stageEl.classList.remove("upgrading");
                void stageEl.offsetWidth;
                stageEl.classList.add("upgrading");
            }
            playMedalChime("upgrade");
            fireConfettiBurst(medalTier);

            let badges = [];
            try { badges = JSON.parse(localStorage.getItem("myEarnedBadges") || "[]"); } catch (e) { badges = []; }
            const existingIdx = badges.findIndex(b => b.quizId === currentQuiz.id);
            if (existingIdx === -1) badges.unshift(badgeClaimData);
            else badges[existingIdx] = { ...badges[existingIdx], ...badgeClaimData };
            localStorage.setItem("myEarnedBadges", JSON.stringify(badges));

            if (currentUser) {
                try {
                    const userRef = doc(db, "users", currentUser.uid);
                    const uSnap = await getDoc(userRef);
                    const existing = (uSnap.exists() && Array.isArray(uSnap.data().badges)) ? [...uSnap.data().badges] : [];
                    const dedupMap = new Map();
                    existing.forEach(b => {
                        const k = b.quizId ? `quiz_${b.quizId}` : (b.id || b.name);
                        if (!dedupMap.has(k)) dedupMap.set(k, b);
                    });
                    const claimKey = `quiz_${currentQuiz.id}`;
                    const prev = dedupMap.get(claimKey) || {};
                    dedupMap.set(claimKey, { ...prev, ...badgeClaimData, earnedAt: prev.earnedAt || badgeClaimData.earnedAt });
                    await setDoc(userRef, { badges: Array.from(dedupMap.values()) }, { merge: true });
                } catch (err) {
                    console.warn("Could not sync badge to Firestore user profile", err);
                }
            }

            setTimeout(() => {
                if (stageEl) {
                    stageEl.classList.remove("upgrading");
                    stageEl.classList.add("claimed-upgraded");
                }
                if (btnElement) {
                    btnElement.classList.add("claimed");
                    btnElement.innerHTML = "<span>✓ Claimed &amp; Upgraded!</span>";
                }
                const popupClaimBtn = document.getElementById("btnPopupClaimBadge");
                if (popupClaimBtn) {
                    popupClaimBtn.classList.add("claimed");
                    popupClaimBtn.innerHTML = "<span>✓ Claimed &amp; Upgraded!</span>";
                }
                const inlineClaimBtn = document.getElementById("btnClaimQuizBadge");
                if (inlineClaimBtn) {
                    inlineClaimBtn.classList.add("claimed");
                    inlineClaimBtn.innerHTML = "<span>✓ Claimed &amp; Upgraded!</span>";
                }
                if (afterPopEl) afterPopEl.classList.remove("hidden");
                const congratsEl = document.getElementById("popupCongratsTitle");
                const congratsSubEl = document.getElementById("popupCongratsSub");
                if (congratsEl) congratsEl.textContent = "Medal Claimed & Upgraded!";
                if (congratsSubEl) congratsSubEl.textContent = "🎉 Upgraded to Verified Credential · Flip medal to view details!";
            }, 720);
        };

        const claimBtn = document.getElementById("btnClaimQuizBadge");
        if (claimBtn) {
            claimBtn.addEventListener("click", () => executeClaimBadge(claimBtn));
        }

        const badgePopupModal = document.getElementById("badgeClaimModalOverlay");
        const popupBadgeImg = document.getElementById("popupBadgeImg");
        const popupBadgeName = document.getElementById("popupBadgeName");
        const popupBadgeMeta = document.getElementById("popupBadgeMeta");
        const popupTierBanner = document.getElementById("popupTierBanner");
        const btnChangeBadge = document.getElementById("btnChangePopupBadge");
        if (btnChangeBadge) {
            btnChangeBadge.onclick = () => window.promptUploadBadgeForQuiz(currentQuiz.id);
        }
        const btnPopupClaim = document.getElementById("btnPopupClaimBadge");
        const btnCloseBadgeModal = document.getElementById("btnCloseBadgeModal");

        const openInteractiveModal = () => {
            if (!badgePopupModal) return;
            isFlipped = false;
            if (tiltCardEl) { tiltCardEl.classList.remove("flipped", "tilting"); tiltCardEl.style.transform = ""; }
            if (flipBtn) { flipBtn.classList.remove("active"); flipBtn.innerHTML = "🔄 Flip Back"; }
            if (celebrationCard) {
                celebrationCard.classList.remove("tier-gold", "tier-silver", "tier-bronze", "tier-finisher");
                celebrationCard.classList.add(`tier-${medalTier}`);
            }
            if (popupTierBanner) popupTierBanner.textContent = tierBannerText;
            if (popupBadgeImg) popupBadgeImg.src = badgeImg;
            if (popupBadgeName) popupBadgeName.textContent = badgeName;
            if (popupBadgeMeta) popupBadgeMeta.textContent = `Rank #${userRank} of ${participants.length} · Score: ${userScore}/${totalQuestions} (${percentage}%)`;

            const backHolder = document.getElementById("popupBackHolder");
            const backScore = document.getElementById("popupBackScore");
            const backRank = document.getElementById("popupBackRank");
            if (backHolder) backHolder.textContent = joinName || "Student";
            if (backScore) backScore.textContent = `${userScore}/${totalQuestions} (${percentage}%)`;
            if (backRank) backRank.textContent = `Rank #${userRank} · ${new Date().getFullYear()}`;

            const claimedNow = (JSON.parse(localStorage.getItem("myEarnedBadges") || "[]")).some(b => b.quizId === currentQuiz.id);
            if (stageEl) stageEl.classList.toggle("claimed-upgraded", claimedNow);
            if (afterPopEl) afterPopEl.classList.toggle("hidden", !claimedNow);
            const congratsEl = document.getElementById("popupCongratsTitle");
            const congratsSubEl = document.getElementById("popupCongratsSub");
            if (congratsEl) congratsEl.textContent = claimedNow ? "Medal Claimed & Upgraded!" : "Medal Unlocked!";
            if (congratsSubEl) congratsSubEl.textContent = claimedNow ? "🎉 Upgraded to Verified Credential · Flip medal to view details!" : "Hover to tilt in 3D · Tap medal or click Flip to inspect back!";
            if (btnPopupClaim) {
                btnPopupClaim.classList.toggle("claimed", claimedNow);
                btnPopupClaim.innerHTML = claimedNow ? "<span>✓ Claimed &amp; Upgraded!</span>" : "<span>Claim &amp; Upgrade Badge ✦</span>";
                btnPopupClaim.onclick = () => executeClaimBadge(btnPopupClaim);
            }
            if (btnCloseBadgeModal) btnCloseBadgeModal.onclick = () => badgePopupModal.classList.remove("active");
            badgePopupModal.classList.add("active");
            playMedalChime("unlock");
        };

        const rbTrigger = document.getElementById("rbInteractiveTrigger");
        if (rbTrigger) rbTrigger.onclick = openInteractiveModal;

        if (!isAlreadyClaimed) {
            setTimeout(openInteractiveModal, 850);
        }
    }
    // --- Score Count Animation ---
    function animateScoreCount(elementId, target, duration) {
        const el = document.getElementById(elementId);
        if (!el) return;
        const start = performance.now();
        
        function update(now) {
            const elapsed = now - start;
            const progress = Math.min(elapsed / duration, 1);
            // Ease out cubic
            const eased = 1 - Math.pow(1 - progress, 3);
            el.textContent = Math.round(eased * target);
            if (progress < 1) requestAnimationFrame(update);
        }
        requestAnimationFrame(update);
    }

    document.getElementById('btnFinishQuiz').addEventListener('click', () => {
        closeAllModals();
        formJoinQuiz.reset();
    });

    // --- Badge Upload Logic ---
    const inputBadgeImage = document.getElementById('inputBadgeImage');
    const badgeUploadBox = document.getElementById('badgeUploadBox');
    const badgeUploadContent = document.getElementById('badgeUploadContent');

    if (inputBadgeImage && badgeUploadBox) {
        inputBadgeImage.addEventListener('change', async function(e) {
            const file = e.target.files[0];
            if (file) {
                try {
                    const compressed = await compressBadgeFile(file);
                    currentOrganizeBadgeBase64 = compressed;
                    badgeUploadContent.innerHTML = `
                        <img src="${compressed}" class="badge-preview-img" alt="Badge Preview">
                        <div style="font-size:0.75rem; color:#10B981; font-weight:700; margin-top:4px;">✓ Custom Badge Attached</div>
                    `;
                    badgeUploadBox.classList.add('has-image');
                } catch(err) {
                    console.error("Badge upload error", err);
                }
            } else {
                currentOrganizeBadgeBase64 = null;
                badgeUploadContent.innerHTML = `
                    <span class="upload-icon">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                    </span>
                    <span class="upload-text">Upload Custom Badge</span>
                    <span class="upload-subtext">Click to browse (JPG, PNG)</span>
                `;
                badgeUploadBox.classList.remove('has-image');
            }
        });
    }

    // Dynamic uploader for changing/updating real badge for any existing quiz
    const dynamicUploader = document.getElementById('dynamicBadgeUploaderInput');
    if (dynamicUploader) {
        dynamicUploader.addEventListener('change', async function(e) {
            const file = e.target.files[0];
            if (!file) return;

            try {
                const compressed = await compressBadgeFile(file);
                const quizId = targetQuizForBadgeUpload || currentQuiz?.id;

                if (quizId) {
                    // Update in Firestore
                    try {
                        const qRef = doc(db, 'quizzes', quizId);
                        await updateDoc(qRef, { badgeImage: compressed });
                        console.log("Updated quiz badgeImage in Firestore!");
                    } catch(errDb) {
                        console.warn("Could not update Firestore quiz doc:", errDb);
                    }

                    // Update in local memory
                    const qObj = allQuizzes.find(q => q.id === quizId);
                    if (qObj) qObj.badgeImage = compressed;
                    if (currentQuiz && currentQuiz.id === quizId) {
                        currentQuiz.badgeImage = compressed;
                    }

                    // Update Popup Image
                    const popupImg = document.getElementById('popupBadgeImg');
                    if (popupImg) popupImg.src = compressed;

                    // Update Result Card Image
                    const rbImg = document.querySelector('.rb-badge-img');
                    if (rbImg) rbImg.src = compressed;

                    // Update localStorage earnedBadges if claimed
                    let badges = [];
                    try { badges = JSON.parse(localStorage.getItem('myEarnedBadges') || '[]'); } catch(e) {}
                    const existingBadge = badges.find(b => b.quizId === quizId);
                    if (existingBadge) {
                        existingBadge.image = compressed;
                        localStorage.setItem('myEarnedBadges', JSON.stringify(badges));
                    }

                    // Update Firestore user badges
                    if (currentUser) {
                        try {
                            const uRef = doc(db, 'users', currentUser.uid);
                            const uSnap = await getDoc(uRef);
                            if (uSnap.exists()) {
                                let uBadges = uSnap.data().badges || [];
                                uBadges = uBadges.map(b => b.quizId === quizId ? { ...b, image: compressed } : b);
                                await updateDoc(uRef, { badges: uBadges });
                            }
                        } catch(e) {}
                    }

                    renderQuizzes(allQuizzes);
                    alert("✓ Real badge image successfully updated for this quiz!");
                }
            } catch(err) {
                console.error("Error processing dynamic badge upload:", err);
            }
        });
    }

});
