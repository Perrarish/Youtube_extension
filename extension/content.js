console.log("FocusPet is monitoring YouTube 👀");

// ─── State ───────────────────────────────────────────
let focusedTime       = 0;
let distractedTime    = 0;
let focusPoints       = 0;
let distractionPoints = 0;
let currentLevel      = 0;
let isDistracted      = false;
let currentGoal       = "";
let currentVideoTitle = "";
let lastApiCall       = Date.now();
let lastTrackTime     = Date.now();
let funTimerTimeout   = null;
let isPopupActive     = false;
let pauseInterval     = null;
let floatingBtn       = null;
let thirtyMinFocusStart = null;
let blockObserver     = null;
let overlayDiv        = null;
let lastInterventionLevel = -1;
let lastVideoTitle    = "";
let lastVideoMatched  = false;

// ─── Load saved state from storage ───────────────────
function loadStateAndInit() {
    chrome.storage.local.get([
        "mode",
        "focusGoal", 
        "currentLevel",
        "distractedTime",
        "focusedTime",
        "focusPoints",
        "lastInterventionLevel"
    ], (result) => {

        // Restore saved values
        if (result.currentLevel !== undefined) currentLevel = result.currentLevel;
        if (result.distractedTime !== undefined) distractedTime = result.distractedTime;
        if (result.focusedTime !== undefined) focusedTime = result.focusedTime;
        if (result.focusPoints !== undefined) focusPoints = result.focusPoints;
        if (result.lastInterventionLevel !== undefined) lastInterventionLevel = result.lastInterventionLevel;
        if (result.focusGoal) currentGoal = result.focusGoal;

        console.log("Restored state — Level:", currentLevel, "DistractedTime:", distractedTime);

        // If level 4 — don't show mode popup, just enforce block
        if (result.mode === "study" && currentLevel === 4) {
            console.log("🔒 Level 4 active — enforcing block");
            enforceLevel4Block();
            return;
        }

        // If already in study mode — skip popup
        if (result.mode === "study" && result.focusGoal) {
            console.log("▶️ Resuming study session for:", result.focusGoal);
            showToast(`Welcome back! Still studying: ${result.focusGoal} 🎯`);
            return;
        }

        // Otherwise show normal popup
        showModePopup();
    });
}

const THREE_MINUTES   = 180000;
const CHECK_INTERVAL  = 10000;
const SECONDS_30_MIN  = 1800;

// Level thresholds
const LEVEL_THRESHOLDS = {
    0: 0,
    1: 180,   // 3 min distraction
    2: 300,   // 5 min distraction
    3: 420,   // 7 min distraction
    4: 600    // 10 min distraction
};

// ─── On page load ─────────────────────────────────────
loadStateAndInit();

// Track previous video when navigating
function trackPreviousVideo() {
    if (!currentGoal) return;
    const currentTitle = getVideoTitle();
    if (currentTitle && currentTitle !== currentVideoTitle) {
        lastVideoTitle = currentVideoTitle;
        lastVideoMatched = isTitleRelatedToGoal(lastVideoTitle, currentGoal);
    }
}
// ─── Save state to storage ───────────────────────────
function saveState() {
    chrome.storage.local.set({
        currentLevel: currentLevel,
        distractedTime: distractedTime,
        focusedTime: focusedTime,
        focusPoints: focusPoints,
        lastInterventionLevel: lastInterventionLevel
    });
}
// ─── Step 1: Main Popup ───────────────────────────────
function showModePopup() {
    if (document.getElementById("focuspet-popup")) return;

    const popup = document.createElement("div");
    popup.id = "focuspet-popup";
    popup.innerHTML = `
        <div id="focuspet-box">
            <h2>🎯 FocusPet</h2>
            <p>What brings you to YouTube today?</p>
            <button id="study-btn">📚 Study Mode</button>
            <button id="fun-btn">🎮 Fun & Relax</button>
        </div>
    `;
    document.body.appendChild(popup);

    document.getElementById("study-btn").onclick = () => {
        popup.remove();
        showStudyInput();
    };

    document.getElementById("fun-btn").onclick = () => {
        popup.remove();
        showFunInput();
    };
}

