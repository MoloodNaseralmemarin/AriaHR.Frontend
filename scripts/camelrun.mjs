// Server-side camelRun integration for durable AI agents.
// Speaks the Claude Managed Agents-compatible API (beta managed-agents-2026-04-01).
// Server only: never import this file from src/ (the browser bundle).

import Anthropic from "@anthropic-ai/sdk";

// camelRun serves the Managed Agents API under /anthropic/v1/*.
// The Anthropic SDK appends /v1 itself, so the base URL must not include it.
export const CAMELRUN_BASE_URL = "https://run.camelai.com/anthropic";
export const DEFAULT_MODEL = "claude-sonnet-5-5";

export function createCamelRunClient(apiKey = process.env.CAMELRUN_API_KEY) {
  if (!apiKey) {
    throw new Error("CAMELRUN_API_KEY is not set");
  }
  return new Anthropic({ baseURL: CAMELRUN_BASE_URL, apiKey });
}

function resolveModel(model) {
  return model || process.env.CAMELRUN_MODEL || DEFAULT_MODEL;
}

// Creates a cloud environment, an agent and a session in that order.
export async function createCloudSession(client, { name = "ariahr", model } = {}) {
  const resolvedModel = resolveModel(model);
  const environment = await client.beta.environments.create({
    name,
    config: { type: "cloud" },
  });
  const agent = await client.beta.agents.create({
    name,
    model: resolvedModel,
    tools: [{ type: "agent_toolset_20260401" }],
  });
  const session = await client.beta.sessions.create({
    agent: agent.id,
    environment_id: environment.id,
  });
  return { environment, agent, session, model: resolvedModel };
}

function describeError(error) {
  if (!error) return "unknown error";
  const type = error.type ?? "error";
  const message = error.message ?? error.error ?? "";
  return message ? `${type}: ${message}` : String(type);
}

// Sends one user.message, then waits for the agent reply and a terminal idle state.
// Fails on session.error, termination, a timeout, a missing agent.message,
// or an idle stop_reason other than end_turn.
export async function sendUserMessageAndWait(client, sessionId, text, { timeoutMs = 180000 } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    // Open the stream before sending so no turn events are missed.
    const stream = await client.beta.sessions.events.stream(sessionId, {}, { signal: controller.signal });
    await client.beta.sessions.events.send(sessionId, {
      events: [{ type: "user.message", content: [{ type: "text", text }] }],
    });

    const replies = [];
    const errors = [];
    let idle = null;
    let terminal = null;

    try {
      for await (const event of stream) {
        if (event.type === "agent.message") {
          const message = (event.content ?? [])
            .filter((block) => block.type === "text")
            .map((block) => block.text)
            .join("");
          if (message.trim()) replies.push(message);
        } else if (event.type === "session.error") {
          errors.push(event.error);
        } else if (event.type === "session.status_idle") {
          idle = event;
          break;
        } else if (event.type === "session.status_terminated" || event.type === "session.deleted") {
          terminal = event.type;
          break;
        }
      }
    } catch (streamError) {
      if (timedOut) throw new Error(`Timed out after ${timeoutMs} ms waiting for session.status_idle`);
      throw streamError;
    }

    if (terminal) {
      throw new Error(`Session ended with ${terminal} before finishing the turn`);
    }
    if (!idle) {
      throw new Error("Event stream closed before session.status_idle");
    }
    if (errors.length) {
      throw new Error(`Session reported an error: ${errors.map(describeError).join("; ")}`);
    }

    const stopReason = idle.stop_reason?.type ?? "unknown";
    if (stopReason !== "end_turn") {
      throw new Error(`Turn ended with stop_reason ${stopReason}, expected end_turn`);
    }

    const reply = replies.join("\n").trim();
    if (!reply) {
      throw new Error("Turn went idle without an agent.message reply");
    }

    return { reply, messages: replies, stopReason, idleEventId: idle.id };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

// Verifies a test reply and a follow-up in the same session.
export async function verifyCamelRunSession(client, { name = "ariahr", model, log = () => {} } = {}) {
  const { environment, agent, session, model: resolvedModel } = await createCloudSession(client, { name, model });
  log(`environment: ${environment.id}`);
  log(`agent: ${agent.id} (model: ${resolvedModel})`);
  log(`session: ${session.id}`);

  const first = await sendUserMessageAndWait(client, session.id, "Reply with the single word: ready.");
  log(`first reply: ${first.reply}`);

  const followUp = await sendUserMessageAndWait(
    client,
    session.id,
    "This is a follow-up in the same session. Reply with one short sentence that includes the word camelRun.",
  );
  log(`follow-up reply: ${followUp.reply}`);

  return {
    environmentId: environment.id,
    agentId: agent.id,
    sessionId: session.id,
    model: resolvedModel,
    firstReply: first.reply,
    followUpReply: followUp.reply,
  };
}
