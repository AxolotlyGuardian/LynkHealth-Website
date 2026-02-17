import { openai } from "./replit_integrations/audio/client";

export interface EncounterSummary {
  clinicalSummary: string;
  timeLog: {
    totalCallMinutes: number;
    billableMinutes: number;
  };
  carePlanUpdates: {
    newProblems: string[];
    medicationChanges: string[];
    patientGoals: string[];
    interventions: string[];
  };
  billingIndicators: {
    cpt99490Eligible: boolean;
    cpt99487Eligible: boolean;
    cpt99457Eligible: boolean;
    cpt99458Eligible: boolean;
    monthlyMinutesUsed: number;
  };
  riskFlags: {
    medicationNonAdherence: boolean;
    symptomEscalation: boolean;
    socialDeterminants: boolean;
    fallRisk: boolean;
    mentalHealthConcerns: boolean;
    providerEscalationNeeded: boolean;
    details: string[];
  };
  followupTasks: {
    description: string;
    priority: "high" | "medium" | "low";
    category: string;
  }[];
  aiModel: string;
}

const ENCOUNTER_SYSTEM_PROMPT = `You are a clinical documentation assistant for a Chronic Care Management (CCM) and Remote Patient Monitoring (RPM) program. You will receive a transcript of a call between a Registered Nurse (RN) care manager and a patient enrolled in CCM/RPM services.

Generate the following structured outputs in JSON format:

1. CLINICAL SUMMARY - Brief narrative summary of the encounter (2-4 sentences) suitable for inclusion in the patient's medical record.

2. TIME LOG - Total call duration in minutes and billable time (excluding non-clinical small talk).

3. CARE PLAN UPDATES - Any new problems or concerns identified, changes to medications discussed, patient goals discussed or updated, interventions performed or recommended.

4. BILLING INDICATORS - Based on the monthly minutes provided as context:
   - cpt99490Eligible: true if monthly total >= 20 min (CCM)
   - cpt99487Eligible: true if monthly total >= 60 min (complex CCM)
   - cpt99457Eligible: true if monthly total >= 20 min (RPM interactive)
   - cpt99458Eligible: true if monthly total >= 40 min (additional RPM)

5. RISK FLAGS - Flag any of the following: medication non-adherence, symptom escalation, social determinant concerns (food, housing, transportation), fall risk indicators, mental health concerns, need for provider escalation. Include specific details for each flag.

6. FOLLOW-UP TASKS - Actions the RN needs to take, referrals or appointments to schedule, information to relay to the supervising provider. Assign priority (high/medium/low) and category.

IMPORTANT RULES:
- Only include information explicitly stated in the transcript
- Never fabricate or assume clinical details not present in the conversation
- Be conservative with risk flags — only flag what is clearly indicated
- This documentation will be reviewed by a clinician before becoming part of the medical record

Respond ONLY with valid JSON matching this exact structure:
{
  "clinicalSummary": "string",
  "timeLog": { "totalCallMinutes": number, "billableMinutes": number },
  "carePlanUpdates": {
    "newProblems": ["string"],
    "medicationChanges": ["string"],
    "patientGoals": ["string"],
    "interventions": ["string"]
  },
  "billingIndicators": {
    "cpt99490Eligible": boolean,
    "cpt99487Eligible": boolean,
    "cpt99457Eligible": boolean,
    "cpt99458Eligible": boolean,
    "monthlyMinutesUsed": number
  },
  "riskFlags": {
    "medicationNonAdherence": boolean,
    "symptomEscalation": boolean,
    "socialDeterminants": boolean,
    "fallRisk": boolean,
    "mentalHealthConcerns": boolean,
    "providerEscalationNeeded": boolean,
    "details": ["string"]
  },
  "followupTasks": [
    { "description": "string", "priority": "high|medium|low", "category": "string" }
  ]
}`;

export async function generateEncounterSummary(
  transcript: string,
  programType?: string,
  monthlyMinutesSoFar: number = 0,
  callDurationMinutes: number = 0,
): Promise<EncounterSummary> {
  const contextInfo = [
    programType ? `Program: ${programType}` : "",
    `Monthly minutes logged so far: ${monthlyMinutesSoFar}`,
    callDurationMinutes > 0 ? `This call duration: ~${callDurationMinutes} minutes` : "",
  ].filter(Boolean).join("\n");

  const userPrompt = `${contextInfo}

TRANSCRIPT:
${transcript}

Generate the structured clinical summary as JSON.`;

  const model = "gpt-5-mini";

  const response = await openai.chat.completions.create({
    model,
    messages: [
      { role: "system", content: ENCOUNTER_SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ],
    response_format: { type: "json_object" },
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error("No response from AI model");
  }

  let parsed: any;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("Failed to parse AI response as JSON");
  }

  return {
    clinicalSummary: parsed.clinicalSummary || "",
    timeLog: {
      totalCallMinutes: parsed.timeLog?.totalCallMinutes || callDurationMinutes,
      billableMinutes: parsed.timeLog?.billableMinutes || 0,
    },
    carePlanUpdates: {
      newProblems: parsed.carePlanUpdates?.newProblems || [],
      medicationChanges: parsed.carePlanUpdates?.medicationChanges || [],
      patientGoals: parsed.carePlanUpdates?.patientGoals || [],
      interventions: parsed.carePlanUpdates?.interventions || [],
    },
    billingIndicators: {
      cpt99490Eligible: !!parsed.billingIndicators?.cpt99490Eligible,
      cpt99487Eligible: !!parsed.billingIndicators?.cpt99487Eligible,
      cpt99457Eligible: !!parsed.billingIndicators?.cpt99457Eligible,
      cpt99458Eligible: !!parsed.billingIndicators?.cpt99458Eligible,
      monthlyMinutesUsed: parsed.billingIndicators?.monthlyMinutesUsed || (monthlyMinutesSoFar + callDurationMinutes),
    },
    riskFlags: {
      medicationNonAdherence: !!parsed.riskFlags?.medicationNonAdherence,
      symptomEscalation: !!parsed.riskFlags?.symptomEscalation,
      socialDeterminants: !!parsed.riskFlags?.socialDeterminants,
      fallRisk: !!parsed.riskFlags?.fallRisk,
      mentalHealthConcerns: !!parsed.riskFlags?.mentalHealthConcerns,
      providerEscalationNeeded: !!parsed.riskFlags?.providerEscalationNeeded,
      details: parsed.riskFlags?.details || [],
    },
    followupTasks: (parsed.followupTasks || []).map((t: any) => ({
      description: t.description || "",
      priority: ["high", "medium", "low"].includes(t.priority) ? t.priority : "medium",
      category: t.category || "general",
    })),
    aiModel: model,
  };
}

export function isEncounterSummarizationConfigured(): boolean {
  return !!(process.env.AI_INTEGRATIONS_OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY);
}
