import { db, auth } from './firebase-config.js';
import { collection, query, getDocs } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

document.addEventListener('DOMContentLoaded', () => {
    const podiumContainer = document.getElementById('podiumContainer');
    const leaderboardList = document.getElementById('leaderboardList');
    const myRankBanner = document.getElementById('lbMyRankBanner');
    const tabs = document.querySelectorAll('.lb-tab');

    let rawUsers = [];
    let currentUid = null;
    let currentSort = 'points';

    // Tab interactions — live sorting backed by real Firestore scholar data
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            currentSort = tab.getAttribute('data-sort') || 'points';
            if (rawUsers.length > 0) {
                renderSortedView();
            }
        });
    });

    // Wait for auth state before fetching leaderboard
    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            podiumContainer.innerHTML = '';
            if (myRankBanner) myRankBanner.classList.add('hidden');
            leaderboardList.innerHTML = `
                <div style="text-align: center; padding: 36px 20px; color: #594333;">
                    <div style="margin-bottom: 12px; display:flex; justify-content:center;" aria-hidden="true">
                        <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
                            <rect x="14" y="28" width="36" height="24" rx="8" fill="#F3F1FF" stroke="#5546D8" stroke-width="2.2"/>
                            <path d="M22 28V20C22 14.477 26.477 10 32 10C37.523 10 42 14.477 42 20V28" stroke="#5546D8" stroke-width="2.2" stroke-linecap="round"/>
                            <circle cx="32" cy="40" r="4" fill="#F5C542"/>
                        </svg>
                    </div>
                    <p style="font-weight: 800; color: #191715; margin-bottom: 6px;">Sign in to view live campus scholar rankings</p>
                    <a href="index.html" style="color: #5546D8; font-weight: 800; text-decoration: none;">Go to Campus Dashboard →</a>
                </div>
            `;
            return;
        }

        localStorage.setItem("rise_is_logged_in", "1");
        currentUid = user.uid;
        await loadLeaderboardData();
    });

    async function loadLeaderboardData() {
        leaderboardList.innerHTML = `<div style="text-align: center; padding: 24px; color: #594333;">Loading leaderboard...</div>`;
        try {
            const q = query(collection(db, "users"));
            const querySnapshot = await Promise.race([
                getDocs(q),
                new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000))
            ]);

            const loaded = [];
            querySnapshot.forEach((docSnap) => {
                const data = docSnap.data();
                const profile = data.profile || {};
                const name = (profile.studentName || '').trim();
                const points = Number(data.quizPoints || 0);
                const played = Number(data.quizzesPlayed || 0);
                const branch = (profile.branch || data.branch || '').trim();
                const semester = (profile.semester || data.semester || '').toString().trim();
                const photo = (profile.photoURL || data.photoURL || '').trim();
                const avg = played > 0 ? Math.round(points / played) : 0;

                if (name !== '') {
                    loaded.push({
                        id: docSnap.id,
                        name,
                        points,
                        played,
                        avg,
                        branch,
                        semester,
                        photo
                    });
                }
            });

            rawUsers = loaded;
            renderSortedView();
        } catch (error) {
            console.error("Error fetching leaderboard: ", error);
            podiumContainer.innerHTML = '';
            leaderboardList.innerHTML = `
                <div style="text-align:center; padding: 28px 18px; color: #B42318;">
                    <p style="margin:0 0 12px; font-weight:700;">Unable to load campus rankings right now.</p>
                    <button type="button" id="btnRetryLeaderboard" style="padding:9px 20px; border-radius:999px; border:none; background:#5546D8; color:#FFFFFF; font-weight:800; cursor:pointer;">Retry</button>
                </div>
            `;
            document.getElementById('btnRetryLeaderboard')?.addEventListener('click', loadLeaderboardData);
        }
    }

    function renderSortedView() {
        const sorted = [...rawUsers].sort((a, b) => {
            if (currentSort === 'played') {
                return (b.played - a.played) || (b.points - a.points);
            }
            if (currentSort === 'avg') {
                return (b.avg - a.avg) || (b.points - a.points);
            }
            return (b.points - a.points) || (b.played - a.played);
        });

        const topList = sorted.slice(0, 50);
        renderCurrentUserBanner(sorted, currentUid);
        renderLeaderboard(topList, currentUid);
    }

    function renderCurrentUserBanner(sortedUsers, uid) {
        if (!myRankBanner || !uid) return;
        const idx = sortedUsers.findIndex(u => u.id === uid);
        if (idx === -1) {
            myRankBanner.classList.add('hidden');
            return;
        }
        const me = sortedUsers[idx];
        const rank = idx + 1;
        myRankBanner.classList.remove('hidden');
        myRankBanner.innerHTML = `
            <div class="lb-standing-left">
                <div class="lb-standing-rank">#${rank}</div>
                <div>
                    <div class="lb-standing-title">${escapeHtml(me.name)} · Your Current Standing</div>
                    <div class="lb-standing-sub">${me.branch ? escapeHtml(me.branch) : 'IMCA Scholar'}${me.semester ? ` · Sem ${escapeHtml(me.semester)}` : ''}</div>
                </div>
            </div>
            <div class="lb-standing-stats">
                <div class="lb-st-chip">
                    <strong>${me.played}</strong>
                    <span>Quizzes</span>
                </div>
                <div class="lb-st-chip">
                    <strong>${me.points} pts</strong>
                    <span>Total Score</span>
                </div>
            </div>
        `;
    }

    function getAvatarColor(rank) {
        const colors = [
            'linear-gradient(135deg, #F5C542, #D99B16)',
            'linear-gradient(135deg, #5546D8, #3B2FA8)',
            'linear-gradient(135deg, #F28B78, #D9654F)',
            'linear-gradient(135deg, #5546D8, #7A6FF0)',
            'linear-gradient(135deg, #F28B78, #E29B5A)',
            'linear-gradient(135deg, #271F6E, #5546D8)',
            'linear-gradient(135deg, #594333, #8A6A52)'
        ];
        return colors[(rank - 1) % colors.length];
    }

    function getPodiumMedalSvg(rank) {
        if (rank === 1) {
            return `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5Zm0 2h14v2H5v-2Z"/></svg><span>1st · Champion</span>`;
        }
        if (rank === 2) {
            return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="14" r="6"/><path d="M8.5 8.5 6 3h12l-2.5 5.5"/></svg><span>2nd Place</span>`;
        }
        return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="14" r="6"/><path d="M8.5 8.5 6 3h12l-2.5 5.5"/></svg><span>3rd Place</span>`;
    }

    function escapeHtml(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function renderAvatarContent(user) {
        const initials = escapeHtml(user.name.split(/\s+/).map(w => w[0]).join('').substring(0, 2).toUpperCase() || 'RS');
        if (user.photo) {
            return `<img src="${escapeHtml(user.photo)}" alt="${escapeHtml(user.name)}" onerror="this.replaceWith(document.createTextNode('${initials}'))">`;
        }
        return initials;
    }

    function formatMetric(u) {
        if (currentSort === 'avg') return `${u.avg} avg`;
        return `${u.points} pts`;
    }

    function renderLeaderboard(users, uid = null) {
        podiumContainer.innerHTML = '';
        leaderboardList.innerHTML = '';

        if (users.length === 0) {
            podiumContainer.innerHTML = `
                <div class="lb-empty-box">
                    <div style="margin-bottom: 14px; display:flex; justify-content:center;" aria-hidden="true">
                        <svg width="78" height="72" viewBox="0 0 84 76" fill="none">
                            <path d="M24 16H60V34C60 43.941 51.941 52 42 52C32.059 52 24 43.941 24 34V16Z" fill="#F3F1FF" stroke="#5546D8" stroke-width="2.2"/>
                            <path d="M24 22H14C14 30 18 35 24 35M60 22H70C70 30 66 35 60 35" stroke="#F28B78" stroke-width="2.2" stroke-linecap="round"/>
                            <path d="M42 52V62M30 62H54" stroke="#5546D8" stroke-width="2.4" stroke-linecap="round"/>
                            <circle cx="42" cy="31" r="6" fill="#F5C542"/>
                        </svg>
                    </div>
                    <h3 style="color: #191715; font-family: var(--font-display); margin-bottom: 6px;">No Scholar Scores Yet</h3>
                    <p style="color: #594333; font-size: 0.92rem; margin-bottom: 14px;">Participate in a campus quiz to appear on the official rankings.</p>
                    <a href="events.html" class="ec-action-btn" style="display:inline-block; padding:10px 20px; border-radius:999px; background:#5546D8; color:#FFFFFF; font-weight:800; text-decoration:none;">Explore Quizzes →</a>
                </div>
            `;
            return;
        }

        // Top 3 Podium
        const podiumOrder = [
            { rank: 2, user: users[1] },
            { rank: 1, user: users[0] },
            { rank: 3, user: users[2] }
        ];

        podiumOrder.forEach(item => {
            if (!item.user) return;
            const u = item.user;
            const isMe = uid && u.id === uid;
            const metaParts = [u.branch, u.semester ? `Sem ${u.semester}` : ''].filter(Boolean).join(' · ');

            const html = `
                <div class="podium-item rank-${item.rank}">
                    <div class="podium-medal-ribbon">${getPodiumMedalSvg(item.rank)}</div>
                    <div class="podium-avatar-wrapper">
                        <div class="podium-avatar">${renderAvatarContent(u)}</div>
                        <div class="diamond-badge"><span>${item.rank}</span></div>
                    </div>
                    <div class="podium-name">${escapeHtml(u.name)}</div>
                    ${metaParts ? `<div class="podium-meta">${escapeHtml(metaParts)}</div>` : ''}
                    <div class="podium-points">${formatMetric(u)}</div>
                    <div class="podium-played">${u.played} quiz${u.played !== 1 ? 'zes' : ''} completed</div>
                    ${isMe ? '<span class="podium-you-tag">You</span>' : ''}
                </div>
            `;
            podiumContainer.insertAdjacentHTML('beforeend', html);
        });

        // List (rank 4+)
        if (users.length <= 3) {
            leaderboardList.innerHTML = `<div style="text-align:center; padding: 22px; color: #594333; font-size: 0.88rem;">All ranked scholars are showcased on the podium above.</div>`;
        } else {
            for (let i = 3; i < users.length; i++) {
                const u = users[i];
                const rank = i + 1;
                const bg = getAvatarColor(rank);
                const isMe = uid && u.id === uid;
                const subParts = [u.branch, u.semester ? `Sem ${u.semester}` : '', `${u.avg} avg/quiz`].filter(Boolean).join(' · ');

                const html = `
                    <div class="list-item ${isMe ? 'is-current-user' : ''}" style="animation-delay: ${(i - 3) * 0.04}s">
                        <div class="col-rank"><span class="rank-num-pill">#${rank}</span></div>
                        <div class="col-scholar">
                            <div class="list-avatar" style="background: ${bg}">${renderAvatarContent(u)}</div>
                            <div class="scholar-details">
                                <div class="scholar-name-row">
                                    <span class="scholar-name">${escapeHtml(u.name)}</span>
                                    ${isMe ? '<span class="scholar-you-pill">You</span>' : ''}
                                </div>
                                <span class="scholar-quizzes">${escapeHtml(subParts)}</span>
                            </div>
                        </div>
                        <div class="col-quizzes">${u.played}</div>
                        <div class="col-points">${formatMetric(u)}</div>
                    </div>
                `;
                leaderboardList.insertAdjacentHTML('beforeend', html);
            }
        }

        animatePodiumPoints();
    }

    function animatePodiumPoints() {
        const podiumPts = document.querySelectorAll('.podium-points');
        podiumPts.forEach(el => {
            const text = el.textContent;
            const match = text.match(/(\d+)\s*(pts|avg)/);
            if (!match) return;
            const target = parseInt(match[1], 10);
            const unit = match[2];
            el.textContent = `0 ${unit}`;

            const start = performance.now();
            const duration = 900;

            function update(now) {
                const elapsed = now - start;
                const progress = Math.min(elapsed / duration, 1);
                const eased = 1 - Math.pow(1 - progress, 3);
                const current = Math.round(eased * target);
                el.textContent = `${current} ${unit}`;
                if (progress < 1) requestAnimationFrame(update);
            }

            setTimeout(() => requestAnimationFrame(update), 240);
        });
    }
});
