// Lazy entry of the assistant: loaded by ui/ChatLauncher.tsx with a dynamic import on first open.
// Everything reachable from here (drawer, session, retrieval, knowledge base) lands in that lazy
// chunk; @mlc-ai/web-llm is only reachable from the engine worker, a separate file loaded on Start.
export { default } from "./ui/ChatDrawer";
