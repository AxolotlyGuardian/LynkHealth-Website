const TC_BASE = "https://api.secure.thoroughcare.com";
const MAX_PER_PAGE = 1000;
const RATE_LIMIT_DELAY = 200;
const MAX_CONCURRENT_REQUESTS = 3;

let activeRequests = 0;
const requestQueue: Array<{ resolve: () => void }> = [];

async function acquireSlot(): Promise<void> {
  if (activeRequests < MAX_CONCURRENT_REQUESTS) {
    activeRequests++;
    return;
  }
  return new Promise<void>((resolve) => {
    requestQueue.push({ resolve });
  });
}

function releaseSlot(): void {
  activeRequests--;
  if (requestQueue.length > 0 && activeRequests < MAX_CONCURRENT_REQUESTS) {
    activeRequests++;
    const next = requestQueue.shift()!;
    next.resolve();
  }
}

let cachedToken: { token: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60000) {
    return cachedToken.token;
  }

  const clientId = process.env.THOROUGHCARE_CLIENT_ID;
  const clientSecret = process.env.THOROUGHCARE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("ThoroughCare API credentials not configured. Ensure THOROUGHCARE_CLIENT_ID and THOROUGHCARE_CLIENT_SECRET environment variables are set.");
  }

  const res = await fetch(`${TC_BASE}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=client_credentials&client_id=${encodeURIComponent(clientId)}&client_secret=${encodeURIComponent(clientSecret)}`,
  });

  if (!res.ok) {
    throw new Error(`ThoroughCare auth failed: ${res.status}`);
  }

  const data = await res.json();
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  return cachedToken.token;
}

const MAX_RETRIES = 8;

