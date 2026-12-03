import { WebWorkerMLCEngineHandler } from "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm";

const handler = new WebWorkerMLCEngineHandler();
self.addEventListener("message", (event) => handler.onmessage(event));
