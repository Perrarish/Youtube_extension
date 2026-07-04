// Open setup page on first install
chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === "install") {
        chrome.tabs.create({
            url: chrome.runtime.getURL("setup.html")
        });
    }
});

// Check if API key exists — if not, open setup page
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "CHECK_API_KEY") {
        chrome.storage.local.get(["geminiApiKey"], (result) => {
            if (!result.geminiApiKey) {
                chrome.tabs.create({
                    url: chrome.runtime.getURL("setup.html")
                });
                sendResponse({ hasKey: false });
            } else {
                sendResponse({ hasKey: true });
            }
        });
        return true;
    }
});