// ─── Step 2A: Study Mode — ask topic ─────────────────
function showStudyInput() {
    const popup = document.createElement("div");
    popup.id = "focuspet-popup";
    popup.innerHTML = `
        <div id="focuspet-box">
            <h2>📚 Study Mode</h2>
            <p>What are you learning today?</p>
            <input id="goal-input" placeholder="e.g. Learn Java, Study DBMS..." />
            <button id="start-study-btn">🚀 Start Studying</button>
        </div>
    `;
    document.body.appendChild(popup);

    document.getElementById("start-study-btn").onclick = () => {
        const goal = document.getElementById("goal-input").value.trim();
        if (!goal) { alert("Please enter your topic!"); return; }

        chrome.storage.local.set({
            mode: "study",
            focusGoal: goal,
            funEndTime: null
        });

        currentGoal = goal;
        lastApiCall = Date.now();
        localStorage.setItem("lastApiCall", lastApiCall);

        popup.remove();
        showToast("Study Mode Activated 🎯 Good luck!");
    };
}

// ─── Step 2B: Fun Mode — ask time limit ──────────────
function showFunInput() {
    const popup = document.createElement("div");
    popup.id = "focuspet-popup";
    popup.innerHTML = `
        <div id="focuspet-box">
            <h2>🎮 Fun & Relax</h2>
            <p>How long do you want to relax?</p>
            <p id="time-display" style="font-size:28px; font-weight:bold; color:#a78bfa;">30 min</p>
            <input id="fun-slider" type="range" min="5" max="120" value="30" step="5" style="width:90%; margin: 10px 0;" />
            <p style="font-size:12px; color:#888;">Min: 5 min — Max: 2 hours</p>
            <button id="start-fun-btn">😎 Start Fun Time</button>
        </div>
    `;
    document.body.appendChild(popup);

    document.getElementById("fun-slider").oninput = (e) => {
        const val = parseInt(e.target.value);
        const display = val >= 60 ? `${Math.floor(val/60)}h ${val%60 > 0 ? val%60+"min" : ""}` : `${val} min`;
        document.getElementById("time-display").textContent = display;
    };

    document.getElementById("start-fun-btn").onclick = () => {
        const minutes = parseInt(document.getElementById("fun-slider").value);
        const endTime = Date.now() + minutes * 60 * 1000;

        chrome.storage.local.set({
            mode: "fun",
            focusGoal: "",
            funEndTime: endTime
        });

        popup.remove();
        showToast(`Fun Time Started! ⏰ ${minutes} minutes — Enjoy!`);
        startFunTimer(endTime);
    };
}

// ─── Step 3: Fun Timer countdown ─────────────────────
function startFunTimer(endTime) {
    if (funTimerTimeout) clearTimeout(funTimerTimeout);

    const remaining = endTime - Date.now();
    if (remaining <= 0) {
        showFunEndNotification();
        return;
    }

    funTimerTimeout = setTimeout(() => {
        showFunEndNotification();
    }, remaining);
}

// ─── Step 4: Fun time over notification ──────────────
function showFunEndNotification() {
    const existing = document.getElementById("focuspet-fun-end");
    if (existing) existing.remove();

    const notif = document.createElement("div");
    notif.id = "focuspet-fun-end";
    notif.innerHTML = `
        <div id="focuspet-end-box">
            <h2>⏰ Fun Time Over!</h2>
            <p>Time to get back to learning 📚</p>
            <button id="back-to-study-btn">✅ Back to Study</button>
            <button id="ignore-btn">🙈 Ignore</button>
        </div>
    `;
    document.body.appendChild(notif);

    document.getElementById("back-to-study-btn").onclick = () => {
        notif.remove();
        chrome.storage.local.set({ mode: null, focusGoal: "", funEndTime: null });
        window.location.href = "https://www.youtube.com";
    };

    document.getElementById("ignore-btn").onclick = () => {
        notif.remove();
        chrome.storage.local.set({
            mode: "study",
            focusGoal: "general focus",
            funEndTime: null
        });
        lastApiCall = Date.now();
        localStorage.setItem("lastApiCall", lastApiCall);
        showToast("⚠️ Intervention mode activated! Get back to work 😤");
    };
}

