export const DEFAULT_CONFIDENCE_THRESHOLD = 0.6;
export const VERY_SHORT_OUTPUT_CHARS = 15;

const MOCK_PREFIX_PATTERN = /^\[mock:[^\]]+\]\s*/i;

const STRONG_HEDGE_PATTERN =
  /\b(i'?m not sure|i am not sure|not certain|no certainty|not confident|cannot verify|can't verify|cannot confirm|can't confirm|i don'?t know|do not know|unable to verify|unable to confirm|just a guess|insufficient evidence|insufficient information)\b/i;

const MODERATE_HEDGE_PATTERN =
  /\b(maybe|perhaps|possibly|probably|might be|could be|appears to be|seems like|seems to|likely|i think|i believe|i guess|approximately|roughly|uncertain|unverified|speculative|presumably)\b/gi;

const PARTIAL_FAILURE_TEXT_PATTERN =
  /\b(partial(?:ly)? (?:completed|failed|succeeded)|partial failure|incomplete (?:output|response|result)|truncated|timed out partway|some steps? failed|could not complete all)\b/i;

export interface ConfidenceInput {
  text: string;
  flagged?: boolean;
  retried?: boolean;
  partialFailure?: boolean;
  confidenceOverride?: number;
}

export interface ConfidenceAssessment {
  confidence: number;
  signals: string[];
}

function clampConfidence(value: number): number {
  return Number(Math.max(0, Math.min(1, value)).toFixed(2));
}

/**
 * Evaluate heuristic confidence [0, 1] for an adapter response based on
 * hedging language, empty or very short output, partial failures, and explicit flags.
 */
export function evaluateOutputConfidence(
  input: ConfidenceInput,
): ConfidenceAssessment {
  if (input.confidenceOverride !== undefined) {
    const clamped = clampConfidence(input.confidenceOverride);
    return {
      confidence: clamped,
      signals: clamped < DEFAULT_CONFIDENCE_THRESHOLD ? ['confidence_override'] : [],
    };
  }

  const trimmed = input.text.trim();
  const signals: string[] = [];

  if (trimmed.length === 0) {
    if (input.flagged) {
      signals.push('adapter_flagged');
    }
    return {
      confidence: 0,
      signals: ['empty_output', ...signals],
    };
  }

  let score = 1;
  const semanticText = trimmed.replace(MOCK_PREFIX_PATTERN, '').trim();

  if (semanticText.length === 0) {
    signals.push('empty_output');
    score = 0;
  } else if (semanticText.length < VERY_SHORT_OUTPUT_CHARS) {
    signals.push('very_short_output');
    score -= 0.45;
  }

  if (STRONG_HEDGE_PATTERN.test(trimmed)) {
    signals.push('hedging_strong');
    score -= 0.45;
  }

  const moderateMatches = trimmed.match(MODERATE_HEDGE_PATTERN);
  if (moderateMatches && moderateMatches.length > 0) {
    const distinctCues = new Set(moderateMatches.map((m) => m.toLowerCase()));
    signals.push('hedging_language');
    score -= Math.min(0.5, distinctCues.size * 0.22);
  }

  if (PARTIAL_FAILURE_TEXT_PATTERN.test(trimmed)) {
    signals.push('partial_failure_text');
    score -= 0.45;
  }

  if (input.partialFailure) {
    signals.push('partial_failure');
    score -= 0.45;
  } else if (input.retried) {
    signals.push('retried_after_failure');
    score -= 0.25;
  }

  if (input.flagged) {
    signals.push('adapter_flagged');
    score = Math.min(score, 0.35);
  }

  return {
    confidence: clampConfidence(score),
    signals,
  };
}

/** Apply transient-retry partial failure penalty if not already scored on the result. */
export function applyRetryConfidencePenalty<
  T extends { confidence: number; confidenceSignals?: string[] },
>(result: T): T {
  const existing = result.confidenceSignals ?? [];
  if (
    existing.includes('retried_after_failure') ||
    existing.includes('partial_failure') ||
    existing.includes('confidence_override')
  ) {
    return result;
  }

  return {
    ...result,
    confidence: clampConfidence(result.confidence - 0.25),
    confidenceSignals: [...existing, 'retried_after_failure'],
  };
}