async function tcFetch(path: string, params?: Record<string, string>, retryCount: number = 0): Promise<any> {
  await acquireSlot();
  try {
    const token = await getAccessToken();
    const url = new URL(`${TC_BASE}${path}`);
    if (params) {
      Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    }

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });

    if (res.status === 429) {
      releaseSlot();
      if (retryCount >= MAX_RETRIES) {
        throw new Error(`ThoroughCare API rate limit exceeded after ${MAX_RETRIES} retries for ${path}`);
      }
      const resetHeader = res.headers.get("X-RateLimit-Reset");
      let baseWait = 3000;
      if (resetHeader) {
        const resetTime = new Date(resetHeader).getTime();
        if (!isNaN(resetTime)) {
          baseWait = Math.max(1000, resetTime - Date.now());
        }
      }
      const backoffMs = Math.min(baseWait + (retryCount * 2000), 30000);
      console.log(`[TC API] Rate limited on ${path}, retry ${retryCount + 1}/${MAX_RETRIES} in ${backoffMs}ms`);
      await sleep(backoffMs);
      return tcFetch(path, params, retryCount + 1);
    }

    if (!res.ok) {
      const body = await res.text();
      releaseSlot();
      throw new Error(`ThoroughCare API error ${res.status}: ${body}`);
    }

    const data = await res.json();
    releaseSlot();
    return data;
  } catch (err: any) {
    if (!err.message?.includes("rate limit") && !err.message?.includes("ThoroughCare API error")) {
      releaseSlot();
    }
    throw err;
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface FHIRBundle {
  resourceType: string;
  type: string;
  entry?: Array<{ fullUrl?: string; resource: any }>;
  link?: Array<{ relation: string; url: string }>;
}

async function fetchAllPages(
  path: string,
  params?: Record<string, string>,
  onProgress?: (page: number, totalPages: number) => void,
  maxPages?: number
): Promise<any[]> {
  const allEntries: any[] = [];
  let page = 1;
  let totalPages: number | null = null;

  while (true) {
    const pageParams = { ...params, _count: String(MAX_PER_PAGE), page: String(page) };
    const data: FHIRBundle = await tcFetch(path, pageParams);

    if (totalPages === null) {
      const lastLink = data.link?.find((l) => l.relation === "last");
      if (lastLink) {
        const match = lastLink.url.match(/page=(\d+)/);
        totalPages = match ? parseInt(match[1]) : null;
      }
    }

    if (data.entry) {
      allEntries.push(...data.entry.map((e) => e.resource));
    }

    onProgress?.(page, totalPages || page);

    const hasNext = data.link?.some((l) => l.relation === "next");
    if (!hasNext) break;
    if (maxPages && page >= maxPages) {
      console.log(`[TC API] Reached maxPages limit (${maxPages}) for ${path} with ${allEntries.length} records. More data may exist.`);
      break;
    }

    page++;
    await sleep(RATE_LIMIT_DELAY);
  }

  return allEntries;
}

export async function fetchOrganizations(): Promise<any[]> {
  return fetchAllPages("/v1/Organization");
}

export async function fetchEnrollments(
  onProgress?: (page: number, total: number) => void,
  params?: Record<string, string>
): Promise<any[]> {
  return fetchAllPages("/v1/EpisodeOfCare", params, onProgress);
}

export async function fetchEnrollmentsForOrg(
  orgId: number,
  onProgress?: (page: number, total: number) => void
): Promise<any[]> {
  return fetchAllPages("/v1/EpisodeOfCare", { organization: String(orgId) }, onProgress);
}

export async function fetchTasksForPeriod(
  startDate: string,
  endDate: string,
  onProgress?: (page: number, total: number) => void
): Promise<any[]> {
  return fetchAllPages(
    "/v1/Task",
    { _lastUpdated: `ge${startDate},lt${endDate}` },
    onProgress
  );
}

export async function fetchClaimsForPeriod(
  startDate: string,
  endDate: string,
  onProgress?: (page: number, total: number) => void
): Promise<any[]> {
  return fetchAllPages(
    "/v1/Claim",
    { _lastUpdated: `ge${startDate},lt${endDate}` },
    onProgress
  );
}

export async function fetchAllClaims(
  onProgress?: (page: number, total: number) => void
): Promise<any[]> {
  return fetchAllPages(
    "/v1/Claim",
    {},
    onProgress
  );
}

export async function fetchPractitioners(): Promise<any[]> {
  return fetchAllPages("/v1/Practitioner");
}

export async function fetchPatientCount(): Promise<number> {
  const data = await tcFetch("/v1/Patient", { _count: "1" });
  const lastLink = data.link?.find((l: any) => l.relation === "last");
  if (lastLink) {
    const match = lastLink.url.match(/page=(\d+)/);
    return match ? parseInt(match[1]) : 0;
  }
  return 0;
}

export async function fetchPatientsForOrg(orgId: number): Promise<any[]> {
  return fetchAllPages("/v1/Patient", { managingOrganization: `Organization/${orgId}` });
}

export async function fetchCarePlansForPatient(patientId: string): Promise<string[]> {
  try {
    const data = await tcFetch("/v1/CarePlan", { patient_id: patientId });
    const programs: string[] = [];
    if (data.entry) {
      for (const entry of data.entry) {
        const code = entry.resource?.category?.[0]?.coding?.[0]?.code;
        if (code) programs.push(code.toUpperCase());
      }
    }
    if (programs.length === 0 && data.entry?.length > 0) {
      console.log(`[TC CarePlan] Patient ${patientId}: ${data.entry.length} CarePlan entries but no program codes extracted`);
    }
    return programs;
  } catch (err: any) {
    console.log(`[TC CarePlan] Error fetching CarePlans for patient ${patientId}: ${err.message}`);
    return [];
  }
}

export async function fetchCarePlansForPatientsBatch(
  patientIds: string[],
  onProgress?: (completed: number, total: number) => void
): Promise<Map<string, string[]>> {
  const results = new Map<string, string[]>();
  const BATCH_SIZE = 8;

  for (let i = 0; i < patientIds.length; i += BATCH_SIZE) {
    const batch = patientIds.slice(i, i + BATCH_SIZE);
    const promises = batch.map(async (pid) => {
      const programs = await fetchCarePlansForPatient(pid);
      results.set(pid, programs);
    });
    await Promise.all(promises);
    onProgress?.(Math.min(i + BATCH_SIZE, patientIds.length), patientIds.length);
    if (i + BATCH_SIZE < patientIds.length) {
      await sleep(RATE_LIMIT_DELAY * 2);
    }
  }

  return results;
}

export interface TCCarePlanNote {
  noteId: string;
  authorRef: string;
  noteDate: string;
  text: string;
}

export interface TCCarePlanDetail {
  tcPatientId: string;
  programCode: string;
  status: string;
  title: string;
  conditions: Array<{ description: string; code?: string }>;
  goals: Array<{ description: string; status: string }>;
  activities: Array<{ description: string; status: string; type: string }>;
  notes: TCCarePlanNote[];
}

export async function fetchFullCarePlans(
  onProgress?: (page: number, total: number) => void
): Promise<TCCarePlanDetail[]> {
  const resources = await fetchAllPages(
    "/v1/CarePlan",
    {},
    onProgress,
    200
  );

  const results: TCCarePlanDetail[] = [];
  for (const resource of resources) {
    if (resource.resourceType !== "CarePlan") continue;

    const patientRef = resource.subject?.reference || "";
    const tcPatientId = patientRef.replace("Patient/", "");
    if (!tcPatientId) continue;

    const programCode = resource.category?.[0]?.coding?.[0]?.code?.toUpperCase() || "";
    const status = resource.status || "active";
    const title = resource.title || `${programCode} Care Plan`;

    const conditions: TCCarePlanDetail["conditions"] = [];
    if (resource.addresses) {
      for (const addr of resource.addresses) {
        if (addr.display) {
          conditions.push({ description: addr.display, code: addr.reference?.split("/")?.[1] });
        }
      }
    }

    const goals: TCCarePlanDetail["goals"] = [];
    if (resource.goal) {
      for (const g of resource.goal) {
        if (g.display) {
          goals.push({ description: g.display, status: "active" });
        }
      }
    }

    const activities: TCCarePlanDetail["activities"] = [];
    if (resource.activity) {
      for (const act of resource.activity) {
        const desc = act.detail?.description || act.detail?.code?.text || act.plannedActivityReference?.display || "";
        if (!desc) continue;
        const actStatus = act.detail?.status || act.outcomeCodeableConcept?.[0]?.coding?.[0]?.code || "in-progress";
        const actType = act.detail?.kind || act.detail?.category?.coding?.[0]?.code || "intervention";
        activities.push({ description: desc, status: actStatus, type: actType });
      }
    }

    const notes: TCCarePlanNote[] = [];
    if (resource.note) {
      for (const n of resource.note) {
        notes.push({
          noteId: String(n.id || ""),
          authorRef: n.author?.reference || "",
          noteDate: n.time || "",
          text: n.text || "",
        });
      }
    }

    results.push({ tcPatientId, programCode, status, title, conditions, goals, activities, notes });
  }

  return results;
}

export async function fetchAllGoals(
  onProgress?: (page: number, total: number) => void
): Promise<Array<{ tcPatientId: string; description: string; status: string; targetDate?: string; category?: string; conditionName?: string }>> {
  try {
    const resources = await fetchAllPages("/v1/Goal", {}, onProgress, 200);
    const results: Array<{ tcPatientId: string; description: string; status: string; targetDate?: string; category?: string; conditionName?: string }> = [];
    for (const resource of resources) {
      if (resource.resourceType !== "Goal") continue;
      const patientRef = resource.subject?.reference || "";
      const tcPatientId = patientRef.replace("Patient/", "");
      if (!tcPatientId) continue;
      const desc = resource.description?.text || resource.description?.coding?.[0]?.display || "";
      if (!desc) continue;
      const status = resource.lifecycleStatus || resource.achievementStatus?.coding?.[0]?.code || "active";
      const targetDate = resource.target?.[0]?.dueDate;
      const category = resource.category?.[0]?.coding?.[0]?.display || resource.category?.[0]?.text;
      const conditionName = resource.addresses?.[0]?.display || resource.addresses?.[0]?.reference?.split("/")?.[1] || undefined;
      results.push({ tcPatientId, description: desc, status, targetDate, category, conditionName });
    }
    return results;
  } catch (err: any) {
    console.log(`[TC Goals] Error fetching goals: ${err.message}`);
    return [];
  }
}

export async function fetchAllConditions(
  onProgress?: (page: number, total: number) => void
): Promise<Array<{ tcPatientId: string; description: string; icdCode?: string; status: string; onsetDate?: string; category?: string; isCurrent?: boolean; isPatientReported?: boolean; isAssessment?: boolean }>> {
  try {
    const resources = await fetchAllPages("/v1/Condition", {}, onProgress, 200);
    const results: Array<{ tcPatientId: string; description: string; icdCode?: string; status: string; onsetDate?: string; category?: string; isCurrent?: boolean; isPatientReported?: boolean; isAssessment?: boolean }> = [];
    for (const resource of resources) {
      if (resource.resourceType !== "Condition") continue;
      const patientRef = resource.subject?.reference || "";
      const tcPatientId = patientRef.replace("Patient/", "");
      if (!tcPatientId) continue;
      const desc = resource.code?.text || resource.code?.coding?.[0]?.display || "";
      if (!desc) continue;
      const icdCode = resource.code?.coding?.find((c: any) => c.system?.includes("icd"))?.code;
      const status = resource.clinicalStatus?.coding?.[0]?.code || "active";
      const onsetDate = resource.onsetDateTime || resource.onsetPeriod?.start;
      const category = resource.category?.[0]?.coding?.[0]?.display;
      const verificationStatus = resource.verificationStatus?.coding?.[0]?.code || "";
      const categories = (resource.category || []).map((c: any) => c.coding?.[0]?.code?.toLowerCase() || "");
      const isCurrent = status === "active";
      const isPatientReported = categories.includes("patient-reported") || resource.asserter?.reference?.startsWith("Patient/") || false;
      const isAssessment = verificationStatus === "confirmed" || categories.includes("encounter-diagnosis") || categories.includes("assessment") || false;
      results.push({ tcPatientId, description: desc, icdCode, status, onsetDate, category, isCurrent, isPatientReported, isAssessment });
    }
    return results;
  } catch (err: any) {
    console.log(`[TC Conditions] Error fetching conditions: ${err.message}`);
    return [];
  }
}

export async function fetchCarePlanDetailsForPatient(tcPatientId: string): Promise<TCCarePlanDetail[]> {
  let data = await tcFetch("/v1/CarePlan", { patient_id: tcPatientId });
  if (!data.entry || data.entry.length === 0) {
    data = await tcFetch("/v1/CarePlan", { patient: `Patient/${tcPatientId}` });
  }
  const results: TCCarePlanDetail[] = [];
  if (!data.entry) return results;

  for (const entry of data.entry) {
    const resource = entry.resource;
    if (!resource || resource.resourceType !== "CarePlan") continue;

    const programCode = resource.category?.[0]?.coding?.[0]?.code?.toUpperCase() || "";
    const status = resource.status || "active";
    const title = resource.title || `${programCode} Care Plan`;

    const conditions: TCCarePlanDetail["conditions"] = [];
    if (resource.addresses) {
      for (const addr of resource.addresses) {
        if (addr.display) {
          conditions.push({ description: addr.display, code: addr.reference?.split("/")?.[1] });
        }
      }
    }

    const goals: TCCarePlanDetail["goals"] = [];
    if (resource.goal) {
      for (const g of resource.goal) {
        if (g.display) {
          goals.push({ description: g.display, status: "active" });
        }
      }
    }

    const activities: TCCarePlanDetail["activities"] = [];
    if (resource.activity) {
      for (const act of resource.activity) {
        const desc = act.detail?.description || act.detail?.code?.text || act.plannedActivityReference?.display || "";
        if (!desc) continue;
        const actStatus = act.detail?.status || act.outcomeCodeableConcept?.[0]?.coding?.[0]?.code || "in-progress";
        const actType = act.detail?.kind || act.detail?.category?.coding?.[0]?.code || "intervention";
        activities.push({ description: desc, status: actStatus, type: actType });
      }
    }

    const notes: TCCarePlanNote[] = [];
    if (resource.note) {
      for (const n of resource.note) {
        notes.push({
          noteId: String(n.id || ""),
          authorRef: n.author?.reference || "",
          noteDate: n.time || "",
          text: n.text || "",
        });
      }
    }

    results.push({ tcPatientId, programCode, status, title, conditions, goals, activities, notes });
  }
  return results;
}

export async function fetchGoalsForPatient(tcPatientId: string): Promise<Array<{ description: string; status: string; targetDate?: string; category?: string; conditionName?: string }>> {
  const tryFetch = async (params: Record<string, string>): Promise<any> => {
    const data = await tcFetch("/v1/Goal", params);
    if (data?.entry?.length > 0) return data;
    return null;
  };

  try {
    const allEntries: any[] = [];
    const categories = ["nursing", "behavioral", "clinical"];

    for (const category of categories) {
      try {
        const data = await tryFetch({ patient_id: tcPatientId, category });
        if (data?.entry) {
          console.log(`[TC API] Goals found: ${data.entry.length} entries (category=${category})`);
          allEntries.push(...data.entry);
        }
      } catch (err: any) {
        if (!err.message?.includes("500")) {
          console.log(`[TC API] Goal fetch failed (category=${category}): ${err.message?.substring(0, 150)}`);
        }
      }
    }

    if (allEntries.length === 0) {
      console.log(`[TC API] Goal endpoint returned no data for patient ${tcPatientId} (TC Goal API may be unavailable)`);
    }

    const results: Array<{ description: string; status: string; targetDate?: string; category?: string; conditionName?: string }> = [];
    if (allEntries.length === 0) {
      return results;
    }

    const seenDescs = new Set<string>();
    for (const entry of allEntries) {
      const resource = entry.resource;
      if (!resource || resource.resourceType !== "Goal") continue;
      const desc = resource.description?.text || resource.description?.coding?.[0]?.display || "";
      if (!desc || seenDescs.has(desc)) continue;
      seenDescs.add(desc);
      const status = resource.lifecycleStatus || resource.achievementStatus?.coding?.[0]?.code || "active";
      const targetDate = resource.target?.[0]?.dueDate;
      const category = resource.category?.[0]?.coding?.[0]?.display || resource.category?.[0]?.text;
      const conditionName = resource.addresses?.[0]?.display || resource.addresses?.[0]?.reference?.split("/")?.[1] || undefined;
      if (!conditionName) {
        console.log(`[TC API] Goal "${desc.substring(0, 50)}" has no addresses field, raw keys: ${Object.keys(resource).join(',')}`);
      }
      results.push({ description: desc, status, targetDate, category, conditionName });
    }
    console.log(`[TC API] Total goals parsed for patient ${tcPatientId}: ${results.length}`);
    return results;
  } catch (err: any) {
    console.error(`[TC API] Error fetching goals for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchConditionsForPatient(tcPatientId: string): Promise<Array<{ description: string; icdCode?: string; status: string; onsetDate?: string; isCurrent?: boolean; isPatientReported?: boolean; isAssessment?: boolean }>> {
  const tryFetch = async (params: Record<string, string>): Promise<any> => {
    try {
      const data = await tcFetch("/v1/Condition", params);
      if (data?.entry?.length > 0) return data;
      return null;
    } catch { return null; }
  };

  const parseEntries = (entries: any[]): Array<{ description: string; icdCode?: string; status: string; onsetDate?: string; isCurrent?: boolean; isPatientReported?: boolean; isAssessment?: boolean }> => {
    const results: Array<{ description: string; icdCode?: string; status: string; onsetDate?: string; isCurrent?: boolean; isPatientReported?: boolean; isAssessment?: boolean }> = [];
    for (const entry of entries) {
      const resource = entry.resource;
      if (!resource || resource.resourceType !== "Condition") continue;
      const desc = resource.code?.text || resource.code?.coding?.[0]?.display || "";
      if (!desc) continue;
      const icdCode = resource.code?.coding?.find((c: any) => c.system?.includes("icd"))?.code;
      const status = resource.clinicalStatus?.coding?.[0]?.code || "active";
      const onsetDate = resource.onsetDateTime || resource.onsetPeriod?.start;
      const verificationStatus = resource.verificationStatus?.coding?.[0]?.code || "";
      const categories = (resource.category || []).map((c: any) => c.coding?.[0]?.code?.toLowerCase() || "");
      const isCurrent = status === "active";
      const isPatientReported = categories.includes("patient-reported") || resource.asserter?.reference?.startsWith("Patient/") || false;
      const isAssessment = verificationStatus === "confirmed" || categories.includes("encounter-diagnosis") || categories.includes("assessment") || false;
      results.push({ description: desc, icdCode, status, onsetDate, isCurrent, isPatientReported, isAssessment });
    }
    return results;
  };

  try {
    const data = await tryFetch({ patient: tcPatientId })
      || await tryFetch({ patient_id: tcPatientId })
      || await tryFetch({ patient: `Patient/${tcPatientId}` });
    if (!data?.entry) return [];
    const results = parseEntries(data.entry);
    console.log(`[TC API] Conditions for patient ${tcPatientId}: ${results.length} (active: ${results.filter(c => c.status === "active").length}, other: ${results.filter(c => c.status !== "active").length})`);
    return results;
  } catch (err: any) {
    console.error(`[TC API] Error fetching conditions for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchEnrollmentsForPatient(tcPatientId: string): Promise<Array<{ programCode: string; status: string; tcEpisodeId: string; periodStart?: string; periodEnd?: string }>> {
  const tryFetch = async (params: Record<string, string>): Promise<any> => {
    try {
      const data = await tcFetch("/v1/EpisodeOfCare", params);
      if (data?.entry?.length > 0) return data;
      return null;
    } catch { return null; }
  };

  try {
    const data = await tryFetch({ patient: tcPatientId })
      || await tryFetch({ patient_id: tcPatientId })
      || await tryFetch({ patient: `Patient/${tcPatientId}` });
    const results: Array<{ programCode: string; status: string; rawTcStatus: string; tcEpisodeId: string; periodStart?: string; periodEnd?: string }> = [];
    if (!data?.entry) return results;
    for (const entry of data.entry) {
      const resource = entry.resource;
      if (!resource) continue;
      const programCode = resource.type?.coding?.[0]?.code?.toUpperCase();
      if (!programCode) continue;
      const rawTcStatus = resource.status || "";
      const status = rawTcStatus.toLowerCase() === "active" ? "enrolled" : "inactive";
      results.push({
        programCode,
        status,
        rawTcStatus,
        tcEpisodeId: String(resource.id || ""),
        periodStart: resource.period?.start || undefined,
        periodEnd: resource.period?.end || undefined,
      });
    }
    return results;
  } catch (err: any) {
    console.error(`[TC API] Error fetching enrollments for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchMedicationsForPatient(tcPatientId: string): Promise<Array<{ name: string; dosage?: string; frequency?: string; status: string; prescribedBy?: string; startDate?: string; route?: string; source?: string; reasonTaken?: string }>> {
  const tryFetch = async (path: string, params: Record<string, string>): Promise<any> => {
    try {
      const data = await tcFetch(path, params);
      if (data?.entry?.length > 0) return data;
      return null;
    } catch (err: any) {
      console.log(`[TC API] Medications attempt ${path} with ${JSON.stringify(params)} failed: ${err.message}`);
      return null;
    }
  };

  try {
    const attempts = [
      () => tryFetch("/v1/MedicationRequest", { patient: tcPatientId }),
      () => tryFetch("/v1/MedicationRequest", { patient_id: tcPatientId }),
      () => tryFetch("/v1/MedicationRequest", { patient: `Patient/${tcPatientId}` }),
      () => tryFetch("/v1/MedicationRequest", { subject: `Patient/${tcPatientId}` }),
      () => tryFetch("/v1/MedicationStatement", { patient: tcPatientId }),
      () => tryFetch("/v1/MedicationStatement", { patient_id: tcPatientId }),
      () => tryFetch("/v1/MedicationStatement", { subject: `Patient/${tcPatientId}` }),
    ];

    let data: any = null;
    for (const attempt of attempts) {
      data = await attempt();
      if (data) {
        console.log(`[TC API] Medications found with ${data.entry.length} entries`);
        break;
      }
    }

    const results: Array<{ name: string; dosage?: string; frequency?: string; status: string; prescribedBy?: string; startDate?: string; route?: string; source?: string; reasonTaken?: string }> = [];
    if (!data?.entry) return results;
    for (const entry of data.entry) {
      const resource = entry.resource;
      if (!resource) continue;
      let name = resource.medication?.concept?.text
        || resource.medication?.concept?.coding?.[0]?.display
        || resource.medicationCodeableConcept?.text
        || resource.medicationCodeableConcept?.coding?.[0]?.display
        || resource.medicationReference?.display
        || resource.medication?.text
        || resource.medication?.coding?.[0]?.display
        || resource.code?.text
        || resource.code?.coding?.[0]?.display
        || "";
      if (!name && resource.contained?.[0]) {
        const contained = resource.contained[0];
        name = contained.code?.text || contained.code?.coding?.[0]?.display || contained.name || "";
      }
      if (!name) {
        console.log(`[TC API] Medication entry with no extractable name, type=${resource.resourceType}, keys=${JSON.stringify(Object.keys(resource))}`);
        continue;
      }
      const status = resource.status || "active";
      const dosageObj = resource.dosage && !Array.isArray(resource.dosage) ? resource.dosage : null;
      const dosageInst = resource.dosageInstruction?.[0] || (Array.isArray(resource.dosage) ? resource.dosage[0] : null) || dosageObj;
      const dosage = dosageInst?.doseAndRate?.[0]?.doseQuantity
        ? `${dosageInst.doseAndRate[0].doseQuantity.value} ${dosageInst.doseAndRate[0].doseQuantity.unit || ""}`.trim()
        : dosageInst?.doseQuantity
          ? `${dosageInst.doseQuantity.value} ${dosageInst.doseQuantity.unit || ""}`.trim()
          : dosageInst?.text || undefined;
      let frequency: string | undefined;
      if (dosageInst?.doseAndRate?.[0]?.rateQuantity?.unit) {
        frequency = dosageInst.doseAndRate[0].rateQuantity.unit;
      } else if (dosageInst?.timing?.code?.text) {
        frequency = dosageInst.timing.code.text;
      } else if (dosageInst?.timing?.repeat?.frequency && dosageInst?.timing?.repeat?.period) {
        frequency = `${dosageInst.timing.repeat.frequency}x per ${dosageInst.timing.repeat.period} ${dosageInst.timing.repeat.periodUnit || ""}`.trim();
      } else if (dosageInst?.text && !dosage) {
        frequency = dosageInst.text;
      }
      const route = dosageInst?.route?.text || dosageInst?.route?.coding?.[0]?.display || undefined;
      const prescribedBy = resource.requester?.display || resource.informationSource?.display || resource.recorder?.display || undefined;
      const startDate = resource.authoredOn || resource.effectivePeriod?.start || resource.dateAsserted || undefined;
      const source = (resource.meta?.source || resource.reportedBoolean) ? "clinical_network" : "manual";
      const reasonTaken = resource.reasonCode?.[0]?.text || resource.reasonCode?.[0]?.coding?.[0]?.display || undefined;
      results.push({ name, dosage, frequency, status, prescribedBy, startDate, route, source, reasonTaken });
    }
    return results;
  } catch (err: any) {
    console.error(`[TC API] Error fetching medications for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchAllergiesForPatient(tcPatientId: string): Promise<Array<{ allergen: string; reaction?: string; severity?: string; status: string; category?: string; dateIdentified?: string; source?: string }>> {
  const tryFetch = async (path: string, params: Record<string, string>): Promise<any> => {
    try {
      const data = await tcFetch(path, params);
      if (data?.entry?.length > 0) return data;
      return null;
    } catch (err: any) {
      console.log(`[TC API] Allergies attempt ${path} with ${JSON.stringify(params)} failed: ${err.message}`);
      return null;
    }
  };

  try {
    const attempts = [
      () => tryFetch("/v1/AllergyIntolerance", { patient: tcPatientId }),
      () => tryFetch("/v1/AllergyIntolerance", { patient_id: tcPatientId }),
      () => tryFetch("/v1/AllergyIntolerance", { patient: `Patient/${tcPatientId}` }),
      () => tryFetch("/v1/AllergyIntolerance", { subject: `Patient/${tcPatientId}` }),
    ];

    let data: any = null;
    for (const attempt of attempts) {
      data = await attempt();
      if (data) {
        console.log(`[TC API] Allergies found with ${data.entry.length} entries`);
        break;
      }
    }

    const results: Array<{ allergen: string; reaction?: string; severity?: string; status: string; category?: string; dateIdentified?: string; source?: string }> = [];
    if (!data?.entry) return results;
    for (const entry of data.entry) {
      const resource = entry.resource;
      if (!resource) continue;
      let allergen = resource.reaction?.substance?.text
        || resource.reaction?.substance?.coding?.[0]?.display
        || resource.code?.text
        || resource.code?.coding?.[0]?.display
        || resource.substance?.text
        || resource.substance?.coding?.[0]?.display
        || "";
      if (!allergen && Array.isArray(resource.reaction)) {
        const r0 = resource.reaction[0];
        allergen = r0?.substance?.text || r0?.substance?.coding?.[0]?.display || "";
      }
      if (!allergen) {
        console.log(`[TC API] Allergy entry with no extractable name, type=${resource.resourceType}, keys=${JSON.stringify(Object.keys(resource))}`);
        continue;
      }
      const reactionEntry = Array.isArray(resource.reaction) ? resource.reaction[0] : resource.reaction;
      const reaction = reactionEntry?.description
        || reactionEntry?.manifestation?.[0]?.coding?.[0]?.display
        || reactionEntry?.manifestation?.[0]?.text
        || undefined;
      const severity = reactionEntry?.severity || resource.criticality || undefined;
      const status = (typeof resource.clinicalStatus === "string" ? resource.clinicalStatus : resource.clinicalStatus?.coding?.[0]?.code) || "active";
      const category = (typeof resource.category === "string" ? resource.category : resource.category?.[0]) || undefined;
      const dateIdentified = resource.onsetDateTime || resource.recordedDate || undefined;
      const source = resource.meta?.source || "manual";
      results.push({ allergen, reaction, severity, status, category, dateIdentified, source });
    }
    return results;
  } catch (err: any) {
    console.error(`[TC API] Error fetching allergies for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchProceduresForPatient(tcPatientId: string): Promise<Array<{ description: string; code?: string; codeSystem?: string; status: string; performedDate?: string; performer?: string; category?: string }>> {
  const tryFetch = async (path: string, params: Record<string, string>): Promise<any> => {
    try {
      const data = await tcFetch(path, params);
      if (data?.entry?.length > 0) return data;
      return null;
    } catch (err: any) {
      console.log(`[TC API] Procedures attempt ${path} with ${JSON.stringify(params)} failed: ${err.message}`);
      return null;
    }
  };

  try {
    const attempts = [
      () => tryFetch("/v1/Procedure", { patient: tcPatientId }),
      () => tryFetch("/v1/Procedure", { patient_id: tcPatientId }),
      () => tryFetch("/v1/Procedure", { patient: `Patient/${tcPatientId}` }),
      () => tryFetch("/v1/Procedure", { subject: `Patient/${tcPatientId}` }),
    ];

    let data: any = null;
    for (const attempt of attempts) {
      data = await attempt();
      if (data) break;
    }

    const results: Array<{ description: string; code?: string; codeSystem?: string; status: string; performedDate?: string; performer?: string; category?: string }> = [];
    if (!data?.entry) return results;
    for (const entry of data.entry) {
      const resource = entry.resource;
      if (!resource || resource.resourceType !== "Procedure") continue;
      const description = resource.code?.text
        || resource.code?.coding?.[0]?.display
        || "";
      if (!description) continue;
      const coding = resource.code?.coding?.[0];
      const code = coding?.code;
      const codeSystem = coding?.system;
      const status = resource.status || "completed";
      const performedDate = resource.performedDateTime || resource.performedPeriod?.start || undefined;
      const performer = resource.performer?.[0]?.actor?.display || undefined;
      const category = resource.category?.coding?.[0]?.display || resource.category?.text || undefined;
      results.push({ description, code, codeSystem, status, performedDate, performer, category });
    }
    return results;
  } catch (err: any) {
    console.error(`[TC API] Error fetching procedures for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchEncountersForPatient(tcPatientId: string): Promise<Array<{ encounterType: string; status: string; description?: string; startDate?: string; endDate?: string; provider?: string; location?: string; reasonCode?: string; reasonDisplay?: string }>> {
  const tryFetch = async (path: string, params: Record<string, string>): Promise<any> => {
    try {
      const data = await tcFetch(path, params);
      if (data?.entry?.length > 0) return data;
      return null;
    } catch { return null; }
  };

  try {
    let data = await tryFetch("/v1/Encounter", { patient: tcPatientId })
      || await tryFetch("/v1/Encounter", { patient_id: tcPatientId })
      || await tryFetch("/v1/Encounter", { patient: `Patient/${tcPatientId}` });
    const results: Array<{ encounterType: string; status: string; description?: string; startDate?: string; endDate?: string; provider?: string; location?: string; reasonCode?: string; reasonDisplay?: string }> = [];
    if (!data?.entry) return results;
    for (const entry of data.entry) {
      const resource = entry.resource;
      if (!resource || resource.resourceType !== "Encounter") continue;
      const encounterType = resource.type?.[0]?.coding?.[0]?.display
        || resource.type?.[0]?.text
        || resource.class?.display
        || resource.class?.code
        || "office-visit";
      const status = resource.status || "finished";
      const description = resource.reasonCode?.[0]?.text || resource.type?.[0]?.text || undefined;
      const startDate = resource.period?.start || undefined;
      const endDate = resource.period?.end || undefined;
      const provider = resource.participant?.[0]?.individual?.display || undefined;
      const location = resource.location?.[0]?.location?.display || undefined;
      const reasonCode = resource.reasonCode?.[0]?.coding?.[0]?.code || undefined;
      const reasonDisplay = resource.reasonCode?.[0]?.coding?.[0]?.display || resource.reasonCode?.[0]?.text || undefined;
      results.push({ encounterType, status, description, startDate, endDate, provider, location, reasonCode, reasonDisplay });
    }
    return results;
  } catch (err: any) {
    console.error(`[TC API] Error fetching encounters for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

function normalizeVitalType(rawType: string, unit?: string, loincCode?: string): string {
  const lower = rawType.toLowerCase();
  const bpCodes = ["85354-9", "55284-4"];
  if (loincCode && bpCodes.includes(loincCode)) return "Blood Pressure";
  if (lower.includes("blood pressure") || lower.includes("bp ")) return "Blood Pressure";
  if (lower.includes("systolic") || lower.includes("diastolic")) return "Blood Pressure";
  if (lower === "mmhg" && !lower.includes("glucose")) return "Blood Pressure";
  if (lower.includes("body weight") || lower.includes("weight")) return "Body Weight";
  if (lower === "bmi" || lower.includes("body mass index")) return "BMI";
  if (lower.includes("heart rate") || lower.includes("pulse") || lower === "bpm") return "Pulse";
  if (lower.includes("blood glucose") || lower.includes("glucose")) return "Blood Glucose";
  if (lower.includes("body height") || lower.includes("height")) return "Body Height";
  if (lower.includes("body temperature") || lower.includes("temperature")) return "Body Temperature";
  if (lower.includes("respiratory rate")) return "Respiratory Rate";
  if (lower.includes("oxygen saturation") || lower.includes("spo2")) return "Oxygen Saturation";
  if (lower.includes("hemoglobin a1c") || lower.includes("hba1c")) return "Hemoglobin A1c";
  if (lower.includes("cholesterol")) {
    if (lower.includes("hdl")) return "Cholesterol HDL";
    if (lower.includes("ldl")) return "Cholesterol LDL";
    return "Cholesterol";
  }
  if (lower.includes("triglyceride")) return "Triglycerides";
  return rawType;
}

export async function fetchObservationsForPatient(tcPatientId: string): Promise<Array<{ type: string; value: string; unit?: string; date?: string; category?: string }>> {
  try {
    let data = await tcFetch("/v1/Observation", { patient_id: tcPatientId });
    if (!data.entry || data.entry.length === 0) {
      data = await tcFetch("/v1/Observation", { patient: `Patient/${tcPatientId}` });
    }
    const results: Array<{ type: string; value: string; unit?: string; date?: string; category?: string }> = [];
    if (!data.entry) return results;
    for (const entry of data.entry) {
      const resource = entry.resource;
      if (!resource || resource.resourceType !== "Observation") continue;
      const rawType = resource.code?.text
        || resource.code?.coding?.[0]?.display
        || "";
      if (!rawType) continue;
      const loincCode = resource.code?.coding?.[0]?.code || "";
      const date = resource.effectiveDateTime || resource.effectivePeriod?.start || resource.issued || undefined;
      const category = resource.category?.[0]?.coding?.[0]?.display || resource.category?.[0]?.text || undefined;

      if (resource.component && resource.component.length > 0) {
        const systolicComp = resource.component.find((c: any) => {
          const code = c.code?.coding?.[0]?.code || "";
          const text = (c.code?.text || c.code?.coding?.[0]?.display || "").toLowerCase();
          return code === "8480-6" || text.includes("systolic");
        });
        const diastolicComp = resource.component.find((c: any) => {
          const code = c.code?.coding?.[0]?.code || "";
          const text = (c.code?.text || c.code?.coding?.[0]?.display || "").toLowerCase();
          return code === "8462-4" || text.includes("diastolic");
        });
        if (systolicComp && diastolicComp) {
          const sysVal = systolicComp.valueQuantity?.value ?? "";
          const diaVal = diastolicComp.valueQuantity?.value ?? "";
          if (sysVal !== "" && diaVal !== "") {
            results.push({ type: "Blood Pressure", value: `${sysVal} / ${diaVal}`, unit: "mmHg", date, category });
            continue;
          }
        }
        for (const comp of resource.component) {
          const compType = comp.code?.text || comp.code?.coding?.[0]?.display || rawType;
          const compVal = comp.valueQuantity?.value ?? comp.valueString ?? "";
          if (compVal === "") continue;
          const compUnit = comp.valueQuantity?.unit || undefined;
          results.push({ type: normalizeVitalType(compType, compUnit, loincCode), value: `${compVal}`, unit: compUnit, date, category });
        }
        continue;
      }

      let value = "";
      let unit: string | undefined;
      if (resource.valueQuantity) {
        value = `${resource.valueQuantity.value}`;
        unit = resource.valueQuantity.unit || undefined;
      } else if (resource.valueString) {
        value = resource.valueString;
      } else if (resource.valueCodeableConcept) {
        value = resource.valueCodeableConcept.text || resource.valueCodeableConcept.coding?.[0]?.display || "";
      }
      if (!value) continue;
      const type = normalizeVitalType(rawType, unit, loincCode);
      results.push({ type, value, unit, date, category });
    }
    return results;
  } catch (err: any) {
    console.error(`[TC API] Error fetching observations for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchTasksForPatient(tcPatientId: string): Promise<any[]> {
  // IMPORTANT: TC's /v1/Task API does NOT reliably filter by patient across pagination pages.
  // Fetching all pages returns the entire system's task corpus attributed to the wrong patient,
  // which causes catastrophic data corruption. Use single-page (first-page only) fetch and
  // post-filter by the task's actual patient reference to ensure correctness.
  const patientRef = `Patient/${tcPatientId}`;
  try {
    const data = await tcFetch("/v1/Task", { patient: patientRef, _count: "500" });
    const tasks = (data.entry || []).map((e: any) => e.resource).filter(Boolean);
    const filtered = tasks.filter((task: any) =>
      task.for?.reference === patientRef || task.subject?.reference === patientRef
    );
    if (filtered.length > 0) return filtered;
    // Try alternate parameter if first returned nothing useful
    const data2 = await tcFetch("/v1/Task", { for: patientRef, _count: "500" });
    const tasks2 = (data2.entry || []).map((e: any) => e.resource).filter(Boolean);
    return tasks2.filter((task: any) =>
      task.for?.reference === patientRef || task.subject?.reference === patientRef
    );
  } catch (err: any) {
    console.error(`[TC API] Error fetching tasks for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchCareTeamsForPatient(tcPatientId: string): Promise<any[]> {
  try {
    const data = await tcFetch("/v1/CareTeam", { patient_id: tcPatientId });
    if (!data.entry || data.entry.length === 0) return [];
    return data.entry.map((e: any) => {
      const r = e.resource;
      if (!r || r.resourceType !== "CareTeam") return null;
      const participants = (r.participant || []).map((p: any) => ({
        role: p.role?.text || "unknown",
        name: p.member?.display || p.member?.reference || "Unknown",
        reference: p.member?.reference || null,
      }));
      return {
        id: String(r.id),
        name: r.name || "Care Team",
        category: r.category?.coding?.[0]?.code || "primary",
        participants,
        lastUpdated: r.meta?.lastUpdated || null,
      };
    }).filter(Boolean);
  } catch (err: any) {
    console.error(`[TC API] Error fetching care teams for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchAllAppointments(
  onProgress?: (page: number, total: number) => void
): Promise<any[]> {
  const resources = await fetchAllPages("/v1/Appointment", {}, onProgress, 5000);
  const results: any[] = [];
  for (const resource of resources) {
    if (resource.resourceType !== "Appointment") continue;
    const patientRef = resource.participant?.find((p: any) => p.actor?.reference?.startsWith("Patient/"))?.actor?.reference || "";
    const tcPatientId = patientRef.replace("Patient/", "");
    const participant = resource.participant?.find((p: any) => !p.actor?.reference?.startsWith("Patient/"));
    results.push({
      tcPatientId,
      id: String(resource.id),
      status: resource.status || "unknown",
      serviceType: resource.serviceType?.coding?.[0]?.code || resource.serviceType?.coding?.[0]?.display || null,
      startDate: resource.start || null,
      description: resource.description || null,
      comment: resource.comment || null,
      participantName: participant?.actor?.display || participant?.actor?.text || null,
      participantRole: participant?.type?.[0]?.coding?.[0]?.code || null,
      lastUpdated: resource.meta?.lastUpdated || null,
    });
  }
  console.log(`[TC Appointments] Fetched ${results.length} appointments from ${resources.length} resources`);
  return results;
}

export async function fetchAppointmentsForPatient(tcPatientId: string): Promise<any[]> {
  try {
    let allEntries: any[] = [];
    let page = 1;
    let hasMore = true;
    while (hasMore) {
      const data = await tcFetch("/v1/Appointment", { patient_id: tcPatientId, _count: "100", page: String(page) });
      if (data.entry && data.entry.length > 0) {
        allEntries = allEntries.concat(data.entry);
        const lastLink = data.link?.find((l: any) => l.relation === "last");
        const lastPage = lastLink?.url ? parseInt(new URL(lastLink.url).searchParams.get("page") || "1") : page;
        hasMore = page < lastPage;
        page++;
      } else {
        hasMore = false;
      }
    }
    return allEntries.map((e: any) => {
      const r = e.resource;
      if (!r || r.resourceType !== "Appointment") return null;
      const participant = r.participant?.[0];
      return {
        id: String(r.id),
        status: r.status || "unknown",
        serviceType: r.serviceType?.coding?.[0]?.code || r.serviceType?.coding?.[0]?.display || null,
        startDate: r.start || null,
        description: r.description || null,
        comment: r.comment || null,
        participantName: participant?.actor?.display || participant?.actor?.text || null,
        participantRole: participant?.type?.[0]?.coding?.[0]?.code || null,
        lastUpdated: r.meta?.lastUpdated || null,
      };
    }).filter(Boolean);
  } catch (err: any) {
    console.error(`[TC API] Error fetching appointments for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchClinicalImpressionsForPatient(tcPatientId: string): Promise<any[]> {
  try {
    let allEntries: any[] = [];
    let page = 1;
    let hasMore = true;
    while (hasMore) {
      const data = await tcFetch("/v1/ClinicalImpression", { patient_id: tcPatientId, _count: "100", page: String(page) });
      if (data.entry && data.entry.length > 0) {
        allEntries = allEntries.concat(data.entry);
        const lastLink = data.link?.find((l: any) => l.relation === "last");
        const lastPage = lastLink?.url ? parseInt(new URL(lastLink.url).searchParams.get("page") || "1") : page;
        hasMore = page < lastPage;
        page++;
      } else {
        hasMore = false;
      }
    }
    return allEntries.map((e: any) => {
      const r = e.resource;
      if (!r || r.resourceType !== "ClinicalImpression") return null;
      const program = r.supportingInfo?.find((s: any) => s.system === "program")?.value || null;
      const problemInfo = r.supportingInfo?.find((s: any) => s.type === "problem");
      const notes = (r.note || []).map((n: any) => n.text || "").filter(Boolean).join("\n");
      return {
        id: String(r.id),
        status: r.status || "unknown",
        description: r.description || null,
        date: r.date || null,
        practitionerRef: r.practitioner?.reference || null,
        program,
        problemRef: problemInfo?.display || problemInfo?.reference || null,
        notes: notes || null,
        lastUpdated: r.meta?.lastUpdated || null,
      };
    }).filter(Boolean);
  } catch (err: any) {
    console.error(`[TC API] Error fetching clinical impressions for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchDocumentReferencesForPatient(tcPatientId: string): Promise<any[]> {
  try {
    let allEntries: any[] = [];
    let page = 1;
    let hasMore = true;
    while (hasMore) {
      const data = await tcFetch("/v1/DocumentReference", { patient_id: tcPatientId, _count: "100", page: String(page) });
      if (data.entry && data.entry.length > 0) {
        allEntries = allEntries.concat(data.entry);
        const lastLink = data.link?.find((l: any) => l.relation === "last");
        const lastPage = lastLink?.url ? parseInt(new URL(lastLink.url).searchParams.get("page") || "1") : page;
        hasMore = page < lastPage;
        page++;
      } else {
        hasMore = false;
      }
    }
    return allEntries.map((e: any) => {
      const r = e.resource;
      if (!r || r.resourceType !== "DocumentReference") return null;
      return {
        id: String(r.id),
        documentType: r.type?.coding?.[0]?.code || r.type?.coding?.[0]?.display || "Unknown",
        status: r.status || "current",
        description: r.description || null,
        date: r.date || null,
        authorRef: r.author?.reference || null,
        contentUrl: r.content?.attachment?.url || null,
        lastUpdated: r.meta?.lastUpdated || null,
      };
    }).filter(Boolean);
  } catch (err: any) {
    console.error(`[TC API] Error fetching document references for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchFlagsForPatient(tcPatientId: string): Promise<any[]> {
  try {
    let allEntries: any[] = [];
    let page = 1;
    let hasMore = true;
    while (hasMore) {
      const data = await tcFetch("/v1/Flag", { patient_id: tcPatientId, _count: "100", page: String(page) });
      if (data.entry && data.entry.length > 0) {
        allEntries = allEntries.concat(data.entry);
        const lastLink = data.link?.find((l: any) => l.relation === "last");
        const lastPage = lastLink?.url ? parseInt(new URL(lastLink.url).searchParams.get("page") || "1") : page;
        hasMore = page < lastPage;
        page++;
      } else {
        hasMore = false;
      }
    }
    if (allEntries.length > 0) {
      const sample = allEntries[0]?.resource;
      if (sample) {
        console.log(`[TC API] Flag sample keys: ${Object.keys(sample).join(', ')}`);
        console.log(`[TC API] Flag sample: ${JSON.stringify(sample).substring(0, 500)}`);
      }
      const subjects = new Set(allEntries.map((e: any) => e.resource?.subject?.reference).filter(Boolean));
      console.log(`[TC API] Flag unique subjects: ${Array.from(subjects).join(', ')} (total entries: ${allEntries.length})`);
      const statuses = allEntries.reduce((acc: Record<string, number>, e: any) => {
        const s = e.resource?.status || "unknown";
        acc[s] = (acc[s] || 0) + 1;
        return acc;
      }, {});
      console.log(`[TC API] Flag statuses: ${JSON.stringify(statuses)}`);
    }

    const patientRef = `Patient/${tcPatientId}`;
    return allEntries.map((e: any) => {
      const r = e.resource;
      if (!r || r.resourceType !== "Flag") return null;
      const subjectRef = r.subject?.reference;
      if (subjectRef && subjectRef !== patientRef && subjectRef !== tcPatientId) {
        return null;
      }
      const codeObj = r.code;
      let codeText = null;
      if (typeof codeObj === "string") {
        codeText = codeObj;
      } else if (codeObj) {
        codeText = codeObj.text || codeObj.coding?.[0]?.display || codeObj.coding?.[0]?.code || JSON.stringify(codeObj);
      }
      return {
        id: String(r.id),
        code: codeText,
        status: r.status || "active",
        category: r.category?.[0]?.coding?.[0]?.display || null,
        period: r.period ? { start: r.period.start, end: r.period.end } : null,
        lastUpdated: r.meta?.lastUpdated || null,
      };
    }).filter(Boolean);
  } catch (err: any) {
    console.error(`[TC API] Error fetching flags for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchRiskAssessmentsForPatient(tcPatientId: string): Promise<any[]> {
  try {
    let allEntries: any[] = [];
    let page = 1;
    let hasMore = true;
    while (hasMore) {
      const data = await tcFetch("/v1/RiskAssessment", { patient_id: tcPatientId, _count: "100", page: String(page) });
      if (data.entry && data.entry.length > 0) {
        allEntries = allEntries.concat(data.entry);
        const lastLink = data.link?.find((l: any) => l.relation === "last");
        const lastPage = lastLink?.url ? parseInt(new URL(lastLink.url).searchParams.get("page") || "1") : page;
        hasMore = page < lastPage;
        page++;
      } else {
        hasMore = false;
      }
    }
    return allEntries.map((e: any) => {
      const r = e.resource;
      if (!r || r.resourceType !== "RiskAssessment") return null;
      return {
        id: String(r.id),
        status: r.status || "unknown",
        date: r.occuranceDateTime || r.occurrenceDateTime || null,
        reason: r.reason?.[0]?.code || null,
        basisValue: r.basis?.[0]?.value || null,
        severityCode: r.code?.coding?.[0]?.code || null,
        lastUpdated: r.meta?.lastUpdated || null,
      };
    }).filter(Boolean);
  } catch (err: any) {
    console.error(`[TC API] Error fetching risk assessments for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchClaimsForPatient(tcPatientId: string): Promise<any[]> {
  try {
    let allEntries: any[] = [];
    let page = 1;
    let hasMore = true;
    while (hasMore) {
      const data = await tcFetch("/v1/Claim", { patient_id: tcPatientId, _count: "100", page: String(page) });
      if (data.entry && data.entry.length > 0) {
        allEntries = allEntries.concat(data.entry);
        const lastLink = data.link?.find((l: any) => l.relation === "last");
        const lastPage = lastLink?.url ? parseInt(new URL(lastLink.url).searchParams.get("page") || "1") : page;
        hasMore = page < lastPage;
        page++;
      } else {
        hasMore = false;
      }
    }
    return allEntries.map((e: any) => {
      const r = e.resource;
      if (!r || r.resourceType !== "Claim") return null;
      const diagnoses = (r.diagnosis || []).map((d: any) => ({
        text: d.text || d.coding?.[0]?.display || "",
        code: d.coding?.[0]?.code || "",
      }));
      const procedures = (r.procedure || []).map((p: any) => ({
        code: p.concept?.coding?.[0]?.code || "",
        display: p.concept?.coding?.[0]?.display || "",
        multiplier: p.concept?.coding?.[0]?.multiplier || 1,
      }));
      const submittedInfo = r.supportingInfo?.[0]?.valueString || null;
      const careTeamRef = r.careTeam?.[0]?.reference || null;
      return {
        id: String(r.id),
        status: r.status || "unknown",
        createdDate: r.created || null,
        billablePeriodStart: r.billablePeriod?.start || null,
        billablePeriodEnd: r.billablePeriod?.end || null,
        providerRef: r.provider?.reference || null,
        careTeamRef,
        diagnoses: JSON.stringify(diagnoses),
        procedures: JSON.stringify(procedures),
        submittedInfo,
        lastUpdated: r.meta?.lastUpdated || null,
      };
    }).filter(Boolean);
  } catch (err: any) {
    console.error(`[TC API] Error fetching claims for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchCoverageForPatient(tcPatientId: string): Promise<Array<{
  insuranceType: string;
  payerName: string;
  memberId?: string;
  groupNumber?: string;
  planName?: string;
  effectiveDate?: string;
  terminationDate?: string;
  status: string;
  payerId?: string;
}>> {
  try {
    const data = await tcFetch("/v1/Coverage", { patient_id: String(tcPatientId) });
    if (!data.entry || data.entry.length === 0) return [];
    const results: Array<{
      insuranceType: string;
      payerName: string;
      memberId?: string;
      groupNumber?: string;
      planName?: string;
      effectiveDate?: string;
      terminationDate?: string;
      status: string;
      payerId?: string;
    }> = [];
    let idx = 0;
    for (const entry of data.entry) {
      const resource = entry.resource;
      if (!resource || resource.resourceType !== "Coverage") continue;
      idx++;
      const insuranceType = idx === 1 ? "primary" : idx === 2 ? "secondary" : "tertiary";

      const insuranceNameId = resource.identifier?.find((id: any) => id.system === "insurance-name");
      const payerName = insuranceNameId?.value
        || resource.payor?.[0]?.display
        || resource.class?.[0]?.name
        || "Unknown Payer";

      const subscriberIdEntry = Array.isArray(resource.subscriberId)
        ? resource.subscriberId.find((s: any) => s.system === "policy-id") || resource.subscriberId[0]
        : null;
      const memberId = subscriberIdEntry?.value
        || (typeof resource.subscriberId === "string" ? resource.subscriberId : undefined)
        || resource.identifier?.find((id: any) => id.system !== "insurance-name")?.value
        || undefined;

      const groupNumber = resource.class?.find((c: any) => c.type?.coding?.[0]?.code === "group")?.value || undefined;
      const planName = resource.class?.find((c: any) => c.type?.coding?.[0]?.code === "plan")?.name
        || resource.type?.text
        || resource.type?.coding?.[0]?.display
        || resource.kind
        || undefined;
      const effectiveDate = resource.period?.start || undefined;
      const terminationDate = resource.period?.end || undefined;
      const status = resource.status || "active";
      const payerId = resource.payor?.[0]?.identifier?.value || undefined;
      results.push({ insuranceType, payerName, memberId, groupNumber, planName, effectiveDate, terminationDate, status, payerId });
    }
    return results;
  } catch (err: any) {
    console.error(`[TC API] Error fetching coverage for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchPatientDemographics(tcPatientId: string): Promise<{
  firstName?: string;
  lastName?: string;
  middleName?: string;
  dateOfBirth?: string;
  gender?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  careManagerName?: string;
  primaryProviderName?: string;
  department?: string;
  ehrId?: string;
  riskLevel?: string;
  insuranceName?: string;
  insurancePolicyId?: string;
  flags?: string[];
} | null> {
  try {
    const data = await tcFetch(`/v1/Patient/${tcPatientId}`);
    if (!data || data.resourceType !== "Patient") return null;
    const name = data.name?.[0];
    const firstName = name?.given?.[0] || undefined;
    const lastName = name?.family || undefined;
    const middleName = name?.given?.[1] || undefined;
    const dateOfBirth = data.birthDate || undefined;
    const gender = data.gender || undefined;
    const phoneEntry = data.telecom?.find((t: any) => t.system === "phone");
    const emailEntry = data.telecom?.find((t: any) => t.system === "email");
    const phone = phoneEntry?.value || undefined;
    const email = emailEntry?.value || undefined;
    const addr = data.address?.[0];
    const address = addr?.line?.join(", ") || undefined;
    const city = addr?.city || undefined;
    const state = addr?.state || undefined;
    const zipCode = addr?.postalCode || undefined;

    const gpRef = data.generalPractitioner?.[0];
    const primaryProviderName = gpRef?.display || undefined;

    const cmExt = data.extension?.find((e: any) =>
      e.url?.includes("care-manager") || e.url?.includes("careManager")
    );
    const careManagerName = cmExt?.valueReference?.display || cmExt?.valueString || undefined;

    const deptExt = data.extension?.find((e: any) => e.url === "department");
    const managingOrg = deptExt?.value || data.managingOrganization?.display || undefined;

    const ehrIdEntry = data.identifier?.find((id: any) => {
      const typeCode = id.type?.coding?.[0]?.code || "";
      return typeCode === "MR" || typeCode === "PI" || id.system?.includes("ehr");
    });
    const ehrId = ehrIdEntry?.value || data.identifier?.[0]?.value || undefined;

    const riskExt = data.extension?.find((e: any) =>
      e.url?.includes("risk") || e.url?.includes("Risk")
    );
    const riskLevel = riskExt?.valueString || riskExt?.valueCodeableConcept?.text || undefined;

    const insExt = data.extension?.find((e: any) =>
      e.url?.includes("insurance") || e.url?.includes("coverage") || e.url?.includes("payer")
    );
    const insuranceName = insExt?.valueString || insExt?.valueReference?.display || undefined;
    const policyExt = data.extension?.find((e: any) =>
      e.url?.includes("policy") || e.url?.includes("member-id")
    );
    const insurancePolicyId = policyExt?.valueString || undefined;

    const flagsExt = data.extension?.find((e: any) => e.url === "flags");
    let flags: string[] = [];
    if (flagsExt) {
      if (Array.isArray(flagsExt.value)) {
        flags = flagsExt.value.filter((f: any) => typeof f === "string");
      } else if (typeof flagsExt.value === "string") {
        flags = [flagsExt.value];
      } else if (typeof flagsExt.valueString === "string") {
        flags = [flagsExt.valueString];
      } else if (Array.isArray(flagsExt.extension)) {
        flags = flagsExt.extension
          .map((e: any) => e.valueString || e.valueCoding?.display || e.valueCoding?.code || e.value)
          .filter((f: any) => typeof f === "string");
      } else if (flagsExt.valueCodeableConcept) {
        const display = flagsExt.valueCodeableConcept.text || flagsExt.valueCodeableConcept.coding?.[0]?.display;
        if (display) flags = [display];
      }
    }
    if (flags.length > 0) {
      console.log(`[TC API] Patient ${tcPatientId} has ${flags.length} flags from extension: ${flags.join(', ')}`);
    } else if (flagsExt) {
      console.log(`[TC API] Patient ${tcPatientId} has flags extension but could not parse: ${JSON.stringify(flagsExt).substring(0, 300)}`);
    }

    return {
      firstName, lastName, middleName, dateOfBirth, gender, phone, email,
      address, city, state, zipCode,
      careManagerName, primaryProviderName, department: managingOrg, ehrId,
      riskLevel, insuranceName, insurancePolicyId, flags,
    };
  } catch (err: any) {
    console.error(`[TC API] Error fetching demographics for patient ${tcPatientId}: ${err.message}`);
    return null;
  }
}

export async function fetchImmunizationsForPatient(tcPatientId: string): Promise<Array<{ name: string; date?: string; status: string; site?: string; route?: string; doseQuantity?: string; performer?: string; lotNumber?: string; expirationDate?: string; source?: string }>> {
  try {
    let data = await tcFetch("/v1/Immunization", { patient_id: tcPatientId });
    if (!data?.entry || data.entry.length === 0) {
      data = await tcFetch("/v1/Immunization", { patient: `Patient/${tcPatientId}` });
    }
    const results: Array<{ name: string; date?: string; status: string; site?: string; route?: string; doseQuantity?: string; performer?: string; lotNumber?: string; expirationDate?: string; source?: string }> = [];
    if (!data?.entry) return results;
    for (const entry of data.entry) {
      const resource = entry.resource;
      if (!resource) continue;
      const name = resource.vaccineCode?.text
        || resource.vaccineCode?.coding?.[0]?.display
        || resource.vaccineCode?.coding?.[0]?.code
        || "";
      if (!name) continue;
      const date = resource.occurrenceDateTime || resource.occurrenceString || resource.recorded || undefined;
      const status = resource.status || "completed";
      const site = resource.site?.text || resource.site?.coding?.[0]?.display || undefined;
      const route = resource.route?.text || resource.route?.coding?.[0]?.display || undefined;
      const doseQuantity = resource.doseQuantity ? `${resource.doseQuantity.value || ""} ${resource.doseQuantity.unit || ""}`.trim() : undefined;
      const performer = resource.performer?.[0]?.actor?.display || undefined;
      const lotNumber = resource.lotNumber || undefined;
      const expirationDate = resource.expirationDate || undefined;
      const source = resource.reportOrigin?.text || resource.reportOrigin?.coding?.[0]?.display || (resource.primarySource ? "primary" : "reported") || undefined;
      results.push({ name, date, status, site, route, doseQuantity, performer, lotNumber, expirationDate, source });
    }
    console.log(`[TC API] Fetched ${results.length} immunizations for patient ${tcPatientId}`);
    return results;
  } catch (err: any) {
    console.error(`[TC API] Error fetching immunizations for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchDiagnosticReportsForPatient(tcPatientId: string): Promise<Array<{ name: string; status: string; date?: string; category?: string; conclusion?: string; performer?: string; code?: string }>> {
  try {
    let data = await tcFetch("/v1/DiagnosticReport", { patient_id: tcPatientId });
    if (!data?.entry || data.entry.length === 0) {
      data = await tcFetch("/v1/DiagnosticReport", { patient: `Patient/${tcPatientId}` });
    }
    const results: Array<{ name: string; status: string; date?: string; category?: string; conclusion?: string; performer?: string; code?: string }> = [];
    if (!data?.entry) return results;
    for (const entry of data.entry) {
      const resource = entry.resource;
      if (!resource) continue;
      const name = resource.code?.text
        || resource.code?.coding?.[0]?.display
        || "";
      if (!name) continue;
      const status = resource.status || "final";
      const date = resource.effectiveDateTime || resource.effectivePeriod?.start || resource.issued || undefined;
      const category = resource.category?.[0]?.text || resource.category?.[0]?.coding?.[0]?.display || undefined;
      const conclusion = resource.conclusion || undefined;
      const performer = resource.performer?.[0]?.display || resource.resultsInterpreter?.[0]?.display || undefined;
      const code = resource.code?.coding?.[0]?.code || undefined;
      results.push({ name, status, date, category, conclusion, performer, code });
    }
    console.log(`[TC API] Fetched ${results.length} diagnostic reports (lab results) for patient ${tcPatientId}`);
    return results;
  } catch (err: any) {
    console.error(`[TC API] Error fetching diagnostic reports for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function fetchScreeningsForPatient(tcPatientId: string): Promise<Array<{ name: string; status: string; date?: string; score?: string; interpretation?: string; performer?: string }>> {
  try {
    let data = await tcFetch("/v1/QuestionnaireResponse", { patient_id: tcPatientId });
    if (!data?.entry || data.entry.length === 0) {
      data = await tcFetch("/v1/QuestionnaireResponse", { patient: `Patient/${tcPatientId}` });
    }
    if (!data?.entry || data.entry.length === 0) {
      data = await tcFetch("/v1/QuestionnaireResponse", { subject: `Patient/${tcPatientId}` });
    }
    const results: Array<{ name: string; status: string; date?: string; score?: string; interpretation?: string; performer?: string }> = [];
    if (!data?.entry) return results;
    for (const entry of data.entry) {
      const resource = entry.resource;
      if (!resource) continue;
      const name = resource.questionnaire
        || resource.identifier?.[0]?.value
        || resource._questionnaire?.extension?.[0]?.valueString
        || `Screening ${resource.id || ""}`;
      const status = resource.status || "completed";
      const date = resource.authored || resource.meta?.lastUpdated || undefined;
      let score: string | undefined;
      let interpretation: string | undefined;
      if (resource.item) {
        for (const item of resource.item) {
          const text = (item.text || "").toLowerCase();
          if (text.includes("score") || text.includes("total")) {
            score = item.answer?.[0]?.valueInteger?.toString() || item.answer?.[0]?.valueDecimal?.toString() || item.answer?.[0]?.valueString || undefined;
          }
          if (text.includes("interpretation") || text.includes("result") || text.includes("risk")) {
            interpretation = item.answer?.[0]?.valueString || item.answer?.[0]?.valueCoding?.display || undefined;
          }
        }
      }
      const performer = resource.author?.display || undefined;
      results.push({ name, status, date, score, interpretation, performer });
    }
    console.log(`[TC API] Fetched ${results.length} screenings for patient ${tcPatientId}`);
    return results;
  } catch (err: any) {
    console.error(`[TC API] Error fetching screenings for patient ${tcPatientId}: ${err.message}`);
    return [];
  }
}

export async function testConnection(): Promise<{ success: boolean; message: string }> {
  try {
    await getAccessToken();
    const orgs = await tcFetch("/v1/Organization", { _count: "1" });
    return { success: true, message: `Connected. Found organizations.` };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}
