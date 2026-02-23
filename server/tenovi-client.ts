const TENOVI_API_KEY = process.env.TENOVI_API_KEY;
const TENOVI_BASE_URL = "https://api2.tenovi.com/clients/lynk-healthcare/hwi";

async function tenoviFetch(path: string, params?: Record<string, string>): Promise<any> {
  if (!TENOVI_API_KEY) {
    throw new Error("TENOVI_API_KEY is not configured");
  }

  let url = `${TENOVI_BASE_URL}${path}`;
  if (params) {
    const searchParams = new URLSearchParams(params);
    url += `?${searchParams.toString()}`;
  }

  const response = await fetch(url, {
    headers: {
      "Authorization": `Api-Key ${TENOVI_API_KEY}`,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Tenovi API error ${response.status}: ${text}`);
  }

  return response.json();
}

export interface TenoviDevice {
  id: string;
  hwi_device_id: string;
  status: string;
  connected_on: string | null;
  unlinked_on: string | null;
  last_measurement: string | null;
  device: {
    id: string;
    name: string;
    hardware_uuid: string | null;
    sensor_code: string;
    sensor_id: string;
    device_type: string;
    model_number: string;
    fulfillment_request?: {
      created: string;
      shipping_status: string;
      shipping_name: string;
      shipping_address: string;
      shipping_city: string;
      shipping_state: string;
      shipping_zip_code: string;
      shipping_tracking_link: string | null;
      shipped_on: string | null;
      delivered_on: string | null;
      fulfilled: boolean;
    };
  };
  patient_id: string;
  patient: {
    external_id: string;
    name: string;
    phone_number: string;
    email: string | null;
  };
  properties: Array<{ id: string; key: string; value: string }>;
}

export interface TenoviMeasurement {
  metric: string;
  device_name: string;
  hwi_device_id: string;
  patient_id: string;
  hardware_uuid: string;
  sensor_code: string;
  value_1: string;
  value_2: string;
  created: string;
  timestamp: string;
  timezone_offset: number;
  estimated_timestamp: boolean;
}

export interface TenoviDeviceType {
  id: string;
  name: string;
  client_sku: string;
  stock_type: string;
  metrics: Array<{
    name: string;
    primary_units: string;
    primary_display_name: string;
    secondary_units: string;
    secondary_display_name: string;
    unified_display_name: string;
    type: string;
  }>;
  sensor_code: string;
  image: string | null;
  up_front_cost: number;
  shipping_cost: number;
  monthly_cost: number;
  in_stock: boolean;
}

export async function fetchTenoviDevicesForPatient(tcPatientId: string): Promise<TenoviDevice[]> {
  const data = await tenoviFetch("/hwi-devices/", { "patient__external_id": tcPatientId });
  return Array.isArray(data) ? data : [];
}

export async function fetchTenoviMeasurementsForPatient(
  tcPatientId: string,
  options?: { limit?: number }
): Promise<TenoviMeasurement[]> {
  const data = await tenoviFetch(`/patients/${tcPatientId}/measurements/`);
  const measurements: TenoviMeasurement[] = Array.isArray(data) ? data : [];

  measurements.sort((a, b) =>
    new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  if (options?.limit) {
    return measurements.slice(0, options.limit);
  }
  return measurements;
}

export async function fetchTenoviDeviceTypes(): Promise<TenoviDeviceType[]> {
  const data = await tenoviFetch("/hwi-device-types/");
  return Array.isArray(data) ? data : [];
}

export async function fetchTenoviPatient(tcPatientId: string): Promise<any | null> {
  try {
    const data = await tenoviFetch(`/hwi-patients/${tcPatientId}/`);
    return data || null;
  } catch {
    return null;
  }
}

let cachedDeviceTypes: TenoviDeviceType[] | null = null;
let deviceTypesCacheTime = 0;
const DEVICE_TYPES_CACHE_TTL = 3600000;

export async function getTenoviDeviceTypes(): Promise<TenoviDeviceType[]> {
  const now = Date.now();
  if (cachedDeviceTypes && now - deviceTypesCacheTime < DEVICE_TYPES_CACHE_TTL) {
    return cachedDeviceTypes;
  }
  cachedDeviceTypes = await fetchTenoviDeviceTypes();
  deviceTypesCacheTime = now;
  return cachedDeviceTypes;
}

export function getShippingStatusLabel(code: string): string {
  const statusMap: Record<string, string> = {
    "DR": "Draft",
    "RQ": "Requested",
    "CA": "Client Action Required",
    "OH": "On Hold",
    "RS": "Ready to Ship",
    "SH": "Shipped",
    "DE": "Delivered",
  };
  return statusMap[code] || code;
}