// ─── Step 5: Get video title (works for Shorts too) ───
function getVideoTitle() {
    const isShorts = window.location.href.includes("/shorts/");
    if (isShorts) {
        // Shorts selector
        const el = document.querySelector('h2.ytShortsVideoTitleViewModelShortsVideoTitle');
        if (el) return el.textContent.trim();
        // Fallback for Shorts
        const fallback = document.querySelector('#title h1');
        return fallback ? fallback.textContent.trim() : null;
    } else {
        // Regular video
        const el = document.querySelector('yt-formatted-string.style-scope.ytd-watch-metadata');
        if (el) return el.textContent.trim();
        // Fallback
        const fallback = document.querySelector('h1.ytd-watch-metadata');
        return fallback ? fallback.textContent.trim() : null;
    }
}

// ─── Step 6: Check if title matches goal ─────────────
function isTitleRelatedToGoal(title, goal) {
    if (!title || !goal) return false;
    const goalWords = goal.toLowerCase().split(" ");
    const titleLower = title.toLowerCase();
    // Count how many goal words match
    const matchCount = goalWords.filter(
        word => word.length > 2 && titleLower.includes(word)
    ).length;
    
    // Require at least 50% of goal words to match
    const matchRatio = matchCount / goalWords.filter(w => w.length > 2).length;
    return matchRatio >= 0.5;
}

// ─── Step 7: Send to Flask — distraction analysis ────
async function sendDataToBackend(distractedSecs, videoTitle, goal) {
    // Get API key first, then do everything inside
    chrome.storage.local.get(["geminiApiKey"], async (result) => {
        try {  // ← move try/catch INSIDE the callback
            const apiKey = result.geminiApiKey || "";
            const response = await fetch("http://127.0.0.1:5000/score", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    distracted_time: distractedSecs,
                    goal: goal,
                    video_title: videoTitle,
                    api_key: apiKey
                })
            });
            const data = await response.json();
            console.log("Similarity:", data.similarity);
            console.log("Method:", data.method);
            console.log("Focus Score:", data.focus_score);
            console.log("AI Message:", data.ai_message);

            if (data.similarity >= 0.40 && currentLevel > 0) {
                showToast(`🤖 AI says related! (${Math.round(data.similarity * 100)}% match)`);
                focusPoints += 30;
                decreaseLevelByFocus();
            }
        } catch (error) {
            console.log("Backend Error:", error);
        }
    });
}
// ─── Step 8: Send to Flask — fun mode silent log ─────
async function logFunModeActivity(videoTitle, isShorts) {
    try {
        fetch("http://127.0.0.1:5000/log", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                mode: "fun",
                video_title: videoTitle,
                is_shorts: isShorts,
                timestamp: Date.now()
            })
        });
    } catch(e) {}
}

// ─── Update level based on distraction time ──────────
function updateLevel() {
    let newLevel = 0;
    
    if (distractedTime >= LEVEL_THRESHOLDS[4]) {
        newLevel = 4;
    } else if (distractedTime >= LEVEL_THRESHOLDS[3]) {
        newLevel = 3;
    } else if (distractedTime >= LEVEL_THRESHOLDS[2]) {
        newLevel = 2;
    } else if (distractedTime >= LEVEL_THRESHOLDS[1]) {
        newLevel = 1;
    } else {
        newLevel = 0;
    }
    
    if (newLevel !== currentLevel) {
        currentLevel = newLevel;
        console.log("Level changed to:", currentLevel);
        saveState();
    }
}

// ─── Decrease level based on focus points ────────────
function decreaseLevelByFocus() {
    const pointsNeeded = 60;
    const levelsToReduce = Math.floor(focusPoints / pointsNeeded);
    
    if (levelsToReduce > 0 && currentLevel > 0) {
        let newLevel = currentLevel - levelsToReduce;
        if (newLevel < 0) newLevel = 0;
        
        if (newLevel === 0) {
            distractedTime = 0;
        } else if (newLevel === 1) {
            distractedTime = LEVEL_THRESHOLDS[1];
        } else if (newLevel === 2) {
            distractedTime = LEVEL_THRESHOLDS[2];
        } else if (newLevel === 3) {
            distractedTime = LEVEL_THRESHOLDS[3];
        }
        
        currentLevel = newLevel;
        focusPoints = focusPoints % pointsNeeded;
        lastInterventionLevel = -1; // Reset so new popups can show
        console.log("Level decreased to:", currentLevel);
        saveState();
    }
}

