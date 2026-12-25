


// Global State
let isSpeaking = false;
let currentAudio = null;
let storyPart = 1;

// DOM Elements
const welcomeState = document.getElementById("welcomeState");
const storyState = document.getElementById("storyState");
const childNameInput = document.getElementById("childNameInput");
const ageSelect = document.getElementById("ageSelect");
const interestsInput = document.getElementById("interestsInput");
const lessonSelect = document.getElementById("lessonSelect");
const tellStoryBtn = document.getElementById("tellStoryBtn");
const childBadge = document.getElementById("childBadge");
const lessonBadge = document.getElementById("lessonBadge");
const storyPartLabel = document.getElementById("storyPartLabel");
const speakingBubble = document.getElementById("speakingBubble");
const storyStatus = document.getElementById("storyStatus");
const continueStoryBtn = document.getElementById("continueStoryBtn");
const newStoryBtn = document.getElementById("newStoryBtn");
const storyTextSection = document.getElementById("storyTextSection");
const storyFullText = document.getElementById("storyFullText");


// ========== UI STATE FUNCTIONS ==========

function showStoryPanel() {
    welcomeState.classList.add("hidden");
    storyState.classList.remove("hidden");

    childBadge.textContent = childNameInput.value + "'s Story";
    lessonBadge.textContent = lessonSelect.value;
    storyPartLabel.textContent = "Part 1";
    storyPart = 1;

    speakingBubble.classList.add("hidden");
    storyTextSection.classList.add("hidden");
    storyFullText.textContent = "";
    continueStoryBtn.classList.add("hidden");
    continueStoryBtn.disabled = true;
    newStoryBtn.classList.add("hidden");
    storyStatus.textContent = "Preparing your story...";
}

function enableActions() {
    continueStoryBtn.classList.remove("hidden");
    continueStoryBtn.disabled = false;
    newStoryBtn.classList.remove("hidden");
    storyStatus.textContent = "Story complete! Want to hear more?";
}

function disableActions() {
    continueStoryBtn.disabled = true;
}

function displayStoryText(response) {
    const encoded = response.headers.get("X-Story-Text");
    if (encoded) {
        // atob gives a binary string; decode it as UTF-8 to keep punctuation intact
        const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
        const text = new TextDecoder().decode(bytes);
        storyFullText.textContent = text;
        storyTextSection.classList.remove("hidden");
    }
}

function resetToWelcome() {
    isSpeaking = false;
    storyPart = 1;

    if (currentAudio) {
        currentAudio.pause();
        currentAudio = null;
    }

    childNameInput.value = "";
    ageSelect.value = "";
    interestsInput.value = "";
    lessonSelect.value = "";
    tellStoryBtn.disabled = true;

    welcomeState.classList.remove("hidden");
    storyState.classList.add("hidden");

    speakingBubble.classList.add("hidden");
}


// ========== AUDIO FUNCTIONS ==========

