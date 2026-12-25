# Setup and User Guide

## You need
- Google Chrome (desktop), a webcam and a microphone
- [Ollama](https://ollama.com/download) for the AI agent (about 2 GB for the model)

## 1. Install the model
    ollama pull llama3.2

## 2. Let the extension talk to Ollama
Set `OLLAMA_ORIGINS` to `chrome-extension://*`, then restart Ollama.

**Windows:** run this in Command Prompt, quit Ollama from the system tray, then open it again.

    setx OLLAMA_ORIGINS "chrome-extension://*"

**macOS:** run this, then quit and reopen Ollama.

    launchctl setenv OLLAMA_ORIGINS "chrome-extension://*"

**Linux:** run `sudo systemctl edit ollama`, add the lines below, then run `sudo systemctl restart ollama`.

    [Service]
    Environment="OLLAMA_ORIGINS=chrome-extension://*"

## 3. Load the extension
1. Unzip the project.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the `OmniControlAI` folder.

The tracking files (`lib/`, `model/`) are included. Only if they are missing, run `node setup.mjs`.

## 4. First run
1. Follow the welcome tour and allow the camera and microphone.
2. Click the OmniControl AI toolbar icon and press **Start**.
3. Keep that tab open while you use it.

## 5. Use the AI agent
| Way | How |
|---|---|
| Type | Enter a task in the Agent box and press Run |
| Voice | Say "agent" followed by your task |
| Gesture | Hold 🤘 for about 1 second, then speak within 10 seconds |
| Cancel | Say "agent stop" (stops before the next step) |

Try these:
- "open youtube and scroll down"
- "search solar panels, then summarize the page"
- "ask what is this page about"

The agent runs up to 6 steps. It skips steps that mention buying, paying, deleting or sending.

## 6. Everyday controls
- Point to move, pinch to click, two fingers to scroll, open palm held to pause.
- Say "click Sign in", "show numbers", "go back", "new tab" or "head mode".
- The full gesture list is in `README.md`.

## Troubleshooting
| Problem | Fix |
|---|---|
| Ollama is not running | Run `ollama serve` or open the Ollama app |
| Ollama blocked the extension | Repeat step 2 and fully restart Ollama |
| No model | Run `ollama pull llama3.2` |
| Voice not working | Allow the microphone; voice needs internet in most Chrome setups |
| Nothing happens on a page | Reload the page; Chrome's own pages block page control |
| Agent is slow | The first request loads the model; wait, or use a smaller model |
