const studyBtn =
    document.getElementById("studyBtn");

const funBtn =
    document.getElementById("funBtn");

const goalInput =
    document.getElementById("goalInput");

studyBtn.addEventListener(
    "click",
    () => {

        const goal =
            goalInput.value;

        chrome.storage.local.set({

            mode: "study",

            focusGoal: goal

        });

        alert(
            "Study Mode Activated 🎯"
        );
    }
);

document.getElementById("settings-btn").onclick = () => {
    chrome.tabs.create({
        url: chrome.runtime.getURL("setup.html")
    });
};
funBtn.addEventListener(
    "click",
    () => {

        chrome.storage.local.set({

            mode: "fun"

        });

        alert(
            "Fun Time Activated 😎"
        );
    }
    
);