function handleAudioStream(response, onComplete) {
    const reader = response.body.getReader();
    const mediaSource = new MediaSource();
    const audioUrl = URL.createObjectURL(mediaSource);
    let sourceBuffer = null;
    const queue = [];          // chunks waiting to be appended, in order
    let streamDone = false;
    let started = false;
    const MIN_BUFFER_SECONDS = 0.8;

    speakingBubble.classList.remove("hidden");
    isSpeaking = true;
    storyStatus.textContent = "Luna is telling your story...";

    if (currentAudio) {
        currentAudio.pause();
        currentAudio = null;
    }
    const audio = new Audio(audioUrl);
    currentAudio = audio;

    // Start playback only once enough audio is buffered (avoids start-up stutter)
    function maybeStart() {
        if (started || !sourceBuffer || sourceBuffer.buffered.length === 0) return;
        const buffered = sourceBuffer.buffered.end(sourceBuffer.buffered.length - 1);
        if (buffered >= MIN_BUFFER_SECONDS || streamDone) {
            started = true;
            audio.play().catch(() => {});
        }
    }

    // The only place chunks are appended, so order is always preserved
    function pump() {
        if (!sourceBuffer || sourceBuffer.updating || mediaSource.readyState !== "open") return;

        if (queue.length > 0) {
            try {
                sourceBuffer.appendBuffer(queue[0]);
                queue.shift();
            } catch (e) {
                if (e.name === "QuotaExceededError" && sourceBuffer.buffered.length > 0) {
                    // Free already-played audio; "updateend" will call pump again
                    const keepFrom = audio.currentTime - 10;
                    if (keepFrom > sourceBuffer.buffered.start(0)) {
                        sourceBuffer.remove(sourceBuffer.buffered.start(0), keepFrom);
                    }
                } else {
                    console.error("appendBuffer failed:", e);
                    queue.shift();
                }
            }
        } else if (streamDone) {
            maybeStart();
            try { mediaSource.endOfStream(); } catch (e) {}
        }
    }

    function onAudioFinished() {
        isSpeaking = false;
        speakingBubble.classList.add("hidden");
        enableActions();
        URL.revokeObjectURL(audioUrl);
    }

    mediaSource.addEventListener("sourceopen", () => {
        sourceBuffer = mediaSource.addSourceBuffer("audio/mpeg");
        sourceBuffer.addEventListener("updateend", () => {
            maybeStart();
            pump();
        });
        pump();
    });

    async function readStream() {
        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                queue.push(value);   // raw MP3 bytes straight from the server
                pump();
            }
        } catch (e) {
            console.error("Audio stream error:", e);
        }
        streamDone = true;
        pump();
        if (onComplete) onComplete();
    }

    readStream();

    audio.onended = onAudioFinished;
    audio.onerror = onAudioFinished;
}


// ========== API FUNCTIONS ==========

// Local dev talks to Flask on :5000; when deployed, use same-origin relative URLs
const isLocal = ["localhost", "127.0.0.1", ""].includes(location.hostname);
const API_BASE = isLocal ? "http://127.0.0.1:5000" : "";
const startStoryApiUrl = API_BASE + "/start-story";


async function startStory() {
    showStoryPanel();

    try {
        const response = await fetch(startStoryApiUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                child_name: childNameInput.value,
                age: ageSelect.value,
                interests: interestsInput.value,
                lesson: lessonSelect.value
            })
        });
        console.log(
            "response from frontend",response
        )
        const contentType = response.headers.get("content-type");

        if (contentType && contentType.includes("audio/")) {
            displayStoryText(response);
            handleAudioStream(response, () => {});
        } else {
            const data = await response.json();
            console.log("Story:", data);
            enableActions();
        }
    } catch (error) {
        storyStatus.textContent = "Backend not connected";
    }
}

const continueStoryApiUrl = API_BASE + "/continue-story";


async function continueStory() {
    disableActions();
    storyPart += 1;
    storyPartLabel.textContent = "Part " + storyPart;
    storyStatus.textContent = "Luna is continuing the story...";

    try {
        const response = await fetch(continueStoryApiUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({})
        });

        const contentType = response.headers.get("content-type");

        if (contentType && contentType.includes("audio/")) {
            displayStoryText(response);
            handleAudioStream(response, () => {});
        } else {
            const data = await response.json();
            console.log("Continuation:", data);
            enableActions();
        }
    } catch (error) {
        storyStatus.textContent = "Connection error";
        enableActions();
    }
}


// ========== EVENT LISTENERS ==========

function checkInputs() {
    tellStoryBtn.disabled = !(childNameInput.value.trim() && ageSelect.value && interestsInput.value.trim() && lessonSelect.value);
}

childNameInput.addEventListener("input", checkInputs);
ageSelect.addEventListener("change", checkInputs);
interestsInput.addEventListener("input", checkInputs);
lessonSelect.addEventListener("change", checkInputs);

tellStoryBtn.addEventListener("click", startStory);
continueStoryBtn.addEventListener("click", continueStory);
newStoryBtn.addEventListener("click", resetToWelcome);