// ─── Check 30 min focus after level 4 ────────────────
function checkThirtyMinFocusReset() {
    if (currentLevel === 4 && thirtyMinFocusStart) {
        const focusedDuration = (Date.now() - thirtyMinFocusStart) / 1000;
        if (focusedDuration >= SECONDS_30_MIN) {
            currentLevel = 0;
            distractedTime = 0;
            focusPoints = 0;
            distractionPoints = 0;
            thirtyMinFocusStart = null;
            lastInterventionLevel = -1;

            // ← ADD THIS — clear saved state
            chrome.storage.local.remove([
                "currentLevel",
                "distractedTime", 
                "focusedTime",
                "focusPoints",
                "lastInterventionLevel"
            ]);

            showToast("🎉 30 minutes of focus! All restrictions lifted!");

            if (blockObserver) {
                blockObserver.disconnect();
                blockObserver = null;
            }

            const allVideos = document.querySelectorAll("video");
            allVideos.forEach(v => v.style.display = "");
            removeUnrelatedVideos(false);
        }
    }
}
// ─── Enforce level 4 block on page load ──────────────
function enforceLevel4Block() {
    // Wait for page to fully load then hide unrelated videos
    setTimeout(() => {
        removeUnrelatedVideos(true);
        showToast("🔒 Still in Level 4 — only goal-related videos visible");

        // Re-setup mutation observer
        blockObserver = new MutationObserver(() => {
            removeUnrelatedVideos(true);
        });
        blockObserver.observe(document.body, { 
            childList: true, 
            subtree: true 
        });

    }, 2000); // wait 2s for YouTube to load its videos
}
// ─── Remove unrelated videos (works for Shorts too) ───
function removeUnrelatedVideos(shouldBlock = true) {
    if (!shouldBlock) {
        const allVideos = document.querySelectorAll("ytd-rich-item-renderer, ytd-video-renderer, ytd-reel-item-renderer");
        allVideos.forEach(v => v.style.display = "");
        return;
    }
    
    const videoElements = document.querySelectorAll("ytd-rich-item-renderer, ytd-video-renderer, ytd-reel-item-renderer");
    videoElements.forEach(element => {
        const titleElement = element.querySelector("#video-title, #title");
        if (titleElement) {
            const title = titleElement.textContent.toLowerCase();
            const goalWords = currentGoal.toLowerCase().split(" ");
            const isRelated = goalWords.some(word => word.length > 2 && title.includes(word));
            
            if (!isRelated) {
                element.style.display = "none";
            }
        }
    });
}

// ─── Show redirect options (✅ Fix 2: Smart redirect) ──
function showRedirectOptions() {
    const popup = document.createElement("div");
    popup.id = "focuspet-redirect-popup";
    
    let buttonsHtml = "";
    
    // Check if previous video exists and matches goal
    const hasValidPrevious = lastVideoTitle && lastVideoMatched;
    
    if (hasValidPrevious) {
        buttonsHtml = `
            <button id="redirect-previous">🎬 Go to Previous Video (Matches your goal)</button>
            <button id="redirect-home">🏠 Go to YouTube Homepage</button>
        `;
    } else {
        buttonsHtml = `
            <button id="redirect-home">🏠 Previous video didn't match your goal. Go to Homepage</button>
        `;
    }
    
    popup.innerHTML = `
        <div id="focuspet-redirect-box">
            <h2>🔄 Where to go?</h2>
            ${buttonsHtml}
        </div>
    `;
    document.body.appendChild(popup);
    
    if (hasValidPrevious) {
        document.getElementById("redirect-previous").onclick = () => {
            popup.remove();
            window.history.back();
            showToast("⬅️ Going back to previous relevant video");
            
            if (currentLevel === 4) {
                setTimeout(() => removeUnrelatedVideos(true), 2000);
                thirtyMinFocusStart = Date.now();
            }
            resetDistraction();
        };
    }
    
    document.getElementById("redirect-home").onclick = () => {
        popup.remove();
        window.location.href = "https://www.youtube.com";
        showToast("🏠 Redirecting to homepage");
        
        if (currentLevel === 4) {
            setTimeout(() => removeUnrelatedVideos(true), 2000);
            thirtyMinFocusStart = Date.now();
        }
        resetDistraction();
    };
}

