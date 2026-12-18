import type { Coordinates, GeoLocationDetail } from '../models/Shipment.js';

export interface IndianCityHub {
  key: string;
  city: string;
  state: string;
  country: 'India';
  pinCode: string;
  region: 'South' | 'West' | 'North' | 'East' | 'Central';
  lat: number;
  lng: number;
  label: string;
}

export const INDIAN_CITY_HUBS: Record<string, IndianCityHub> = {
  bengaluru: {
    key: 'bengaluru',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    pinCode: '560001',
    region: 'South',
    lat: 12.9716,
    lng: 77.5946,
    label: 'Bengaluru, Karnataka (560001)',
  },
  chennai: {
    key: 'chennai',
    city: 'Chennai',
    state: 'Tamil Nadu',
    country: 'India',
    pinCode: '600001',
    region: 'South',
    lat: 13.0827,
    lng: 80.2707,
    label: 'Chennai, Tamil Nadu (600001)',
  },
  hyderabad: {
    key: 'hyderabad',
    city: 'Hyderabad',
    state: 'Telangana',
    country: 'India',
    pinCode: '500001',
    region: 'South',
    lat: 17.385,
    lng: 78.4867,
    label: 'Hyderabad, Telangana (500001)',
  },
  mumbai: {
    key: 'mumbai',
    city: 'Mumbai',
    state: 'Maharashtra',
    country: 'India',
    pinCode: '400001',
    region: 'West',
    lat: 19.076,
    lng: 72.8777,
    label: 'Mumbai, Maharashtra (400001)',
  },
  pune: {
    key: 'pune',
    city: 'Pune',
    state: 'Maharashtra',
    country: 'India',
    pinCode: '411001',
    region: 'West',
    lat: 18.5204,
    lng: 73.8567,
    label: 'Pune, Maharashtra (411001)',
  },
  delhi: {
    key: 'delhi',
    city: 'New Delhi',
    state: 'Delhi',
    country: 'India',
    pinCode: '110001',
    region: 'North',
    lat: 28.6139,
    lng: 77.209,
    label: 'New Delhi, Delhi (110001)',
  },
  kolkata: {
    key: 'kolkata',
    city: 'Kolkata',
    state: 'West Bengal',
    country: 'India',
    pinCode: '700001',
    region: 'East',
    lat: 22.5726,
    lng: 88.3639,
    label: 'Kolkata, West Bengal (700001)',
  },
  ahmedabad: {
    key: 'ahmedabad',
    city: 'Ahmedabad',
    state: 'Gujarat',
    country: 'India',
    pinCode: '380001',
    region: 'West',
    lat: 23.0225,
    lng: 72.5714,
    label: 'Ahmedabad, Gujarat (380001)',
  },
  kochi: {
    key: 'kochi',
    city: 'Kochi',
    state: 'Kerala',
    country: 'India',
    pinCode: '682001',
    region: 'South',
    lat: 9.9312,
    lng: 76.2673,
    label: 'Kochi, Kerala (682001)',
  },
  coimbatore: {
    key: 'coimbatore',
    city: 'Coimbatore',
    state: 'Tamil Nadu',
    country: 'India',
    pinCode: '641001',
    region: 'South',
    lat: 11.0168,
    lng: 76.9558,
    label: 'Coimbatore, Tamil Nadu (641001)',
  },
  jaipur: {
    key: 'jaipur',
    city: 'Jaipur',
    state: 'Rajasthan',
    country: 'India',
    pinCode: '302001',
    region: 'North',
    lat: 26.9124,
    lng: 75.7873,
    label: 'Jaipur, Rajasthan (302001)',
  },
  nagpur: {
    key: 'nagpur',
    city: 'Nagpur',
    state: 'Maharashtra',
    country: 'India',
    pinCode: '440001',
    region: 'Central',
    lat: 21.1458,
    lng: 79.0882,
    label: 'Nagpur, Maharashtra (440001)',
  },
  patna: {
    key: 'patna',
    city: 'Patna',
    state: 'Bihar',
    country: 'India',
    pinCode: '800001',
    region: 'East',
    lat: 25.5941,
    lng: 85.1376,
    label: 'Patna, Bihar (800001)',
  },
};

export const DEMO_INDIAN_SUPPLIERS = [
  'Bharat Paper Traders',
  'Deccan Paper Mills',
  'Southern Office Supplies',
  'Western Paper Distributors',
  'Eastern Paper Solutions',
  'National Stationery Suppliers',
] as const;

export const STATE_TO_REGION: Record<string, 'South' | 'West' | 'North' | 'East' | 'Central'> = {
  Karnataka: 'South',
  'Tamil Nadu': 'South',
  Telangana: 'South',
  Kerala: 'South',
  Maharashtra: 'West',
  Gujarat: 'West',
  Delhi: 'North',
  Rajasthan: 'North',
  'West Bengal': 'East',
  Bihar: 'East',
};

export function toGeoLocationDetail(hub: IndianCityHub): GeoLocationDetail {
  return {
    city: hub.city,
    state: hub.state,
    country: hub.country,
    pinCode: hub.pinCode,
    lat: hub.lat,
    lng: hub.lng,
  };
}

export function calculateRoadDistanceKm(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  const straightKm = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  // Indian highway route factor (~1.18x straight-line distance)
  return Math.max(25, Math.round(straightKm * 1.18));
}

export function interpolateIndianRoute(
  origin: IndianCityHub,
  destination: IndianCityHub,
  fraction: number
): GeoLocationDetail {
  const lat = Number((origin.lat + (destination.lat - origin.lat) * fraction).toFixed(4));
  const lng = Number((origin.lng + (destination.lng - origin.lng) * fraction).toFixed(4));
  const nearHub = fraction < 0.35 ? origin : fraction > 0.7 ? destination : origin;
  return {
    city: fraction >= 0.99 ? destination.city : `${origin.city}–${destination.city} Highway`,
    state: nearHub.state,
    country: 'India',
    pinCode: fraction >= 0.99 ? destination.pinCode : undefined,
    lat,
    lng,
  };
}
