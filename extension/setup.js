// Open Google AI Studio
document.getElementById("open-studio-btn").onclick = () => {
    window.open("https://aistudio.google.com/apikey", "_blank");
};

// Save button — no verification, just save directly
document.getElementById("save-btn").onclick = () => {

    const key = document.getElementById("api-key-input").value.trim();
    const successMsg = document.getElementById("success-msg");
    const errorMsg = document.getElementById("error-msg");
    const saveBtn = document.getElementById("save-btn");

    // Reset messages
    successMsg.style.display = "none";
    errorMsg.style.display = "none";

    // Basic check
    if (!key) {
        showError("Please paste your API key first!");
        return;
    }

    if (key.length < 20) {
        showError("Key seems too short — please check and paste again!");
        return;
    }

    // Save directly — no API call needed
    chrome.storage.local.set({ geminiApiKey: key }, () => {
        successMsg.style.display = "block";
        saveBtn.textContent = "✅ Saved!";
    });
};

function showError(msg) {
    const errorMsg = document.getElementById("error-msg");
    errorMsg.textContent = msg;
    errorMsg.style.display = "block";
}