// ─── Reset distraction state ─────────────────────────
function resetDistraction() {
    if (currentLevel < 4) {
        distractedTime = 0;
        focusPoints = 0;
        distractionPoints = 0;
    }
    
    if (pauseInterval) {
        clearInterval(pauseInterval);
        pauseInterval = null;
    }
    
    if (overlayDiv) {
        overlayDiv.remove();
        overlayDiv = null;
    }
    
    if (floatingBtn) {
        floatingBtn.remove();
        floatingBtn = null;
    }
    
    const video = document.querySelector("video");
    if (video) {
        video.style.filter = "none";
    }
}

// ─── Show floating button ────────────────────────────
function showFloatingButton() {
    if (floatingBtn) return;
    
    floatingBtn = document.createElement("div");
    floatingBtn.id = "focuspet-floating-btn";
    floatingBtn.innerHTML = `🎯 Level ${currentLevel} — Get Back to Goal`;
    floatingBtn.onclick = () => {
        showRedirectOptions();
        if (floatingBtn) {
            floatingBtn.remove();
            floatingBtn = null;
        }
    };
    document.body.appendChild(floatingBtn);
}

// ─── Show intervention popup (✅ Fix 1: No repeats) ───
function showInterventionPopup(level, onIgnore, onGetBack) {
    // Prevent multiple popups for same level
    if (isPopupActive || lastInterventionLevel === level) return;
    
    isPopupActive = true;
    lastInterventionLevel = level;
    
    const video = document.querySelector("video");
    if (video && !video.paused) video.pause();
    
    const existing = document.getElementById("focuspet-intervention-popup");
    if (existing) existing.remove();
    
    const popup = document.createElement("div");
    popup.id = "focuspet-intervention-popup";
    
    let message = "";
    if (level === 1) message = "⚠️ 3 minutes distracted! What do you want to do?";
    else if (level === 2) message = "⚠️ 5 minutes distracted! Focus is dropping!";
    else if (level === 3) message = "🔥 7 minutes distracted! Serious action needed!";
    else message = "💀 10+ minutes! YouTube is BLOCKED until you focus!";
    
    popup.innerHTML = `
        <div id="focuspet-intervention-box">
            <h2>🎯 FocusPet</h2>
            <p>${message}</p>
            <button id="intervention-getback" class="getback-btn">📚 Get Back to Study</button>
            ${level < 4 ? `<button id="intervention-ignore" class="ignore-btn">😈 Ignore & Waste Time</button>` : ""}
        </div>
    `;
    document.body.appendChild(popup);
    
    document.getElementById("intervention-getback").onclick = () => {
        popup.remove();
        isPopupActive = false;
        showRedirectOptions();
        if (typeof onGetBack === "function") onGetBack();
    };
    
    if (level < 4) {
        document.getElementById("intervention-ignore").onclick = () => {
            popup.remove();
            isPopupActive = false;
            if (typeof onIgnore === "function") onIgnore();
        };
    }
}

// ─── Apply interventions based on level ──────────────
function applyInterventionByLevel() {
    const video = document.querySelector("video");
    
    if (distractedTime >= 30 && !floatingBtn && currentLevel < 4) {
        showFloatingButton();
    }
    
    // Only show popup if level changed or first time
    if (currentLevel === 1 && lastInterventionLevel !== 1) {
        showInterventionPopup(1, 
            () => {},
            () => {}
        );
    }
    else if (currentLevel === 2 && lastInterventionLevel !== 2) {
        showInterventionPopup(2,
            () => {
                if (video) video.style.filter = "brightness(0.5) contrast(0.7)";
                showToast("🌙 Brightness reduced!");
            },
            () => {}
        );
    }
    else if (currentLevel === 3 && lastInterventionLevel !== 3) {
        showInterventionPopup(3,
            () => {
                if (pauseInterval) clearInterval(pauseInterval);
                pauseInterval = setInterval(() => {
                    const vid = document.querySelector("video");
                    if (vid && !vid.paused) {
                        vid.pause();
                        showToast("⏸️ Video paused! Click play to continue...");
                    }
                }, 15000);
                showToast("⚠️ Video will pause every 15 seconds!");
            },
            () => {}
        );
    }
    else if (currentLevel === 4 && lastInterventionLevel !== 4) {
        if (video) video.style.display = "none";
        
        blockObserver = new MutationObserver(() => {
            const newVideo = document.querySelector("video");
            if (newVideo) newVideo.style.display = "none";
            removeUnrelatedVideos(true);
        });
        blockObserver.observe(document.body, { childList: true, subtree: true });
        
        removeUnrelatedVideos(true);
        showInterventionPopup(4, null, () => {});
    }
}

