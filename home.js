import { auth, db } from './firebase-config.js';
import {
    collection,
    addDoc,
    getDoc,
    getDocs,
    onSnapshot,
    query,
    orderBy,
    limit,
    serverTimestamp,
    doc,
    updateDoc,
    deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// --- State ---
let currentMainTab = 'feed'; // 'feed' | 'chat'
let studentSemester = localStorage.getItem('studentSemester') || '1';
let studentBranch = localStorage.getItem('studentBranch') || 'IMCA';
let studentName = 'Student';
let semesterChatMessages = [];
let chatAttachedImageBase64 = null;
let chatUnsubscribe = null;
let currentUser = null;
let activeTab = 'all';
let selectedCategory = 'General';
let attachedImageBase64 = null;
let customPosts = [];
let firestorePosts = [];
let isPublishingPost = false;
let isSendingChat = false;
const pendingComments = new Set();
const expandedComments = new Set();

// --- Default Starter Posts ---
const defaultDummyPosts = [
    {
        id: 'p1',
        author: 'Riya Kapoor',
        authorId: 'default_1',
        avatarColor: 'linear-gradient(135deg, #FF6B6B, #FF8E53)',
        initials: 'RK',
        time: '2 hours ago',
        category: 'Notes',
        content: 'Just finished my Data Structures notes! Binary trees finally make sense. Let me know if anyone wants a copy!',
        likes: 24,
        likedBy: [],
        comments: [
            { id: 'c1', author: 'Aarav', text: 'Please send the link!' }
        ],
        isLiked: false,
        createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString()
    },
    {
        id: 'p2',
        author: 'Dev Patel',
        authorId: 'default_2',
        avatarColor: 'linear-gradient(135deg, #4facfe, #00f2fe)',
        initials: 'DP',
        time: '5 hours ago',
        category: 'Question',
        content: 'Does anyone have the syllabus for DBMS Unit 4? The official portal is down again.',
        likes: 12,
        likedBy: [],
        comments: [],
        isLiked: false,
        createdAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString()
    },
    {
        id: 'p3',
        author: 'Aarav Sharma',
        authorId: 'default_3',
        avatarColor: 'linear-gradient(135deg, #43e97b, #38f9d7)',
        initials: 'AS',
        time: '1 day ago',
        category: 'General',
        content: 'Hackathon this weekend! Who is joining? We need one more frontend dev.',
        likes: 45,
        likedBy: [],
        comments: [],
        isLiked: false,
        createdAt: new Date(Date.now() - 24 * 3600 * 1000).toISOString()
    }
];

const userBadges = [
    { name: 'Quiz Master', img: 'badge1.jpg', hint: 'Score 90%+ in 5 quizzes', locked: false },
    { name: '7-Day Streak', img: 'badge2.jpg', hint: 'Study for 7 consecutive days', locked: false },
    { name: 'First Note', img: 'badge3.jpg', hint: 'Upload your first study note', locked: false },
    { name: 'Night Owl', img: 'badge3.jpg', hint: 'Study past midnight (Locked)', locked: true },
    { name: 'Social Butterfly', img: 'badge1.jpg', hint: 'Get 50 likes on a post (Locked)', locked: true }
];

// --- Helpers ---
function getRandomGradient() {
    const gradients = [
        'linear-gradient(135deg, #E8856A, #F5C842)',
        'linear-gradient(135deg, #1C3D35, #2D5A4A)',
        'linear-gradient(135deg, #4facfe, #00f2fe)',
        'linear-gradient(135deg, #43e97b, #38f9d7)',
        'linear-gradient(135deg, #fa709a, #fee140)',
        'linear-gradient(135deg, #667eea, #764ba2)'
    ];
    return gradients[Math.floor(Math.random() * gradients.length)];
}

function formatRelativeTime(dateString) {
    if (!dateString) return 'Just now';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'Recently';
    const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
    if (seconds < 60) return 'Just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function linkify(text) {
    if (!text) return '';
    const urlPattern = /(https?:\/\/[^\s<>"']+)/g;
    return String(text).split(urlPattern).map((part, idx) => {
        if (idx % 2 === 1) {
            const safeHref = escapeHomeText(part);
            return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${safeHref}</a>`;
        }
        return escapeHomeText(part);
    }).join('');
}

function sanitizeSafeMediaUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    if (/^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,|[a-z0-9._/-]+\.(png|jpe?g|webp|gif|svg)$)/i.test(raw)) {
        return raw;
    }
    return '';
}

function showToast(message) {
    const toast = document.getElementById('minimalToast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(toast._timeout);
    toast._timeout = setTimeout(() => {
        toast.classList.add('hidden');
    }, 2800);
}

// Compress image via Canvas to max 1000px, returning high-quality WebP/JPEG data URL
function compressImage(file, maxWidth = 1000, quality = 0.82) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                let width = img.width;
                let height = img.height;
                if (width > maxWidth) {
                    height = Math.round((height * maxWidth) / width);
                    width = maxWidth;
                }
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                // Export WebP if supported, fallback to JPEG
                const dataUrl = canvas.toDataURL('image/jpeg', quality);
                resolve(dataUrl);
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// --- Posts Loading & Merging ---
function loadLocalPosts() {
    try {
        customPosts = JSON.parse(localStorage.getItem('customFeedPosts') || '[]');
    } catch (e) {
        customPosts = [];
    }
}

function saveLocalPosts() {
    try {
        localStorage.setItem('customFeedPosts', JSON.stringify(customPosts));
    } catch (e) {
        console.warn("Could not save to localStorage", e);
    }
}

function getAllPosts() {
    // Merge Firestore posts with local custom posts (deduped by ID) + dummy posts
    const postMap = new Map();

    // 1. First add firestore posts
    firestorePosts.forEach(p => postMap.set(p.id, p));

    // 2. Add local custom posts
    customPosts.forEach(p => {
        if (!postMap.has(p.id)) {
            postMap.set(p.id, p);
        }
    });

    // 3. Add default posts
    defaultDummyPosts.forEach(p => {
        if (!postMap.has(p.id)) {
            postMap.set(p.id, p);
        }
    });

    let list = Array.from(postMap.values());

    // Compute isLiked status for currentUser
    list = list.map(p => {
        const likedBy = Array.isArray(p.likedBy) ? p.likedBy : [];
        const isLiked = currentUser ? likedBy.includes(currentUser.uid) : !!p.isLiked;
        return {
            ...p,
            isLiked,
            time: p.createdAt ? formatRelativeTime(p.createdAt) : (p.time || 'Recently')
        };
    });

    // Sort or filter according to activeTab
    if (activeTab === 'popular') {
        list.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    } else if (activeTab === 'Notes') {
        list = list.filter(p => (p.category || '').toLowerCase() === 'notes');
        list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    } else if (activeTab === 'Question') {
        list = list.filter(p => (p.category || '').toLowerCase() === 'question');
        list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    } else {
        // Latest
        list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }

    return list;
}

// --- Render Posts ---
function renderPosts() {
    const container = document.getElementById('postsContainer');
    if (!container) return;

    const posts = getAllPosts();

    if (posts.length === 0) {
        container.innerHTML = `
            <div class="feed-empty-state">
                <div class="feed-empty-illus" aria-hidden="true">
                    <svg width="72" height="58" viewBox="0 0 80 64" fill="none">
                        <rect x="8" y="8" width="46" height="32" rx="10" fill="#F3F1FF" stroke="#5546D8" stroke-width="2"/>
                        <rect x="26" y="24" width="46" height="32" rx="10" fill="#FFE1D9" stroke="#F28B78" stroke-width="2"/>
                        <circle cx="49" cy="40" r="4" fill="#F5C542"/>
                    </svg>
                </div>
                <div style="font-weight: 800; color: #191715; margin-bottom: 4px;">No posts in this view yet</div>
                <div style="font-size: 0.88rem; color: #594333;">Be the first to share class notes or ask a question with your peers!</div>
            </div>
        `;
        renderCommunityActivityPreview([]);
        return;
    }

    container.innerHTML = posts.map(post => {
        const isAuthor = currentUser && (post.authorId === currentUser.uid);
        const hasComments = Array.isArray(post.comments) && post.comments.length > 0;
        const commentsCount = Array.isArray(post.comments) ? post.comments.length : 0;
        const isExpanded = expandedComments.has(post.id);

        const rawInitials = post.initials || (post.author ? post.author.split(/\s+/).map(w => w[0]).join('').substring(0, 2).toUpperCase() : 'S');
        const fallbackInitials = escapeHomeText(rawInitials);
        const safePostId = escapeHomeText(post.id);
        const safeAvatarPhoto = sanitizeSafeMediaUrl(post.authorPhoto);
        const safeAvatarColor = escapeHomeText(post.avatarColor || 'var(--coral)');
        const avatarContent = safeAvatarPhoto
            ? `<img src="${escapeHomeText(safeAvatarPhoto)}" alt="${escapeHomeText(post.author || 'Student')}" onerror="this.remove()">`
            : `<span>${fallbackInitials}</span>`;

        const safePostImage = sanitizeSafeMediaUrl(post.image);
        const imageBlock = safePostImage ? `
            <div class="post-image-container" data-open-post-img="${safePostId}" title="Click to view full image">
                <img src="${escapeHomeText(safePostImage)}" alt="Post attachment by ${escapeHomeText(post.author || 'Student')}" loading="lazy">
            </div>
        ` : '';

        const commentsBlock = isExpanded ? `
            <div class="post-comments-drawer" id="comments-drawer-${safePostId}">
                <div class="comments-list">
                    ${commentsCount > 0 ? post.comments.map(c => `
                        <div class="comment-bubble">
                            <span class="comment-author">${escapeHomeText(c.author || 'Peer')}:</span>
                            <span class="comment-text">${escapeHomeText(c.text || '')}</span>
                        </div>
                    `).join('') : '<div style="font-size:0.8rem; color:#9CA3AF; padding: 4px 0;">No comments yet. Start the conversation!</div>'}
                </div>
                <div class="comment-input-row">
                    <input type="text" class="comment-input-field" id="comment-input-${safePostId}" maxlength="600" placeholder="Write a comment..." data-comment-input="${safePostId}">
                    <button type="button" class="comment-submit-btn" data-comment-submit="${safePostId}" title="Send comment" aria-label="Send comment">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </button>
                </div>
            </div>
        ` : '';

        return `
            <div class="post-card" id="post-${safePostId}">
                <div class="post-header">
                    <div class="post-author-wrapper">
                        <div class="post-avatar" style="background: ${safeAvatarColor}">
                            ${avatarContent}
                        </div>
                        <div class="post-meta">
                            <div class="post-author-row">
                                <span class="post-author">${escapeHomeText(post.author || 'Student')}</span>
                                ${post.category ? `<span class="post-category-tag">#${escapeHomeText(post.category)}</span>` : ''}
                            </div>
                            <span class="post-time">${escapeHomeText(post.time || 'Recently')}</span>
                        </div>
                    </div>
                    <div class="post-header-actions">
                        ${isAuthor ? `
                            <button type="button" class="post-delete-btn" onclick="deletePost('${safePostId}')" title="Delete post" aria-label="Delete post">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                            </button>
                        ` : ''}
                    </div>
                </div>

                <div class="post-content">
                    ${linkify(post.content || '')}
                </div>

                ${imageBlock}

                <div class="post-actions">
                    <button class="post-action-btn ${post.isLiked ? 'liked' : ''}" onclick="toggleLike('${post.id}')" id="like-btn-${post.id}">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="${post.isLiked ? '#F28B78' : 'none'}" stroke="currentColor" stroke-width="2">
                            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                        </svg>
                        <span>${post.isLiked ? 'Liked' : 'Like'} · ${post.likes || 0}</span>
                    </button>

                    <button class="post-action-btn" onclick="toggleComments('${post.id}')">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
                        </svg>
                        <span>Comment · ${commentsCount}</span>
                    </button>

                    <button class="post-action-btn" onclick="sharePost('${post.id}')">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="18" cy="5" r="3"></circle>
                            <circle cx="6" cy="12" r="3"></circle>
                            <circle cx="18" cy="19" r="3"></circle>
                            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                            <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                        </svg>
                        <span>Share</span>
                    </button>
                </div>

                ${commentsBlock}
            </div>
        `;
    }).join('');

    renderCommunityActivityPreview(posts);
}

function escapeHomeText(str) {
    return String(str || '').replace(/[&<>"']/g, m => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
}

function renderCommunityActivityPreview(posts) {
    const previewList = document.getElementById('homeCommunityPreviewList');
    if (!previewList) return;

    const items = Array.isArray(posts) ? posts.slice(0, 3) : [];
    if (!items.length) {
        previewList.innerHTML = '<div class="pw-preview-empty">No recent posts yet. Open Community Feed to share notes or ask a question.</div>';
        return;
    }

    previewList.innerHTML = items.map(post => {
        const rawAuthor = post.author || 'Student';
        const initials = escapeHomeText(
            post.initials || rawAuthor.split(/\s+/).map(w => w[0]).join('').substring(0, 2).toUpperCase() || 'S'
        );
        const author = escapeHomeText(rawAuthor);
        const cat = escapeHomeText(post.category || 'General');
        const time = escapeHomeText(post.time || 'Recently');
        const snippetSource = post.content || (post.image ? 'Shared an image' : 'Shared a campus update');
        const snippet = escapeHomeText(snippetSource.replace(/\s+/g, ' ').trim());
        const likes = Number(post.likes || 0);
        const comments = Array.isArray(post.comments) ? post.comments.length : 0;
        const avatarHtml = post.authorPhoto
            ? `<img src="${escapeHomeText(post.authorPhoto)}" alt="" onerror="this.remove()">`
            : initials;
        const bg = escapeHomeText(post.avatarColor || '#5546D8');

        return `
            <a href="index.html#create-post" class="pw-comm-preview-item">
                <div class="pw-prev-av" style="background:${bg}">${avatarHtml}</div>
                <div class="pw-prev-body">
                    <div class="pw-prev-top">
                        <strong>${author}</strong>
                        <span class="pw-prev-tag">#${cat}</span>
                    </div>
                    <p class="pw-prev-text">${snippet}</p>
                    <div class="pw-prev-meta">${time} &middot; &#9829; ${likes} &middot; ${comments} replies</div>
                </div>
            </a>
        `;
    }).join('');
}

// --- Create Post ---
async function handlePublishPost() {
    if (isPublishingPost) return;
    const input = document.getElementById('postContentInput');
    const submitBtn = document.getElementById('submitPostBtn');
    if (!input || !submitBtn) return;

    const content = input.value.trim();
    if (!content && !attachedImageBase64) {
        showToast("Please enter some text or attach an image ✦");
        input.focus();
        return;
    }
    if (content.length > 2000) {
        showToast("Post is too long (maximum 2000 characters).");
        return;
    }

    isPublishingPost = true;
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span>Publishing...</span>';

    try {
        const authorName = currentUser?.displayName || 'Student';
        const authorInitials = authorName
            .split(' ')
            .map(n => n[0])
            .join('')
            .substring(0, 2)
            .toUpperCase() || 'ST';

        const newPost = {
            author: authorName,
            authorId: currentUser?.uid || 'guest_' + Date.now(),
            authorPhoto: currentUser?.photoURL || '',
            initials: authorInitials,
            avatarColor: getRandomGradient(),
            content: content,
            image: attachedImageBase64 || null,
            category: selectedCategory,
            likes: 0,
            likedBy: [],
            comments: [],
            createdAt: new Date().toISOString()
        };

        try {
            const postsRef = collection(db, "posts");
            const docRef = await addDoc(postsRef, {
                ...newPost,
                serverTimestamp: serverTimestamp()
            });
            newPost.id = docRef.id;
        } catch (err) {
            console.warn("Firestore post save fallback to local storage:", err);
            newPost.id = 'post_' + Date.now();
        }

        customPosts.unshift(newPost);
        saveLocalPosts();

        input.value = '';
        clearAttachedImage();
        const charCount = document.getElementById('postCharCount');
        if (charCount) charCount.textContent = '0/1000';

        renderPosts();
        showToast("Post shared with community! ✦");
    } finally {
        isPublishingPost = false;
        submitBtn.disabled = false;
        submitBtn.innerHTML = `
            <span>Publish</span>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="22" y1="2" x2="11" y2="13"></line>
                <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
            </svg>
        `;
    }
}

function clearAttachedImage() {
    attachedImageBase64 = null;
    const previewContainer = document.getElementById('imagePreviewContainer');
    const previewImg = document.getElementById('imagePreviewImg');
    const fileInput = document.getElementById('postImageFileInput');
    if (previewContainer) previewContainer.classList.add('hidden');
    if (previewImg) previewImg.src = '';
    if (fileInput) fileInput.value = '';
}

// --- Likes & Comments ---
window.toggleLike = async (postId) => {
    const posts = getAllPosts();
    const post = posts.find(p => p.id === postId);
    if (!post) return;

    const uid = currentUser?.uid || 'guest_user';
    const likedBy = Array.isArray(post.likedBy) ? post.likedBy : [];
    const hasLiked = likedBy.includes(uid) || post.isLiked;

    if (hasLiked) {
        post.likes = Math.max(0, (post.likes || 1) - 1);
        post.likedBy = likedBy.filter(id => id !== uid);
        post.isLiked = false;
    } else {
        post.likes = (post.likes || 0) + 1;
        post.likedBy = [...likedBy, uid];
        post.isLiked = true;
    }

    // Sync to local
    const localPost = customPosts.find(p => p.id === postId);
    if (localPost) {
        localPost.likes = post.likes;
        localPost.likedBy = post.likedBy;
        saveLocalPosts();
    }

    // Sync to Firestore if it's a Firestore post
    if (!postId.startsWith('p') && !postId.startsWith('post_')) {
        try {
            const postDocRef = doc(db, "posts", postId);
            await updateDoc(postDocRef, {
                likes: post.likes,
                likedBy: post.likedBy
            });
        } catch (e) {
            console.warn("Could not sync like to Firestore", e);
        }
    }

    renderPosts();
};

window.toggleComments = (postId) => {
    if (expandedComments.has(postId)) {
        expandedComments.delete(postId);
    } else {
        expandedComments.add(postId);
    }
    renderPosts();
    if (expandedComments.has(postId)) {
        setTimeout(() => {
            const input = document.getElementById(`comment-input-${postId}`);
            if (input) input.focus();
        }, 50);
    }
};

window.submitComment = async (postId) => {
    if (pendingComments.has(postId)) return;
    const input = document.getElementById(`comment-input-${postId}`);
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;
    if (text.length > 600) {
        showToast("Comment is too long (max 600 chars).");
        return;
    }

    const posts = getAllPosts();
    const post = posts.find(p => p.id === postId);
    if (!post) return;

    pendingComments.add(postId);
    try {
        const authorName = currentUser?.displayName || 'Peer';
        const newComment = {
            id: 'c_' + Date.now(),
            author: authorName,
            text: text,
            createdAt: new Date().toISOString()
        };

        if (!Array.isArray(post.comments)) post.comments = [];
        post.comments.push(newComment);

        const localPost = customPosts.find(p => p.id === postId);
        if (localPost) {
            if (!Array.isArray(localPost.comments)) localPost.comments = [];
            localPost.comments.push(newComment);
            saveLocalPosts();
        }

        if (!postId.startsWith('p') && !postId.startsWith('post_')) {
            try {
                const postDocRef = doc(db, "posts", postId);
                await updateDoc(postDocRef, { comments: post.comments });
            } catch (e) {
                console.warn("Could not sync comment to Firestore", e);
            }
        }

        input.value = '';
        renderPosts();
        showToast("Comment added! ✦");
    } finally {
        pendingComments.delete(postId);
    }
};

window.deletePost = async (postId) => {
    if (!confirm("Are you sure you want to delete this post?")) return;

    // Delete locally
    customPosts = customPosts.filter(p => p.id !== postId);
    saveLocalPosts();

    // Delete from Firestore
    if (!postId.startsWith('p') && !postId.startsWith('post_')) {
        try {
            await deleteDoc(doc(db, "posts", postId));
        } catch (e) {
            console.warn("Could not delete from Firestore", e);
        }
    }

    renderPosts();
    showToast("Post deleted ✦");
};

window.sharePost = (postId) => {
    const posts = getAllPosts();
    const post = posts.find(p => p.id === postId);
    if (!post) return;

    const shareUrl = window.location.origin + window.location.pathname + '#post-' + postId;
    if (navigator.clipboard) {
        navigator.clipboard.writeText(shareUrl).then(() => {
            showToast("Link copied to clipboard! ✦");
        }).catch(() => {
            showToast("Shared: " + post.content.substring(0, 30) + "...");
        });
    } else {
        showToast("Shared: " + post.content.substring(0, 30) + "...");
    }
};

window.openPostImageModal = (postId) => {
    const posts = getAllPosts();
    const post = posts.find(p => p.id === postId);
    if (!post || !post.image) return;

    const modal = document.getElementById('imageLightboxModal');
    const modalImg = document.getElementById('imageLightboxImg');
    if (modal && modalImg) {
        modalImg.src = post.image;
        modal.classList.remove('hidden');
    }
};

// --- Realtime Firestore Sync ---
function setupFirestoreListener() {
    try {
        const postsRef = collection(db, "posts");
        const q = query(postsRef, orderBy("createdAt", "desc"), limit(50));

        onSnapshot(q, (snapshot) => {
            const loaded = [];
            snapshot.forEach((docSnap) => {
                const data = docSnap.data();
                loaded.push({
                    id: docSnap.id,
                    ...data
                });
            });
            firestorePosts = loaded;
            renderPosts();
        }, (error) => {
            console.warn("Firestore snapshot listener notice (fallback mode active):", error.message);
            // Fallback: still render local and default posts smoothly
            renderPosts();
        });
    } catch (err) {
        console.warn("Could not attach snapshot listener:", err);
        renderPosts();
    }
}


// ============================================================
// SEMESTER GROUP CHAT SYSTEM (Same-Semester Access Only)
// ============================================================
function updateSemesterChatUI() {
    const tabSemBadge = document.getElementById('chatTabSemBadge');
    const roomTitle = document.getElementById('chatRoomTitle');
    const roomSub = document.getElementById('chatRoomSub');
    const headerBadge = document.getElementById('chatHeaderSemBadge');
    const inputField = document.getElementById('chatInputText');

    if (tabSemBadge) tabSemBadge.textContent = `Sem ${studentSemester}`;
    if (roomTitle) roomTitle.textContent = `Semester ${studentSemester} Group Chat`;
    if (roomSub) roomSub.textContent = `Verified room · Exclusive to ${studentBranch} Sem ${studentSemester} students`;
    if (headerBadge) headerBadge.textContent = `Sem ${studentSemester} Room`;
    if (inputField) inputField.placeholder = `Message Semester ${studentSemester} classmates...`;
}

async function resolveStudentSemester(user) {
    if (user) {
        studentName = user.displayName || 'Student';
        try {
            const userDoc = await getDoc(doc(db, "users", user.uid));
            if (userDoc.exists()) {
                const data = userDoc.data();
                const prof = data.profile || data;
                const semVal = prof.semester || data.semester;
                if (semVal) studentSemester = semVal.toString();
                if (prof.branch || data.branch) studentBranch = prof.branch || data.branch;
                if (prof.studentName || data.studentName) studentName = prof.studentName || data.studentName;
                localStorage.setItem('studentSemester', studentSemester);
                localStorage.setItem('studentBranch', studentBranch);
            }
        } catch (e) {
            console.warn("Could not fetch user profile for semester chat:", e);
        }
    } else {
        // Check DOM badges if available
        const semBadge = document.getElementById('profileSemBadge');
        if (semBadge && semBadge.textContent.includes('Sem')) {
            const match = semBadge.textContent.match(/Sem\s*(\d+)/i);
            if (match) studentSemester = match[1];
        }
    }

    updateSemesterChatUI();
    setupChatListener();
}

function loadLocalChatMessages() {
    try {
        const cached = localStorage.getItem(`chat_cache_sem_${studentSemester}`);
        if (cached) {
            semesterChatMessages = JSON.parse(cached);
        }
    } catch (e) {
        semesterChatMessages = [];
    }
}

function saveLocalChatMessages() {
    try {
        localStorage.setItem(`chat_cache_sem_${studentSemester}`, JSON.stringify(semesterChatMessages));
    } catch (e) {
        console.warn("Could not cache chat messages", e);
    }
}

function renderChatMessages() {
    const container = document.getElementById('chatMessagesContainer');
    if (!container) return;

    if (!semesterChatMessages || semesterChatMessages.length === 0) {
        container.innerHTML = `
            <div class="chat-empty-state">
                <div class="chat-empty-icon" aria-hidden="true">
                    <svg width="76" height="60" viewBox="0 0 84 64" fill="none">
                        <rect x="6" y="10" width="46" height="30" rx="12" fill="#FFFFFF" stroke="#5546D8" stroke-width="2"/>
                        <circle cx="21" cy="25" r="2.6" fill="#5546D8"/>
                        <circle cx="29" cy="25" r="2.6" fill="#F28B78"/>
                        <circle cx="37" cy="25" r="2.6" fill="#F5C542"/>
                        <rect x="32" y="26" width="46" height="30" rx="12" fill="#F3F1FF" stroke="#5546D8" stroke-width="2"/>
                        <line x1="42" y1="38" x2="66" y2="38" stroke="#191715" stroke-width="2.2" stroke-linecap="round"/>
                        <line x1="42" y1="45" x2="58" y2="45" stroke="#5546D8" stroke-width="2" stroke-linecap="round"/>
                    </svg>
                </div>
                <div class="chat-empty-title">Welcome to Semester ${studentSemester} Group Chat</div>
                <div class="chat-empty-desc">Exclusive study room for Semester ${studentSemester} classmates. Share notes, ask quick doubts, and collaborate together.</div>
            </div>
        `;
        return;
    }

    const currentUid = currentUser?.uid;

    container.innerHTML = semesterChatMessages.map(msg => {
        const isMine = currentUid ? (msg.senderId === currentUid) : false;
        const safeSender = escapeHomeText(msg.senderName || 'Student');
        const initials = escapeHomeText(msg.senderInitials || (msg.senderName ? msg.senderName.substring(0, 2).toUpperCase() : 'ST'));
        const safeSenderPhoto = sanitizeSafeMediaUrl(msg.senderPhoto);
        const avatarContent = safeSenderPhoto
            ? `<img src="${escapeHomeText(safeSenderPhoto)}" alt="${safeSender}" onerror="this.remove()">`
            : initials;

        const timeStr = msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
        const safeChatImage = sanitizeSafeMediaUrl(msg.image);
        const safeSenderColor = escapeHomeText(msg.senderColor || 'var(--teal)');

        const imageBlock = safeChatImage ? `
            <img src="${escapeHomeText(safeChatImage)}" alt="Chat image from ${safeSender}" class="chat-msg-img" data-open-chat-img="${escapeHomeText(safeChatImage)}">
        ` : '';

        return `
            <div class="chat-message-row ${isMine ? 'mine' : ''}">
                <div class="chat-msg-avatar" style="background: ${safeSenderColor}" title="${safeSender}">
                    ${avatarContent}
                </div>
                <div class="chat-msg-content">
                    ${!isMine ? `<span class="chat-msg-sender">${safeSender}</span>` : ''}
                    <div class="chat-msg-bubble">
                        ${linkify(msg.text || '')}
                        ${imageBlock}
                    </div>
                    <span class="chat-msg-time">${escapeHomeText(timeStr)}</span>
                </div>
            </div>
        `;
    }).join('');

    // Auto-scroll to bottom
    container.scrollTop = container.scrollHeight;
}

function setupChatListener() {
    if (chatUnsubscribe) {
        chatUnsubscribe();
        chatUnsubscribe = null;
    }

    loadLocalChatMessages();
    renderChatMessages();

    try {
        const chatRoomCol = collection(db, "semester_chats", `sem_${studentSemester}`, "messages");
        const q = query(chatRoomCol, orderBy("createdAt", "asc"), limit(120));

        chatUnsubscribe = onSnapshot(q, (snapshot) => {
            const loaded = [];
            snapshot.forEach(docSnap => {
                loaded.push({
                    id: docSnap.id,
                    ...docSnap.data()
                });
            });
            if (loaded.length > 0) {
                semesterChatMessages = loaded;
                saveLocalChatMessages();
                renderChatMessages();
            }
        }, (error) => {
            console.warn("Semester chat listener note (local fallback active):", error.message);
            renderChatMessages();
        });
    } catch (e) {
        console.warn("Could not start semester chat listener:", e);
        renderChatMessages();
    }
}

async function sendChatMessage() {
    if (isSendingChat) return;
    const input = document.getElementById('chatInputText');
    const sendBtn = document.getElementById('chatSendBtn');
    if (!input) return;

    const text = input.value.trim();
    if (!text && !chatAttachedImageBase64) return;
    if (text.length > 1200) {
        showToast("Message is too long (maximum 1200 characters).");
        return;
    }

    isSendingChat = true;
    if (sendBtn) sendBtn.disabled = true;

    try {
        const myName = currentUser?.displayName || studentName || 'Student';
        const myInitials = myName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() || 'ST';

        const newMsg = {
            senderId: currentUser?.uid || 'guest_' + Date.now(),
            senderName: myName,
            senderPhoto: currentUser?.photoURL || '',
            senderInitials: myInitials,
            senderColor: getRandomGradient(),
            text: text,
            image: chatAttachedImageBase64 || null,
            semester: studentSemester,
            branch: studentBranch,
            createdAt: new Date().toISOString()
        };

        semesterChatMessages.push(newMsg);
        saveLocalChatMessages();
        renderChatMessages();

        input.value = '';
        clearChatAttachedImage();

        try {
            const chatCol = collection(db, "semester_chats", `sem_${studentSemester}`, "messages");
            await addDoc(chatCol, {
                ...newMsg,
                serverTimestamp: serverTimestamp()
            });
        } catch (err) {
            console.warn("Chat message written to local cache, Firestore write failed:", err);
        }
    } finally {
        isSendingChat = false;
        if (sendBtn) sendBtn.disabled = false;
    }
}

function clearChatAttachedImage() {
    chatAttachedImageBase64 = null;
    const previewBar = document.getElementById('chatImagePreviewBar');
    const previewThumb = document.getElementById('chatImagePreviewThumb');
    const fileInput = document.getElementById('chatFileInput');
    if (previewBar) previewBar.classList.add('hidden');
    if (previewThumb) previewThumb.src = '';
    if (fileInput) fileInput.value = '';
}

window.openDirectImageModal = (imgSrc) => {
    const modal = document.getElementById('imageLightboxModal');
    const modalImg = document.getElementById('imageLightboxImg');
    if (modal && modalImg) {
        modalImg.src = imgSrc;
        modal.classList.remove('hidden');
    }
};

// --- Leaderboard (Real Firestore Users, Zero Fake Entries) & Badges ---
async function renderLeaderboard() {
    const container = document.getElementById('miniLeaderboardContainer');
    if (!container) return;

    if (!currentUser) {
        container.innerHTML = '<div class="lm-empty">Sign in to view live campus scholar rankings.</div>';
        return;
    }

    try {
        const snap = await getDocs(query(collection(db, "users")));
        const rankedUsers = [];
        snap.forEach((docSnap) => {
            const data = docSnap.data();
            const prof = data.profile || {};
            const realName = (prof.studentName || '').trim();
            const pts = Number(data.quizPoints || 0);
            if (realName) {
                rankedUsers.push({ name: realName, score: pts });
            }
        });

        rankedUsers.sort((a, b) => b.score - a.score);
        const topFive = rankedUsers.slice(0, 5);

        if (topFive.length === 0) {
            container.innerHTML = '<div class="lm-empty">No scholar scores yet. Join a quiz to claim #1!</div>';
            return;
        }

        const tierMap = ['gold', 'silver', 'bronze'];
        container.innerHTML = topFive.map((achiever, idx) => {
            const initials = escapeHomeText(achiever.name.split(/\s+/).map(w => w[0]).join('').substring(0, 2).toUpperCase() || 'RS');
            const tier = tierMap[idx] || '';
            return `
                <div class="lm-item">
                    <div class="lm-rank ${tier}">${idx + 1}</div>
                    <div class="lm-avatar">${initials}</div>
                    <div class="lm-name">${escapeHomeText(achiever.name)}</div>
                    <div class="lm-score">${achiever.score} pts</div>
                </div>
            `;
        }).join('');
    } catch (err) {
        console.warn("Could not load live mini leaderboard:", err);
        container.innerHTML = '<div class="lm-empty">Leaderboard unavailable offline. View full board →</div>';
    }
}

function renderBadges() {
    const container = document.getElementById('badgesCarousel');
    if (!container) return;

    // Load any earned badges from quizzes/events and prepend them!
    let earnedBadges = [];
    try {
        earnedBadges = JSON.parse(localStorage.getItem('myEarnedBadges') || '[]');
    } catch(e) { earnedBadges = []; }

    const dynamicBadges = earnedBadges.map(b => ({
        name: b.name || 'Event Achiever',
        img: b.image || 'badge1.jpg',
        hint: b.quizName ? `Unlocked in ${b.quizName}` : 'Unlocked Achievement',
        locked: false
    }));

    // Merge without duplicates
    const allBadgesList = [...dynamicBadges, ...userBadges];

    container.innerHTML = '';
    allBadgesList.forEach(badge => {
        const lockedClass = badge.locked ? 'locked' : '';
        const safeName = escapeHomeText(badge.name || 'Achievement');
        const safeHint = escapeHomeText(badge.hint || '');
        const safeBadgeImg = escapeHomeText(sanitizeSafeMediaUrl(badge.img) || 'badge1.jpg');
        const itemHTML = `
            <div class="badge-item ${lockedClass}" title="${safeHint}">
                <img src="${safeBadgeImg}" alt="${safeName}" class="badge-img">
                <span class="badge-name">${safeName}</span>
                <span class="badge-hint">${badge.locked ? 'Locked' : ''}</span>
            </div>
        `;
        container.insertAdjacentHTML('beforeend', itemHTML);
    });

    let currentBadgeIndex = 0;
    setInterval(() => {
        if (container.matches(':hover')) return;
        currentBadgeIndex++;
        if (currentBadgeIndex >= userBadges.length) {
            currentBadgeIndex = 0;
        }
        container.scrollTo({
            left: currentBadgeIndex * container.clientWidth,
            behavior: 'smooth'
        });
    }, 3500);
}

// Quiz Modal
window.openQuizModal = () => {
    setTimeout(() => {
        const modal = document.getElementById('quizModal');
        if (modal) modal.classList.add('active');
    }, 300);
};

window.closeQuizModal = () => {
    const modal = document.getElementById('quizModal');
    if (modal) modal.classList.remove('active');
};

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    // --- 0. Two-Part Switcher (Community Feed vs Semester Chat) ---
    const tabFeed = document.getElementById('tabCommunityFeed');
    const tabChat = document.getElementById('tabGroupChat');
    const feedView = document.getElementById('feedView');
    const chatView = document.getElementById('chatView');
    const overviewPane = document.getElementById('homeOverviewPane');
    const communitySection = document.getElementById('homeCommunitySection');
    const btnBackToOverview = document.getElementById('btnBackToOverview');
    const linkOpenFeedViewAll = document.getElementById('linkOpenFeedViewAll');
    const linkOpenSemChat = document.getElementById('linkOpenSemChat');

    function switchView(target) {
        currentMainTab = target;
        const subFeed = document.getElementById('campusSubFeed');
        const subChat = document.getElementById('campusSubChat');
        if (target === 'feed') {
            if (tabFeed) tabFeed.classList.add('active');
            if (tabChat) tabChat.classList.remove('active');
            if (subFeed) subFeed.classList.add('active');
            if (subChat) subChat.classList.remove('active');
            if (feedView) feedView.classList.remove('hidden');
            if (chatView) chatView.classList.add('hidden');
        } else {
            if (tabChat) tabChat.classList.add('active');
            if (tabFeed) tabFeed.classList.remove('active');
            if (subChat) subChat.classList.add('active');
            if (subFeed) subFeed.classList.remove('active');
            if (chatView) chatView.classList.remove('hidden');
            if (feedView) feedView.classList.add('hidden');
            // Auto scroll chat to bottom when switching to it
            setTimeout(() => {
                const container = document.getElementById('chatMessagesContainer');
                if (container) container.scrollTop = container.scrollHeight;
            }, 50);
        }
    }

    function openHomeSection(mode) {
        if (mode === 'community-feed' || mode === 'community-chat') {
            if (overviewPane) overviewPane.classList.add('hidden');
            if (communitySection) communitySection.classList.remove('hidden');
            switchView(mode === 'community-chat' ? 'chat' : 'feed');
        } else {
            if (communitySection) communitySection.classList.add('hidden');
            if (overviewPane) overviewPane.classList.remove('hidden');
        }
    }

    function syncHomeModeWithHash() {
        const h = (window.location.hash || '').toLowerCase();
        if (h === '#chat') {
            openHomeSection('community-chat');
            window.scrollTo({ top: 0, behavior: 'auto' });
        } else if (h === '#create-post' || h === '#community' || h === '#feed' || h.startsWith('#post-')) {
            openHomeSection('community-feed');
            if (h.startsWith('#post-')) {
                setTimeout(() => {
                    const el = document.getElementById(window.location.hash.slice(1));
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 80);
            }
        } else {
            openHomeSection('overview');
        }
    }

    if (tabFeed) {
        tabFeed.addEventListener('click', () => {
            openHomeSection('community-feed');
            if ((window.location.hash || '').toLowerCase() !== '#create-post') {
                history.replaceState(null, '', '#create-post');
                window.dispatchEvent(new Event('hashchange'));
            }
        });
    }
    if (tabChat) {
        tabChat.addEventListener('click', () => {
            openHomeSection('community-chat');
            if ((window.location.hash || '').toLowerCase() !== '#chat') {
                history.replaceState(null, '', '#chat');
                window.dispatchEvent(new Event('hashchange'));
            }
        });
    }
    if (btnBackToOverview) {
        btnBackToOverview.addEventListener('click', () => {
            history.replaceState(null, '', window.location.pathname + window.location.search);
            openHomeSection('overview');
            window.dispatchEvent(new Event('hashchange'));
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }
    if (linkOpenFeedViewAll) {
        linkOpenFeedViewAll.addEventListener('click', (e) => {
            e.preventDefault();
            openHomeSection('community-feed');
            if ((window.location.hash || '').toLowerCase() !== '#create-post') {
                history.replaceState(null, '', '#create-post');
                window.dispatchEvent(new Event('hashchange'));
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }
    if (linkOpenSemChat) {
        linkOpenSemChat.addEventListener('click', (e) => {
            e.preventDefault();
            openHomeSection('community-chat');
            if ((window.location.hash || '').toLowerCase() !== '#chat') {
                history.replaceState(null, '', '#chat');
                window.dispatchEvent(new Event('hashchange'));
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    const btnExpandQA = document.getElementById('btnExpandQuickAccess');
    const qaMoreGrid = document.getElementById('pwQuickMoreGrid');
    if (btnExpandQA && qaMoreGrid) {
        btnExpandQA.addEventListener('click', () => {
            const willOpen = qaMoreGrid.classList.contains('hidden');
            qaMoreGrid.classList.toggle('hidden', !willOpen);
            btnExpandQA.setAttribute('aria-expanded', String(willOpen));
            btnExpandQA.textContent = willOpen ? 'Show Less ↑' : 'View All →';
        });
    }

    window.addEventListener('hashchange', syncHomeModeWithHash);
    syncHomeModeWithHash();

    // Chat image attach button
    const chatAttachBtn = document.getElementById('chatAttachBtn');
    const chatFileInput = document.getElementById('chatFileInput');
    const chatRemoveImgBtn = document.getElementById('chatRemoveImageBtn');
    if (chatAttachBtn && chatFileInput) {
        chatAttachBtn.addEventListener('click', () => chatFileInput.click());
        chatFileInput.addEventListener('change', async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            try {
                const compressed = await compressImage(file, 800, 0.8);
                chatAttachedImageBase64 = compressed;
                const previewBar = document.getElementById('chatImagePreviewBar');
                const previewThumb = document.getElementById('chatImagePreviewThumb');
                if (previewBar && previewThumb) {
                    previewThumb.src = compressed;
                    previewBar.classList.remove('hidden');
                }
            } catch (err) {
                console.error("Chat image compression error", err);
            }
        });
    }

    if (chatRemoveImgBtn) {
        chatRemoveImgBtn.addEventListener('click', clearChatAttachedImage);
    }

    // Chat Send button & Enter key
    const chatSendBtn = document.getElementById('chatSendBtn');
    const chatInput = document.getElementById('chatInputText');
    if (chatSendBtn) {
        chatSendBtn.addEventListener('click', sendChatMessage);
    }
    if (chatInput) {
        chatInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                sendChatMessage();
            }
        });
    }

    loadLocalPosts();
    renderPosts();
    renderLeaderboard();
    renderBadges();
    setupFirestoreListener();

    // 1. Auth State Observer
    onAuthStateChanged(auth, async (user) => {
        if (user) { localStorage.setItem("rise_is_logged_in", "1"); }
        currentUser = user;
        await resolveStudentSemester(user);
        currentUser = user;
        const nameEl = document.getElementById('postCreatorName');
        const avatarEl = document.getElementById('postCreatorAvatar');

        if (user) {
            const displayName = user.displayName || 'Student';
            if (nameEl) nameEl.textContent = displayName;
            if (avatarEl) {
                const initials = displayName.split(/\s+/).map(w => w[0]).join('').substring(0, 2).toUpperCase() || 'S';
                const safePhoto = sanitizeSafeMediaUrl(user.photoURL);
                if (safePhoto) {
                    const img = document.createElement('img');
                    img.src = safePhoto;
                    img.alt = displayName;
                    img.addEventListener('error', () => { avatarEl.textContent = initials; });
                    avatarEl.innerHTML = '';
                    avatarEl.appendChild(img);
                } else {
                    avatarEl.textContent = initials;
                }
            }
        }
        renderPosts();
        renderLeaderboard();
    });

    // 2. Feed Tab Switching
    const tabButtons = document.querySelectorAll('.feed-tab');
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            tabButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeTab = btn.dataset.tab || 'all';
            renderPosts();
        });
    });

    // 3. Category Pills in Create Post
    const categoryPills = document.querySelectorAll('.category-pill');
    categoryPills.forEach(pill => {
        pill.addEventListener('click', () => {
            categoryPills.forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            selectedCategory = pill.dataset.category || 'General';
        });
    });

    // 4. Character count on textarea
    const contentInput = document.getElementById('postContentInput');
    const charCountEl = document.getElementById('postCharCount');
    if (contentInput && charCountEl) {
        contentInput.addEventListener('input', () => {
            const len = contentInput.value.length;
            charCountEl.textContent = `${len}/1000`;
            if (len > 1000) {
                charCountEl.style.color = '#EF4444';
            } else {
                charCountEl.style.color = 'var(--gray-500)';
            }
        });
    }

    // 5. Image Attachment
    const attachBtn = document.getElementById('postAttachPhotoBtn');
    const fileInput = document.getElementById('postImageFileInput');
    const removeImgBtn = document.getElementById('removeImageBtn');

    if (attachBtn && fileInput) {
        attachBtn.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type || '')) {
                showToast("Only JPG, PNG, WEBP, or GIF images are allowed.");
                fileInput.value = '';
                return;
            }
            if (file.size > 15 * 1024 * 1024) {
                showToast("Image too large. Please select under 15MB ✦");
                fileInput.value = '';
                return;
            }

            try {
                showToast("Processing image... ✦");
                const compressed = await compressImage(file, 1000, 0.82);
                attachedImageBase64 = compressed;

                const previewContainer = document.getElementById('imagePreviewContainer');
                const previewImg = document.getElementById('imagePreviewImg');
                if (previewImg && previewContainer) {
                    previewImg.src = compressed;
                    previewContainer.classList.remove('hidden');
                }
                showToast("Image ready for post! ✦");
            } catch (err) {
                console.error("Image processing error", err);
                showToast("Could not process image. Please try another.");
            }
        });
    }

    if (removeImgBtn) {
        removeImgBtn.addEventListener('click', clearAttachedImage);
    }

    // 6. Publish Button & Delegated Feed/Chat Listeners
    const submitBtn = document.getElementById('submitPostBtn');
    if (submitBtn) {
        submitBtn.addEventListener('click', handlePublishPost);
    }

    const postsFeed = document.getElementById('postsContainer');
    if (postsFeed) {
        postsFeed.addEventListener('click', (e) => {
            const imgBox = e.target.closest('[data-open-post-img]');
            if (imgBox) {
                window.openPostImageModal(imgBox.dataset.openPostImg);
                return;
            }
            const commentBtn = e.target.closest('[data-comment-submit]');
            if (commentBtn) {
                window.submitComment(commentBtn.dataset.commentSubmit);
            }
        });
        postsFeed.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.target.matches('[data-comment-input]')) {
                e.preventDefault();
                window.submitComment(e.target.dataset.commentInput);
            }
        });
    }

    const chatMessagesBox = document.getElementById('chatMessagesContainer');
    if (chatMessagesBox) {
        chatMessagesBox.addEventListener('click', (e) => {
            const chatImg = e.target.closest('[data-open-chat-img]');
            if (chatImg) {
                window.openDirectImageModal(chatImg.dataset.openChatImg);
            }
        });
    }

    // 7. Lightbox Close
    const lightboxModal = document.getElementById('imageLightboxModal');
    const lightboxClose = document.getElementById('imageLightboxClose');
    const lightboxBackdrop = document.getElementById('imageLightboxBackdrop');

    const closeLightbox = () => {
        if (lightboxModal) lightboxModal.classList.add('hidden');
    };

    if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
    if (lightboxBackdrop) lightboxBackdrop.addEventListener('click', closeLightbox);
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeLightbox();
    });
});
