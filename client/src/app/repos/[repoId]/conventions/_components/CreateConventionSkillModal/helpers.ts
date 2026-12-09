import type { Agent } from "@devdigest/shared";
import { DEFAULT_AGENT_NAME, NO_AGENT } from "./constants";

/** The agent to pre-select: the General Reviewer if present, else none. */
export function defaultAgentId(agents: Pick<Agent, "id" | "name">[] | undefined): string {
  return agents?.find((a) => a.name === DEFAULT_AGENT_NAME)?.id ?? NO_AGENT;
}