// ─── Update points based on focus/distraction ────────
function updatePoints(elapsedSeconds, wasFocused) {
    if (wasFocused) {
        focusPoints += elapsedSeconds;
        decreaseLevelByFocus();
        checkThirtyMinFocusReset();
        
        if (currentLevel === 4 && !thirtyMinFocusStart) {
            thirtyMinFocusStart = Date.now();
        } else if (currentLevel < 4 && thirtyMinFocusStart) {
            thirtyMinFocusStart = null;
        }
    } else {
        distractionPoints += elapsedSeconds;
    }
}

// ─── Step 9: Main monitor loop ────────────────────────
setInterval(() => {
    chrome.storage.local.get(["mode", "focusGoal", "funEndTime"], (result) => {

        if (result.mode === "fun") {
            if (result.funEndTime && Date.now() >= result.funEndTime) {
                showFunEndNotification();
                chrome.storage.local.set({ mode: "expired" });
                return;
            }
            const title = getVideoTitle();
            if (title) {
                const isShorts = window.location.href.includes("/shorts/");
                console.log(`📊 Fun Mode Log | ${isShorts ? "Shorts" : "Video"}: ${title}`);
                logFunModeActivity(title, isShorts);
            }
            return;
        }

        if (result.mode !== "study" || !result.focusGoal) return;

        currentGoal = result.focusGoal;
        const title = getVideoTitle();
        if (!title) return;

        // Track previous video before updating current
        if (currentVideoTitle && currentVideoTitle !== title) {
            trackPreviousVideo();
        }
        
        currentVideoTitle = title;
        const isShorts = window.location.href.includes("/shorts/");
        if (isShorts) console.log("🚨 YouTube Shorts Detected");

        const matched = isTitleRelatedToGoal(title, currentGoal);
        const now = Date.now();
        const elapsedSeconds = Math.min((now - lastTrackTime) / 1000, 10); // Cap at 10 seconds
        lastTrackTime = now;

if (matched) {
            isDistracted = false;
            focusedTime += elapsedSeconds;
            console.log("✅ Focused | Video:", title, "Focused Time:", focusedTime.toFixed(1), "seconds");
            
            updatePoints(elapsedSeconds, true);
            
            // ── Stop all interventions immediately when focused ──
            if (pauseInterval) {
                clearInterval(pauseInterval);
                pauseInterval = null;
            }

            const video = document.querySelector("video");
            if (video) {
                video.style.filter = "none"; // remove dimming
                if (video.paused) video.play(); // resume if paused
            }

            if (overlayDiv) {
                overlayDiv.remove();
                overlayDiv = null;
            }
            
            if (floatingBtn) {
                floatingBtn.remove();
                floatingBtn = null;
            }
            
        } else {
            isDistracted = true;
            distractedTime += elapsedSeconds;
            console.log("❌ Distracted | Video:", title, "Distracted Time:", distractedTime.toFixed(1), "seconds");
            
            updatePoints(elapsedSeconds, false);
            updateLevel();
            applyInterventionByLevel();
            
            if (now - lastApiCall > THREE_MINUTES) {
                lastApiCall = now;
                localStorage.setItem("lastApiCall", lastApiCall);
                sendDataToBackend(Math.floor(distractedTime), currentVideoTitle, currentGoal);
            }
        }
    });
}, CHECK_INTERVAL);

