const ATHENA_TOKEN_URL = process.env.ATHENA_BASE_URL
  ? `${process.env.ATHENA_BASE_URL}/oauth2/v1/token`
  : "https://api.platform.athenahealth.com/oauth2/v1/token";

const ATHENA_API_BASE = process.env.ATHENA_BASE_URL
  || "https://api.platform.athenahealth.com";

let cachedToken: { token: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 30000) {
    return cachedToken.token;
  }

  const clientId = process.env.ATHENAONE_CLIENT_ID;
  const clientSecret = process.env.ATHENAONE_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("AthenaOne credentials not configured");
  }

  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");

  const response = await fetch(ATHENA_TOKEN_URL, {
    method: "POST",
    headers: {
      "Authorization": `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials&scope=athena/service/Athenanet.MDP.*",
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`AthenaOne token request failed (${response.status}): ${errorText}`);
  }

  const data = await response.json() as { access_token: string; expires_in: number };
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in * 1000),
  };

  return cachedToken.token;
}

async function athenaFetch(path: string, options: RequestInit = {}): Promise<any> {
  const token = await getAccessToken();
  const url = `${ATHENA_API_BASE}${path}`;

  const response = await fetch(url, {
    ...options,
    headers: {
      "Authorization": `Bearer ${token}`,
      "Accept": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`AthenaOne API error (${response.status}): ${errorText}`);
  }

  return response.json();
}

export interface AthenaPatient {
  patientid: string;
  firstname: string;
  lastname: string;
  dob: string;
  sex: string;
  email: string;
  homephone: string;
  mobilephone: string;
  address1: string;
  city: string;
  state: string;
  zip: string;
  enterpriseid: string;
  guarantorfirstname?: string;
  guarantorlastname?: string;
  guarantorphone?: string;
  primaryproviderid?: string;
  status?: string;
  [key: string]: any;
}

export async function fetchAthenaPatients(
  athenaPracticeId: string,
  departmentId?: string
): Promise<AthenaPatient[]> {
  const allPatients: AthenaPatient[] = [];
  let offset = 0;
  const limit = 100;
  let hasMore = true;

  while (hasMore) {
    let path = `/v1/${athenaPracticeId}/patients?limit=${limit}&offset=${offset}`;
    if (departmentId) {
      path += `&departmentid=${departmentId}`;
    }

    try {
      const data = await athenaFetch(path);
      const patients = data.patients || [];
      allPatients.push(...patients);

      if (patients.length < limit || !data.next) {
        hasMore = false;
      } else {
        offset += limit;
      }
    } catch (error) {
      console.error(`Error fetching Athena patients at offset ${offset}:`, error);
      hasMore = false;
    }
  }

  return allPatients;
}

export async function fetchAthenaDepartments(athenaPracticeId: string): Promise<any[]> {
  try {
    const data = await athenaFetch(`/v1/${athenaPracticeId}/departments`);
    return data.departments || [];
  } catch (error) {
    console.error("Error fetching Athena departments:", error);
    return [];
  }
}

export async function testAthenaConnection(athenaPracticeId: string): Promise<{ success: boolean; message: string }> {
  try {
    await athenaFetch(`/v1/${athenaPracticeId}/ping`);
    return { success: true, message: "Connected to AthenaOne successfully" };
  } catch (error: any) {
    return { success: false, message: error.message || "Failed to connect to AthenaOne" };
  }
}

export function mapAthenaPatientToInsert(athenaPatient: AthenaPatient, practiceId: number) {
  const phone = athenaPatient.mobilephone || athenaPatient.homephone || "";
  return {
    practiceId,
    mrn: athenaPatient.enterpriseid || athenaPatient.patientid || null,
    firstName: athenaPatient.firstname || "Unknown",
    lastName: athenaPatient.lastname || "Unknown",
    dateOfBirth: athenaPatient.dob || null,
    gender: athenaPatient.sex === "F" ? "Female" : athenaPatient.sex === "M" ? "Male" : athenaPatient.sex || null,
    email: athenaPatient.email || null,
    phone: phone || null,
    address: athenaPatient.address1 || null,
    city: athenaPatient.city || null,
    state: athenaPatient.state || null,
    zipCode: athenaPatient.zip || null,
    emergencyContactName: athenaPatient.guarantorfirstname && athenaPatient.guarantorlastname
      ? `${athenaPatient.guarantorfirstname} ${athenaPatient.guarantorlastname}`
      : null,
    emergencyContactPhone: athenaPatient.guarantorphone || null,
    athenaonePatientId: athenaPatient.patientid,
    ehrSource: "athenaone",
    status: "active",
  };
}
