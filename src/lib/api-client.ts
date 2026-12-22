import type {
  AssessmentResultDto,
  FullResultDto,
  PreviewResultDto,
} from "@/server/serializers/assessment.serializer";
import type {
  PayResultDto,
  SaveStepResultDto,
  SessionProgressDto,
} from "@/server/services/quiz.service";
import type {
  PlanCode,
  StepKey,
  StepPayloadMap,
} from "@/server/validators/quiz.schemas";

export type {
  AssessmentResultDto,
  FullResultDto,
  PayResultDto,
  PlanCode,
  PreviewResultDto,
  SaveStepResultDto,
  SessionProgressDto,
  StepKey,
  StepPayloadMap,
};

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export class ClientApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
    credentials: "same-origin",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (data as ApiErrorEnvelope)?.error;
    throw new ClientApiError(
      res.status,
      err?.code ?? "REQUEST_FAILED",
      err?.message ?? `Request failed with status ${res.status}`,
      err?.details
    );
  }
  return data as T;
}

export async function createSession(flowVersion = "v1") {
  return requestJson<{
    sessionId: string;
    userId: string;
    flowVersion: string;
    status: "IN_PROGRESS" | "COMPLETED";
    currentStep: StepKey;
    maxReachedStep: number;
    subscriptionStatus: string;
    createdAt: string;
  }>("/api/v1/sessions", {
    method: "POST",
    body: JSON.stringify({ flowVersion }),
  });
}

export async function getCurrentSession() {
  return requestJson<{ session: SessionProgressDto | null }>(
    "/api/v1/sessions/current",
    { method: "GET" }
  );
}

export async function clearCurrentSession() {
  return requestJson<{ cleared: boolean }>("/api/v1/sessions/current", {
    method: "DELETE",
  });
}

export async function getSessionById(sessionId: string) {
  return requestJson<SessionProgressDto>(`/api/v1/sessions/${sessionId}`, {
    method: "GET",
  });
}

export async function saveStep<K extends StepKey>(
  sessionId: string,
  stepKey: K,
  payload: StepPayloadMap[K]
) {
  return requestJson<SaveStepResultDto>(
    `/api/v1/sessions/${sessionId}/steps/${stepKey}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

export async function submitSession(sessionId: string) {
  return requestJson<AssessmentResultDto>(
    `/api/v1/sessions/${sessionId}/submit`,
    {
      method: "POST",
    }
  );
}

export async function getAssessmentResult(sessionId: string) {
  return requestJson<AssessmentResultDto>(
    `/api/v1/sessions/${sessionId}/result`,
    {
      method: "GET",
      cache: "no-store",
    }
  );
}

export async function triggerMockPay(params: {
  sessionId: string;
  planCode: PlanCode;
  idempotencyKey?: string;
}) {
  return requestJson<PayResultDto>("/pay", {
    method: "POST",
    body: JSON.stringify(params),
  });
}
