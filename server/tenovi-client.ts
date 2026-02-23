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

export interface CreateDeviceOrderParams {
  deviceTypeName: string;
  externalId: string;
  hardwareUuid?: string | null;
  sensorId?: string;
  fulfillmentRequest?: {
    shipping_name: string;
    shipping_address: string;
    shipping_city: string;
    shipping_state: string;
    shipping_zip_code: string;
    shipping_phone_number?: string;
    shipping_email?: string;
    client_will_fulfill?: boolean;
    require_signature?: boolean;
    ship_gateway_only?: boolean;
    notify_emails?: string;
  };
}

export async function createTenoviDeviceOrder(params: CreateDeviceOrderParams): Promise<any> {
  if (!TENOVI_API_KEY) {
    throw new Error("TENOVI_API_KEY is not configured");
  }

  const body: any = {
    device: {
      name: params.deviceTypeName,
      hardware_uuid: params.hardwareUuid || null,
    },
    patient: {
      external_id: params.externalId,
    },
  };

  if (params.sensorId) {
    body.device.sensor_id = params.sensorId;
  }

  if (params.fulfillmentRequest) {
    body.device.fulfillment_request = params.fulfillmentRequest;
  }

  const response = await fetch(`${TENOVI_BASE_URL}/hwi-devices/`, {
    method: "POST",
    headers: {
      "Authorization": `Api-Key ${TENOVI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Tenovi API error ${response.status}: ${text}`);
  }

  return response.json();
}

export interface CreateReplacementOrderParams {
  hwiDeviceId: string;
  reason?: string;
  shipping_name: string;
  shipping_address: string;
  shipping_city: string;
  shipping_state: string;
  shipping_zip_code: string;
  shipping_phone_number?: string;
  notify_emails?: string;
}

export async function createTenoviReplacementOrder(params: CreateReplacementOrderParams): Promise<any> {
  if (!TENOVI_API_KEY) {
    throw new Error("TENOVI_API_KEY is not configured");
  }

  const body: any = {
    hwi_device_id: params.hwiDeviceId,
    shipping_name: params.shipping_name,
    shipping_address: params.shipping_address,
    shipping_city: params.shipping_city,
    shipping_state: params.shipping_state,
    shipping_zip_code: params.shipping_zip_code,
  };

  if (params.shipping_phone_number) body.shipping_phone_number = params.shipping_phone_number;
  if (params.notify_emails) body.notify_emails = params.notify_emails;
  if (params.reason) body.reason = params.reason;

  const response = await fetch(`${TENOVI_BASE_URL}/hwi-replacements/`, {
    method: "POST",
    headers: {
      "Authorization": `Api-Key ${TENOVI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Tenovi API error ${response.status}: ${text}`);
  }

  return response.json();
}

export interface TenoviBulkOrder {
  id: string;
  created: string;
  modified: string;
  order_number: string;
  shipping_name: string;
  shipping_address: string;
  shipping_city: string;
  shipping_state: string;
  shipping_zip_code: string;
  shipping_status: string;
  shipping_tracking_link: string | null;
  fulfilled: boolean;
  requested_by: string;
  shipped_on: string | null;
  delivered_on: string | null;
  notify_emails: string;
  contents: Array<{ name: string; quantity: number; kit_id: number }>;
}

export async function fetchTenoviBulkOrders(options?: { fulfilled?: string; page?: number; pageSize?: number }): Promise<{ count: number; results: TenoviBulkOrder[] }> {
  const params: Record<string, string> = {};
  if (options?.fulfilled !== undefined) params.fulfilled = options.fulfilled;
  if (options?.page) params.page = String(options.page);
  if (options?.pageSize) params.page_size = String(options.pageSize);

  const data = await tenoviFetch("/hwi-bulk-orders/", Object.keys(params).length > 0 ? params : undefined);
  return { count: data.count || 0, results: data.results || [] };
}

export async function cancelTenoviReplacement(replacementId: string): Promise<void> {
  if (!TENOVI_API_KEY) {
    throw new Error("TENOVI_API_KEY is not configured");
  }

  const response = await fetch(`${TENOVI_BASE_URL}/hwi-replacements/${replacementId}/`, {
    method: "DELETE",
    headers: {
      "Authorization": `Api-Key ${TENOVI_API_KEY}`,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Tenovi API error ${response.status}: ${text}`);
  }
}

export async function createTenoviPatient(params: { external_id: string; name: string; phone_number?: string; email?: string }): Promise<any> {
  if (!TENOVI_API_KEY) {
    throw new Error("TENOVI_API_KEY is not configured");
  }

  const response = await fetch(`${TENOVI_BASE_URL}/hwi-patients/`, {
    method: "POST",
    headers: {
      "Authorization": `Api-Key ${TENOVI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Tenovi API error ${response.status}: ${text}`);
  }

  return response.json();
}
