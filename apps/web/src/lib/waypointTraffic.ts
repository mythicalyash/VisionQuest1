import type { AgentId } from '@vision-house/shared';

interface WaypointClaim {
  readonly agentId: AgentId;
  readonly sequence: number;
}

/**
 * Simple collision courtesy coordinator:
 * only one avatar can claim a waypoint at a time; later arrivals wait.
 */
export class WaypointTrafficController {
  private readonly claims = new Map<string, WaypointClaim>();
  private sequence = 0;

  tryClaim(agentId: AgentId, waypointId: string): boolean {
    const existing = this.claims.get(waypointId);
    if (existing && existing.agentId !== agentId) {
      return false;
    }

    if (!existing) {
      this.sequence += 1;
      this.claims.set(waypointId, {
        agentId,
        sequence: this.sequence,
      });
    }
    return true;
  }

  release(agentId: AgentId, waypointId: string): void {
    const existing = this.claims.get(waypointId);
    if (existing && existing.agentId === agentId) {
      this.claims.delete(waypointId);
    }
  }

  releaseAll(agentId: AgentId): void {
    for (const [waypointId, claim] of this.claims.entries()) {
      if (claim.agentId === agentId) {
        this.claims.delete(waypointId);
      }
    }
  }

  holderOf(waypointId: string): AgentId | undefined {
    return this.claims.get(waypointId)?.agentId;
  }
}
