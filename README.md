# OmniControl AI

**A local AI browser agent you control with voice and hand gestures.**

## Problem
A mouse and keyboard assume steady, mobile hands. Multi-step web tasks can be slow or impossible for people with motor or vision impairments.

## Solution
OmniControl AI is a Chrome extension with hand, head and voice control, plus an AI agent. Say one sentence and it carries out the steps.

## Features
- **AI agent:** up to 6 browser steps from one request, page summaries and questions about a page
- **Hands:** point to move, pinch to click, two fingers to scroll
- **Head and face:** move the pointer with your nose, slow blink to click
- **Voice:** "click Sign in", "show numbers", "new tab", "go back"
- **Accessibility:** tremor-friendly Steady mode, big cursor, dwell click

## Tech stack
- JavaScript, Chrome Manifest V3
- Ollama (llama3.2), running locally
- MediaPipe Hand and Face Landmarker
- Web Speech API

## Setup
1. Install [Ollama](https://ollama.com/download) and run `ollama pull llama3.2`
2. Set `OLLAMA_ORIGINS=chrome-extension://*` and restart Ollama
3. Open `chrome://extensions` and turn on Developer mode
4. Click **Load unpacked** and select the project folder
5. Click the toolbar icon and press **Start**

See [SETUP.md](SETUP.md) for Windows, macOS, Linux and troubleshooting.

## Using the agent
- Type a task in the Agent box, or
- Say "agent search solar panels and summarize the page", or
- Hold 🤘, then speak your task
- Say "agent stop" to cancel

## Responsible AI
- The agent can only use a fixed list of commands
- Steps mentioning buy, pay, delete or send are skipped
- Text on web pages is never turned into actions

## Privacy
The AI model and camera tracking run on your computer. Chrome's speech recognition may send audio to Google.

## Limitations
- Gesture accuracy depends on lighting and webcam quality
- Small local models can plan steps incorrectly
- Chrome's own pages block page control
