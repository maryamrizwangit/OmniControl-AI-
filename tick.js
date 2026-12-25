// A worker timer is not slowed down when the tracker tab is in the background.
setInterval(() => postMessage(0), 10);