// ─── Toast helper ─────────────────────────────────────
function showToast(message) {
    const existing = document.getElementById("focuspet-toast");
    if (existing) existing.remove();

    const toast = document.createElement("div");
    toast.id = "focuspet-toast";
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}
function enforceLevel4Block() {
    setTimeout(() => {
        // Inject a style that hides unrelated videos faster
        const blockStyle = document.createElement("style");
        blockStyle.id = "focuspet-block-style";
        blockStyle.textContent = `
            ytd-rich-item-renderer,
            ytd-video-renderer,
            ytd-reel-item-renderer {
                opacity: 0 !important;
            }
        `;
        document.head.appendChild(blockStyle);
        
        // Then selectively show only related ones
        removeUnrelatedVideos(true);
        
        setTimeout(() => {
            // Make related ones visible again
            const related = document.querySelectorAll(
                "ytd-rich-item-renderer, ytd-video-renderer"
            );
            related.forEach(el => {
                const titleEl = el.querySelector("#video-title, #title");
                if (titleEl) {
                    const t = titleEl.textContent.toLowerCase();
                    const isRelated = currentGoal.toLowerCase()
                        .split(" ")
                        .some(w => w.length > 2 && t.includes(w));
                    if (isRelated) el.style.opacity = "1";
                }
            });
        }, 500);

    }, 2000);
}
// ─── Styles ───────────────────────────────────────────
const style = document.createElement("style");
style.textContent = `
#focuspet-popup, #focuspet-fun-end, #focuspet-intervention-popup, #focuspet-redirect-popup {
    position: fixed; top: 0; left: 0;
    width: 100%; height: 100%;
    background: rgba(0,0,0,0.85);
    display: flex; justify-content: center; align-items: center;
    z-index: 9999999;
}

#focuspet-box, #focuspet-end-box, #focuspet-intervention-box, #focuspet-redirect-box {
    background: #1a1a2e;
    padding: 30px;
    border-radius: 20px;
    text-align: center;
    color: white;
    width: 350px;
    box-shadow: 0 0 30px rgba(167,139,250,0.5);
}

#focuspet-box h2, #focuspet-end-box h2, #focuspet-intervention-box h2, #focuspet-redirect-box h2 {
    font-size: 22px;
    margin-bottom: 8px;
    color: #a78bfa;
}

#focuspet-box p, #focuspet-end-box p, #focuspet-intervention-box p, #focuspet-redirect-box p {
    color: #ccc;
    margin-bottom: 15px;
    font-size: 14px;
}

#focuspet-box input {
    width: 90%; padding: 10px;
    margin-bottom: 12px;
    border-radius: 8px;
    border: 1px solid #444;
    background: #111;
    color: white;
    font-size: 14px;
}

#focuspet-box button, #focuspet-end-box button {
    width: 100%; padding: 12px;
    margin-top: 8px;
    border: none;
    border-radius: 10px;
    cursor: pointer;
    font-size: 15px;
    font-weight: bold;
    transition: opacity 0.2s;
}

#focuspet-box button:hover, #focuspet-end-box button:hover {
    opacity: 0.85;
}

#study-btn, #start-study-btn, #back-to-study-btn, .getback-btn {
    background: #a78bfa;
    color: white;
}

#fun-btn, #start-fun-btn {
    background: #f59e0b;
    color: white;
}

#ignore-btn, .ignore-btn {
    background: #dc2626;
    color: white;
}

#focuspet-toast {
    position: fixed;
    bottom: 30px; left: 50%;
    transform: translateX(-50%);
    background: #1a1a2e;
    color: white;
    padding: 12px 24px;
    border-radius: 20px;
    font-size: 14px;
    z-index: 999999;
    box-shadow: 0 4px 20px rgba(0,0,0,0.4);
    border: 1px solid #a78bfa;
}

#focuspet-floating-btn {
    position: fixed;
    bottom: 20px;
    right: 20px;
    background: #a78bfa;
    color: white;
    padding: 12px 20px;
    border-radius: 50px;
    cursor: pointer;
    z-index: 999999;
    font-weight: bold;
    box-shadow: 0 4px 15px rgba(0,0,0,0.3);
    animation: pulse 1s infinite;
}

@keyframes pulse {
    0% { transform: scale(1); }
    50% { transform: scale(1.05); }
    100% { transform: scale(1); }
}

#focuspet-redirect-box button {
    width: 100%;
    padding: 12px;
    margin: 8px 0;
    border: none;
    border-radius: 10px;
    cursor: pointer;
    font-size: 16px;
    background: #a78bfa;
    color: white;
}
`;
document.head.appendChild(style);